using System.Collections;
using System.Text.Json.Nodes;
using YtAuto.Core.Domain;
using YtAuto.Core.Pipeline;
using YtAuto.Infrastructure.Processes;

namespace YtAuto.Infrastructure.Claude;

/// <summary>
/// Har chaqiruv - yangi, mustaqil `claude -p` sessiyasi (--no-session-persistence). Prompt qat'iy matn,
/// foydalanuvchi matni faqat fayllarda (instructions.md); shell ishlatilmaydi, argumentlar CreateProcess'ga to'g'ridan-to'g'ri.
/// API/OAuth sirlari Claude muhitiga berilmaydi.
/// </summary>
public sealed class ClaudeEditorAgent : IEditorAgent
{
    private readonly Func<ClaudeSettings> _settings;
    private readonly IJobStore? _store;
    private readonly string _runId;
    private string? _version;

    public static readonly string[] AllowedTools =
    {
        "Read", "Write", "Edit", "Glob", "Grep",
        "Bash(openfilm look:*)", "Bash(openfilm skill:*)", "Bash(openfilm skills:*)", "Bash(openfilm get:*)", "Bash(openfilm --help:*)",
        "Bash(cd:*)", "Bash(ls:*)", "Bash(pwd)",
    };

    /// <summary>Claude muhitiga o'tmasligi kerak bo'lgan o'zgaruvchilar (sirlar va ota-ona Claude sessiyasi belgilari).</summary>
    private static readonly string[] SecretEnvPrefixes = { "GEMINI_", "GOOGLE_API", "GOOGLE_APPLICATION", "YOUTUBE", "YTAUTO_", "OPENAI_API" };

    public ClaudeEditorAgent(Func<ClaudeSettings> settings, IJobStore? store = null, string runId = "")
    { _settings = settings; _store = store; _runId = runId; }

    public string Version
    {
        get
        {
            if (_version is not null) return _version;
            var exe = _settings().ExecutablePath;
            if (!File.Exists(exe)) return _version = "not found";
            var tmp = Path.Combine(Path.GetTempPath(), "YtAuto", $"claude-version-{Guid.NewGuid():N}.txt");
            try
            {
                // Task.Run: UI oqimidan chaqirilsa ham qulf bo'lmasin.
                var r = Task.Run(() => ToolRunner.RunAsync(new LaunchSpec { Exe = exe, Args = new[] { "--version" }, StdoutPath = tmp, Tool = "claude-version", RemoveEnv = BuildRemoveList() },
                    TimeSpan.FromSeconds(30), null, CancellationToken.None)).GetAwaiter().GetResult();
                _version = r.ExitCode == 0 ? File.ReadAllText(tmp).Trim() : $"exit {r.ExitCode}";
            }
            catch (Exception e) { _version = "error: " + ErrorText.Describe(e); }
            finally { try { File.Delete(tmp); } catch { } }
            return _version;
        }
    }

    /// <summary>
    /// Claude Code'ga kirilganmi - aniq: <c>claude auth status --json</c> (Claude o'zi hisob ma'lumotini tekshiradi; so'rov/token sarflanmaydi).
    /// Worker ishlatadigan muhitning o'zida (ota-ona Claude sessiyasi o'zgaruvchilari va sirlar olib tashlangan) ishga tushiriladi,
    /// shuning uchun natija aynan worker'dagi holat. LoggedIn = null - aniqlab bo'lmadi (masalan, Claude Code juda eski).
    /// </summary>
    public async Task<ClaudeAuthStatus> AuthStatusAsync(CancellationToken ct)
    {
        var exe = _settings().ExecutablePath;
        if (!File.Exists(exe)) return new(false, "", "Claude Code o'rnatilmagan.");
        var tmp = Path.Combine(Path.GetTempPath(), "YtAuto", $"claude-auth-{Guid.NewGuid():N}.json");
        Directory.CreateDirectory(Path.GetDirectoryName(tmp)!);
        try
        {
            var r = await ToolRunner.RunAsync(new LaunchSpec
            {
                Exe = exe, Args = new[] { "auth", "status", "--json" }, StdoutPath = tmp, Tool = "claude-auth", RemoveEnv = BuildRemoveList(),
            }, TimeSpan.FromSeconds(45), null, ct);
            var text = File.Exists(tmp) ? await File.ReadAllTextAsync(tmp, ct) : "";
            return ParseAuthStatus(text, r.ExitCode);
        }
        catch (Exception e) when (e is not OperationCanceledException) { return new(null, "", "Claude holatini tekshirib bo'lmadi: " + ErrorText.Describe(e)); }
        finally { try { File.Delete(tmp); } catch { } }
    }

