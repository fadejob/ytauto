/** Server va mijoz uchun umumiy turlar (YtAuto C# JobStatus enum bilan bir xil raqamlar). */

export const Status = {
  Queued: 0, Scripting: 1, GeneratingVoice: 2, Aligning: 3, Editing: 4, Rendering: 5, Validating: 6, Archived: 7,
  Uploading: 8, Processing: 9, Scheduled: 10, Published: 11, Failed: 12, NeedsAttention: 13, Cancelled: 14,
  /** Demo video (Claude Code MCP) tayyor, YouTube'ga chiqarish alohida buyruq bilan. */
  Ready: 15,
} as const;

export const StatusText: Record<number, string> = {
  0: "Navbatda", 1: "Ssenariy yozilmoqda", 2: "Ovoz yaratilmoqda", 3: "Subtitr vaqtlari", 4: "Montaj", 5: "Render",
  6: "Sifat tekshiruvi", 7: "Arxivlandi", 8: "YouTube'ga yuklanmoqda", 9: "YouTube qayta ishlamoqda", 10: "Rejalashtirildi",
  11: "Chiqarildi", 12: "Xato (qayta urinadi)", 13: "E'tibor kerak", 14: "Bekor qilindi", 15: "Tayyor (chiqarish kutilmoqda)",
};

export type Topic = {
  id: number;
  topic: string;
  notes: string;
  title: string | null;
  status: number;
  publishAt: string; // ISO UTC
  publishLocal: { date: string; time: string };
  youtubeUrl: string | null;
  publishNow: boolean;
  claimed: boolean;
  error: string | null;
  /** Fon musiqasi tanlovi: "" - avtomatik, "none" - musiqasiz, aks holda kutubxonadagi trek id. */
  music: string;
  /** Video teglari (qo'lda yoki Gemini bilan). Bo'sh - avtomatik (kanal standarti yoki Gemini). */
  tags: string[];
  /** «Gemini yozadi»: teglarni ssenariy bilan birga Gemini shu video uchun yozadi (kanal standarti olinmaydi). tags bo'lsa u ustun. */
  geminiTags: boolean;
  /** Video hali tayyorlanmagan: tahrirlash/o'chirish mumkin. */
  editable: boolean;
  deletable: boolean;
  canPublishNow: boolean;
  /** Video tayyor (arxivda), lekin YouTube'ga yuklanmagan: "YouTube'ga yuklash" so'rovini yuborish mumkin. */
  canUploadReady: boolean;
  /** "YouTube'ga yuklash" so'rovi yuborilgan, kompyuter hali bajarmagan. */
  uploadRequested: boolean;
  canRetry: boolean;
  canCancel: boolean;
  canReschedule: boolean;
  canForceUpload: boolean;
  template: string;
  voice: string;
  /** 0 = 16:9, 1 = Shorts 9:16, 2 = Kvadrat 1:1 */
  format: number;
  /** Qo'lda kiritilgan subtitr matni va title (Gemini ishlatilmaydi); null - Gemini yozadi. */
  manualScript: string | null;
  manualTitle: string | null;
  /** Boshlang'ich savol (hook): video aynan shu so'zlar bilan boshlanadi. null - kiritilmagan (eski mavzular yoki o'z matni). */
  hook: string | null;
  /** Tayyor ovoz yuklangan (VoiceStudio ishlatilmaydi). */
  hasAudio: boolean;
  /** Tayyor video fayli kompyuterda bor (agent orqali ko'rish/yuklab olish mumkin). */
  hasVideo: boolean;
  /** Foydalanuvchi yuklagan muqova (ko'rish uchun havola); null - muqovani kompyuter o'zi yaratadi. */
  coverUrl: string | null;
  /** Video bezagi (overlay) id: "" - bezaksiz. */
  overlay: string;
};

/** Mavzu matni qayerdan keladi: Gemini yozadi / subtitr+title qo'lda / qo'lda + tayyor audio. */
export type ScriptSource = "gemini" | "manual" | "audio";

