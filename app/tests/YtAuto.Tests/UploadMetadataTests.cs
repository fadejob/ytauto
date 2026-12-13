using YtAuto.Core.Domain;
using YtAuto.Core.Pipeline;
using YtAuto.Core.Script;
using YtAuto.Infrastructure.Data;
using Xunit;

namespace YtAuto.Tests;

/// <summary>
/// Kanalda standart tavsif/taglar bo'lsa - faqat ular (Gemini yozmaydi); bo'lmasa Gemini ssenariy (yoki foydalanuvchi matni) bilan
/// tavsif va aynan 5 ta tag yozadi. AI belgisi standart o'chiq.
/// </summary>
public class UploadMetadataTests
{
    [Fact]
    public void ScriptTags_AreCleanedAndCappedAtFive()
    {
        var s = new VideoScript { SubtitleText = "x", YouTubeTitle = "t", Tags = new() { "#AI tools", "ai TOOLS", " ", "video  editing", "<b>", "youtube", "automation", "seo", "extra" } };
        ScriptValidator.Canonicalize(s);
        Assert.Equal(new[] { "AI tools", "video editing", "b", "youtube", "automation" }, s.Tags);
    }

    [Fact]
    public void Tags_ChannelDefaultsOnly_WhenSet()
    {
        Assert.Equal(new[] { "channel", "shorts" }, JobRunner.ComposeTags(new[] { "a", "b", "c", "d", "e" }, "channel, Channel , shorts"));
    }

    [Fact]
    public void Tags_PerVideoTags_WinOverChannelDefaultsAndGemini()
    {
        Assert.Equal(new[] { "black holes", "Space", "astrophysics" },
            JobRunner.ComposeTags(new[] { "a", "b" }, "channel, shorts", "black holes, Space , space, astrophysics"));
        // Bo'sh - avvalgidek kanal standarti.
        Assert.Equal(new[] { "channel", "shorts" }, JobRunner.ComposeTags(new[] { "a" }, "channel, shorts", " , "));
    }

    [Fact]
    public void Tags_GeminiMode_UsesOnlyGeminiTags_IgnoringChannelDefaults()
    {
        // «Gemini yozsin»: kanal standarti olinmaydi, faqat ssenariy bilan Gemini yozganlari.
        Assert.Equal(new[] { "a", "b", "c", "d", "e" }, JobRunner.ComposeTags(new[] { "a", "b", "c", "d", "e", "f" }, "channel, shorts", null, geminiTags: true));
        // O'z teglari baribir ustun.
        Assert.Equal(new[] { "mine" }, JobRunner.ComposeTags(new[] { "a" }, "channel", "mine", geminiTags: true));
        // Ssenariy tanlovdan oldin yozilgan bo'lsa (Gemini teg yozmagan) - zaxira: kanal standarti.
        Assert.Equal(new[] { "channel" }, JobRunner.ComposeTags(Array.Empty<string>(), "channel", null, geminiTags: true));
        Assert.Equal("Taglar: Gemini shu video uchun yozgan (5 ta); tavsif: kanal standarti.",
            JobRunner.DescribeMetadataSources(5, false, "channel", "links", null, geminiTags: true));
        Assert.Equal("Taglar: Gemini yozmagan - kanal standarti (1 ta); tavsif: kanal standarti.",
            JobRunner.DescribeMetadataSources(0, false, "channel", "links", null, geminiTags: true));
    }

    [Fact]
    public void Tags_GeneratedFive_WhenNoDefaults()
    {
        Assert.Equal(new[] { "a", "b", "c", "d", "e" }, JobRunner.ComposeTags(new[] { "a", "b", "c", "d", "e", "f" }, " , "));
        Assert.Empty(JobRunner.ComposeTags(null, ""));
    }

    [Fact]
    public void Tags_StayUnderYouTube500CharLimit()
    {
        var defaults = string.Join(",", Enumerable.Range(0, 60).Select(i => $"long default tag {i:00}"));
        var t = JobRunner.ComposeTags(new[] { "first" }, defaults);
        Assert.DoesNotContain("first", t);
        Assert.True(t.Sum(x => x.Length + (x.Contains(' ') ? 2 : 0)) + t.Count - 1 <= 500);
    }

