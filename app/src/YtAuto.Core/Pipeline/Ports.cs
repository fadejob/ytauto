using YtAuto.Core.Domain;
using YtAuto.Core.Qa;
using YtAuto.Core.Script;

namespace YtAuto.Core.Pipeline;

public interface IClock { DateTimeOffset UtcNow { get; } }
public sealed class SystemClock : IClock { public DateTimeOffset UtcNow => DateTimeOffset.UtcNow; }

public interface IJobLog
{
    void Info(string message, string? stage = null);
    void Warn(string message, string? stage = null);
    void Error(string message, string? stage = null);
    /// <summary>Faqat faylga yoziladigan batafsil yozuv (UI hodisalariga tushmaydi).</summary>
    void Debug(string message, string? stage = null);
}

public interface IJobStore
{
    long Insert(VideoJob job);
    VideoJob? Get(long id);
    void Update(VideoJob job);
    /// <summary>Navbatdan eng eski yaroqli vazifani atomar band qiladi.</summary>
    VideoJob? ClaimNext(string runId, DateTimeOffset nowUtc);
    /// <summary>Navbatda kutayotgan (band qilinishi mumkin bo'lgan) mavzular soni - ishga tushishda bazadan sinxronlash uchun.</summary>
    int CountPending(DateTimeOffset nowUtc);
    /// <summary>"Hozir chiqarish" so'ralgan va hali bajarilmagan vazifalar soni.</summary>
    int CountPublishNow(DateTimeOffset nowUtc);
    /// <summary>"Hozir chiqarish" so'ralgan eng eski vazifani atomar band qiladi (Published/Cancelled bo'lmagan).</summary>
    VideoJob? ClaimPublishNow(string runId, DateTimeOffset nowUtc);
    /// <summary>"Hozir chiqarish" bayrog'ini qo'yadi yoki olib tashlaydi (Update()'dan alohida, poyga bo'lmasligi uchun).</summary>
    void SetPublishNow(long jobId, bool value);
    void ReleaseClaim(long jobId, string runId);
    /// <summary>OS mutex ostida chaqiriladi: tirik bo'lmagan worker'larning band qilishlarini bo'shatadi.</summary>
    int ReleaseStaleClaims(string currentRunId);
    bool IsCancelRequested(long jobId);
    StageRecord GetStage(long jobId, StageKind stage);
    IReadOnlyList<StageRecord> GetStages(long jobId);
    void SaveStage(StageRecord stage);
    void AddEvent(long jobId, string level, string? stage, string message);
    IReadOnlyList<VideoJob> ListByStatus(params JobStatus[] statuses);
    IReadOnlyList<(JobStatus Status, DateTimeOffset PublishAtUtc)> PublishSlots();
    void RecordProcess(OwnedProcessRecord rec);
    /// <summary>Band qilish hali tirikligini bildiradi (umumiy online bazada boshqa kompyuterlar uni eskirgan deb olmasligi uchun).</summary>
    void Heartbeat(long jobId, string runId) { }
    /// <summary>Aniq bitta vazifani atomar band qiladi (hech kim band qilmagan bo'lsa). "Tayyor videoni yuklash" uchun.</summary>
    bool TryClaim(long jobId, string runId, DateTimeOffset nowUtc);
    /// <summary>"Tayyor videoni YouTube'ga yuklash" so'ralgan (masalan Telegram botdan), arxivlangan, yuklanmagan va band qilinmagan vazifalar.</summary>
    IReadOnlyList<long> UploadRequestIds();
    /// <summary>"Tayyor videoni yuklash" so'rovi bayrog'i (Update()'dan alohida, poyga bo'lmasligi uchun).</summary>
    void SetUploadRequested(long jobId, bool value);
    /// <summary>MCP orqali so'ralgan, navbatdagi eng eski demo videoni atomar band qiladi (faqat joriy hisob).</summary>
    VideoJob? ClaimDemo(string runId, DateTimeOffset nowUtc) => null;
    /// <summary>Navbatda kutayotgan demo video so'rovlari soni (joriy hisob).</summary>
    int CountDemo(DateTimeOffset nowUtc) => 0;
    /// <summary>Tayyor demo video natijasi (Storage yo'llari, JSON) - Update()'dan alohida.</summary>
    void SetDemoResult(long jobId, string json) { }
    /// <summary>Video xarajat manbalari (jobs.cost_json, <see cref="JobUsage"/>): token va resurs sarfi.</summary>
    string? GetUsage(long jobId) => null;
    void SaveUsage(long jobId, string json) { }
}