export const FormatText: Record<number, string> = { 0: "Gorizontal 16:9", 1: "Shorts 9:16", 2: "Kvadrat 1:1" };

/** Worker ishga tushishi (ytauto.worker_runs). */
export type WorkerRun = {
  runId: string; startedAt: string; finishedAt: string | null; outcome: string | null; jobId: number | null; message: string | null; trigger: string | null; machine: string | null;
  stats: RunStats | null;
};
export type JobEventRow = { id: number; at: string; level: string; stage: string | null; message: string };
export type JobStageRow = { stage: number; state: number; attempts: number; durationMs: number | null; error: string | null };
export type JobLogs = { id: number; topic: string; status: number; events: JobEventRow[]; stages: JobStageRow[] };

/** Bot boshqaradigan umumiy sozlamalar (online baza, shared_settings.config). Sirlar qaytarilmaydi: faqat "o'rnatilgan"mi. */
export type VoiceProfileCfg = { name: string; model: string; voice: string; language: string; speed: number };
export type BotConfig = {
  /** apiKeys - saqlangan kalitlar tartib bilan (faqat id va qisqa ko'rinish; kalitning o'zi qaytarilmaydi). */
  /** models - router zanjiri: birinchisi asosiy, qolganlari limiti tugasa yoki ishlamasa navbat bilan. model - eski bitta model. */
  gemini: { model: string; models: string[]; temperature: number; useSearchGrounding: boolean; timeoutSec: number; apiKeys: GeminiKeyInfo[] };
  claude: { model: string; timeoutMinutes: number; maxBudgetUsd: number };
  /** Ovoz profillari (asosiy manba shu) va VoiceStudio sozlamalari. profiles bo'sh bo'lsa kompyuterdagi lokal ro'yxat ishlatiladi. */
  voice: { profiles: VoiceProfileCfg[]; settings: { baseUrl: string; startupTimeoutSec: number; requestTimeoutSec: number; chunkChars: number; pauseBetweenChunksSec: number; whisperModel: string; alignTimeoutSec: number } };
  limits: { maxRunAttempts: number; maxQaFixCycles: number; minFreeDiskGb: number; minFreeRamGbForTts: number };
  defaults: { language: string; format: number; template: string; voiceProfile: string };
  youtube: {
    clientId: string; clientSecretSet: boolean; publishTime: string; timeZoneId: string; categoryId: string; regionCode: string;
    madeForKids: boolean; containsSyntheticMedia: boolean; license: string; embeddable: boolean; publicStatsViewable: boolean;
    notifySubscribers: boolean; setRecordingDate: boolean; locationDescription: string; defaultTags: string; defaultDescription: string; minLeadMinutes: number;
  };
  openFilm: { renderWorkers: number; fps: number; loudnessLufs: number; burnSubtitles: boolean; lookFullAfterRender: boolean; renderTimeoutMinutes: number };
  /**
   * Video sifati: bepul manbalardan real rasm/logo/ikonlar, shablon uslub qo'llanmasi va shablonga moslik tekshiruvi.
   * pexelsKeySet/pixabayKeySet - sifatli stok foto kalitlari saqlanganmi (kalitning o'zi qaytarilmaydi).
   */
  visuals: { realMedia: boolean; maxMedia: number; templateStyleGuide: boolean; templateMotion: boolean; styleReview: boolean; minStyleScore: number; pexelsKeySet: boolean; pixabayKeySet: boolean; unsplashKeySet: boolean;
    /** OpenFilm stok qidiruvi: har sahnaga rasm/video nomzodlari, tanlovni Claude qiladi. */
    openFilmStock: boolean; stockImages: number; stockClips: number;
    /** Video paytida jonli manbalar (bazasiz): fotolar (Unsplash, Wikimedia, PD12M, Met, NASA), 3D ikonlar, fonsiz buyumlar, aylanadigan 3D modellar; max3dModels - bitta videoga 3D modellar. */
    liveAssets: boolean; max3dModels: number };
  /** Dizaynli subtitr: so'zma-so'z yonadi; uslub, o'lcham, ibora uzunligi, ranglar va joylashuv. */
  subtitles: SubtitleConfig;
};
export const SUBTITLE_STYLES = ["bold", "box", "clean", "karaoke", "stack", "editorial", "minimal", "marker", "neon"] as const;
export type SubtitleStyle = (typeof SUBTITLE_STYLES)[number];
export type SubtitleConfig = {
  designed: boolean; style: SubtitleStyle; fontScale: number; maxWords: number; uppercase: boolean;
  textColor: string; highlightColor: string; boxColor: string; position: number; font: string;
  /** Sahnalardagi matn (sarlavha, kinetik matn) shrifti; "" - shablon/standart. Subtitrga ta'sir qilmaydi. */
  headlineFont: HeadlineFontId;
};
export const HEADLINE_FONT_IDS = ["", "fraunces", "recursive", "rubik-glitch", "shantell-sans",
  "montserrat", "anton", "poppins", "bangers", "lilita-one", "playfair"] as const;
