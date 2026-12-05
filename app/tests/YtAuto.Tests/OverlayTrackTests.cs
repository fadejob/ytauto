using System.Text.RegularExpressions;
using YtAuto.Core.Text;
using Xunit;

namespace YtAuto.Tests;

/// <summary>Video bezagi: bot JSON'i, kadrdagi quti, rasm o'lchami va film.html yo'laklari tartibi.</summary>
public class OverlayTrackTests
{
    private const string Json = "{\"id\":\"0123456789abcdef\",\"name\":\"New Year\",\"url\":\"https://x.supabase.co/a.webp\",\"position\":\"top-right\",\"size\":38,\"prompt\":\"Festive.\\nGold accents.\"}";

    [Fact]
    public void Parse_reads_bot_json_and_rejects_bad_values()
    {
        var o = OverlayTrack.Parse(Json)!;
        Assert.Equal("top-right", o.Position);
        Assert.Equal(38, o.Size);
        Assert.Null(OverlayTrack.Parse(null));
        Assert.Null(OverlayTrack.Parse("{\"id\":\"../x\",\"url\":\"https://a\"}"));
        Assert.Null(OverlayTrack.Parse("not json"));
        Assert.Equal(60, OverlayTrack.Parse(Json.Replace("\"size\":38", "\"size\":99"))!.Size);
        Assert.Equal("top-right", OverlayTrack.Parse(Json.Replace("top-right", "middle"))!.Position);
    }

    [Fact]
    public void Box_uses_shorter_side_and_corner()
    {
        var o = OverlayTrack.Parse(Json)!;
        var land = OverlayTrack.Box(o, 1920, 1080, (1000, 500));
        Assert.Equal(new OverlayBox(1920 - 410, 0, 410, 205), land);
        var portrait = OverlayTrack.Box(o with { Position = "bottom-left" }, 1080, 1920, null);
        Assert.Equal(new OverlayBox(0, 1920 - 410, 410, 410), portrait);
    }

    [Fact]
    public void ImageSize_reads_png_and_webp_headers()
    {
        var png = new byte[32]; new byte[] { 0x89, (byte)'P', (byte)'N', (byte)'G' }.CopyTo(png, 0);
        png[18] = 0x03; png[19] = 0x20; png[22] = 0x01; png[23] = 0x90; // 800 × 400
        Assert.Equal((800, 400), OverlayTrack.ImageSize(png));
        var webp = new byte[32];
        System.Text.Encoding.ASCII.GetBytes("RIFF").CopyTo(webp, 0); System.Text.Encoding.ASCII.GetBytes("WEBPVP8X").CopyTo(webp, 8);
        webp[24] = 0xFF; webp[25] = 0x03; webp[27] = 0xF3; webp[28] = 0x01; // 1024 × 500
        Assert.Equal((1024, 500), OverlayTrack.ImageSize(webp));
        Assert.Null(OverlayTrack.ImageSize(new byte[40]));
    }

    [Fact]
    public void Track_sits_above_content_and_below_captions()
    {
        const string film = "<!doctype html>\n<html><head></head><body>\n<section>\n  <iframe src=\"s1.html#t=0,3\" at=\"0\"></iframe>\n</section>\n</body></html>";
        var withOverlay = OverlayTrack.InsertTrack(OverlayTrack.InsertTrack(film, 5), 6);
        Assert.Single(Regex.Matches(withOverlay, "data-ytauto="));
        var full = Captions.InsertTrack(withOverlay, 6);
        int cap = full.IndexOf("captions.html", StringComparison.Ordinal), ov = full.IndexOf("overlay.html", StringComparison.Ordinal), s1 = full.IndexOf("s1.html", StringComparison.Ordinal);
        Assert.True(cap < ov && ov < s1);
        Assert.DoesNotContain("overlay.html", OverlayTrack.Remove(full));
        Assert.Contains("captions.html", OverlayTrack.Remove(full));
    }

    [Fact]
    public void Brief_tells_editor_to_keep_corner_free_and_quotes_prompt()
    {
        var o = OverlayTrack.Parse(Json)!;
        var brief = OverlayTrack.Brief(o, OverlayTrack.Box(o, 1920, 1080, null), 1920, 1080);
        Assert.Contains("top right", brief);
        Assert.Contains("x 1510-1920 px", brief);
        Assert.Contains("> Gold accents.", brief);
        var page = OverlayTrack.BuildPage(o, "overlay.webp", OverlayTrack.Box(o, 1920, 1080, null), 6);
        Assert.Contains("top:0;right:0;width:410px", page);
        Assert.Contains("window.film=", page);
    }
}