public sealed class OwnedProcessRecord
{
    public long? JobId { get; set; }
    public string RunId { get; set; } = "";
    public string Stage { get; set; } = "";
    public string Tool { get; set; } = "";
    public int Pid { get; set; }
    public DateTimeOffset ProcessStartUtc { get; set; }
    public string ExePath { get; set; } = "";
    public DateTimeOffset? EndedAtUtc { get; set; }
    public string? EndReason { get; set; }
    public long? PeakMemoryBytes { get; set; }
}

public interface ISettingsStore
{
    AppSettings Load();
    void Save(AppSettings settings);

    /// <summary>
    /// Shu async oqimda Load() berilgan YouTube kanali (vazifaning kanali) tokeni va kontekstini qaytaradi; Dispose avvalgisini tiklaydi.
    /// Bo'sh yoki null - hisobning faol kanali. Kanallar bo'lmagan saqlagichlarda hech narsa qilmaydi.
    /// </summary>
    IDisposable UseChannel(string? channelId) => NoScope.Instance;
}

/// <summary>Hech narsa qilmaydigan doira.</summary>
public sealed class NoScope : IDisposable
{
    public static readonly NoScope Instance = new();
    public void Dispose() { }
}

public interface ISecretStore
{
    string? Get(string name);
    void Set(string name, string? value);
}

public static class SecretNames
{
    public const string GeminiApiKey = "gemini_api_key";
    public const string YouTubeClientSecret = "youtube_client_secret";
    public const string YouTubeTokens = "youtube_tokens";
    public const string UploadSessionPrefix = "upload_session_";
    /// <summary>Online baza (Supabase PostgreSQL) ulanish satri, parol bilan - faqat DPAPI'da.</summary>
    public const string PostgresConnection = "postgres_connection";
    /// <summary>Shu qurilmaning o'z online baza roli (faqat o'z hisobi ma'lumotlarini ko'radi) - ulanish satri, DPAPI'da.</summary>
    public const string DeviceConnection = "device_connection";
    /// <summary>Hisob tokeni (botga kirish uchun foydalanuvchiga ko'rsatiladi) - DPAPI'da; bazada faqat xeshi.</summary>
    public const string AccountToken = "account_token";
}

public interface IScriptGenerator
{
    Task<ScriptResult> GenerateAsync(ScriptRequest request, IJobLog log, CancellationToken ct);
    /// <summary>
    /// Tayyor matn (foydalanuvchiniki) uchun faqat YouTube tavsifi va/yoki 5 ta tag. Standart amal - bo'sh natija
    /// (metadata yozmaydigan generatorlar uchun).
    /// </summary>
    Task<MetadataResult> DescribeAsync(MetadataRequest request, IJobLog log, CancellationToken ct) => Task.FromResult(new MetadataResult());
}

public interface ITtsService
{
    /// <summary>VoiceStudio'ni tayyor holatga keltiradi (kerak bo'lsa o'zi ishga tushiradi).</summary>
    Task<ITtsSession> OpenAsync(VoiceStudioSettings settings, IJobLog log, CancellationToken ct);
}