export type HeadlineFontId = (typeof HEADLINE_FONT_IDS)[number];
/** Saqlangan Gemini kaliti: id (sha256 boshi), qisqa ko'rinish ("AIza…Qx7f") va foydalanuvchi bergan nom. */
export type GeminiKeyInfo = { id: string; hint: string; name: string };
/** Yangi kalit: satr (eski format, nomsiz) yoki kalit + nom. */
export type NewGeminiKey = string | { key: string; name?: string };
/**
 * Saqlashda yuboriladi. gemini.apiKeys - qoldiriladigan kalitlar (id bo'yicha, shu tartibda; name - yangi nomi), newApiKeys -
 * qo'shiladigan yangi kalitlar (nomi bilan).
 * clientSecret bo'sh bo'lsa mavjud sir o'zgarmaydi. visuals.pexelsApiKey/pixabayApiKey/unsplashAccessKey - yangi kalit; bo'sh bo'lsa
 * pexelsKeySet/pixabayKeySet/unsplashKeySet true bo'lganda mavjud kalit qoladi, false bo'lsa o'chiriladi.
 */
export type BotConfigInput = {
  gemini: Omit<BotConfig["gemini"], "apiKeys"> & { apiKeys: (Omit<GeminiKeyInfo, "name"> & { name?: string })[]; newApiKeys?: NewGeminiKey[] };
  limits: BotConfig["limits"];
  defaults: BotConfig["defaults"];
  youtube: BotConfig["youtube"] & { clientSecret?: string };
  openFilm: BotConfig["openFilm"];
  claude: BotConfig["claude"];
  voice: BotConfig["voice"];
  visuals: BotConfig["visuals"] & { pexelsApiKey?: string; pixabayApiKey?: string; unsplashAccessKey?: string };
  subtitles?: BotConfig["subtitles"];
};

export type Catalog = {
  voiceProfiles: string[];
  templates: { name: string; kind: string }[];
  /** Fon musiqasi kutubxonasi (mavzu oynasidagi tanlov uchun). */
  music: MusicCatalog;
  /** Botdan yuklangan, lekin hali birorta kompyuterga tushib o'rnatilmagan shablonlar: tanlab bo'lmaydi, "serverga yuklanmoqda" deb ko'rinadi. */
  pendingTemplates: PendingTemplate[];
  defaults: { voiceProfile: string; template: string; format: number };
  youtube: { publishTime: string; timeZone: string };
  known: boolean; // false — desktop ilova katalogni hali yubormagan (standart qiymatlar)
  /** Kanal bo'yicha shablon/ovoz: ro'yxatlar yuqorida allaqachon shu kanal (va umumiy) bo'yicha filtrlangan. */
  assets?: ChannelAssets;
  /** Shu kanal video bezaklari (yangisi birinchi): mavzu oynasida tanlanadi. */
  overlays?: OverlayItem[];
};