    [Fact]
    public void Description_ChannelDefaultOnly_WhenSet_CreditsAlwaysKept()
    {
        Assert.Equal("Channel links", JobRunner.ComposeDescription("From Gemini", "", "Channel links"));
        Assert.Equal("Image credits: x\n\nChannel links", JobRunner.ComposeDescription("From Gemini", "Image credits: x", "Channel links"));
        Assert.Equal("From Gemini\n\nImage credits: x", JobRunner.ComposeDescription("From Gemini", "Image credits: x", ""));
        Assert.Equal("Taglar: kanal standarti (2 ta); tavsif: kanal standarti.", JobRunner.DescribeMetadataSources(0, false, "a,b", "links"));
        Assert.Equal("Taglar: Gemini yozgan (5 ta); tavsif: Gemini yozgan.", JobRunner.DescribeMetadataSources(5, true, "", ""));
    }

    [Fact]
    public void Description_AngleBracketsInCreditsAndDefault_AreReplaced()
    {
        var d = JobRunner.ComposeDescription("Gemini <b>", "Image credits:\n- photo by <Ann>", "Links -> here");
        Assert.DoesNotContain("<", d);
        Assert.DoesNotContain(">", d);
        Assert.Contains("‹Ann›", d);
        var g = JobRunner.ComposeDescription("a < b > c", "Music: <x>", "");
        Assert.Equal("a ‹ b › c\n\nMusic: ‹x›", g);
    }

    [Fact]
    public void Description_LimitIsUtf8Bytes_NotChars()
    {
        // 3000 ta "ʻ" = 3000 belgi, lekin 6000 bayt: YouTube buni rad etardi.
        var d = JobRunner.ComposeDescription(new string('ʻ', 3000), "Image credits: x", "");
        Assert.True(System.Text.Encoding.UTF8.GetByteCount(d) <= 5000);
        Assert.EndsWith("Image credits: x", d);

        var emoji = YtAuto.Core.Text.YouTubeText.CleanDescription(string.Concat(Enumerable.Repeat("😀", 2000)));
        Assert.True(System.Text.Encoding.UTF8.GetByteCount(emoji) <= 5000);
        Assert.False(char.IsHighSurrogate(emoji[^1])); // emoji o'rtasidan kesilmaydi
    }

    [Fact]
    public void Description_FromGemini_IsCleanedInCanonicalize()
    {
        var s = new YtAuto.Core.Script.VideoScript { SubtitleText = "x", YouTubeTitle = "t", YouTubeDescription = "x > y\r\nz\u0007" + new string('a', 6000) };
        YtAuto.Core.Script.ScriptValidator.Canonicalize(s);
        Assert.StartsWith("x › y\nz", s.YouTubeDescription);
        Assert.DoesNotContain('\u0007', s.YouTubeDescription);
        Assert.True(System.Text.Encoding.UTF8.GetByteCount(s.YouTubeDescription) <= 5000);
    }

    // ---------------------------------------------------------------- Gemini so'rovi

    [Fact]
    public void Schema_And_Prompt_FollowChannelDefaults()
    {
        var none = YtAuto.Infrastructure.Gemini.GeminiScriptGenerator.ScriptSchema(writeDescription: false, writeTags: false);
        Assert.Null(none["properties"]!["youtube_description"]);
        Assert.Null(none["properties"]!["tags"]);
        Assert.Equal(new[] { "subtitle_text", "youtube_title" }, none["required"]!.AsArray().Select(n => n!.GetValue<string>()));

        var only = YtAuto.Infrastructure.Gemini.GeminiScriptGenerator.ScriptSchema(writeDescription: false, writeTags: true);
        Assert.Null(only["properties"]!["youtube_description"]);
        Assert.NotNull(only["properties"]!["tags"]);

        var p = YtAuto.Infrastructure.Gemini.GeminiScriptGenerator.MetadataInstruction(false, true);
        Assert.Contains("do NOT write youtube_description", p);
        Assert.Contains("write exactly 5 tags", p);

        var withDesc = YtAuto.Infrastructure.Gemini.GeminiScriptGenerator.MetadataInstruction(true, false);
        Assert.Contains("at most 5000 characters", withDesc);
        Assert.Contains("never use the < or > characters", withDesc);
    }

    // ---------------------------------------------------------------- butun oqim