public interface ITtsSession : IAsyncDisposable
{
    bool StartedByUs { get; }
    string Version { get; }
    Task EnsureModelAvailableAsync(string model, CancellationToken ct);
    /// <summary>Matnni WAV faylga sintez qiladi. Server yiqilsa, qayta ishga tushirishga harakat qiladi.</summary>
    Task SynthesizeAsync(string text, VoiceProfile voice, string outWav, CancellationToken ct);
    Dictionary<string, double> Metrics { get; }
    /// <summary>
    /// Klon ovoz: TTS serverda <paramref name="name"/> nomli profil <paramref name="refWav"/> namunasi (<paramref name="version"/>) bilan
    /// bo'lishini ta'minlaydi (yo'q bo'lsa yaratadi, eski namuna bo'lsa almashtiradi). Klonlash bo'lmagan servislar uchun hech narsa qilmaydi.
    /// </summary>
    /// <param name="refText">Namunada aytilgan matn (bo'sh bo'lishi mumkin) - model ovozni aniqroq ko'chiradi.</param>
    Task EnsureCloneProfileAsync(string name, string refWav, string refText, string version, CancellationToken ct) => Task.CompletedTask;
    /// <summary>Foydalanuvchi namunani o'chirgan: TTS serverdagi profil ham o'chiriladi.</summary>
    Task DeleteCloneProfileAsync(string name, CancellationToken ct) => Task.CompletedTask;
}

/// <summary>Botdan yuklangan tayyor ovozni (URL) yuklab olib, pipeline ishlatadigan WAV formatiga o'tkazadi.</summary>
/// <summary>Botda mavzuga yuklangan muqova rasmini yuklab oladi (rasm keyin JPEG thumbnail'ga aylantiriladi).</summary>
public interface ICoverImporter
{
    Task DownloadAsync(string url, string outFile, CancellationToken ct);
}

public interface IAudioImporter
{
    Task ImportAsync(string url, string outWav, IJobLog log, CancellationToken ct);
}

public interface IAligner
{
    Task<IReadOnlyList<WordTiming>> TranscribeWordsAsync(string wavPath, string language, string outJson, IJobLog log, CancellationToken ct);
    Dictionary<string, double> LastMetrics { get; }
    string Describe();
}

public sealed class ToolRunResult
{
    public int ExitCode { get; init; }
    public bool TimedOut { get; init; }
    public TimeSpan Elapsed { get; init; }
    public string StdoutPath { get; init; } = "";
    public string StderrPath { get; init; } = "";
    public long PeakMemoryBytes { get; init; }
    public double CpuSeconds { get; init; }
    public int LeftoverProcessesKilled { get; init; }
    public string StdoutTail { get; init; } = "";
    public string StderrTail { get; init; } = "";
}

public interface IEditorAgent
{
    /// <summary>Yangi, mustaqil non-interactive Claude Code sessiyasi. prompt - qat'iy, foydalanuvchi matni fayllarda.</summary>
    Task<EditorRunResult> RunAsync(string workingDir, string prompt, TimeSpan timeout, string logPrefix,
        IReadOnlyList<string> extraPathDirs, IJobLog log, CancellationToken ct);
    string Version { get; }
}

public sealed class EditorRunResult
{
    public ToolRunResult Run { get; init; } = new();
    public bool IsError { get; init; }
    public string ResultText { get; init; } = "";
    public string SessionId { get; init; } = "";
    /// <summary>
    /// Claude Code hisoblagan taxminiy narx (total_cost_usd: tokenlar × API narxlari). Claude obunasi (Pro/Max) bilan kirilgan bo'lsa
    /// alohida pul yechilmaydi - obuna limitidan ketadi; API kaliti bilan bo'lsa shu summa hisobdan yechiladi.
    /// </summary>
    public double? CostUsd { get; init; }
    public int PermissionDenials { get; init; }
    /// <summary>Rad etilgan amallar: "Bash: python make.py", "WebFetch: https://..." (qisqartirilgan, sirlar yashirilgan).</summary>
    public IReadOnlyList<string> DeniedActions { get; init; } = Array.Empty<string>();
}

public sealed class RenderOptions
{
    public int Fps { get; init; } = 30;
    public int Workers { get; init; } = 1;
    public double LoudnessLufs { get; init; } = -14;
    public bool BurnSubtitles { get; init; }
    public TimeSpan Timeout { get; init; } = TimeSpan.FromMinutes(90);
}

