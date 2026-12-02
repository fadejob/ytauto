using YtAuto.Core.Domain;
using YtAuto.Core.Pipeline;
using Xunit;

namespace YtAuto.Tests;

public class TemplateFallbackTests
{
    private static TemplateDefinition Mp4(TempDir t, string name, bool exists = true)
    {
        var p = Path.Combine(t.Path, Guid.NewGuid().ToString("N")[..6] + ".mp4");
        if (exists) File.WriteAllBytes(p, BitConverter.GetBytes(30.0));
        return new TemplateDefinition { Name = name, Kind = TemplateKind.Mp4Reference, Path = p };
    }

    [Fact]
    public void Resolve_PrefersSimilarName_ThenDefault_ThenNone()
    {
        using var t = new TempDir();
        var s = new AppSettings();
        s.Templates.AddRange(new[] { Mp4(t, "Money"), Mp4(t, "Invention"), Mp4(t, "New story design"), Mp4(t, "#12 The Unfinished Chess Game of 11 Years") });

        Assert.Null(TemplateFallback.Resolve("", s));                       // shablonsiz vazifa - o'zgarmaydi
        Assert.Null(TemplateFallback.Resolve("money", s));                  // bor va ishlaydi - o'zgarmaydi

        var r = TemplateFallback.Resolve("Story", s)!.Value;               // o'chirilgan "Story" -> nomi o'xshash
        Assert.Equal("New story design", r.Template!.Name);
        Assert.Contains("topilmadi", r.Reason);

        s.Defaults.Template = "Invention";
        Assert.Equal("Invention", TemplateFallback.Resolve("Kitchen Vlog", s)!.Value.Template!.Name); // o'xshashi yo'q -> standart

        s.Defaults.Template = "";
        var none = TemplateFallback.Resolve("Kitchen Vlog", s)!.Value;       // standart ham yo'q -> shablonsiz, tasodifiy "Money" emas
        Assert.Null(none.Template);
        Assert.Contains("shablonsiz", none.Reason);
    }

    [Fact]
    public void Resolve_TemplateWithMissingFile_IsReplaced()
    {
        using var t = new TempDir();
        var s = new AppSettings();
        s.Templates.Add(Mp4(t, "Story", exists: false));
        s.Templates.Add(Mp4(t, "Story v2"));
        var r = TemplateFallback.Resolve("Story", s)!.Value;
        Assert.Equal("Story v2", r.Template!.Name);
        Assert.Contains("fayli yo'q", r.Reason);
    }

    [Fact]
    public async Task Pipeline_MissingTemplate_DoesNotStopTheVideo()
    {
        using var h = new Harness();
        var tpl = Mp4(h.Tmp, "New story design");
        h.Settings.S.Paths.TemplatesDir = Path.Combine(h.Tmp.Path, "templates");
        h.Settings.S.Templates.Add(tpl);
        h.Visuals = new FakeVisuals(); h.MediaLib = new FakeMediaLib();
        var job = h.AddJob(); job.TemplateName = "Story"; h.Store.Update(job);

        var r = await h.Run();

        Assert.Equal(RunOutcome.Completed, r.Outcome);
        var j = h.Store.Get(job.Id)!;
        Assert.Equal(JobStatus.Scheduled, j.Status);
        Assert.Equal("New story design", j.TemplateName);
        Assert.Contains(h.Log.Lines, l => l.Contains("«Story» shabloni topilmadi") && l.Contains("New story design"));
    }

    [Fact]
    public async Task Pipeline_OldSnapshotWithMissingTemplate_IsRepaired()
    {
        // Oldingi versiya: snapshot olingan, so'ng "Shablon topilmadi" bilan NeedsAttention. Qayta navbatga qo'yilganda endi davom etadi.
        using var h = new Harness();
        h.Settings.S.Paths.TemplatesDir = Path.Combine(h.Tmp.Path, "templates");
        h.Visuals = new FakeVisuals(); h.MediaLib = new FakeMediaLib();
        var job = h.AddJob(); job.TemplateName = "Story";
        job.SettingsSnapshotJson = new SettingsSnapshot { TakenAtUtc = h.Clock.UtcNow, Settings = h.Settings.Load(), AppVersion = "old" }.ToJson();
        h.Store.Update(job);
        h.Settings.S.Templates.Add(Mp4(h.Tmp, "New story design")); // shablon snapshot'dan keyin qo'shilgan

        var r = await h.Run();

        Assert.Equal(RunOutcome.Completed, r.Outcome);
        var j = h.Store.Get(job.Id)!;
        Assert.Equal("New story design", j.TemplateName);
        Assert.NotNull(SettingsSnapshot.FromJson(j.SettingsSnapshotJson!).Settings.FindTemplate("New story design"));
    }
}
