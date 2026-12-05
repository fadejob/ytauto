using System.Text;
using YtAuto.Core.Files;
using YtAuto.Core.Media;
using YtAuto.Core.Text;

namespace YtAuto.Core.Pipeline;

/// <summary>
/// Video bezagi (overlay): botda tanlangan shaffof rasm Supabase Storage'dan bir marta yuklab olinib kompyuterda saqlanadi
/// (DataRoot/overlays/&lt;id&gt;.&lt;ext&gt;; bezak id'si o'zgarmas - rasm almashsa yangi id). Montajda Claude'ga burchakni bo'sh qoldirish
/// aytiladi, render oldidan worker film.html'ga bezak yo'lagini qo'yadi. Yuklab bo'lmasa - ogohlantirish, video bezaksiz chiqadi.
/// </summary>
public sealed partial class JobRunner
{
    private sealed record PreparedOverlay(JobOverlay Overlay, string LocalFile, OverlayBox Box);

    /// <summary>Bezak montaj va render natijasiga ta'sir qiladi: id, burchak, kattalik va prompt hash'ga kiradi (havola emas - u yangilanib turadi).</summary>
    private static string OverlayHashSuffix(JobContext c) => c.Job.Overlay is { } o
        ? ":ov-" + Hashing.Sha256Text("overlay-v1", o.Id, o.Position, o.Size.ToString(System.Globalization.CultureInfo.InvariantCulture), o.Prompt)
        : "";

    private string OverlayCacheDir => Path.Combine(_x.Paths.DataRoot, "overlays");

    private async Task<PreparedOverlay?> PrepareOverlayAsync(JobContext c, string stage)
    {
        if (c.Job.Overlay is not { } o) return null;
        try
        {
            Directory.CreateDirectory(OverlayCacheDir);
            var ext = Path.GetExtension(new Uri(o.Url).AbsolutePath).ToLowerInvariant() is ".webp" ? ".webp" : ".png";
            var local = Path.Combine(OverlayCacheDir, o.Id + ext);
            if (!File.Exists(local) || new FileInfo(local).Length == 0)
            {
                if (_x.CoverImporter is null) throw new InvalidOperationException("yuklab olish servisi ulanmagan");
                var tmp = local + ".dl";
                await _x.CoverImporter.DownloadAsync(o.Url, tmp, c.Ct).ConfigureAwait(false);
                if (OverlayTrack.ImageSize(ReadHead(tmp)) is null) { File.Delete(tmp); throw new InvalidOperationException("rasm PNG yoki WebP emas"); }
                File.Move(tmp, local, true);
                c.Log.Info($"Bezak «{o.Name}» Supabase'dan yuklab olindi va kompyuterda saqlandi: {local}", stage);
            }
            var (w, h) = c.StageSize;
            return new PreparedOverlay(o, local, OverlayTrack.Box(o, w, h, OverlayTrack.ImageSize(ReadHead(local))));
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            c.Log.Warn($"Video bezagi «{o.Name}» olinmadi ({ErrorText.Describe(e)}) — video bezaksiz tayyorlanadi.", stage);
            return null;
        }
    }

    private static byte[] ReadHead(string file)
    {
        using var f = File.OpenRead(file);
        var b = new byte[64];
        var n = f.Read(b, 0, b.Length);
        return n == b.Length ? b : b[..n];
    }

    /// <summary>Montajchi ko'rsatmasiga: bezak burchagi va foydalanuvchi prompti (bezak bo'lmasa bo'sh).</summary>
    private async Task<string> OverlayBriefAsync(JobContext c)
    {
        var p = await PrepareOverlayAsync(c, "Edit").ConfigureAwait(false);
        if (p is null) return "";
        var (w, h) = c.StageSize;
        c.Log.Info($"Video bezagi «{p.Overlay.Name}»: {p.Overlay.Position}, {p.Box.W}×{p.Box.H} px — montajda shu burchak bo'sh qoldiriladi.", "Edit");
        return OverlayTrack.Brief(p.Overlay, p.Box, w, h);
    }

    /// <summary>
    /// Render oldidan: rasm film/ytauto-overlay/ ga nusxalanadi, overlay.html yoziladi va film.html'ga yo'lak qo'yiladi
    /// (subtitr yo'lagidan oldin chaqiriladi - subtitr bezak ustida qoladi). Bezak yo'q bo'lsa eski yo'lak olib tashlanadi.
    /// </summary>
    private async Task WriteOverlayAsync(JobContext c)
    {
        var p = await PrepareOverlayAsync(c, "Render").ConfigureAwait(false);
        var html = File.ReadAllText(c.FilmHtml);
        if (p is null)
        {
            var cleaned = OverlayTrack.Remove(html);
            if (cleaned != html) File.WriteAllText(c.FilmHtml, cleaned, new UTF8Encoding(false));
            return;
        }
        try
        {
            var dir = Path.Combine(c.FilmDir, OverlayTrack.AssetDir);
            Directory.CreateDirectory(dir);
            var file = "overlay" + Path.GetExtension(p.LocalFile);
            File.Copy(p.LocalFile, Path.Combine(dir, file), true);
            var duration = c.Job.AudioDurationSec ?? Wav.ReadInfo(c.VoiceWav).Duration;
            File.WriteAllText(Path.Combine(c.FilmDir, OverlayTrack.PageFile), OverlayTrack.BuildPage(p.Overlay, file, p.Box, duration), new UTF8Encoding(false));
            File.WriteAllText(c.FilmHtml, OverlayTrack.InsertTrack(html, duration), new UTF8Encoding(false));
            c.StageMetrics["overlay"] = 1;
            c.Log.Info($"Video bezagi «{p.Overlay.Name}» {p.Overlay.Position} burchakka qo'yildi ({p.Box.W}×{p.Box.H} px).", "Render");
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            c.Log.Warn("Video bezagi qo'yilmadi, video bezaksiz chiqadi: " + ErrorText.Describe(e), "Render");
            File.WriteAllText(c.FilmHtml, OverlayTrack.Remove(html), new UTF8Encoding(false));
        }
    }
}
