using System.Text.Json;
using YtAuto.Core.Domain;
using YtAuto.Core.Files;
using YtAuto.Core.Script;
using YtAuto.Core.Text;

namespace YtAuto.Core.Pipeline;

public sealed partial class JobRunner
{
    /// <summary>Muddat (deadline) o'tib ketgan video YouTube'ga shuncha daqiqadan keyin public bo'lishga rejalashtirib yuklanadi (YouTube o'zi public qiladi).</summary>
    public const int LatePublishDelayMinutes = 60;

    // ---------------------------------------------------------------- YouTube upload
    private async Task UploadStageAsync(JobContext c, VideoScript script)
    {
        var rec = _x.Store.GetStage(c.Job.Id, StageKind.Upload);
        if (!string.IsNullOrEmpty(c.Job.YouTubeVideoId))
        {
            c.Log.Info($"Video allaqachon yuklangan ({c.Job.YouTubeVideoId}); qayta yuklanmaydi.", "Upload");
            if (rec.State != StageState.Done) { rec.State = StageState.Done; rec.FinishedAtUtc ??= _x.Clock.UtcNow; _x.Store.SaveStage(rec); }
            if (c.Job.Status is JobStatus.Uploading or JobStatus.Archived) { c.Job.Status = JobStatus.Processing; _x.Store.Update(c.Job); }
            await PollAfterUploadAsync(c).ConfigureAwait(false);
            return;
        }
        if (!_x.Uploader.IsConnected)
            throw new AttentionRequiredException("youtube_not_connected", "YouTube kanali ulanmagan. Video arxivda saqlandi; Sozlamalarda kanalni ulang va vazifani qayta navbatga qo'ying.");

        var lead = TimeSpan.FromMinutes(Math.Max(15, c.S.YouTube.MinLeadMinutes));
        if (c.PublishNow)
        {
            c.Job.PublishAtUtc = _x.Clock.UtcNow;
            _x.Store.Update(c.Job);
            c.Log.Info("Hozir chiqarish: video rejalashtirilmaydi — darhol public yuklanadi.", "Upload");
        }
        else if (c.Job.PublishAtUtc <= _x.Clock.UtcNow + lead)
        {
            // Video tayyor bo'lguncha chiqish vaqti o'tib ketgan: tayyor bo'lgan paytdan 1 soat keyinga suriladi (YouTube o'zi public qiladi).
            var old = c.Job.PublishAtUtc;
            c.Job.PublishAtUtc = _x.Clock.UtcNow.AddMinutes(LatePublishDelayMinutes);
            _x.Store.Update(c.Job);
            c.Log.Warn($"Chiqish vaqti ({old.ToLocalTime():yyyy-MM-dd HH:mm}) o'tib ketgan edi — yangi vaqt: {c.Job.PublishAtUtc.ToLocalTime():yyyy-MM-dd HH:mm} (hozir + {LatePublishDelayMinutes} daqiqa).", "Upload");
        }
        if (string.IsNullOrEmpty(c.Job.VideoArchivePath) || !File.Exists(c.Job.VideoArchivePath))
            throw PipelineException.Config("archive_missing", "Arxivdagi video topilmadi; upload qilinmaydi.");

        JobStateMachine.EnsureTransition(c.Job.Status, JobStatus.Uploading);
        c.Job.Status = JobStatus.Uploading; _x.Store.Update(c.Job);
        rec.State = StageState.Running; rec.Attempts++; rec.StartedAtUtc = _x.Clock.UtcNow; rec.ErrorCode = null; rec.ErrorMessage = null;
        _x.Store.SaveStage(rec);
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var tags = ComposeTags(script.Tags, c.S.YouTube.DefaultTags, c.Job.ManualTags, c.Job.GeminiTags);
        var description = ComposeDescription(c.Job.Description, JoinCredits(MediaCreditsBlock(c), MusicCreditsBlock(c)), c.S.YouTube.DefaultDescription);
        c.Log.Info(DescribeMetadataSources(ScriptValidator.CleanTags(script.Tags, DefaultPrompts.TagsPerVideo).Count, !string.IsNullOrWhiteSpace(c.Job.Description), c.S.YouTube.DefaultTags, c.S.YouTube.DefaultDescription, c.Job.ManualTags, c.Job.GeminiTags), "Upload");
        var req = new UploadRequest
        {
            VideoPath = c.Job.VideoArchivePath!, Title = Trunc(c.Job.DisplayTitle, 100), Description = description,
            Tags = tags, CategoryId = c.S.YouTube.CategoryId, Language = c.Job.Language, PublishAtUtc = c.Job.PublishAtUtc, PublishNow = c.PublishNow,
            MadeForKids = c.S.YouTube.MadeForKids, ContainsSyntheticMedia = c.S.YouTube.ContainsSyntheticMedia, ThumbnailPath = c.Job.ThumbnailPath,
            License = c.S.YouTube.License == "creativeCommon" ? "creativeCommon" : "youtube", Embeddable = c.S.YouTube.Embeddable,
            PublicStatsViewable = c.S.YouTube.PublicStatsViewable, NotifySubscribers = c.S.YouTube.NotifySubscribers,
            RecordingDateUtc = c.S.YouTube.SetRecordingDate ? _x.Clock.UtcNow : null, LocationDescription = c.S.YouTube.LocationDescription?.Trim() ?? "",
        };
        try
        {
            var sink = new UploadSink(this, c);
            var videoId = await _x.Uploader.UploadAsync(req, sink, c.Log, c.Ct).ConfigureAwait(false);
            c.Job.YouTubeVideoId = videoId;
            c.Job.Status = JobStatus.Processing;
            _x.Store.Update(c.Job);
            _x.Secrets.Set(SecretNames.UploadSessionPrefix + c.Job.Id, null);
            rec.State = StageState.Done; rec.FinishedAtUtc = _x.Clock.UtcNow; rec.DurationMs = sw.ElapsedMilliseconds;
            var outputs = Deserialize(rec.OutputsJson); outputs.Values["video_id"] = videoId;
            rec.OutputsJson = JsonSerializer.Serialize(outputs);
            _x.Store.SaveStage(rec);
            c.Log.Info(c.PublishNow
                ? $"YouTube'ga darhol PUBLIC yuklandi: {c.Job.YouTubeUrl} ({sw.Elapsed.TotalSeconds:0}s)."
                : $"YouTube'ga private yuklandi, publish vaqti {c.Job.PublishAtUtc:u}: {c.Job.YouTubeUrl} ({sw.Elapsed.TotalSeconds:0}s).", "Upload");
            if (!string.IsNullOrEmpty(req.ThumbnailPath) && File.Exists(req.ThumbnailPath))
                await SetThumbnailAsync(c, videoId, req.ThumbnailPath!).ConfigureAwait(false);
            else c.Log.Warn("Muqova (thumbnail) fayli yo'q — YouTube o'zi kadr tanlaydi.", "Upload");
        }
        catch (Exception ex)
        {
            rec.State = StageState.Failed; rec.FinishedAtUtc = _x.Clock.UtcNow; rec.DurationMs = sw.ElapsedMilliseconds;
            rec.ErrorCode = (ex as PipelineException)?.Code ?? "upload_error"; rec.ErrorMessage = Shorten(ex.Message, 1000);
            _x.Store.SaveStage(rec);
            throw;
        }
        await PollAfterUploadAsync(c).ConfigureAwait(false);
    }

