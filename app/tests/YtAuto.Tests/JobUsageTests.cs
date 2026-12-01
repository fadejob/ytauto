using System.Text.Json.Nodes;
using YtAuto.Core.Domain;
using YtAuto.Core.Pipeline;
using YtAuto.Infrastructure.Claude;
using YtAuto.Infrastructure.Data;
using YtAuto.Infrastructure.Gemini;
using YtAuto.Infrastructure.Stats;

namespace YtAuto.Tests;

/// <summary>Video xarajat manbalari: Claude/Gemini tokenlari joriy videoga yoziladi, bazada saqlanadi, resurs o'lchagich ishlaydi.</summary>
public class JobUsageTests
{
    [Fact]
    public void ClaudeModelUsage_IsRecordedPerModel_OnlyInsideJobScope()
    {
        var j = JsonNode.Parse("""
            { "total_cost_usd": 0.2869,
              "usage": { "input_tokens": 14, "output_tokens": 13277, "cache_read_input_tokens": 245708, "cache_creation_input_tokens": 32390 },
              "modelUsage": { "claude-sonnet-5-5": { "inputTokens": 14, "outputTokens": 13277, "cacheReadInputTokens": 245708, "cacheCreationInputTokens": 32390 } } }
            """);
        ClaudeEditorAgent.RecordUsage(j, null, 0.2869); // video tashqarisida - hech narsa bo'lmaydi
        var u = new JobUsage();
        using (UsageMeter.Begin(u)) ClaudeEditorAgent.RecordUsage(j, "sonnet", 0.2869);
        var t = Assert.Single(u.Claude);
        Assert.Equal("claude-sonnet-5-5", t.Key);
        Assert.Equal(14, t.Value.Input); Assert.Equal(13277, t.Value.Output);
        Assert.Equal(245708, t.Value.CacheRead); Assert.Equal(32390, t.Value.CacheWrite);
        Assert.Equal(0.2869, u.ClaudeReportedUsd, 4);
        Assert.Null(UsageMeter.Current);
    }

    [Fact]
    public void Gemini_CachedTokensSplitOut_AndThinkingCountsAsOutput()
    {
        var u = new JobUsage();
        using (UsageMeter.Begin(u))
        {
            GeminiScriptGenerator.RecordUsage("gemini-3.8-flash", JsonNode.Parse("""{ "promptTokenCount": 1000, "cachedContentTokenCount": 400, "candidatesTokenCount": 300, "thoughtsTokenCount": 200 }"""));
            GeminiScriptGenerator.RecordUsage("gemini-3.8-flash", JsonNode.Parse("""{ "promptTokenCount": 100, "candidatesTokenCount": 50 }"""));
        }
        var g = u.Gemini["gemini-3.8-flash"];
        Assert.Equal(700, g.Input); Assert.Equal(400, g.CacheRead); Assert.Equal(550, g.Output); Assert.Equal(2, g.Calls);
    }

    [Fact]
    public void Usage_RoundTripsThroughSqlite()
    {
        using var t = new TempDir();
        var s = new SqliteJobStore(Path.Combine(t.Path, "db.sqlite"));
        var id = s.Insert(new VideoJob { Topic = "x", Language = "en", PublishAtUtc = DateTimeOffset.UtcNow.AddDays(1), Status = JobStatus.Queued, CreatedAtUtc = DateTimeOffset.UtcNow });
        Assert.Null(s.GetUsage(id));
        var u = new JobUsage { CpuSeconds = 12.5, WallSeconds = 300, Runs = 1 };
        u.AddTokens(false, "gemini-3.8-flash", 10, 20, 0, 0);
        s.SaveUsage(id, u.ToJson());
        var back = JobUsage.FromJson(s.GetUsage(id));
        Assert.Equal(12.5, back.CpuSeconds); Assert.Equal(300, back.WallSeconds);
        Assert.Equal(20, back.Gemini["gemini-3.8-flash"].Output);
        Assert.Empty(JobUsage.FromJson("not json").Claude);
    }

    [Fact]
    public void ResourceMeter_MeasuresOwnCpuAndRam()
    {
        using var m = new JobResourceMeter();
        var end = DateTime.UtcNow.AddMilliseconds(600);
        double x = 0;
        while (DateTime.UtcNow < end) x += Math.Sqrt(x + 1); // CPU band qilamiz
        var (cpu, ramGbSec, peak) = m.Stop();
        Assert.True(cpu > 0.2, $"cpu={cpu}");
        Assert.True(ramGbSec > 0 && peak > 10, $"ram={ramGbSec} peak={peak}");
        Assert.True(x > 0);
    }
}
