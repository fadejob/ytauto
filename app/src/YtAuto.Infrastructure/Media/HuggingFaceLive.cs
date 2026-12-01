using System.Text.Json.Nodes;
using YtAuto.Core.Visuals;

namespace YtAuto.Infrastructure.Media;

/// <summary>
/// HuggingFace Dataset Viewer API (datasets-server.huggingface.co): kalitsiz, ochiq datasetlar ichida matnli qidiruv (/search) va
/// qator o'qish (/rows). Rasm ustunlari imzolangan vaqtinchalik URL bilan qaytadi (darhol yuklab olinadi). Katta datasetlarda indeks
/// birinchi so'rovda «isinadi» va 5xx qaytaradi - bitta so'rov 25 s'dan oshmaydi, xato manba darajasida yoziladi va keyingi manbaga o'tiladi.
/// </summary>
internal static class HfDatasets
{
    internal const string Api = "https://datasets-server.huggingface.co";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(25);

    internal static string SearchUrl(string dataset, string config, string split, string query, int length, int offset = 0) =>
        $"{Api}/search?dataset={Uri.EscapeDataString(dataset)}&config={Uri.EscapeDataString(config)}&split={Uri.EscapeDataString(split)}" +
        $"&query={Uri.EscapeDataString(query)}&offset={offset}&length={Math.Clamp(length, 1, 100)}";

    internal static string RowsUrl(string dataset, string config, string split, int offset, int length) =>
        $"{Api}/rows?dataset={Uri.EscapeDataString(dataset)}&config={Uri.EscapeDataString(config)}&split={Uri.EscapeDataString(split)}" +
        $"&offset={offset}&length={Math.Clamp(length, 1, 100)}";

    /// <summary>So'rov natijasidagi qatorlar (row obyektlari).</summary>
    internal static async Task<List<JsonObject>> RowsAsync(HttpClient http, string url, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(Timeout);
        JsonNode? json;
        try { json = await LiveAssetSource.JsonAsync(http, url, cts.Token).ConfigureAwait(false); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw new TimeoutException("HF dataset API javob bermadi (indeks yuklanmoqda)"); }
        return (json?["rows"] as JsonArray)?.OfType<JsonObject>().Select(r => r["row"]).OfType<JsonObject>().ToList() ?? new();
    }

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, DateTimeOffset> SearchDown = new();
    /// <summary>Qidiruv indeksi ishlamagan dataset shuncha vaqt so'ralmaydi (har sahnada 25 s kutmaslik uchun).</summary>
    internal static TimeSpan SearchCooldown = TimeSpan.FromMinutes(10);

    /// <summary>
    /// /search: indeks «sovuq» bo'lsa (5xx/timeout) dataset 10 daqiqaga o'chiriladi va keyingi sahnalar darhol keyingi manbaga o'tadi.
    /// </summary>
    internal static async Task<List<JsonObject>> SearchAsync(HttpClient http, string dataset, string query, int length, CancellationToken ct)
    {
        if (SearchDown.TryGetValue(dataset, out var until) && DateTimeOffset.UtcNow < until)
            throw new InvalidOperationException("HF qidiruv indeksi hozir ishlamayapti (vaqtincha o'tkazildi)");
        try { return await RowsAsync(http, SearchUrl(dataset, "default", "train", query, length), ct).ConfigureAwait(false); }
        catch (Exception e) when (e is TimeoutException || (e is InvalidOperationException && e.Message.StartsWith('5')))
        {
            SearchDown[dataset] = DateTimeOffset.UtcNow + SearchCooldown;
            throw;
        }
    }

    internal static void ResetSearchCooldowns() => SearchDown.Clear();

    /// <summary>Rasm ustuni: {src, width, height}.</summary>
    internal static (string Src, int W, int H) Image(JsonNode? n) =>
        n is JsonObject o ? (LiveAssetSource.Str(o["src"]), (int?)o["width"] ?? 0, (int?)o["height"] ?? 0) : ("", 0, 0);

    /// <summary>Qisqa nom (masalan "reflex_camera") sahna so'zlarining ichida bormi: "wooden treasure chest" ⊇ "chest".</summary>
    internal static bool NameFits(string name, StockRequest req)
    {
        var n = LiveAssetSource.Words(new[] { name.Replace('_', ' ') });
        return n.Count > 0 && n.IsSubsetOf(LiveAssetSource.Words(req.SearchTerms));
    }

