using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using YtAuto.Core.Visuals;
using YtAuto.Infrastructure.Media;
using Xunit;

namespace YtAuto.Tests;

public class HuggingFaceLiveTests
{
    private static StockRequest Req(string q, string type = "collage", params string[] kw) => new("s01", q, "", 0, type, 3, kw.Length > 0 ? kw : null);
    private static JsonObject Img(string src, int w = 1024, int h = 1024) => new() { ["src"] = src, ["width"] = w, ["height"] = h };

    // ------------------------------------------------------------------ s3od: faqat rgba
    [Fact]
    public void S3od_UsesOnlyRgbaColumn_MatchesByCategory()
    {
        var row = new JsonObject
        {
            ["category"] = "treasure_chest", ["caption"] = "Two golden retrievers playing fetch",
            ["image"] = Img("https://datasets-server.huggingface.co/assets/nobg/s3od-rgba/--/r/default/train/7/image/image.jpg"),
            ["mask"] = Img("https://datasets-server.huggingface.co/assets/nobg/s3od-rgba/--/r/default/train/7/mask/image.png"),
            ["rgba"] = Img("https://datasets-server.huggingface.co/assets/nobg/s3od-rgba/--/r/default/train/7/rgba/image.png", 1024, 832),
        };
        var hit = S3odCutoutLive.ToHit(row, Req("viking treasure chest"))!;
        Assert.Contains("/rgba/", hit.Url);
        Assert.Equal((AssetKinds.Cutout, true, "treasure chest", 1024, 832), (hit.Kind, hit.HasAlpha, hit.Title, hit.Width, hit.Height));
        // caption sahnaga mos bo'lsa ham category mos bo'lmasa - olinmaydi (caption asl kadrni tasvirlaydi)
        Assert.Null(S3odCutoutLive.ToHit(row, Req("golden retriever dog")));
        // rgba yo'q - olinmaydi (asl kadr yoki maska ishlatilmaydi)
        row.Remove("rgba");
        Assert.Null(S3odCutoutLive.ToHit(row, Req("viking treasure chest")));
    }

    [Fact]
    public void S3od_IndexMatchesCategoryInsideSceneWords()
    {
        var index = S3odCutoutLive.Parse(new[] { "10\tchest", "20\treflex_camera", "30\tgoldfish", "bad line", "40\tChristmas_stocking" });
        Assert.Equal(4, index.Count);
        Assert.Equal(new[] { 10 }, S3odCutoutLive.Match(index, Req("wooden treasure chest", "collage", "pirate gold")));
        Assert.Equal(new[] { 20 }, S3odCutoutLive.Match(index, Req("vintage reflex camera")));
        Assert.Equal(new[] { 20 }, S3odCutoutLive.Match(index, Req("camera")));        // so'rov kategoriyaning ichida: "camera" ⊂ "reflex camera"
        Assert.Empty(S3odCutoutLive.Match(index, Req("stock market chart")));          // "stocking" ≠ "stock"
        var rays = S3odCutoutLive.Parse(new[] { "50\telectric_ray", "60\tstingray" });
        Assert.Empty(S3odCutoutLive.Match(rays, Req("x-ray scan", "explainer", "x-ray", "hospital"))); // "ray" yolg'iz yetmaydi
    }

