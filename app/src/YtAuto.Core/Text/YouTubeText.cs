using System.Text;

namespace YtAuto.Core.Text;

/// <summary>
/// YouTube metama'lumoti qoidalari. Tavsif (description) 5000 BAYTdan (UTF-8) oshmasligi va ichida &lt; / &gt; bo'lmasligi kerak:
/// aks holda videos.insert 400 invalidDescription qaytaradi.
/// </summary>
public static class YouTubeText
{
    /// <summary>YouTube tavsif chegarasi: 5000 bayt (belgi emas: ʻ, •, ‹ › va emoji bir necha bayt oladi).</summary>
    public const int DescriptionMaxBytes = 5000;

    /// <summary>Gemini'ga aytiladigan chegara (belgi). Keyin <see cref="CleanDescription"/> baytlar bo'yicha baribir kesadi.</summary>
    public const int DescriptionMaxChars = 5000;

    /// <summary>
    /// Tavsifni YouTube qabul qiladigan holga keltiradi: &lt; va &gt; → ‹ ›, boshqaruv belgilari (\n va \t dan tashqari) olib tashlanadi,
    /// \r\n → \n, so'ng <paramref name="maxBytes"/> baytgacha (belgini o'rtasidan bo'lmasdan) kesiladi.
    /// </summary>
    public static string CleanDescription(string? text, int maxBytes = DescriptionMaxBytes)
    {
        if (string.IsNullOrEmpty(text) || maxBytes <= 0) return "";
        var sb = new StringBuilder(text.Length);
        var bytes = 0;
        foreach (var r in text.Replace("\r\n", "\n").Replace('\r', '\n').EnumerateRunes())
        {
            var rune = r.Value switch { '<' => new Rune('‹'), '>' => new Rune('›'), _ => r };
            if (Rune.IsControl(rune) && rune.Value != '\n' && rune.Value != '\t') continue;
            var n = rune.Utf8SequenceLength;
            if (bytes + n > maxBytes) break;
            bytes += n;
            sb.Append(rune.ToString());
        }
        return sb.ToString().Trim();
    }

    /// <summary>Matnning UTF-8 dagi bayt uzunligi.</summary>
    public static int Utf8Bytes(string? text) => string.IsNullOrEmpty(text) ? 0 : Encoding.UTF8.GetByteCount(text);
}
