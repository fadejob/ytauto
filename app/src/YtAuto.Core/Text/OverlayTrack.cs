using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace YtAuto.Core.Text;

/// <summary>Kadrdagi bezak qutisi (piksel): chap-yuqori burchak, kenglik, balandlik.</summary>
public readonly record struct OverlayBox(int X, int Y, int W, int H)
{
    public override string ToString() => $"x {X}-{X + W} px, y {Y}-{Y + H} px";
}

/// <summary>
/// Video bezagi (overlay): botda foydalanuvchi yuklagan shaffof PNG/WebP butun video davomida tanlangan burchakda turadi.
/// Worker uni Claude'ga chizdirmaydi - render oldidan film.html'ga o'z yo'lagini (overlay.html) qo'yadi: subtitr yo'lagi ostida,
/// barcha kontent ustida. Kattalik - kadrning qisqa tomoniga nisbatan foiz (16:9 va Shorts'da bir xil ko'rinadi).
/// </summary>
public static class OverlayTrack
{
    public const string PageFile = "overlay.html";
    public const string AssetDir = "ytauto-overlay";
    public const string TrackMarker = "ytauto-overlay";
    public static readonly string[] Positions = { "top-left", "top-right", "bottom-left", "bottom-right" };

    /// <summary>jobs.overlay_json → bezak (bot yozadi). Noto'g'ri yoki bo'sh - null (video bezaksiz).</summary>
    public static JobOverlay? Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var d = JsonDocument.Parse(json);
            var r = d.RootElement;
            string S(string k) => r.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
            var id = S("id"); var url = S("url");
            if (!Regex.IsMatch(id, "^[a-f0-9]{8,40}$") || url.Length == 0) return null;
            var pos = Positions.Contains(S("position")) ? S("position") : "top-right";
            var size = r.TryGetProperty("size", out var sz) && sz.ValueKind == JsonValueKind.Number ? sz.GetDouble() : 38;
            return new JobOverlay(id, S("name"), url, pos, Math.Clamp(size, 10, 60), S("prompt").Trim());
        }
        catch (JsonException) { return null; }
    }

    /// <summary>Rasm o'lchami (PNG yoki WebP sarlavhasidan). O'qilmasa null.</summary>
    public static (int W, int H)? ImageSize(byte[] b)
    {
        if (b.Length >= 24 && b[0] == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G')
            return (BE(b, 16), BE(b, 20));
        if (b.Length >= 30 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P')
        {
            var kind = System.Text.Encoding.ASCII.GetString(b, 12, 4);
            if (kind == "VP8X") return (1 + (b[24] | b[25] << 8 | b[26] << 16), 1 + (b[27] | b[28] << 8 | b[29] << 16));
            if (kind == "VP8 ") return ((b[26] | b[27] << 8) & 0x3FFF, (b[28] | b[29] << 8) & 0x3FFF);
            if (kind == "VP8L" && b[20] == 0x2F)
                return (1 + (((b[22] & 0x3F) << 8) | b[21]), 1 + (((b[24] & 0x0F) << 10) | (b[23] << 2) | ((b[22] & 0xC0) >> 6)));
        }
        return null;
        static int BE(byte[] x, int i) => x[i] << 24 | x[i + 1] << 16 | x[i + 2] << 8 | x[i + 3];
    }

    /// <summary>Kadrdagi bezak qutisi: kenglik = size% × qisqa tomon, balandlik rasm nisbatidan (noma'lum bo'lsa kvadrat).</summary>
    public static OverlayBox Box(JobOverlay o, int frameW, int frameH, (int W, int H)? image)
    {
        var w = (int)Math.Round(Math.Min(frameW, frameH) * o.Size / 100.0);
        var h = image is { W: > 0, H: > 0 } im ? (int)Math.Round(w * (double)im.H / im.W) : w;
        h = Math.Min(h, frameH);
        var x = o.Position.EndsWith("right") ? frameW - w : 0;
        var y = o.Position.StartsWith("bottom") ? frameH - h : 0;
        return new OverlayBox(x, y, w, h);
    }

    /// <summary>
    /// Bezak sahifasi: rasm butun, tiniq; faqat kadr ichkarisiga qaragan chetida (yuqori burchakda pastki ~10%, pastkida yuqori ~10%)
    /// yumshoq so'nadi - kesilgandek ko'rinmasin.
    /// </summary>
    public static string BuildPage(JobOverlay o, string imageFile, OverlayBox box, double duration)
    {
        var inv = CultureInfo.InvariantCulture;
        var v = o.Position.StartsWith("bottom") ? "bottom" : "top";
        var h = o.Position.EndsWith("right") ? "right" : "left";
        var fade = v == "top" ? "to bottom" : "to top";
        var src = AssetDir + "/" + Uri.EscapeDataString(imageFile);
        return "<!doctype html><html><head><meta charset=\"utf-8\"><style>\n" +
               "html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}\n" +
               $"#ov{{position:absolute;{v}:0;{h}:0;width:{box.W}px;height:auto;display:block;" +
               $"-webkit-mask-image:linear-gradient({fade},#000 88%,transparent);mask-image:linear-gradient({fade},#000 88%,transparent)}}\n" +
               $"</style></head><body><img id=\"ov\" src=\"{src}\" alt=\"\">\n<script>\n" +
               "const img=document.getElementById(\"ov\");\n" +
               $"window.film={{duration:{duration.ToString("0.###", inv)},ready:img.decode?img.decode().catch(()=>{{}}):null,frame(){{}}}};\n" +
               "</script></body></html>\n";
    }

    /// <summary>film.html'ga bezak yo'lagini qo'yadi (oldingisi bo'lsa almashtiriladi). Subtitr yo'lagi undan keyin qo'yilsa - subtitr ustida qoladi.</summary>
    public static string InsertTrack(string filmHtml, double duration)
    {
        var inv = CultureInfo.InvariantCulture;
        var cleaned = Remove(filmHtml);
        var track = $"\n<section data-ytauto=\"{TrackMarker}\">\n  <iframe src=\"{PageFile}#t=0,{duration.ToString("0.###", inv)}\" at=\"0\" id=\"{TrackMarker}\"></iframe>\n</section>";
        var m = Regex.Match(cleaned, @"<body[^>]*>", RegexOptions.IgnoreCase);
        if (!m.Success) throw new InvalidOperationException("film.html da <body> yo'q");
        return cleaned.Insert(m.Index + m.Length, track);
    }

    /// <summary>Bezak yo'lagini olib tashlaydi (bezak o'chirilgan yoki mavzudan olingan bo'lsa).</summary>
    public static string Remove(string filmHtml) =>
        Regex.Replace(filmHtml, @"\s*<section[^>]*data-ytauto=""" + TrackMarker + @"""[^>]*>[\s\S]*?</section>", "");

    /// <summary>Montajchi (Claude) uchun: bezak burchagini bo'sh qoldirish qoidasi va foydalanuvchi prompti.</summary>
    public static string Brief(JobOverlay o, OverlayBox box, int frameW, int frameH)
    {
        var corner = o.Position.Replace('-', ' ');
        var pad = (int)Math.Round(Math.Min(frameW, frameH) * 0.03);
        var sb = new System.Text.StringBuilder();
        sb.AppendLine();
        sb.AppendLine("## Video decoration (overlay) — added by the worker, keep its corner free");
        sb.AppendLine($"- At render the worker places the channel's decoration image \"{o.Name}\" in the **{corner}** corner for the whole video, on its own track above your pages (below the captions). Do not draw, copy, imitate or remove it, and do not add your own corner decorations.");
        sb.AppendLine($"- Its box on the {frameW}×{frameH} frame: {box} (plus a {pad} px margin). Keep that area free in every scene: no text, headlines, labels, numbers, logos, faces, key subjects, cards or UI. Only a full-bleed background, footage or soft texture may pass behind it.");
        sb.AppendLine("- Compose around it: shift headlines and focal subjects toward the opposite side or the centre; camera moves and zooms must not push important content into that box.");
        if (o.Prompt.Length > 0)
        {
            sb.AppendLine("- The channel owner's note for videos with this decoration (follow it, within the template and the rules above):");
            foreach (var line in o.Prompt.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0)) sb.AppendLine($"  > {line}");
        }
        return sb.ToString();
    }
}

/// <summary>Mavzuga tanlangan video bezagi (bot jobs.overlay_json'ga nusxa sifatida yozadi).</summary>
public sealed record JobOverlay(string Id, string Name, string Url, string Position, double Size, string Prompt);