public interface IFilmTool
{
    string Version { get; }
    Task<string> GetSkillTextAsync(string name, CancellationToken ct);
    /// <summary>Worker'ga tegishli OpenFilm sessiyasi: dispose paytida Studio server va child process'lar yopiladi.</summary>
    Task<IFilmSession> OpenSessionAsync(IJobLog log, CancellationToken ct);
    /// <summary>OpenFilm shim'ini (bash va cmd) papkaga yozadi: Claude PATH orqali `openfilm` chaqira oladi.</summary>
    string WriteShims(string dir);
    string FfmpegDir { get; }
}

public interface IFilmSession : IAsyncDisposable
{
    Task<ToolRunResult> LookAsync(string filmDir, IReadOnlyList<string> args, string logPrefix, TimeSpan timeout, CancellationToken ct);
    Task<ToolRunResult> RenderAsync(string filmDir, string outMp4, RenderOptions options, CancellationToken ct);
}

public sealed class MediaInfo
{
    public double Duration { get; init; }
    public bool HasVideo { get; init; }
    public bool HasAudio { get; init; }
    public int Width { get; init; }
    public int Height { get; init; }
    public string VideoCodec { get; init; } = "";
    public string AudioCodec { get; init; } = "";
    public double Fps { get; init; }
}

public interface IMediaProbe
{
    Task<MediaInfo> ProbeAsync(string path, CancellationToken ct);
    /// <summary>
    /// Ovozni <paramref name="factor"/> marta tezlashtiradi (ovoz balandligi o'zgarmaydi, ffmpeg atempo): natija - 16-bit PCM WAV.
    /// Video format chegarasiga (Shorts - 55 soniya) sig'dirish uchun.
    /// </summary>
    Task TempoAsync(string inWav, double factor, string outWav, CancellationToken ct);
    Task<(bool Ok, string Errors)> DecodeCheckAsync(string path, CancellationToken ct);
    Task<IReadOnlyList<BlackSegment>> BlackDetectAsync(string path, CancellationToken ct);
    Task<(double MaxVolumeDb, double? IntegratedLufs)> AudioLevelsAsync(string path, CancellationToken ct);
    Task ExtractFrameAsync(string video, double atSec, string outImage, int width, CancellationToken ct);
    /// <summary>MP4 ichiga muqova rasmini (attached_pic) qo'shadi: video va audio qayta kodlanmaydi. Natija - yangi fayl.</summary>
    Task EmbedCoverAsync(string mp4, string image, string outMp4, CancellationToken ct);
    Task<(double Mean, double Std)> FrameLumaAsync(string video, double atSec, CancellationToken ct);
    /// <summary>
    /// Tahlil uchun kichik klip: <paramref name="startSec"/> dan <paramref name="durationSec"/> soniya, ovozsiz, <paramref name="width"/> px kenglikda,
    /// kuchli siqilgan H.264 MP4 (Gemini'ga video sifatida yuborish uchun - harakat saqlanadi, hajm kichik).
    /// </summary>
    Task MakeAnalysisClipAsync(string video, double startSec, double durationSec, string outMp4, int width, CancellationToken ct);
    /// <summary>
    /// Kontakt varaq: har rasm <paramref name="tileWidth"/>x<paramref name="tileHeight"/> katakka (nisbati saqlanib) joylanadi, ustiga yozuvi
    /// chiziladi (shrift bo'lsa). Claude bitta rasmda bir sahnaning hamma nomzodlarini ko'radi.
    /// </summary>
    Task ContactSheetAsync(IReadOnlyList<Visuals.SheetTile> tiles, int tileWidth, int tileHeight, string outJpg, CancellationToken ct);
    /// <summary>
    /// Videodagi kesimlar (sahna almashishi) vaqtlari, soniyada (ffmpeg scene detection). Shablon tempini o'lchash uchun.
    /// Qo'llab-quvvatlanmasa - bo'sh ro'yxat (temp formatning standartidan olinadi).
    /// </summary>
    Task<IReadOnlyList<double>> SceneCutsAsync(string video, double threshold, CancellationToken ct) => Task.FromResult<IReadOnlyList<double>>(Array.Empty<double>());
    string Version { get; }
}