export type OverlayPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";
/** Video bezagi (overlay): shaffof rasm, burchak, kattalik (kadr qisqa tomonining foizi) va montajchi uchun qisqa prompt. */
export type OverlayItem = { id: string; name: string; url: string; position: OverlayPosition; size: number; prompt: string; createdAt: string };
export type OverlayLibrary = { channel: string; items: OverlayItem[]; limits: { min: number; max: number; default: number; maxPerChannel: number; promptMax: number } };

/**
 * Shablon va ovozlarning kanallarga biriktirilishi. channel - mavzular yaratiladigan kanal ('' - kanal ulanmagan);
 * templates/voices - nom → kanal id (yo'q bo'lsa - umumiy, hamma kanalda).
 */
export type ChannelAssets = { channel: string; channels: { id: string; title: string }[]; templates: Record<string, string>; voices: Record<string, string> };

export type State = {
  topics: Topic[]; catalog: Catalog; viewer: { name: string; dev: boolean }; now: string; demo: boolean;
  /** Gemini kaliti bormi: yo'q bo'lsa mavzu qo'shish va AI yordamchi o'chiq, mavjud mavzular muzlatilgan. */
  gemini: { ready: boolean };
  /** guest - qo'shimcha token hisobi: «Hozir chiqarish» va kompyuter boshqaruvi yo'q; hostLabel - token bergan hisob kompyuteri. */
  account: { guest: boolean; hostLabel: string | null };
  /** Faol YouTube kanali (mavzular shu kanalniki; Sozlamalar → YouTube'da almashtiriladi). total - ulangan kanallar soni. */
  /** customCover - kanal telefon bilan tasdiqlangan: mavzuga o'z muqovasini qo'shish mumkin. */
  channel: { id: string; title: string; total: number; customCover?: boolean };
};

// ------------------------------------------------------------------ kanal konteksti
/** Bitta video tahlili. source: "video" - Gemini videoni ko'rib chiqdi; "metadata" - video ochiq emas, faqat sarlavha/tavsif/matn. */
export type VideoInsight = {
  videoId: string; title: string; publishedAt: string; durationSec: number; views: number; likes: number; comments: number; isShort: boolean;
  source: "video" | "metadata";
  summary: string;
  script: { hook: string; structure: string; tone: string; pacing: string; cta: string; transcriptExcerpt: string };
  voice: { gender: string; style: string; pace: string; energy: string };
  montage: { visualStyle: string; editingPace: string; onScreenText: string; transitions: string; music: string };
  subtitles: { present: boolean; style: string };
};

export type ChannelContext = {
  channel: { id: string; title: string; description: string; subscribers: number; videoCount: number; url: string };
  summary: string; niche: string; audience: string; tone: string;
  titlePatterns: string[]; recurringTopics: string[];
  scriptGuidelines: string[]; montageGuidelines: string[]; subtitleGuidelines: string[];
  voice: { gender: "female" | "male" | "unknown"; style: string; pace: string; recommendedProfile: string };
  doList: string[]; avoidList: string[];
  videos: VideoInsight[];
  recentTitles: string[];
  /** Nimadan o'rganilgan: "description" - kanalda hali video yo'q, faqat nomi va tavsifidan (yo'q bo'lsa - videolardan). */
  basis?: "videos" | "description";
};

export type Suggestion = { id: number; forDate: string; topic: string; notes: string; hook: string; reason: string; status: "new" | "accepted" | "dismissed" };