    internal static bool Bool(JsonNode? n) =>
        n is JsonValue v && (v.TryGetValue<bool>(out var b) ? b : string.Equals(LiveAssetSource.Str(n), "true", StringComparison.OrdinalIgnoreCase));
}

/// <summary>
/// nobg/s3od-rgba (MIT, ~140 ming, ImageNet'ning ~1000 kategoriyasi): fondan ajratilgan obyektlar - faqat `rgba` ustuni (shaffof PNG,
/// buyumning o'zi) olinadi. Moslik `category` bo'yicha (caption ba'zan asl kadrni tasvirlaydi, obyektni emas).
/// HF qidiruv indeksi bu datasetda ko'pincha «sovuq» bo'lgani uchun unga tayanilmaydi: butun dataset bo'ylab teng tarqalgan ~6 ming qatorning
/// kategoriyasi /rows orqali bir marta o'qilib diskda keshlanadi (har kategoriyaga ~6 variant), mos qator so'ng alohida o'qiladi.
/// Rasmlar og'ir: /rows bir so'rovda ~300 MB'dan ortiq o'qimaydi (100 qator - 422), shuning uchun 10 qatordan. Indeks FONDA quriladi
/// (~3 daqiqa): tayyor bo'lguncha bu manba o'tkaziladi, video kutib qolmaydi.
/// </summary>
internal sealed class S3odCutoutLive(HttpClient http, string cacheDir) : ILiveProvider
{
    public string Name => "s3od";
    internal const string Dataset = "nobg/s3od-rgba";
    internal const string Page = "https://huggingface.co/datasets/nobg/s3od-rgba";
    internal const int Total = 139_981, Pages = 600, PageSize = 10;
    /// <summary>Indeks va fondagi qurish butun jarayon uchun bitta (har video o'z LiveAssetSource'ini yaratsa ham qayta qurilmaydi).</summary>
    private sealed class State { public Task<IReadOnlyList<(int Row, string Category)>>? Build; public IReadOnlyList<(int Row, string Category)>? Index; }
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, State> States = new(StringComparer.OrdinalIgnoreCase);
    private string File_ => Path.Combine(cacheDir, "s3od", "categories.tsv");
    private State St => States.GetOrAdd(File_, _ => new State());

    public async Task<IReadOnlyList<LiveHit>> SearchAsync(StockRequest req, int want, string orientation, CancellationToken ct)
    {
        var index = await IndexAsync(ct).ConfigureAwait(false)
                    ?? throw new InvalidOperationException("s3od indeksi fonda tayyorlanmoqda (bir marta, ~3 daqiqa) - keyingi sahna/videolarda ishlaydi");
        var list = new List<LiveHit>();
        // Videolar bir xil buyumni takrorlamasin: mos qatorlar ro'yxatida boshlanish nuqtasi har ishga tushishda boshqacha.
        var rows = Match(index, req).ToList();
        if (rows.Count == 0) return list;
        var start = (int)((uint)req.Query.GetHashCode() % (uint)rows.Count);
        foreach (var row in rows.Skip(start).Concat(rows.Take(start)))
        {
            if (list.Count >= want) break;
            var r = (await HfDatasets.RowsAsync(http, HfDatasets.RowsUrl(Dataset, "default", "train", row, 1), ct).ConfigureAwait(false)).FirstOrDefault();
            if (r is not null && ToHit(r, req) is { } hit) list.Add(hit);
        }
        return list;
    }

    /// <summary>Kategoriyasi sahnaga mos qatorlar: nomi sahna so'zlari ichida ("treasure chest" ⊇ "chest") yoki sahna so'rovi kategoriyada.</summary>
    internal static IEnumerable<int> Match(IReadOnlyList<(int Row, string Category)> index, StockRequest req) =>
        index.Where(x => HfDatasets.NameFits(x.Category, req) || LiveAssetSource.Relevant(x.Category.Replace('_', ' '), req)).Select(x => x.Row);