    private async Task PollAfterUploadAsync(JobContext c)
    {
        var until = _x.Clock.UtcNow + _x.PostUploadPoll;
        while (true)
        {
            try
            {
                var st = await RefreshYouTubeStatusAsync(c.Job, c.Log, c.Ct).ConfigureAwait(false);
                if (st != JobStatus.Processing) return;
            }
            catch (OperationCanceledException) { throw; }
            catch (Exception e) { c.Log.Warn($"YouTube holatini tekshirib bo'lmadi: {ErrorText.Describe(e)}", "Upload"); }
            if (_x.Clock.UtcNow >= until) { c.Log.Info("YouTube hali qayta ishlamoqda: holat Processing qoldi (bu yangi upload uchun sabab emas).", "Upload"); return; }
            await Task.Delay(TimeSpan.FromSeconds(30), c.Ct).ConfigureAwait(false);
        }
    }

    /// <summary>
    /// YouTube holatini yangilaydi: Processing → Scheduled → Published. Sana o'tganining o'zi Published degani emas -
    /// faqat YouTube privacyStatus=public bo'lsa Published. Tasdiqlangan natijadan keyin jobs papkasi tozalanadi.
    /// </summary>
    public async Task<JobStatus> RefreshYouTubeStatusAsync(VideoJob job, IJobLog log, CancellationToken ct)
    {
        using var channel = _x.Settings.UseChannel(job.ChannelId); // video yuklangan kanal tokeni bilan
        if (string.IsNullOrEmpty(job.YouTubeVideoId) || !_x.Uploader.IsConnected) return job.Status;
        var st = await _x.Uploader.GetStatusAsync(job.YouTubeVideoId!, ct).ConfigureAwait(false);
        // Chaqiruvchining obyekti joyida yangilanadi: keyingi Update() eskirgan qiymatlarni qayta yozmasligi uchun.
        var fresh = job;
        fresh.YouTubeCheckedAtUtc = _x.Clock.UtcNow;
        var before = fresh.Status;
        if (!st.Exists)
        {
            fresh.Status = JobStatus.NeedsAttention;
            fresh.AttentionReason = "YouTube'da video topilmadi (o'chirilgan bo'lishi mumkin). Avtomatik qayta yuklanmaydi.";
        }
        else
        {
            fresh.YouTubePrivacy = st.PrivacyStatus; fresh.YouTubeUploadStatus = st.UploadStatus; fresh.YouTubeProcessingStatus = st.ProcessingStatus;
            if (st.UploadStatus is "failed" or "rejected" or "deleted" || st.ProcessingStatus is "failed" or "terminated")
            {
                fresh.Status = JobStatus.NeedsAttention;
                fresh.AttentionReason = $"YouTube video holati: upload={st.UploadStatus}, processing={st.ProcessingStatus} {st.FailureReason}{st.RejectionReason}".Trim();
            }
            else if (st.PrivacyStatus == "public")
            {
                fresh.Status = JobStatus.Published; fresh.PublishedAtUtc ??= st.PublishedAtUtc ?? _x.Clock.UtcNow;
            }
            else if (st.UploadStatus == "processed" && st.PublishAtUtc is not null)
                fresh.Status = JobStatus.Scheduled;
            else if (st.UploadStatus == "processed" && st.PublishAtUtc is null && st.PrivacyStatus == "private")
            {
                fresh.Status = JobStatus.NeedsAttention;
                fresh.AttentionReason = "Video private, lekin YouTube'da publish vaqti o'rnatilmagan. Yangi vaqt tanlang.";
            }
            else fresh.Status = JobStatus.Processing;
        }
        _x.Store.Update(fresh);
        if (before != fresh.Status) log.Info($"YouTube holati: {before} → {fresh.Status} (privacy={st.PrivacyStatus}, upload={st.UploadStatus}, processing={st.ProcessingStatus}).", "YouTube");
        if (before != JobStatus.Published && fresh.Status == JobStatus.Published && _x.OnPublished is { } onPublished)
        {
            try { onPublished(fresh); }
            catch (Exception e) { log.Warn("Kanal kontekstini yangilash belgisi qo'yilmadi: " + ErrorText.Describe(e), "YouTube"); }
        }
        if (fresh.Status is JobStatus.Scheduled or JobStatus.Published) CleanupWorkDir(fresh, log);
        return fresh.Status;
    }

