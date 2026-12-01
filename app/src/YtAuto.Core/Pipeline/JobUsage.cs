using System.Text.Json;
using System.Text.Json.Serialization;

namespace YtAuto.Core.Pipeline;

/// <summary>Bitta modelning token sarfi (Claude yoki Gemini). Input - keshdan tashqari kirish tokenlari.</summary>
public sealed class TokenUsage
{
    public long Input { get; set; }
    public long Output { get; set; }
    public long CacheRead { get; set; }
    public long CacheWrite { get; set; }
    public int Calls { get; set; }
}

/// <summary>
/// Bitta videoning xarajat manbalari (jobs.cost_json): Claude va Gemini tokenlari model bo'yicha, kompyuter resurslari
/// (worker va u ochgan dasturlar: VoiceStudio, OpenFilm, render, Python...) va ish vaqti. Bir nechta ishga tushish (qayta urinish)
/// bo'lsa qo'shilib boradi. Dollar summasi bu yerda emas - bot narx jadvali bo'yicha hisoblaydi (narx o'zgarsa hammasi yangilanadi).
/// </summary>
public sealed class JobUsage
{
    public int Version { get; set; } = 1;
    public Dictionary<string, TokenUsage> Claude { get; set; } = new();
    public Dictionary<string, TokenUsage> Gemini { get; set; } = new();
    /// <summary>Claude Code o'zi aytgan narx (API narxlari bo'yicha, ma'lumot uchun).</summary>
    public double ClaudeReportedUsd { get; set; }
    /// <summary>CPU vaqti, soniya (barcha yadrolar yig'indisi).</summary>
    public double CpuSeconds { get; set; }
    /// <summary>Band RAM × vaqt, GB·soniya.</summary>
    public double RamGbSeconds { get; set; }
    public double PeakRamMb { get; set; }
    /// <summary>Video ustida ishlangan vaqt (barcha ishga tushishlar), soniya.</summary>
    public double WallSeconds { get; set; }
    public int Runs { get; set; }
    public string? Machine { get; set; }
    public int MachineCores { get; set; }
    public double MachineRamGb { get; set; }
    public DateTimeOffset? FirstStartedAtUtc { get; set; }
    public DateTimeOffset? LastFinishedAtUtc { get; set; }

    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public string ToJson() { lock (this) return JsonSerializer.Serialize(this, Json); }

    public static JobUsage FromJson(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<JobUsage>(json, Json) ?? new(); }
        catch (JsonException) { return new(); }
    }

    public void AddTokens(bool claude, string model, long input, long output, long cacheRead, long cacheWrite)
    {
        if (string.IsNullOrWhiteSpace(model)) model = "unknown";
        lock (this)
        {
            var d = claude ? Claude : Gemini;
            if (!d.TryGetValue(model, out var u)) d[model] = u = new TokenUsage();
            u.Input += Math.Max(0, input); u.Output += Math.Max(0, output);
            u.CacheRead += Math.Max(0, cacheRead); u.CacheWrite += Math.Max(0, cacheWrite);
            u.Calls++;
        }
    }
}

/// <summary>
/// Joriy video uchun sarf hisoblagichi (AsyncLocal): JobRunner vazifani boshlaganda o'rnatadi, Claude va Gemini chaqiruvlari
/// shu yerga yozadi. Vazifadan tashqari chaqiruvlar (masalan, kanal tahlili) hech qayerga yozilmaydi.
/// </summary>
public static class UsageMeter
{
    private static readonly AsyncLocal<JobUsage?> Cur = new();

    public static JobUsage? Current => Cur.Value;

    public static IDisposable Begin(JobUsage usage)
    {
        var prev = Cur.Value;
        Cur.Value = usage;
        return new Scope(() => Cur.Value = prev);
    }

    public static void Claude(string model, long input, long output, long cacheRead, long cacheWrite) =>
        Cur.Value?.AddTokens(true, model, input, output, cacheRead, cacheWrite);

    public static void Gemini(string model, long input, long output, long cacheRead) =>
        Cur.Value?.AddTokens(false, model, input, output, cacheRead, 0);

    private sealed class Scope(Action end) : IDisposable { public void Dispose() => end(); }
}

/// <summary>Bitta vazifa davomida kompyuter resurslarini o'lchaydi (worker va uning barcha child jarayonlari).</summary>
public interface IJobResourceMeter : IDisposable
{
    /// <summary>O'lchovni to'xtatadi: CPU soniya, RAM GB·soniya, eng yuqori RAM (MB).</summary>
    (double CpuSeconds, double RamGbSeconds, double PeakRamMb) Stop();
}