    /// <summary>Indeks: diskdan, yoki fonda qurilayotgan bo'lsa - tayyor bo'lsa natijasi, bo'lmasa null (manba bu safar o'tkaziladi).</summary>
    internal async Task<IReadOnlyList<(int Row, string Category)>?> IndexAsync(CancellationToken ct, bool wait = false)
    {
        var st = St;
        if (st.Index is not null) return st.Index;
        Task<IReadOnlyList<(int Row, string Category)>> build;
        lock (st)
        {
            if (st.Index is not null) return st.Index;
            if (st.Build is null && File.Exists(File_) && File.GetLastWriteTimeUtc(File_) > DateTime.UtcNow.AddDays(-180))
            {
                try { var cached = Parse(File.ReadAllLines(File_)); if (cached.Count > 0) return st.Index = cached; } catch (IOException) { }
            }
            // Xato bilan tugagan qurish keyingi so'rovda qayta boshlanadi.
            if (st.Build is null || st.Build.IsFaulted || st.Build.IsCanceled) st.Build = Task.Run(() => BuildAsync(CancellationToken.None));
            build = st.Build;
        }
        if (!wait && !build.IsCompleted) return null;
        try { var r = await build.WaitAsync(ct).ConfigureAwait(false); lock (st) st.Index = r; return r; }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested) { return null; }
    }

    private async Task<IReadOnlyList<(int Row, string Category)>> BuildAsync(CancellationToken ct)
    {
        var stride = Total / Pages;
        var found = new System.Collections.Concurrent.ConcurrentBag<(int, string)>();
        var failed = 0;
        await Parallel.ForEachAsync(Enumerable.Range(0, Pages), new ParallelOptions { MaxDegreeOfParallelism = 4, CancellationToken = ct }, async (p, token) =>
        {
            try
            {
                var rows = await HfDatasets.RowsAsync(http, HfDatasets.RowsUrl(Dataset, "default", "train", p * stride, PageSize), token).ConfigureAwait(false);
                for (var i = 0; i < rows.Count; i++)
                    if (LiveAssetSource.Str(rows[i]["category"]) is { Length: > 0 } c) found.Add((p * stride + i, c));
            }
            catch (Exception e) when (e is not OperationCanceledException) { Interlocked.Increment(ref failed); }
        }).ConfigureAwait(false);
        var list = found.OrderBy(x => x.Item1).ToList();
        if (list.Count == 0) throw new InvalidOperationException("s3od kategoriyalarini o'qib bo'lmadi");
        // Ko'p sahifa o'qilmagan bo'lsa diskka yozilmaydi (keyingi ishga tushishda yana urinadi), lekin hozir borini ishlatadi.
        if (failed <= Pages / 5)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(File_)!);
            var tmp = File_ + ".tmp";
            await File.WriteAllLinesAsync(tmp, list.Select(x => $"{x.Item1}\t{x.Item2}"), ct).ConfigureAwait(false);
            File.Move(tmp, File_, true);
        }
        return list;
    }

    internal static IReadOnlyList<(int Row, string Category)> Parse(IEnumerable<string> lines) =>
        lines.Select(l => l.Split('\t')).Where(p => p.Length == 2 && int.TryParse(p[0], out _)).Select(p => (int.Parse(p[0]), p[1])).ToList();

    internal static LiveHit? ToHit(JsonObject row, StockRequest req)
    {
        var cat = LiveAssetSource.Str(row["category"]).Replace('_', ' ').Trim();
        if (cat.Length == 0 || !(HfDatasets.NameFits(cat, req) || LiveAssetSource.Relevant(cat, req))) return null;
        var (src, w, h) = HfDatasets.Image(row["rgba"]); // faqat fonsiz qism: image (asl kadr) va mask olinmaydi
        if (!src.StartsWith("https://", StringComparison.Ordinal) || Math.Max(w, h) < 512) return null;
        return new LiveHit("s3od", AssetKinds.Cutout, cat, src, "", w, h, true, "MIT (S3OD)", "S3OD / nobg", Page, false);
    }
}

/// <summary>
/// linoyts/3d-emoji-1024 (306 ta, 1024 px glossy 3D emoji, oq fonda). Kichik: butun ro'yxat bir marta o'qiladi (4 so'rov), mos qator
/// so'ng yangi imzolangan URL uchun alohida o'qiladi. Fon oq (shaffof emas) - montajda stiker/kartochka sifatida ishlatiladi.
/// </summary>
internal sealed class Emoji3dLive(HttpClient http) : ILiveProvider
{
    public string Name => "emoji3d";
    internal const string Dataset = "linoyts/3d-emoji-1024";
    internal const string Kind = "emoji3d";
    private static IReadOnlyList<(int Row, string Name, string Text)>? _index;
    private static readonly SemaphoreSlim Gate = new(1, 1);