// ------------------------------------------------------------------ auditoriya tahlili (faqat foydalanuvchi bosganda)
/** Auditoriyaga eng yoqqan (layk/izoh) video: Gemini videoni, muqovasini va izohlarini ko'rib chiqqan. */
export type AudienceVideo = {
  videoId: string; title: string; publishedAt: string; durationSec: number; views: number; likes: number; comments: number; isShort: boolean;
  /** (layk + izoh) / ko'rish, foizda. */
  engagement: number;
  source: "video" | "metadata";
  topic: string; whyItWorked: string; titleFormula: string; hook: string;
  thumbnail: string; visualStyle: string; commentThemes: string[];
};
export type AudienceIdea = { title: string; topic: string; notes: string; hook: string; reason: string; thumbnailPrompt: string };
export type AudienceInsights = {
  analyzedAt: string; videosScanned: number;
  /** Aniq, lo'nda xulosalar (o'zbekcha). */
  conclusions: string[];
  audience: string; wants: string[]; avoid: string[]; winningTopics: string[];
  /** Muqova va vizual uslub bo'yicha har taraflama dizayn prompti (inglizcha - rasm modellari uchun). */
  designPrompt: string; designNotes: string[];
  topVideos: AudienceVideo[];
  ideas: AudienceIdea[];
};
export type AudienceState = { status: "none" | "idle" | "running" | "failed"; error: string | null; startedAt: string | null; insights: AudienceInsights | null };

/** Botdagi «Kanal» sahifasi. status "none" - hali tahlil qilinmagan. */
export type ChannelState = {
  connected: boolean; channelTitle: string;
  status: "none" | "idle" | "running" | "failed"; error: string | null; enabled: boolean;
  analyzedAt: string | null; startedAt: string | null;
  context: ChannelContext | null;
  /** Promptlarga qo'shiladigan ixcham matnlar (worker shuni ishlatadi). */
  blocks: { script: string; montage: string; voiceProfile: string } | null;
  suggestions: Suggestion[];
  suggestionsPending: boolean;
  audience: AudienceState;
};

/**
 * «Mening ovozim» (shared_settings['voice.clone']): hisobning ovoz namunasi. status: pending - kompyuter hali VoiceStudio'ga
 * qo'shmagan; ready - qo'shildi (shu ovozda o'qiladi); error - qo'shib bo'lmadi (message). Worker status/message/machine/readyAt ni yozadi.
 */
export type VoiceClone = {
  version: string; profileName: string; model: string; durationSec: number;
  /** Namunada o'qilgan matn (botdagi tayyor matnlardan): VoiceStudio'ga ref_text bo'lib beriladi. Tayyor audio yuklangan bo'lsa - bo'sh. */
  refText: string;
  uploadedAt: string; consentAt: string; consentBy: string;
  status: "pending" | "ready" | "error"; message: string; machine: string | null; readyAt: string | null;
};

/**
 * /api/voice-clone javobi: tanlangan kanal ("" - umumiy) namunasi, umumiy namuna (o'z namunasi bo'lmagan kanallarda ishlatiladi)
 * va har ulangan kanal namunasining qisqa holati (kanal tanlovi va ovoz plitkalari uchun).
 */
export type VoiceCloneOverview = {
  channel: string;
  clone: (VoiceClone & { listenUrl: string | null }) | null;
  shared: (VoiceClone & { listenUrl: string | null }) | null;
  channels: { id: string; title: string; status: VoiceClone["status"] | null; durationSec: number | null; profileName: string | null }[];
  /** Umumiy namunaning VoiceStudio profil nomi (bo'lsa). */
  sharedProfileName: string | null;
};

/** Asosiy hisob yaratgan qo'shimcha token (mehmon videolari ko'rsatilmaydi). */
export type GuestToken = { id: string; label: string; createdAt: string; telegramUsers: number };

export type PromptKey = "script" | "montage";
export type Prompts = Record<PromptKey, string>;

