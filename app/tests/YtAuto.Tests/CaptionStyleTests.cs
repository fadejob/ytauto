using YtAuto.Core.Domain;
using YtAuto.Core.Pipeline;
using YtAuto.Core.Text;

namespace YtAuto.Tests;

public sealed class CaptionStyleTests
{
    private static readonly CaptionChunk[] Chunks =
    {
        new(0, 1.5, new[] { new CaptionWord("If", 0, 0.3), new CaptionWord("you're", 0.3, 0.6), new CaptionWord("making", 0.6, 1.0), new CaptionWord("thirty", 1.0, 1.5) }),
    };

    private static string Page(SubtitleSettings s) => Captions.BuildPage(Chunks, s, 1080, 1920, 2, VideoFormat.Shorts9x16);

    [Theory]
    [InlineData("stack", ".row2 .w")]
    [InlineData("editorial", ".w.key")]
    [InlineData("minimal", "text-shadow:0 4px 26px")]
    [InlineData("marker", "var(--m,0%)")]
    [InlineData("neon", ".w:not(.on)")]
    public void ModernStyles_HaveOwnCssAndDefaultToMontserrat(string style, string css)
    {
        var s = new SubtitleSettings { Style = style };
        var html = Page(s);
        Assert.Contains(css, html);
        Assert.Contains($"const STYLE=\"{style}\"", html);
        Assert.Contains("url(\"caption-fonts/Montserrat.ttf\")", html);
        Assert.Equal("montserrat", Captions.FontsFor(s)[0].Id);
    }

    [Fact]
    public void Editorial_AddsPlayfairItalic_AndKeepsCase()
    {
        var s = new SubtitleSettings { Style = "editorial", Font = "anton", Uppercase = true };
        var html = Page(s);
        Assert.Equal(new[] { "anton", "playfair" }, Captions.FontsFor(s).Select(f => f.Id));
        Assert.Contains("url(\"caption-fonts/PlayfairDisplayItalic.ttf\") format(\"truetype\"); font-weight: 400 900; font-style: italic", html);
        Assert.Contains("\"t\":\"making\"", html); // editorial - registr o'zgarmaydi
    }

    [Fact]
    public void Minimal_IsLowercase_BoldIsUpper()
    {
        Assert.Contains("\"t\":\"you\\u0027re\"", Page(new SubtitleSettings { Style = "minimal", Uppercase = true }));
        Assert.Contains("\"t\":\"MAKING\"", Page(new SubtitleSettings { Style = "bold", Uppercase = true }));
    }

    [Fact]
    public void OldStyles_KeepSystemFontUnlessChosen()
    {
        Assert.Empty(Captions.FontsFor(new SubtitleSettings { Style = "bold" }));
        Assert.DoesNotContain("@font-face", Page(new SubtitleSettings { Style = "bold" }));
        Assert.Contains("\"Impact\", \"Segoe UI\"", Page(new SubtitleSettings { Style = "bold", Font = "Impact" })); // eski: tizim shrifti nomi
        var chosen = new SubtitleSettings { Style = "box", Font = "bangers" };
        Assert.Contains("font-family:\"Bangers\"", Page(chosen));
    }

    [Fact]
    public void WriteFiles_CopiesFontAndLicence()
    {
        using var t = new TempDir();
        HeadlineFonts.WriteFiles(HeadlineFonts.Find("lilita-one")!, Path.Combine(t.Path, Captions.FontDir));
        Assert.True(File.Exists(Path.Combine(t.Path, Captions.FontDir, "LilitaOne.ttf")));
        Assert.True(File.Exists(Path.Combine(t.Path, Captions.FontDir, "OFL-LilitaOne.txt")));
    }
}