    public async Task<IReadOnlyList<LiveHit>> SearchAsync(StockRequest req, int want, string orientation, CancellationToken ct)
    {
        if (_index is null)
        {
            await Gate.WaitAsync(ct).ConfigureAwait(false);
            try
            {
                if (_index is null)
                {
                    var all = new List<(int, string, string)>();
                    for (var off = 0; off < 400; off += 100)
                    {
                        var rows = await HfDatasets.RowsAsync(http, HfDatasets.RowsUrl(Dataset, "default", "train", off, 100), ct).ConfigureAwait(false);
                        all.AddRange(rows.Select((r, i) => (off + i, LiveAssetSource.Str(r["orig_caption"]), LiveAssetSource.Str(r["text"]))));
                        if (rows.Count < 100) break;
                    }
                    _index = all;
                }
            }
            finally { Gate.Release(); }
        }
        var list = new List<LiveHit>();
        foreach (var (row, name, _) in Match(_index, req).Take(want))
        {
            var r = (await HfDatasets.RowsAsync(http, HfDatasets.RowsUrl(Dataset, "default", "train", row, 1), ct).ConfigureAwait(false)).FirstOrDefault();
            var (src, w, h) = HfDatasets.Image(r?["image"]);
            if (!src.StartsWith("https://", StringComparison.Ordinal)) continue;
            list.Add(new LiveHit("emoji3d", Kind, name, src, "", w, h, false, "linoyts/3d-emoji-1024 (other)", "linoyts",
                "https://huggingface.co/datasets/linoyts/3d-emoji-1024", false));
        }
        return list;
    }

    /// <summary>Nomi ("ox", "printer") sahna so'zlarida bor yoki tavsifi sahnaga mos - avval nomi to'liq mosi.</summary>
    internal static IEnumerable<(int Row, string Name, string Text)> Match(IReadOnlyList<(int Row, string Name, string Text)> index, StockRequest req) =>
        index.Select(x => (x, Score: HfDatasets.NameFits(x.Name, req) ? 2 : LiveAssetSource.Relevant($"{x.Name} {x.Text}", req) ? 1 : 0))
            .Where(x => x.Score > 0).OrderByDescending(x => x.Score).Select(x => x.x);
}

/// <summary>
/// metmuseum/openaccess (CC0, ~260 ming): muzey buyumlari - qurol, soat, idish, haykal, eski e'lonlar. Faqat isPublicDomain va
/// primaryImage borlari; asosiy URL - asl rasm (images.metmuseum.org), zaxira - web-large. HF qidiruv indeksi ishlamasa - xuddi shu
/// ochiq to'plamning rasmiy bepul API'si (collectionapi.metmuseum.org, kalitsiz).
/// </summary>
internal sealed class MetMuseumLive(HttpClient http) : ILiveProvider
{
    public string Name => "met";
    internal const string Dataset = "metmuseum/openaccess";
    private const string Api = "https://collectionapi.metmuseum.org/public/collection/v1";