export type NewTopic = {
  topic: string; notes?: string; publishAt?: string /* "YYYY-MM-DD HH:mm" kanal zonasi bo'yicha */; template?: string; format?: number; voice?: string;
  /** Boshlang'ich savol (hook, inglizcha): ixtiyoriy - berilmasa Gemini video matniga qarab o'zi yozadi. */
  hook?: string;
  /** /api/cover orqali yuklangan muqova (faqat telefon bilan tasdiqlangan kanalda). */
  coverPath?: string;
  /** Subtitr (ovozda aytiladigan aniq matn) va title birga beriladi: Gemini chaqirilmaydi. */
  script?: string; title?: string;
  /** /api/audio orqali Storage'ga yuklangan tayyor ovoz yo'li: VoiceStudio chaqirilmaydi (script va title majburiy). */
  audioPath?: string;
  /** Fon musiqasi: "" yoki yo'q - avtomatik, "none" - musiqasiz, aks holda kutubxonadagi trek id. */
  music?: string;
  /** Video teglari: berilsa yuklashda aynan shular (kanal standarti va Gemini o'rniga). */
  tags?: string[];
  /** true - teglarni ssenariy bilan birga Gemini yozadi, kanal standart teglari olinmaydi (tags berilsa e'tiborsiz). */
  geminiTags?: boolean;
  /** Video bezagi: kanal bezaklaridan biri (id); "" yoki yo'q - bezaksiz. */
  overlay?: string;
};

/** UI va AI bir xil amallardan foydalanadi; AI taklifi foydalanuvchi ruxsat bermaguncha bajarilmaydi. */
export type Action =
  | { type: "create_topics"; topics: NewTopic[] }
  | { type: "update_topic"; id: number; topic?: string; notes?: string; hook?: string; publishAt?: string; template?: string; format?: number; voice?: string; script?: string; title?: string; music?: string; coverPath?: string /* "" - muqovani olib tashlash */; tags?: string[] /* [] - avtomatikka qaytarish */; geminiTags?: boolean; overlay?: string /* "" - bezaksiz */ }
  | { type: "delete_topic"; id: number }
  | { type: "publish_now"; id: number }
  | { type: "cancel_publish_now"; id: number }
  | { type: "upload_ready"; id: number }
  | { type: "cancel_upload_ready"; id: number }
  | { type: "update_prompt"; key: PromptKey; text?: string; edits?: { find: string; replace: string }[]; reset?: boolean }
  | { type: "retry"; id: number }
  | { type: "retry_settings"; id: number }
  | { type: "cancel"; id: number }
  | { type: "reschedule"; id: number; publishAt: string }
  | { type: "force_new_upload"; id: number };

export type ActionResult = { ok: boolean; message: string };

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Proposal = { id: string; action: Action; summary: string; preview?: string; error?: string };

/** Worker ishga tushishidagi resurs va hajm statistikasi (desktop yozadi: worker_runs.stats_json). */
export type RunStats = {
  machine: string; at: string; durationSec: number;
  disk: { name: string; path: string; bytes: number }[]; diskTotalBytes: number;
  tools: { name: string; peakRamMb: number; cpuSeconds: number }[];
  system: { totalRamGb: number; peakUsedRamGb: number; diskRoot: string; freeDiskGbStart: number; freeDiskGbEnd: number };
};

/** Kompyuter holati (heartbeat): ytauto.machines. */
export type CheckItem = { name: string; level: "Ok" | "Warning" | "Failed"; message: string };
export type Machine = {
  name: string;
  /** Oxirgi yurak urishi (ilova, worker yoki Task Scheduler poll). */
  lastSeen: string;
  /** lastSeen yaqinda bo'lsa true: kompyuter yoniq va internetga ulangan. */
  online: boolean;
  /** Doimiy agent (Cloudflare tunnel) ishlayapti: bot so'rovlari darhol bajariladi, holat real vaqtda keladi. */
  agent: { live: boolean; seen: string | null };
  app: { open: boolean; seen: string | null };
  worker: { state: "busy" | "idle" | "unknown"; jobId: number | null; detail: string | null; seen: string | null };
  version: string | null;
  /** Botdan "Hozir ishga tushirish" so'rovi yuborilgan, kompyuter hali olmagan. */
  run: { requested: boolean; requestedAt: string | null };
  /** Kerakli dasturlar holati (kompyuter yozadi: shared_settings tools.status.KOMPYUTER). */
  tools: { key: string; name: string; ok: boolean; detail: string }[] | null;
  toolsUpdatedAt: string | null;
  /** stale: tekshiruvdan keyin bot sozlamalari (Gemini, jadval, YouTube) o'zgargan — natija eskirgan. */
  check: { requested: boolean; requestedAt: string | null; finishedAt: string | null; durationSec: number | null; results: CheckItem[]; stale?: boolean };
};