    /// <summary>
    /// Yuklangan, lekin hali chiqmagan (private/rejalashtirilgan yoki vaqti o'tib ketgan) videoni YouTube'da darhol public qiladi.
    /// Video qayta yaratilmaydi va qayta yuklanmaydi.
    /// </summary>
    private async Task MakeUploadedPublicAsync(VideoJob job, IJobLog log, CancellationToken ct)
    {
        if (!_x.Uploader.IsConnected)
            throw new AttentionRequiredException("youtube_not_connected", "YouTube kanali ulanmagan — videoni public qilib bo'lmadi. Sozlamalarda kanalni ulang va 'Hozir chiqarish'ni qayta bosing.");
        await _x.Uploader.MakePublicAsync(job.YouTubeVideoId!, ct).ConfigureAwait(false);
        job.PublishAtUtc = _x.Clock.UtcNow;
        job.LastErrorCode = null; job.LastErrorMessage = null; job.NextAttemptAtUtc = null; job.AttentionReason = null;
        _x.Store.Update(job);
        log.Info($"YouTube'da darhol public qilindi: {job.YouTubeUrl}", "Upload");
        await RefreshYouTubeStatusAsync(job, log, ct).ConfigureAwait(false);
    }

    /// <summary>Faqat ilovaga tegishli job papkasi chegarasida tozalaydi. Arxiv, records va shablonlar tegilmaydi.</summary>
    public void CleanupWorkDir(VideoJob job, IJobLog log)
    {
        if (job.WorkDirCleaned || string.IsNullOrEmpty(job.WorkDir)) return;
        if (string.IsNullOrEmpty(job.VideoArchivePath) || !File.Exists(job.VideoArchivePath)) { log.Warn("Arxiv fayli topilmadi - jobs papkasi tozalanmadi."); return; }
        try
        {
            var snap = string.IsNullOrEmpty(job.SettingsSnapshotJson) ? null : SettingsSnapshot.FromJson(job.SettingsSnapshotJson);
            var root = snap?.Settings.Paths.WorkDir;
            if (string.IsNullOrEmpty(root)) return;
            var dirName = Path.GetFileName(PathGuard.Full(job.WorkDir));
            if (dirName != $"job-{job.Id}") { log.Warn($"Kutilmagan job papka nomi, tozalanmadi: {job.WorkDir}"); return; }
            PathGuard.SafeDeleteDirectory(root, job.WorkDir, m => log.Debug(m));
            job.WorkDirCleaned = true;
            _x.Store.Update(job);
            log.Info($"Vaqtinchalik jobs papkasi tozalandi: {job.WorkDir} (arxiv va loglar saqlanadi).");
        }
        catch (Exception e) { log.Warn($"Tozalashda xato: {ErrorText.Describe(e)}"); }
    }