public sealed class UploadRequest
{
    public string VideoPath { get; init; } = "";
    public string Title { get; init; } = "";
    public string Description { get; init; } = "";
    public IReadOnlyList<string> Tags { get; init; } = Array.Empty<string>();
    public string CategoryId { get; init; } = "27";
    public string Language { get; init; } = "en";
    public DateTimeOffset PublishAtUtc { get; init; }
    /// <summary>true - video darhol public yuklanadi (publishAt yuborilmaydi).</summary>
    public bool PublishNow { get; init; }
    public bool MadeForKids { get; init; }
    public bool ContainsSyntheticMedia { get; init; }
    public string? ThumbnailPath { get; init; }
    public string License { get; init; } = "youtube";
    public bool Embeddable { get; init; } = true;
    public bool PublicStatsViewable { get; init; } = true;
    public bool NotifySubscribers { get; init; } = true;
    public DateTimeOffset? RecordingDateUtc { get; init; }
    public string LocationDescription { get; init; } = "";
}

/// <summary>Upload holatini bazaga o'z vaqtida yozish uchun callbacklar.</summary>
public interface IUploadStateSink
{
    string? LoadSessionUri();
    void SaveSessionUri(string? uri, DateTimeOffset startedAtUtc);
    DateTimeOffset? SessionStartedAtUtc();
    void SaveVideoId(string videoId);
    void Progress(long sent, long total);
}

public sealed class YouTubeVideoStatus
{
    public string VideoId { get; init; } = "";
    public bool Exists { get; init; }
    public string UploadStatus { get; init; } = "";
    public string PrivacyStatus { get; init; } = "";
    public string ProcessingStatus { get; init; } = "";
    public DateTimeOffset? PublishAtUtc { get; init; }
    public DateTimeOffset? PublishedAtUtc { get; init; }
    public string? FailureReason { get; init; }
    public string? RejectionReason { get; init; }
    public string Title { get; init; } = "";
}

public interface IVideoUploader
{
    bool IsConnected { get; }
    Task<string> UploadAsync(UploadRequest request, IUploadStateSink state, IJobLog log, CancellationToken ct);
    Task<YouTubeVideoStatus> GetStatusAsync(string videoId, CancellationToken ct);
    /// <summary>Noaniq holatda: kanal yuklamalari orasidan shu sarlavhali, shu vaqtdan keyin yuklangan videoni qidiradi.</summary>
    Task<string?> FindRecentUploadAsync(string title, DateTimeOffset sinceUtc, CancellationToken ct);
    Task<bool> SetThumbnailAsync(string videoId, string imagePath, CancellationToken ct);
    /// <summary>Yuklangan (private/rejalashtirilgan) videoni darhol public qiladi. Allaqachon public bo'lsa hech narsa qilmaydi.</summary>
    Task MakePublicAsync(string videoId, CancellationToken ct);
}

public interface IResourceMonitor
{
    double AvailableRamGb();
    double TotalRamGb();
    double FreeDiskGb(string path);
}

/// <summary>Fon musiqasi treklari: serverdan bir marta yuklab olinadi va kompyuterda keshlanadi.</summary>
public interface IMusicCache
{
    /// <summary>Trekning lokal fayli (kerak bo'lsa yuklab oladi). Xato bo'lsa istisno - vazifa musiqasiz davom etadi.</summary>
    Task<string> GetLocalAsync(MusicTrack track, IJobLog log, CancellationToken ct);
}

public interface IAppPaths
{
    string DataRoot { get; }
    string DatabasePath { get; }
    string LogsDir { get; }
    string RecordsDir { get; }
    string ToolsDir { get; }
    string RecordDirFor(long jobId);
}
