using YtAuto.Core.Pipeline;

namespace YtAuto.Tests;

public sealed class HeadlineFontTests
{
    [Fact]
    public void Kit_HasEveryFontAndLicence()
    {
        foreach (var f in HeadlineFonts.All)
        {
            Assert.Contains("fonts/" + f.File, EditorKit.Files);
            Assert.Contains("fonts/" + f.License, EditorKit.Files);
        }
        Assert.Equal("rubik-glitch", HeadlineFonts.Find(" Rubik-Glitch ")?.Id);
        Assert.Null(HeadlineFonts.Find(""));
        Assert.Null(HeadlineFonts.Find("comic-sans"));
    }

    [Fact]
    public void WriteTo_WithoutFont_SkipsFonts()
    {
        using var t = new TempDir();
        EditorKit.WriteTo(t.Path);
        Assert.False(Directory.Exists(Path.Combine(t.Path, "kit", "fonts")));
        Assert.False(File.Exists(Path.Combine(t.Path, "kit", HeadlineFonts.CssFile)));
        Directory.CreateDirectory(Path.Combine(t.Path, "s"));
        File.WriteAllText(Path.Combine(t.Path, "s", "a.html"), "<head><link rel=\"stylesheet\" href=\"../kit/kit.css\"></head>");
        Assert.Equal(0, HeadlineFonts.LinkPages(t.Path));
    }

    [Fact]
    public void WriteTo_WithFont_WritesOnlyThatFontAndLinksPages()
    {
        using var t = new TempDir();
        var font = HeadlineFonts.Find("shantell-sans")!;
        EditorKit.WriteTo(t.Path, font);
        var fonts = Directory.GetFiles(Path.Combine(t.Path, "kit", "fonts")).Select(Path.GetFileName).OrderBy(x => x).ToArray();
        Assert.Equal(new[] { "OFL-ShantellSans.txt", "ShantellSans.ttf" }, fonts);
        var css = File.ReadAllText(Path.Combine(t.Path, "kit", HeadlineFonts.CssFile));
        Assert.Contains("url(\"fonts/ShantellSans.ttf\")", css);
        Assert.Contains("--k-font: \"Shantell Sans\"", css);
        Assert.Contains("!important", css);

        File.WriteAllText(Path.Combine(t.Path, "s1.html"), "<html><head><link rel=\"stylesheet\" href=\"kit/kit.css\"><link rel=\"stylesheet\" href=\"style.css\"></head><body></body></html>");
        Directory.CreateDirectory(Path.Combine(t.Path, "pages"));
        File.WriteAllText(Path.Combine(t.Path, "pages", "s2.html"), "<HEAD><link rel=\"stylesheet\" href=\"../kit/kit.css\"></HEAD>");
        File.WriteAllText(Path.Combine(t.Path, "plain.html"), "<head></head>"); // kit ishlatmaydi (masalan, shablon sahifasi)
        Assert.Equal(2, HeadlineFonts.LinkPages(t.Path));
        Assert.Equal(0, HeadlineFonts.LinkPages(t.Path)); // takroran qo'shilmaydi

        var s1 = File.ReadAllText(Path.Combine(t.Path, "s1.html"));
        Assert.True(s1.IndexOf("kit/font.css", StringComparison.Ordinal) > s1.IndexOf("style.css", StringComparison.Ordinal));
        Assert.Contains("href=\"../kit/font.css\"", File.ReadAllText(Path.Combine(t.Path, "pages", "s2.html")));
        Assert.DoesNotContain("font.css", File.ReadAllText(Path.Combine(t.Path, "plain.html")));

        EditorKit.WriteTo(t.Path); // shrift olib tashlansa eski font.css qolmaydi
        Assert.False(File.Exists(Path.Combine(t.Path, "kit", HeadlineFonts.CssFile)));
    }
}