    /// <summary>Arxivda video yonida turadigan, ish tugagach o'chiriladigan qo'shimcha fayllar.</summary>
    private static readonly string[] ArchiveExtras = { ".srt", ".vtt", ".jpg", ".json" };

    /// <summary>
    /// Tugagan (YouTube'da Scheduled/Published) vazifa: barcha ish papkalari (jobs\job-N, records\job-N) va arxivdagi
    /// qo'shimchalar (subtitr, thumbnail, metadata) o'chiriladi — arxivda faqat video (.mp4) va audio (.wav) qoladi.
    /// Takroriy chaqiruv xavfsiz. Xabarlar faqat umumiy logga yoziladi (job logi records papkasini qayta yaratmasligi uchun).
    /// </summary>
    public void PurgeFinishedJob(VideoJob job)
    {
        if (job.Status is not (JobStatus.Scheduled or JobStatus.Published)) return;
        if (string.IsNullOrEmpty(job.VideoArchivePath) || !File.Exists(job.VideoArchivePath)) return; // video arxivda bo'lmasa hech narsa o'chirilmaydi
        CleanupWorkDir(job, _x.RunLog);
        var removed = new List<string>();
        var stem = Path.Combine(Path.GetDirectoryName(job.VideoArchivePath)!, Path.GetFileNameWithoutExtension(job.VideoArchivePath));
        foreach (var f in ArchiveExtras.Select(e => stem + e).Append(job.SubtitleArchivePath).Append(job.ThumbnailPath).Distinct())
        {
            if (string.IsNullOrEmpty(f) || !File.Exists(f) || string.Equals(f, job.VideoArchivePath, StringComparison.OrdinalIgnoreCase)
                || string.Equals(f, job.AudioArchivePath, StringComparison.OrdinalIgnoreCase)) continue;
            try { File.Delete(f); removed.Add(Path.GetFileName(f)); }
            catch (Exception e) { _x.RunLog.Warn($"#{job.Id}: {f} o'chirilmadi: {ErrorText.Describe(e)}"); }
        }
        var rec = Path.Combine(_x.Paths.RecordsDir, $"job-{job.Id}");
        if (Directory.Exists(rec))
        {
            // Bo'sh papka (masalan YouTube holati tekshirilganda yaratilgan) jimgina o'chiriladi: "tozalandi" xabari faqat haqiqatan
            // nimadir o'chirilganda yoziladi, aks holda har tekshiruvda (10 daqiqada) takrorlanardi.
            var empty = !Directory.EnumerateFileSystemEntries(rec).Any();
            try { PathGuard.SafeDeleteDirectory(_x.Paths.RecordsDir, rec); if (!empty) removed.Add($"records\\job-{job.Id}"); }
            catch (Exception e) { _x.RunLog.Warn($"#{job.Id}: {rec} o'chirilmadi: {ErrorText.Describe(e)}"); }
        }
        if (job.SubtitleArchivePath is not null || job.ThumbnailPath is not null)
        {
            job.SubtitleArchivePath = null; job.ThumbnailPath = null;
            _x.Store.Update(job);
        }
        if (removed.Count > 0) _x.RunLog.Info($"#{job.Id} tugadi — tozalandi ({string.Join(", ", removed)}); arxivda faqat video va audio qoldi.");
    }