    public async Task<IReadOnlyList<LiveHit>> SearchAsync(StockRequest req, int want, string orientation, CancellationToken ct)
    {
        List<JsonObject> rows;
        try { rows = await HfDatasets.SearchAsync(http, Dataset, req.Query, 50, ct).ConfigureAwait(false); }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested) { rows = await OfficialAsync(req.Query, want * 3, ct).ConfigureAwait(false); }
        var list = rows.Select(r => ToHit(r, req)).OfType<LiveHit>().DistinctBy(h => h.Url).ToList();
        return list.Take(want).ToList();
    }

    /// <summary>Rasmiy API: qidiruv (faqat rasmlilar) → har obyekt alohida. Maydon nomlari dataset bilan bir xil.</summary>
    private async Task<List<JsonObject>> OfficialAsync(string query, int max, CancellationToken ct)
    {
        var s = await LiveAssetSource.JsonAsync(http, $"{Api}/search?hasImages=true&q={Uri.EscapeDataString(query)}", ct).ConfigureAwait(false);
        var ids = (s?["objectIDs"] as JsonArray)?.Select(x => (int?)x).OfType<int>().Take(Math.Clamp(max, 3, 15)).ToList() ?? new();
        var rows = new List<JsonObject>();
        foreach (var id in ids)
        {
            try { if (await LiveAssetSource.JsonAsync(http, $"{Api}/objects/{id}", ct).ConfigureAwait(false) is JsonObject o) rows.Add(o); }
            catch (Exception e) when (e is not OperationCanceledException) { }
        }
        return rows;
    }

    internal static LiveHit? ToHit(JsonObject r, StockRequest req)
    {
        if (!HfDatasets.Bool(r["isPublicDomain"])) return null;
        var big = LiveAssetSource.Str(r["primaryImage"]);
        var small = LiveAssetSource.Str(r["primaryImageSmall"]);
        if (!big.StartsWith("https://") && !small.StartsWith("https://")) return null;
        var title = LiveAssetSource.Str(r["title"]);
        var blob = string.Join(' ', title, LiveAssetSource.Str(r["objectName"]), LiveAssetSource.Str(r["culture"]), LiveAssetSource.Str(r["period"]),
            LiveAssetSource.Str(r["classification"]), LiveAssetSource.Str(r["tags"]), LiveAssetSource.Str(r["medium"]));
        if (!LiveAssetSource.Relevant(blob, req)) return null;
        var date = LiveAssetSource.Str(r["objectDate"]);
        return new LiveHit("met", "photo", date.Length > 0 && date != "None" ? $"{title} ({date})" : title,
            big.StartsWith("https://") ? big : small, "", 0, 0, false, "CC0", "The Metropolitan Museum of Art", LiveAssetSource.Str(r["objectURL"]), false,
            Fallbacks: small.StartsWith("https://") && small != big ? new[] { small } : null);
    }
}

/// <summary>
/// Spawning/PD12M (12,4 mln, CC0/Public domain): muzey va arxiv fotolari, eski xaritalar, gravyuralar - tarixiy/vintage sahnalar uchun.
/// Rasmlar pd12m.s3.us-west-2.amazonaws.com'da; kamida 1200 px.
/// </summary>
internal sealed class Pd12mLive(HttpClient http) : ILiveProvider
{
    public string Name => "pd12m";
    internal const string Dataset = "Spawning/PD12M";

    public async Task<IReadOnlyList<LiveHit>> SearchAsync(StockRequest req, int want, string orientation, CancellationToken ct)
    {
        var rows = await HfDatasets.SearchAsync(http, Dataset, req.Query, 40, ct).ConfigureAwait(false);
        var hits = rows.Select(r => ToHit(r, req)).OfType<LiveHit>().DistinctBy(h => h.Url).ToList();
        if (orientation == "portrait") hits = hits.OrderBy(h => h.Height > h.Width ? 0 : 1).ToList();
        else if (orientation == "landscape") hits = hits.OrderBy(h => h.Width >= h.Height ? 0 : 1).ToList();
        return hits.Take(want).ToList();
    }

    internal static LiveHit? ToHit(JsonObject r, StockRequest req)
    {
        var url = LiveAssetSource.Str(r["url"]);
        var caption = LiveAssetSource.Str(r["caption"]);
        int w = (int?)r["width"] ?? 0, h = (int?)r["height"] ?? 0;
        if (!url.StartsWith("https://") || Math.Max(w, h) < 1200 || !LiveAssetSource.Relevant(caption, req)) return null;
        if (WikimediaLive.People.IsMatch(caption) && !LiveAssetSource.Words(req.SearchTerms).Overlaps(PeopleWords)) return null;
        var lic = LiveAssetSource.Str(r["license"]);
        var title = caption.StartsWith("The image shows ", StringComparison.OrdinalIgnoreCase) ? caption[16..] : caption;
        return new LiveHit("pd12m", "photo", title.Length > 140 ? title[..140] : title, url, "", w, h, false,
            lic.Contains("publicdomain/mark", StringComparison.OrdinalIgnoreCase) ? "Public domain" : "CC0", LiveAssetSource.Str(r["source"]),
            "https://huggingface.co/datasets/Spawning/PD12M", false);
    }

    private static readonly HashSet<string> PeopleWords = LiveAssetSource.Words(new[] { "people person man men woman women portrait soldier king queen worker crowd family child children" });
}