    /// <summary>
    /// Sinxron variant: thread-pool'da bajariladi (UI oqimining SynchronizationContext'iga qaytmaydi), shuning uchun
    /// qayerdan chaqirilmasin qulf (deadlock) bo'lmaydi.
    /// </summary>
    public ClaudeAuthStatus AuthStatus() => Task.Run(() => AuthStatusAsync(CancellationToken.None)).GetAwaiter().GetResult();

    internal static ClaudeAuthStatus ParseAuthStatus(string stdout, int exitCode)
    {
        var start = stdout.IndexOf('{');
        if (start >= 0)
        {
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(stdout[start..]);
                var root = doc.RootElement;
                if (root.TryGetProperty("loggedIn", out var li) && li.ValueKind is System.Text.Json.JsonValueKind.True or System.Text.Json.JsonValueKind.False)
                {
                    var method = root.TryGetProperty("authMethod", out var m) ? m.GetString() ?? "" : "";
                    return li.GetBoolean()
                        ? new(true, method, $"Kirilgan ({method}).")
                        : new(false, method, "Kirilmagan: «Claude'ga kirish» tugmasini bosib, brauzerda hisobingizga kiring.");
                }
            }
            catch (System.Text.Json.JsonException) { }
        }
        return new(null, "", $"Claude Code holatni bermadi (kod {exitCode}) — versiyasi eski bo'lishi mumkin: «claude update» bilan yangilang.");
    }

    internal static List<string> BuildRemoveList()
    {
        var remove = new List<string>();
        foreach (DictionaryEntry kv in Environment.GetEnvironmentVariables())
        {
            var k = (string)kv.Key;
            var isClaude = (k.StartsWith("CLAUDE", StringComparison.OrdinalIgnoreCase) || k.StartsWith("ANTHROPIC_BASE", StringComparison.OrdinalIgnoreCase))
                           && !k.Equals("CLAUDE_CODE_GIT_BASH_PATH", StringComparison.OrdinalIgnoreCase)
                           && !k.Equals("CLAUDE_CONFIG_DIR", StringComparison.OrdinalIgnoreCase);
            if (isClaude || SecretEnvPrefixes.Any(p => k.StartsWith(p, StringComparison.OrdinalIgnoreCase))) remove.Add(k);
        }
        return remove;
    }

    public async Task<EditorRunResult> RunAsync(string workingDir, string prompt, TimeSpan timeout, string logPrefix,
        IReadOnlyList<string> extraPathDirs, IJobLog log, CancellationToken ct)
    {
        var s = _settings();
        if (!File.Exists(s.ExecutablePath))
            throw PipelineException.Config("claude_missing", $"Claude Code topilmadi: {s.ExecutablePath}");
        var logs = Path.Combine(workingDir, "logs");
        Directory.CreateDirectory(logs);
        var args = new List<string> { "-p", prompt, "--output-format", "json", "--permission-mode", "dontAsk",
            "--no-session-persistence", "--no-chrome", "--strict-mcp-config" };
        if (!string.IsNullOrWhiteSpace(s.Model)) { args.Add("--model"); args.Add(s.Model.Trim()); }
        if (s.MaxBudgetUsd > 0) { args.Add("--max-budget-usd"); args.Add(s.MaxBudgetUsd.ToString(System.Globalization.CultureInfo.InvariantCulture)); }
        args.Add("--allowedTools"); args.AddRange(AllowedTools); // variadik - eng oxirida

        var path = string.Join(';', extraPathDirs.Append(Environment.GetEnvironmentVariable("PATH") ?? ""));
        var spec = new LaunchSpec
        {
            Exe = s.ExecutablePath, Args = args, WorkingDirectory = workingDir, Tool = "claude",
            Env = new Dictionary<string, string?> { ["PATH"] = path, ["OPENFILM_NO_BROWSER"] = "1", ["OPENFILM_NO_UPDATE_CHECK"] = "1", ["NO_COLOR"] = "1" },
            RemoveEnv = BuildRemoveList(),
            StdoutPath = Path.Combine(logs, $"{logPrefix}.stdout.json"), StderrPath = Path.Combine(logs, $"{logPrefix}.stderr.txt"),
        };
        log.Info($"Claude Code: yangi non-interactive sessiya ({string.Join(", ", AllowedTools.Take(5))} + openfilm), timeout {timeout.TotalMinutes:0} daqiqa.", "Edit");
        OwnedProcess? started = null;
        var r = await ToolRunner.RunAsync(spec, timeout, log, ct, p => started = p).ConfigureAwait(false);
        if (started is not null)
            _store?.RecordProcess(new OwnedProcessRecord { RunId = _runId, Stage = "Edit", Tool = "claude", Pid = started.Pid, ProcessStartUtc = started.StartTimeUtc,
                ExePath = s.ExecutablePath, EndedAtUtc = DateTimeOffset.UtcNow, EndReason = r.TimedOut ? "timeout" : $"exit {r.ExitCode}", PeakMemoryBytes = r.PeakMemoryBytes });

        bool isError = r.ExitCode != 0; string result = ""; string session = ""; double? cost = null; int denials = 0;
        IReadOnlyList<string> denied = Array.Empty<string>();
        try
        {
            var raw = File.Exists(spec.StdoutPath) ? await File.ReadAllTextAsync(spec.StdoutPath!, ct).ConfigureAwait(false) : "";
            var start = raw.IndexOf('{');
            if (start >= 0)
            {
                var j = JsonNode.Parse(raw[start..]);
                isError = j?["is_error"]?.GetValue<bool>() ?? isError;
                result = j?["result"]?.GetValue<string>() ?? "";
                session = j?["session_id"]?.GetValue<string>() ?? "";
                cost = j?["total_cost_usd"]?.GetValue<double>();
                denials = (j?["permission_denials"] as JsonArray)?.Count ?? 0;
                denied = DescribeDenials(j?["permission_denials"] as JsonArray);
                RecordUsage(j, s.Model, cost);
            }
        }
        catch (Exception e) { log.Warn($"Claude JSON natijasini o'qib bo'lmadi: {ErrorText.Describe(e)}", "Edit"); }
        if (r.LeftoverProcessesKilled > 0) log.Info($"Claude sessiyasidan qolgan {r.LeftoverProcessesKilled} ta child jarayon (masalan, OpenFilm Studio) yopildi.", "Edit");
        return new EditorRunResult { Run = r, IsError = isError, ResultText = Redactor.Redact(result), SessionId = session, CostUsd = cost, PermissionDenials = denials, DeniedActions = denied };
    }

    /// <summary>
    /// Video xarajati uchun tokenlar: <c>modelUsage</c> (har model alohida: inputTokens, outputTokens, cacheReadInputTokens,
    /// cacheCreationInputTokens), u bo'lmasa umumiy <c>usage</c> (model - sozlamadagi). Joriy video hisoblagichiga yoziladi.
    /// </summary>
    internal static void RecordUsage(JsonNode? j, string? configuredModel, double? reportedCost)
    {
        var u = UsageMeter.Current;
        if (u is null || j is null) return;
        static long L(JsonNode? n) { try { return n?.GetValue<long>() ?? 0; } catch { try { return (long)(n?.GetValue<double>() ?? 0); } catch { return 0; } } }
        if (j["modelUsage"] is JsonObject per && per.Count > 0)
        {
            foreach (var (model, m) in per)
                UsageMeter.Claude(model, L(m?["inputTokens"]), L(m?["outputTokens"]), L(m?["cacheReadInputTokens"]), L(m?["cacheCreationInputTokens"]));
        }
        else if (j["usage"] is JsonObject t)
        {
            UsageMeter.Claude(string.IsNullOrWhiteSpace(configuredModel) ? "claude" : configuredModel.Trim(),
                L(t["input_tokens"]), L(t["output_tokens"]), L(t["cache_read_input_tokens"]), L(t["cache_creation_input_tokens"]));
        }
        else return;
        if (reportedCost is double c) lock (u) u.ClaudeReportedUsd = Math.Round(u.ClaudeReportedUsd + c, 4);
    }

    /// <summary>
    /// Claude Code JSON'idagi permission_denials: [{ tool_name, tool_input: { command | file_path | url | pattern | ... } }] →
    /// "Bash: python make.py" ko'rinishidagi qisqa qatorlar (logga yoziladi; sirlar yashiriladi, uzunlik cheklanadi).
    /// </summary>
    internal static IReadOnlyList<string> DescribeDenials(JsonArray? arr)
    {
        if (arr is null || arr.Count == 0) return Array.Empty<string>();
        var list = new List<string>();
        foreach (var d in arr)
        {
            string tool = "?", detail = "";
            try
            {
                tool = d?["tool_name"]?.GetValue<string>() ?? "?";
                var input = d?["tool_input"] as JsonObject;
                foreach (var key in new[] { "command", "file_path", "path", "url", "pattern", "query", "notebook_path" })
                    if (input?[key] is JsonValue v && v.TryGetValue<string>(out var sv) && !string.IsNullOrWhiteSpace(sv)) { detail = sv; break; }
            }
            catch { }
            detail = Redactor.Redact(detail.ReplaceLineEndings(" ").Trim());
            if (detail.Length > 160) detail = detail[..160] + "…";
            list.Add(detail.Length > 0 ? $"{tool}: {detail}" : tool);
        }
        return list;
    }
}

/// <summary>Claude Code'ga kirish holati. LoggedIn: true/false - aniq; null - aniqlab bo'lmadi.</summary>
public sealed record ClaudeAuthStatus(bool? LoggedIn, string Method, string Message);