    private static string Trunc(string s, int max) => s.Length <= max ? s : s[..max];

    private sealed class UploadSink : IUploadStateSink
    {
        private readonly JobRunner _r; private readonly JobContext _c;
        private int _lastPct = -1;
        public UploadSink(JobRunner r, JobContext c) { _r = r; _c = c; }
        private string Key => SecretNames.UploadSessionPrefix + _c.Job.Id;

        public string? LoadSessionUri() => _r._x.Secrets.Get(Key);

        public void SaveSessionUri(string? uri, DateTimeOffset startedAtUtc)
        {
            // Resumable session URI maxfiy: DPAPI store'da, loglarga yozilmaydi.
            _r._x.Secrets.Set(Key, uri);
            var rec = _r._x.Store.GetStage(_c.Job.Id, StageKind.Upload);
            var o = Deserialize(rec.OutputsJson);
            if (uri is null) o.Values.Remove("session_started_utc"); else o.Values["session_started_utc"] = startedAtUtc.ToString("O");
            rec.OutputsJson = JsonSerializer.Serialize(o);
            _r._x.Store.SaveStage(rec);
        }

        public DateTimeOffset? SessionStartedAtUtc()
        {
            var v = Deserialize(_r._x.Store.GetStage(_c.Job.Id, StageKind.Upload).OutputsJson).Get("session_started_utc");
            return v is null ? null : DateTimeOffset.Parse(v, System.Globalization.CultureInfo.InvariantCulture);
        }

        public void SaveVideoId(string videoId)
        {
            _c.Job.YouTubeVideoId = videoId;
            _r._x.Store.Update(_c.Job);
        }

        public void Progress(long sent, long total)
        {
            var pct = total == 0 ? 100 : (int)(sent * 100 / total);
            if (pct / 10 != _lastPct / 10) { _lastPct = pct; _c.Log.Info($"Upload: {pct}% ({sent / 1048576} / {total / 1048576} MB)", "Upload"); }
        }
    }

    /// <summary>YouTube barcha taglar uchun 500 belgi chegarasi (bo'sh joyli taglar qo'shtirnoq bilan hisoblanadi).</summary>
    private const int MaxTagChars = 500;