/// <summary>
/// Unsplash API (bepul kalit, Access Key - "Client-ID" sarlavhasida): yuqori sifatli zamonaviy fotolar. Qoidalar: rasm ishlatilganda
/// download_location'ga so'rov yuboriladi, muallif va Unsplash havola bilan ko'rsatiladi (tavsifga yoziladi). Demo kalit soatiga 50 so'rov:
/// 401/403/429 bo'lsa manba 1 soatga o'chadi.
/// </summary>
internal sealed class UnsplashLive(HttpClient http, Func<string> key) : ILiveProvider
{
    public string Name => "unsplash";
    private const string Utm = "utm_source=ytauto&utm_medium=referral";
    private DateTimeOffset _offUntil;

    public async Task<IReadOnlyList<LiveHit>> SearchAsync(StockRequest req, int want, string orientation, CancellationToken ct)
    {
        string k;
        try { k = (key() ?? "").Trim(); } catch { k = ""; }
        if (k.Length == 0 || DateTimeOffset.UtcNow < _offUntil) return Array.Empty<LiveHit>();
        var o = orientation switch { "portrait" => "&orientation=portrait", "landscape" => "&orientation=landscape", _ => "" };
        using var msg = new HttpRequestMessage(HttpMethod.Get,
            $"https://api.unsplash.com/search/photos?per_page=20&content_filter=high{o}&query={Uri.EscapeDataString(req.Query)}");
        msg.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Client-ID", k);
        msg.Headers.Add("Accept-Version", "v1");
        using var resp = await http.SendAsync(msg, ct).ConfigureAwait(false);
        if ((int)resp.StatusCode is 401 or 403 or 429)
        {
            _offUntil = DateTimeOffset.UtcNow.AddHours(1);
            throw new InvalidOperationException($"{(int)resp.StatusCode} - kalit noto'g'ri yoki soatlik limit tugagan, 1 soatga o'chirildi");
        }
        resp.EnsureSuccessStatusCode();
        var json = JsonNode.Parse(await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false));
        return Parse(json, req, http, k).Take(want).ToList();
    }

    internal static IEnumerable<LiveHit> Parse(JsonNode? json, StockRequest req, HttpClient? http = null, string key = "")
    {
        foreach (var p in (json?["results"] as JsonArray)?.OfType<JsonObject>() ?? Enumerable.Empty<JsonObject>())
        {
            var raw = LiveAssetSource.Str(p["urls"]?["raw"]);
            int w = (int?)p["width"] ?? 0, h = (int?)p["height"] ?? 0;
            if (!raw.StartsWith("https://images.unsplash.com/") || Math.Max(w, h) < 1600) continue;
            var title = LiveAssetSource.Str(p["alt_description"]);
            if (title.Length == 0) title = LiveAssetSource.Str(p["description"]);
            var tags = string.Join(' ', (p["tags"] as JsonArray)?.OfType<JsonObject>().Select(t => LiveAssetSource.Str(t["title"])) ?? Enumerable.Empty<string>());
            // Unsplash o'zi moslik bo'yicha saralaydi; tavsif qisqa bo'lgani uchun sahnaning kamida bitta so'zi yetarli.
            if (!LiveAssetSource.Relevant($"{title} {tags}", req) && !LiveAssetSource.Words(new[] { $"{title} {tags}" }).Overlaps(LiveAssetSource.Words(req.SearchTerms))) continue;
            var name = LiveAssetSource.Str(p["user"]?["name"]);
            var profile = LiveAssetSource.Str(p["user"]?["links"]?["html"]);
            var page = LiveAssetSource.Str(p["links"]?["html"]);
            var ping = LiveAssetSource.Str(p["links"]?["download_location"]);
            var url = raw + (raw.Contains('?') ? "&" : "?") + "w=2400&q=85&fm=jpg&fit=max";
            Func<CancellationToken, Task>? used = http is null || !ping.StartsWith("https://api.unsplash.com/") ? null : async ct =>
            {
                using var m = new HttpRequestMessage(HttpMethod.Get, ping);
                m.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Client-ID", key);
                using var _ = await http.SendAsync(m, ct).ConfigureAwait(false);
            };
            yield return new LiveHit("unsplash", "photo", title.Length > 0 ? title : req.Query, url, "", w, h, false, "Unsplash License", name,
                page.Length > 0 ? $"{page}?{Utm}" : "", true,
                $"Photo by {name}{(profile.Length > 0 ? $" ({profile}?{Utm})" : "")} on Unsplash (https://unsplash.com/?{Utm})", OnUsed: used);
        }
    }
}
