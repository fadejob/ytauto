using System.Text.RegularExpressions;
using YtAuto.Core.Domain;

namespace YtAuto.Core.Pipeline;

/// <summary>
/// Vazifadagi shablon topilmasa (o'chirilgan, nomi o'zgargan yoki fayli yo'q) video to'xtamaydi: zaxira shablon tanlanadi.
/// Tartib: (1) nomi o'xshash ishlaydigan shablon ("Story" → "New story design"); (2) standart shablon (Defaults.Template);
/// (3) shablonsiz - standart dizayn. Tasodifiy boshqa shablon olinmaydi: shablonlar ro'yxati hamma kanallar uchun umumiy, boshqa kanalning
/// uslubi (masalan "Money") hikoya kanaliga tushib qolmasin.
/// </summary>
public static class TemplateFallback
{
    /// <summary>Shablon ishlatsa bo'ladimi: ro'yxatda bor va fayli joyida.</summary>
    public static bool Usable(TemplateDefinition? t) => t switch
    {
        null => false,
        { Kind: TemplateKind.None } => true,
        { Kind: TemplateKind.OpenFilmProject } => File.Exists(Path.Combine(t.Path, "film.html")),
        { Kind: TemplateKind.Mp4Reference } => File.Exists(t.Path),
        _ => true,
    };

    /// <summary>
    /// Vazifa shablonini tekshiradi. Shablon nomi bo'sh yoki ishlaydigan bo'lsa - o'zgarmaydi (null). Aks holda zaxira: nomi va sababi;
    /// Name "" - shablonsiz davom etiladi.
    /// </summary>
    public static (TemplateDefinition? Template, string Reason)? Resolve(string requested, AppSettings s)
    {
        if (string.IsNullOrWhiteSpace(requested)) return null;
        var found = s.FindTemplate(requested);
        if (Usable(found)) return null;
        var why = found is null ? $"«{requested}» shabloni topilmadi" : $"«{requested}» shablonining fayli yo'q";
        var usable = s.Templates.Where(t => Usable(t) && !string.Equals(t.Name, requested, StringComparison.OrdinalIgnoreCase)).ToList();

        var want = Words(requested);
        var similar = usable
            .Select(t => (t, Score: Words(t.Name).Count(want.Contains)))
            .Where(x => x.Score > 0)
            .OrderByDescending(x => x.Score).ThenBy(x => x.t.Name.Length)
            .Select(x => x.t).FirstOrDefault();
        if (similar is not null) return (similar, $"{why} - nomi o'xshash «{similar.Name}» ishlatildi");

        var def = s.FindTemplate(s.Defaults.Template ?? "");
        if (def is not null && Usable(def) && !string.Equals(def.Name, requested, StringComparison.OrdinalIgnoreCase))
            return (def, $"{why} - standart shablon «{def.Name}» ishlatildi");

        return (null, $"{why} - shablonsiz (standart dizayn) davom etildi");
    }

    private static readonly HashSet<string> Stop = new(StringComparer.OrdinalIgnoreCase) { "new", "design", "template", "shablon", "the", "v2", "copy" };

    /// <summary>Nomdagi ma'noli so'zlar (raqamli "#12 ..." tayyor-video shablonlari ham so'zlar bo'yicha solishtiriladi).</summary>
    private static HashSet<string> Words(string name) =>
        Regex.Split(name.ToLowerInvariant(), "[^a-z0-9а-яёўқғҳ]+").Where(w => w.Length >= 3 && !Stop.Contains(w)).ToHashSet();
}