    [Fact]
    public async Task NoChannelDefaults_GeminiWritesDescriptionAndFiveTags()
    {
        using var h = new Harness();
        h.AddJob();
        await h.Run();
        Assert.True(h.Script.Last!.WriteDescription);
        Assert.True(h.Script.Last.WriteTags);
        Assert.StartsWith("Short explainer.", h.Uploader.Last!.Description);
        Assert.Equal(new[] { "boiling water", "steam", "physics", "science explained", "kitchen science" }, h.Uploader.Last.Tags);
    }

    [Fact]
    public async Task ChannelDefaults_GeminiIsToldNotToWrite_AndOnlyDefaultsAreUploaded()
    {
        using var h = new Harness();
        h.Settings.S.YouTube.DefaultDescription = "Subscribe for more.";
        h.Settings.S.YouTube.DefaultTags = "science, explainers";
        h.AddJob();
        await h.Run();
        Assert.False(h.Script.Last!.WriteDescription);
        Assert.False(h.Script.Last.WriteTags);
        Assert.Equal("Subscribe for more.", h.Uploader.Last!.Description);
        Assert.DoesNotContain("Short explainer.", h.Uploader.Last.Description); // model yozib yuborsa ham olinmaydi
        Assert.Equal(new[] { "science", "explainers" }, h.Uploader.Last.Tags);
    }

    [Fact]
    public async Task OwnText_NoDefaults_GeminiWritesOnlyMetadata_TextUntouched()
    {
        using var h = new Harness();
        var j = new VideoJob
        {
            Topic = "Boiling water", Language = "en", VoiceProfileName = "v", Format = VideoFormat.Landscape16x9,
            PublishAtUtc = h.Clock.UtcNow.AddDays(3), Status = JobStatus.Queued, CreatedAtUtc = h.Clock.UtcNow.AddMinutes(-10),
            ManualScript = TestScript.Narration, ManualTitle = "My own title",
        };
        h.Store.Insert(j);
        await h.Run();
        Assert.Equal(0, h.Script.Calls);                              // matn Gemini'ga yozdirilmadi
        Assert.Equal(1, h.Script.DescribeCalls);
        Assert.Equal(TestScript.Narration, h.Script.LastMeta!.Text);
        Assert.Equal("My own title", h.Store.Get(j.Id)!.Title);
        Assert.StartsWith("Own text summary.", h.Uploader.Last!.Description);
        Assert.Equal(5, h.Uploader.Last.Tags.Count);
    }

    [Fact]
    public async Task OwnText_WithDefaults_NoGeminiCallAtAll()
    {
        using var h = new Harness();
        h.Settings.S.YouTube.DefaultDescription = "Subscribe for more.";
        h.Settings.S.YouTube.DefaultTags = "science";
        h.Store.Insert(new VideoJob
        {
            Topic = "Boiling water", Language = "en", VoiceProfileName = "v", Format = VideoFormat.Landscape16x9,
            PublishAtUtc = h.Clock.UtcNow.AddDays(3), Status = JobStatus.Queued, CreatedAtUtc = h.Clock.UtcNow.AddMinutes(-10),
            ManualScript = TestScript.Narration, ManualTitle = "My own title",
        });
        await h.Run();
        Assert.Equal(0, h.Script.Calls);
        Assert.Equal(0, h.Script.DescribeCalls);
        Assert.Equal("Subscribe for more.", h.Uploader.Last!.Description);
        Assert.Equal(new[] { "science" }, h.Uploader.Last.Tags);
    }

    [Fact]
    public void SavedPrompt_GetsDescriptionAndFiveTagLines_KeepingOwnerEdits()
    {
        var old = DefaultPrompts.Script;
        foreach (var (o, n) in DefaultPrompts.ScriptLineUpdates) old = old.Replace(n, o);
        Assert.Contains("up to 15 short search tags", old);
        var edited = old.Replace("Plain words a 14-year-old understands", "Plain words an adult understands");

        var migrated = SqliteSettingsStore.MigratePrompt(edited, true);
        Assert.Contains("exactly 5 short search tags", migrated);
        Assert.DoesNotContain("tags (optional)", migrated);
        Assert.DoesNotContain("youtube_description (optional)", migrated);
        Assert.Contains("Plain words an adult understands", migrated);         // egasining o'zgartirishi qoldi
        Assert.Equal(DefaultPrompts.Script, SqliteSettingsStore.MigratePrompt(old, true));
    }

    [Fact]
    public void AiSyntheticLabel_IsOffByDefault() => Assert.False(new AppSettings().YouTube.ContainsSyntheticMedia);
}