/** Botdan yuklangan shablonlar (ytauto.template_uploads): har kompyuter uchun alohida yozuv. */
export type TemplateUpload = {
  id: number; name: string; kind: "Mp4Reference" | "OpenFilmProject"; machine: string;
  status: "pending" | "downloading" | "importing" | "done" | "error"; progress: number; message: string | null; createdAt: string; size: number;
};
export type PendingTemplate = { name: string; progress: number };
export type PreparedUpload = { groupId: string; path: string; uploadUrl: string };
export type PreparedAudio = { path: string; uploadUrl: string };

/** Shablon (ytauto.templates): "video" - tayyor video avtomatik shablon bo'lgan (fayl yuklanmagan), "upload" - bot orqali yuklangan. */
export type TemplateItem = { machine: string; name: string; kind: string; size: number; addedAt: string | null; source: "video" | "upload"; notes: string };

/** Ovoz ma'lumotlari (kompyuter bo'yicha): VoiceStudio dvigatellari va ovoz profillari. */
export type VoiceEngine = { id: string; displayName: string; available: boolean; usable: boolean; reason: string | null; voices: string[]; installedModels: string[]; knownModels: string[]; supportsCloning: boolean };
export type VoiceInfo = {
  machine: string; fetchedAtUtc: string | null; voiceStudioVersion: string; updatedAtUtc: string;
  engines: VoiceEngine[]; profiles: { name: string; model: string; voice: string; language: string; speed: number }[]; defaultProfile: string;
};

/** Fon musiqasi (shared_settings['music.library']): bot ro'yxatdan tanlaydi, server Storage'ga yuklaydi, desktop videoga qo'yadi. */
export type MusicTrack = {
  id: string; title: string; creator: string; license: string; licenseVersion: string; licenseUrl: string; landingUrl: string;
  durationSec: number; genres: string[]; attribution: string; addedAt: string;
  /** previewUrl - asl manba (tinglash uchun); url - Storage'dagi nusxa (desktop yuklab oladi), urlExpiresAt - havola muddati. */
  previewUrl: string; storagePath: string; url: string; urlExpiresAt: string;
  /** Qaysi YouTube kanallarining musiqasi (bir trek bir nechta kanalda). Bo'sh yoki yo'q - umumiy trek. */
  channels?: string[];
};
/**
 * topics - har mavzuning o'z tanlovi (mavzu id → trek id yoki "none" = musiqasiz). Yo'q bo'lsa - avtomatik (yoqilgan bo'lsa
 * kutubxonadan navbat bilan). Bazaga ustun qo'shilmadi: jonli bazani migratsiyasiz ishlaydi, eski desktop'lar buzilmaydi.
 */
export type MusicLibrary = { enabled: boolean; volume: number; tracks: MusicTrack[]; topics?: Record<string, string> };
/** Brauzerga: kutubxona + qaysi kanal uchun ko'rsatilayotgani ("" - kanal ulanmagan). */
export type MusicView = MusicLibrary & { channel: string; channelTitle: string };
/**
 * Mavzu oynasi / AI / MCP uchun: so'rov kanali ishlatadigan treklar (kanalning o'zi, bo'lmasa umumiy).
 * own - kanalning o'z treklari bor.
 */
export type MusicCatalog = { enabled: boolean; own: boolean; tracks: { id: string; title: string; creator: string; durationSec: number; genres: string[] }[] };
/** Openverse qidiruv natijasi (brauzer to'g'ridan-to'g'ri oladi). */
export type MusicCandidate = { id: string; title: string; creator: string; license: string; licenseVersion: string; durationSec: number; genres: string[]; previewUrl: string; landingUrl: string };