    /// <summary>
    /// Taglar: botda shu video uchun teglar berilgan bo'lsa (qo'lda yoki Gemini bilan) - FAQAT ular; «Gemini yozsin» tanlangan bo'lsa -
    /// FAQAT ssenariy bilan Gemini yozgan taglar (kanal standarti olinmaydi; Gemini yozmagan bo'lsa - zaxira sifatida standart);
    /// aks holda kanalda standart taglar bo'lsa (Sozlamalar → YouTube, vergul bilan) - ular; bo'lmasa - ssenariy bilan Gemini yozgan 5 ta
    /// tag. Takrorlar olib tashlanadi; YouTube 500 belgi chegarasidan oshganlari tashlanadi.
    /// </summary>
    internal static List<string> ComposeTags(IEnumerable<string>? scriptTags, string? channelDefaults, string? manualTags = null, bool geminiTags = false)
    {
        var manual = ScriptValidator.CleanTags((manualTags ?? "").Split(','), 100);
        var defaults = ScriptValidator.CleanTags((channelDefaults ?? "").Split(','), 100);
        var generated = ScriptValidator.CleanTags(scriptTags, DefaultPrompts.TagsPerVideo);
        var source = manual.Count > 0 ? manual : geminiTags && generated.Count > 0 ? generated : defaults.Count > 0 ? defaults : generated;
        var list = new List<string>(); var used = 0;
        foreach (var t in source)
        {
            var cost = t.Length + (t.Contains(' ') ? 2 : 0) + (list.Count > 0 ? 1 : 0);
            if (used + cost > MaxTagChars) continue;
            list.Add(t); used += cost;
        }
        return list;
    }

    /// <summary>Logda: tavsif va taglar qayerdan olindi (kanal standarti yoki Gemini).</summary>
    internal static string DescribeMetadataSources(int scriptTags, bool scriptDescription, string? defaultTags, string? defaultDescription, string? manualTags = null, bool geminiTags = false)
    {
        var defTags = ScriptValidator.CleanTags((defaultTags ?? "").Split(','), 100).Count;
        var ownTags = ScriptValidator.CleanTags((manualTags ?? "").Split(','), 100).Count;
        var tags = ownTags > 0 ? $"shu video uchun berilgan ({ownTags} ta)"
            : geminiTags && scriptTags > 0 ? $"Gemini shu video uchun yozgan ({scriptTags} ta)"
            : geminiTags && defTags > 0 ? $"Gemini yozmagan - kanal standarti ({defTags} ta)"
            : defTags > 0 ? $"kanal standarti ({defTags} ta)" : scriptTags > 0 ? $"Gemini yozgan ({scriptTags} ta)" : "yo'q";
        var desc = !string.IsNullOrWhiteSpace(defaultDescription) ? "kanal standarti" : scriptDescription ? "Gemini yozgan" : "yo'q";
        return $"Taglar: {tags}; tavsif: {desc}.";
    }

    /// <summary>
    /// YouTube tavsifi (5000 belgi): kanalda standart tavsif bo'lsa - FAQAT u (Gemini yozgani olinmaydi), bo'lmasa - Gemini yozgan tavsif.
    /// Rasm mualliflari bloki (CC BY litsenziya talabi) har doim qo'shiladi va kesilmaydi; joy yetmasa video tavsifi qisqartiriladi.
    /// </summary>
    internal static string ComposeDescription(string? description, string credits, string? channelDefault)
    {
        // Har qism (Gemini matni, kreditlar, kanal standarti) tozalanadi: < > → ‹ ›, chegara 5000 BAYT (YouTube invalidDescription).
        const int Max = YouTubeText.DescriptionMaxBytes;
        var tail = YouTubeText.CleanDescription(string.Join("\n\n", new[] { credits?.Trim(), channelDefault?.Trim() }.Where(s => !string.IsNullOrWhiteSpace(s))), Max);
        var main = string.IsNullOrWhiteSpace(channelDefault) ? description ?? "" : "";
        if (tail.Length == 0) return YouTubeText.CleanDescription(main, Max);
        var room = Max - YouTubeText.Utf8Bytes(tail) - 2;
        main = room <= 0 ? "" : YouTubeText.CleanDescription(main, room);
        return main.Length == 0 ? tail : main + "\n\n" + tail;
    }
}