    /// <summary>/rows so'roviga s3od qatori (offset bo'yicha), boshqa hamma narsaga kichik fayl.</summary>
    private sealed class HfWeb : HttpMessageHandler
    {
        public readonly System.Collections.Concurrent.ConcurrentQueue<string> Urls = new();
        /// <summary>Hamma qatorning kategoriyasi (null - juft qatorlar "chest", toqlari "goldfish").</summary>
        public string? Category;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var u = r.RequestUri!.ToString();
            Urls.Enqueue(u);
            if (r.RequestUri.AbsolutePath == "/rows")
            {
                var off = int.Parse(System.Text.RegularExpressions.Regex.Match(u, @"offset=(\d+)").Groups[1].Value);
                var len = int.Parse(System.Text.RegularExpressions.Regex.Match(u, @"length=(\d+)").Groups[1].Value);
                var rows = new JsonArray(Enumerable.Range(off, len).Select(i => (JsonNode)new JsonObject
                {
                    ["row_idx"] = i,
                    ["row"] = new JsonObject
                    {
                        ["category"] = Category ?? (i % 2 == 0 ? "chest" : "goldfish"),
                        ["image"] = Img($"https://datasets-server.huggingface.co/assets/nobg/s3od-rgba/--/r/default/train/{i}/image/image.jpg"),
                        ["rgba"] = Img($"https://datasets-server.huggingface.co/assets/nobg/s3od-rgba/--/r/default/train/{i}/rgba/image.png"),
                    },
                }).ToArray());
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(new JsonObject { ["rows"] = rows }.ToJsonString(), Encoding.UTF8, "application/json") });
            }
            if (r.RequestUri.AbsolutePath == "/search")
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(new byte[4096]), RequestMessage = r });
        }
    }

    [Fact]
    public void S3od_EmbeddedIndexCoversImageNetCategories()
    {
        var index = S3odCutoutLive.Index;
        Assert.True(index.Count > 20_000, $"{index.Count}");
        Assert.True(index.Select(x => x.Category).Distinct().Count() > 1000);
        Assert.True(index.All(x => x.Row is >= 0 and < 139_981));
        Assert.True(S3odCutoutLive.Match(index, Req("treasure chest")).Count() >= 5);
        Assert.True(S3odCutoutLive.Match(index, Req("laptop on a desk")).Any());
    }

    [Fact]
    public async Task S3od_UsesEmbeddedIndex_FewRowRequests_OnlyRgba()
    {
        var web = new HfWeb { Category = "chest" };
        var hits = await new S3odCutoutLive(new HttpClient(web)).SearchAsync(Req("treasure chest"), 3, "", CancellationToken.None);
        Assert.Equal(3, hits.Count);
        Assert.All(hits, h => Assert.Contains("/rgba/", h.Url));
        Assert.All(hits, h => Assert.Equal((AssetKinds.Cutout, "chest"), (h.Kind, h.Title)));
        // Indeks qurilmaydi: faqat tanlangan qatorlar, har biri bitta qator (HF'ni bloklatmaslik uchun).
        Assert.InRange(web.Urls.Count, 3, 5);
        Assert.All(web.Urls, u => Assert.EndsWith("length=1", u));
    }

    [Fact]
    public async Task HfSearch_ColdIndexIsSkippedForAWhile()
    {
        HfDatasets.ResetSearchCooldowns();
        var web = new HfWeb();
        var p = new Pd12mLive(new HttpClient(web));
        await Assert.ThrowsAnyAsync<Exception>(() => p.SearchAsync(Req("viking ship", "hero"), 2, "", CancellationToken.None));
        await Assert.ThrowsAnyAsync<Exception>(() => p.SearchAsync(Req("old map", "hero"), 2, "", CancellationToken.None));
        Assert.Single(web.Urls, u => u.Contains("/search"));
        HfDatasets.ResetSearchCooldowns();
    }

    // ------------------------------------------------------------------ 3D emoji
    [Fact]
    public void Emoji3d_NameInSceneFirst_ThenDescription()
    {
        var index = new List<(int, string, string)>
        {
            (0, "ox", "an ox with brown fur, curved horns"), (1, "rocket", "a red and white rocket with flames 3d emoji"),
            (2, "printer", "a grey office printer"), (3, "flame", "a bright orange fire flame rocket exhaust"),
        };
        var m = Emoji3dLive.Match(index, Req("rocket launch", "hero", "rocket", "space launch")).Select(x => x.Name).ToList();
        Assert.Equal("rocket", m[0]);
        Assert.DoesNotContain("ox", m);
        Assert.DoesNotContain("printer", m);
    }

    // ------------------------------------------------------------------ Met muzeyi
    [Fact]
    public void Met_PublicDomainOnly_OriginalWithFallback()
    {
        JsonObject Row(object pd, string big = "https://images.metmuseum.org/CRDImages/aa/original/1.jpg") => new()
        {
            ["isPublicDomain"] = JsonValue.Create(pd), ["primaryImage"] = big, ["primaryImageSmall"] = "https://images.metmuseum.org/CRDImages/aa/web-large/1.jpg",
            ["title"] = "Viking sword", ["objectName"] = "Sword", ["objectDate"] = "9th century", ["objectURL"] = "https://www.metmuseum.org/art/collection/search/1",
        };
        var ok = MetMuseumLive.ToHit(Row(true), Req("viking sword", "hero"))!;
        Assert.Equal(("photo", "CC0", "Viking sword (9th century)"), (ok.Kind, ok.License, ok.Title));
        Assert.Contains("/original/", ok.Url);
        Assert.Contains(ok.Fallbacks!, f => f.Contains("/web-large/"));
        Assert.NotNull(MetMuseumLive.ToHit(Row("True"), Req("viking sword", "hero")));     // qator matn ko'rinishida ham
        Assert.Null(MetMuseumLive.ToHit(Row(false), Req("viking sword", "hero")));        // mualliflik huquqi bor
        Assert.Null(MetMuseumLive.ToHit(Row(true), Req("medieval clock", "hero")));       // sahnaga mos emas
        var noBig = MetMuseumLive.ToHit(Row(true, ""), Req("viking sword", "hero"))!;
        Assert.Contains("/web-large/", noBig.Url);
    }

    // ------------------------------------------------------------------ PD12M
    [Fact]
    public void Pd12m_SizeRelevanceAndPeopleFilters()
    {
        JsonObject Row(string caption, int w = 2400, int h = 1600) => new()
        {
            ["url"] = "https://pd12m.s3.us-west-2.amazonaws.com/images/a.jpeg", ["caption"] = caption, ["width"] = w, ["height"] = h,
            ["license"] = "https://creativecommons.org/publicdomain/zero/1.0/", ["source"] = "National Museum",
        };
        var hit = Pd12mLive.ToHit(Row("The image shows an old wooden viking ship on the shore"), Req("viking ship", "hero"))!;
        Assert.Equal(("CC0", "an old wooden viking ship on the shore", false), (hit.License, hit.Title, hit.NeedsCredit));
        Assert.Null(Pd12mLive.ToHit(Row("The image shows an old wooden viking ship", 800, 600), Req("viking ship", "hero")));        // kichik
        Assert.Null(Pd12mLive.ToHit(Row("The image shows a family on a viking ship replica"), Req("viking ship", "hero")));        // odamlar
        Assert.NotNull(Pd12mLive.ToHit(Row("The image shows viking soldiers men on a ship"), Req("viking soldiers ship", "hero"))); // sahna odamlar haqida
    }

    // ------------------------------------------------------------------ Unsplash
    private static JsonObject UnsplashJson(int w = 4000, int h = 2667) => new()
    {
        ["results"] = new JsonArray(new JsonObject
        {
            ["width"] = w, ["height"] = h, ["alt_description"] = "a laptop on a wooden desk",
            ["urls"] = new JsonObject { ["raw"] = "https://images.unsplash.com/photo-123?ixid=abc" },
            ["user"] = new JsonObject { ["name"] = "Ann Lee", ["links"] = new JsonObject { ["html"] = "https://unsplash.com/@ann" } },
            ["links"] = new JsonObject { ["html"] = "https://unsplash.com/photos/123", ["download_location"] = "https://api.unsplash.com/photos/123/download?ixid=abc" },
        }),
    };

    [Fact]
    public void Unsplash_ParseBuildsCreditAndLargeUrl()
    {
        var h = UnsplashLive.Parse(UnsplashJson(), Req("laptop desk", "hero"), new HttpClient(), "k").Single();
        Assert.Equal("https://images.unsplash.com/photo-123?ixid=abc&w=2400&q=85&fm=jpg&fit=max", h.Url);
        Assert.True(h.NeedsCredit);
        Assert.StartsWith("Photo by Ann Lee (https://unsplash.com/@ann?utm_source=ytauto&utm_medium=referral) on Unsplash", h.Credit);
        Assert.NotNull(h.OnUsed);
        Assert.Empty(UnsplashLive.Parse(UnsplashJson(1200, 800), Req("laptop desk", "hero")));    // kichik
        Assert.Empty(UnsplashLive.Parse(UnsplashJson(), Req("volcano eruption", "hero")));   // mos emas
    }

    private sealed class UnsplashWeb(HttpStatusCode search = HttpStatusCode.OK) : HttpMessageHandler
    {
        public readonly List<(string Url, string? Auth)> Calls = new();
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            Calls.Add((r.RequestUri!.ToString(), r.Headers.Authorization?.ToString()));
            var u = r.RequestUri!;
            if (u.Host == "api.unsplash.com" && u.AbsolutePath == "/search/photos")
                return Task.FromResult(search != HttpStatusCode.OK ? new HttpResponseMessage(search)
                    : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(UnsplashJson().ToJsonString(), Encoding.UTF8, "application/json") });
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(new byte[4096]), RequestMessage = r });
        }
    }

    [Fact]
    public async Task Unsplash_NoKeyNoRequest_ForbiddenDisablesForAnHour()
    {
        var web = new UnsplashWeb(HttpStatusCode.Forbidden);
        Assert.Empty(await new UnsplashLive(new HttpClient(web), () => "").SearchAsync(Req("laptop"), 3, "", CancellationToken.None));
        Assert.Empty(web.Calls);
        var p = new UnsplashLive(new HttpClient(web), () => "key123");
        await Assert.ThrowsAsync<InvalidOperationException>(() => p.SearchAsync(Req("laptop"), 3, "", CancellationToken.None));
        Assert.Equal("Client-ID key123", web.Calls.Single().Auth);
        Assert.Empty(await p.SearchAsync(Req("laptop"), 3, "", CancellationToken.None)); // o'chiq: so'rov yuborilmaydi
        Assert.Single(web.Calls);
    }

    [Fact]
    public async Task Live_UnsplashDownloadIsReported_CutoutsFillCollage()
    {
        using var t = new TempDir();
        var web = new UnsplashWeb();
        var http = new HttpClient(web);
        var cutouts = new FakeProvider("s3od", r => Enumerable.Range(1, 9).Select(i => new LiveHit("s3od", AssetKinds.Cutout, "laptop",
            $"https://datasets-server.huggingface.co/assets/nobg/s3od-rgba/--/x/default/train/{i}/rgba/image.png", "", 1024, 1024, true, "MIT (S3OD)", "", "", false)).ToList());
        var src = new LiveAssetSource(http, new ILiveProvider[] { new UnsplashLive(http, () => "key123") }, Array.Empty<ILiveProvider>(), Array.Empty<ILiveProvider>(), new[] { cutouts });
        var r = await src.FetchAsync(new[] { new StockRequest("s01", "laptop desk", "", 0, "collage", 3) }, t.Path, new StockOptions(5, 3, "landscape"), new NullLog(), CancellationToken.None);
        var c = r.Scenes[0].Candidates;
        Assert.Equal(7, c.Count(x => x.Kind == AssetKinds.Cutout && x.HasAlpha));
        var photo = c.Single(x => x.Provider == "live:unsplash");
        Assert.Contains("Unsplash", photo.Credit);
        Assert.Contains(web.Calls, x => x.Url.StartsWith("https://api.unsplash.com/photos/123/download") && x.Auth == "Client-ID key123");
        Assert.Contains(web.Calls, x => x.Url.Contains("orientation=landscape"));
    }

    // ------------------------------------------------------------------ tarixiy sahnalar
    [Fact]
    public void History_ScenesPreferArchiveSources()
    {
        Assert.True(LiveAssetSource.IsHistory(Req("viking longship", "hero")));
        Assert.True(LiveAssetSource.IsHistory(Req("street in 1920s", "hero")));
        Assert.False(LiveAssetSource.IsHistory(Req("modern laptop", "hero")));
        var names = new[] { "unsplash", "wikimedia", "pd12m", "met", "nasa" };
        var src = new LiveAssetSource(new HttpClient(), names.Select(n => (ILiveProvider)new FakeProvider(n, _ => Array.Empty<LiveHit>())).ToList(),
            Array.Empty<ILiveProvider>(), Array.Empty<ILiveProvider>());
        Assert.Equal(new[] { "pd12m", "met", "wikimedia" }, src.PhotoOrder(Req("viking raid", "hero")).Take(3).Select(p => p.Name));
        Assert.Equal("nasa", src.PhotoOrder(Req("rocket launch to mars", "hero"))[0].Name);
        Assert.Equal(names, src.PhotoOrder(Req("modern laptop", "hero")).Select(p => p.Name));
    }

    [Fact]
    public void HfUrls_AreEscaped()
    {
        var u = HfDatasets.SearchUrl("nobg/s3od-rgba", "default", "train", "treasure chest & gold", 40);
        Assert.Equal("https://datasets-server.huggingface.co/search?dataset=nobg%2Fs3od-rgba&config=default&split=train&query=treasure%20chest%20%26%20gold&offset=0&length=40", u);
        Assert.Contains("length=100", HfDatasets.RowsUrl("linoyts/3d-emoji-1024", "default", "train", 0, 500));
    }
}
