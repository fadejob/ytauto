using System.Text;
using System.Text.RegularExpressions;

namespace YtAuto.Core.Pipeline;

/// <summary>Ekrandagi matn (sarlavha, kinetik matn, raqam, yorliq) uchun tanlanadigan shrift. Fayl - kit/fonts/ ichida.</summary>
public sealed record HeadlineFont(string Id, string Family, string File, string Weights, string License, bool Italic = false)
{
    /// <summary>@font-face: shu sahifadan <paramref name="dir"/> papkasidagi faylga.</summary>
    public string FontFace(string dir) =>
        $"@font-face {{ font-family: \"{Family}\"; src: url(\"{dir}/{File}\") format(\"truetype\"); font-weight: {Weights}; font-style: {(Italic ? "italic" : "normal")}; font-display: block; }}";
}

/// <summary>
/// Sahnalardagi matn shrifti (bot: Sozlamalar → Video va sifat → Ekrandagi matn shrifti; subtitrga ta'sir qilmaydi).
/// Tanlangan bo'lsa film/kit/ ga shrift fayli va kit/font.css yoziladi, montajdan keyin har sahifaga ulanadi -
/// shablon yoki Claude boshqa shrift qo'ysa ham ekrandagi barcha matn shu shriftda chiqadi.
/// </summary>
public static partial class HeadlineFonts
{
    public const string CssFile = "font.css";

    /// <summary>Google Fonts (SIL OFL). Weights - variable fontning og'irlik oralig'i (soxta qalinlashtirish bo'lmasligi uchun).</summary>
    public static readonly IReadOnlyList<HeadlineFont> All = new HeadlineFont[]
    {
        new("fraunces", "Fraunces", "Fraunces.ttf", "100 900", "OFL-Fraunces.txt"),
        new("recursive", "Recursive", "Recursive.ttf", "300 1000", "OFL-Recursive.txt"),
        // Bitta og'irlik: oraliq 100-900 deb e'lon qilinadi, aks holda brauzer 900 uchun soxta qalinlashtiradi.
        new("rubik-glitch", "Rubik Glitch", "RubikGlitch.ttf", "100 900", "OFL-RubikGlitch.txt"),
        new("shantell-sans", "Shantell Sans", "ShantellSans.ttf", "300 800", "OFL-ShantellSans.txt"),
        // Subtitr uchun mashhur shriftlar (Reels/Shorts/TikTok uslublari); sarlavhada ham tanlasa bo'ladi.
        new("montserrat", "Montserrat", "Montserrat.ttf", "100 900", "OFL-Montserrat.txt"),
        new("anton", "Anton", "Anton.ttf", "100 900", "OFL-Anton.txt"),
        new("poppins", "Poppins", "PoppinsExtraBold.ttf", "100 900", "OFL-Poppins.txt"),
        new("bangers", "Bangers", "Bangers.ttf", "100 900", "OFL-Bangers.txt"),
        new("lilita-one", "Lilita One", "LilitaOne.ttf", "100 900", "OFL-LilitaOne.txt"),
        new("playfair", "Playfair Display", "PlayfairDisplayItalic.ttf", "400 900", "OFL-PlayfairDisplay.txt", Italic: true),
    };

    /// <summary>«editorial» subtitr uslubidagi kichik kursiv so'zlar shrifti.</summary>
    public static HeadlineFont Editorial => Find("playfair")!;

    /// <summary>Shrift fayli va litsenziyasini exe ichidan <paramref name="dir"/> ga yozadi.</summary>
    public static void WriteFiles(HeadlineFont f, string dir)
    {
        Directory.CreateDirectory(dir);
        foreach (var name in new[] { f.File, f.License })
        {
            using var src = EditorKit.Open("fonts/" + name);
            using var dst = System.IO.File.Create(Path.Combine(dir, name));
            src.CopyTo(dst);
        }
    }

    /// <summary>Id bo'yicha ("" yoki noma'lum - null: shablon/standart shrift).</summary>
    public static HeadlineFont? Find(string? id) =>
        string.IsNullOrWhiteSpace(id) ? null : All.FirstOrDefault(f => string.Equals(f.Id, id.Trim(), StringComparison.OrdinalIgnoreCase));

    /// <summary>kit/font.css: @font-face va ekrandagi barcha matnga shu shrift (!important - shablon/sahifa uslubidan ustun).</summary>
    public static string Css(HeadlineFont f) =>
        "/* YtAuto: channel's on-screen text font (bot setting). Added to every page automatically - do not edit. */\n" +
        f.FontFace("fonts") + "\n" +
        $":root {{ --k-font: \"{f.Family}\", \"Segoe UI\", Arial, sans-serif; }}\n" +
        "html body, html body * { font-family: var(--k-font) !important; }\n";

    /// <summary>
    /// film/ ichidagi kit ishlatadigan har sahifaga (kit/kit.css ulangan) kit/font.css'ni &lt;/head&gt; oldidan qo'shadi (takroran emas).
    /// Qo'shilgan sahifalar soni.
    /// </summary>
    public static int LinkPages(string filmDir)
    {
        var css = Path.Combine(filmDir, EditorKit.Dir, CssFile);
        if (!System.IO.File.Exists(css)) return 0;
        var kitDir = Path.Combine(filmDir, EditorKit.Dir) + Path.DirectorySeparatorChar;
        var n = 0;
        foreach (var page in Directory.EnumerateFiles(filmDir, "*.html", SearchOption.AllDirectories))
        {
            if (page.StartsWith(kitDir, StringComparison.OrdinalIgnoreCase)) continue;
            var html = System.IO.File.ReadAllText(page);
            if (!html.Contains("kit/kit.css", StringComparison.Ordinal) || html.Contains("kit/" + CssFile, StringComparison.Ordinal)) continue;
            var href = Path.GetRelativePath(Path.GetDirectoryName(page)!, css).Replace('\\', '/');
            var link = $"<link rel=\"stylesheet\" href=\"{href}\">";
            var m = HeadEnd().Match(html);
            html = m.Success ? html.Insert(m.Index, link + "\n") : link + "\n" + html;
            System.IO.File.WriteAllText(page, html, new UTF8Encoding(false));
            n++;
        }
        return n;
    }

    [GeneratedRegex("</head>", RegexOptions.IgnoreCase)]
    private static partial Regex HeadEnd();
}
