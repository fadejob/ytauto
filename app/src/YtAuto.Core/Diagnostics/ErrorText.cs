using System.Data.Common;
using System.Net;
using System.Net.Sockets;

namespace YtAuto.Core.Diagnostics;

/// <summary>
/// Server, baza va tarmoq xatolarini foydalanuvchi va log uchun tushunarli o'zbekcha xabarga aylantiradi.
/// Masalan Npgsql'ning "Exception while reading from stream" o'rniga — "Baza (Supabase) javob bermadi: ...".
/// Tanish bo'lmagan xatoda asl xabar o'zgarishsiz qaytadi (ma'lumot yo'qolmaydi).
/// </summary>
public static class ErrorText
{
    private const string Net = "internet sekin yoki uzilgan";

    /// <summary>Xatoning qisqa, aniq tavsifi (bitta qator). Ichki xatolar ham ko'rib chiqiladi.</summary>
    public static string Describe(Exception e)
    {
        for (var x = e; x is not null; x = x.InnerException)
        {
            var d = DescribeOne(x);
            if (d is not null) return d;
        }
        if ((e is DbException || HasInner<DbException>(e)) && (e is IOException || HasInner<IOException>(e)))
            return $"Baza (Supabase) bilan aloqa uzildi — {Net}.";
        return e.Message.Trim();
    }

    /// <summary>
    /// Vaqtinchalik xato (tarmoq uzilishi, vaqt tugashi, server band yoki qayta ishga tushmoqda): bir necha daqiqadan keyin
    /// qayta urinish mantiqli. Kirish rad etilgani, ruxsat yo'qligi kabi doimiy xatolar - false.
    /// </summary>
    public static bool IsTransient(Exception e)
    {
        for (var x = e; x is not null; x = x.InnerException)
        {
            switch (x)
            {
                case DbException db when db.SqlState is { } st: return st.StartsWith("08") || st.StartsWith("57P") || st == "53300" || st == "57014";
                case DbException db when db.IsTransient: return true;
                case SocketException or TimeoutException or IOException: return true;
                case HttpRequestException h when h.StatusCode is null && h.InnerException is not null: return true;
                case HttpRequestException h: return (int)h.StatusCode!.Value >= 500 || h.StatusCode == HttpStatusCode.TooManyRequests || h.StatusCode == HttpStatusCode.RequestTimeout;
                case TaskCanceledException: return true; // HttpClient timeout
            }
        }
        return false;
    }

    private static string? DescribeOne(Exception x) => x switch
    {
        DbException db when db.SqlState is { } st => DescribeSqlState(st, db.Message),
        DbException db when HasInner<TimeoutException>(db) => db.Message.Contains("reading", StringComparison.OrdinalIgnoreCase)
            ? $"Baza (Supabase) javob bermadi: javobni kutish vaqti tugadi — {Net}."
            : $"Bazaga (Supabase) ulanib bo'lmadi: ulanish vaqti tugadi — {Net}.",
        DbException db when HasInner<SocketException>(db) || HasInner<IOException>(db) => null, // ichki tarmoq xatosi aniqroq tavsiflanadi
        DbException db when db.Message.Contains("timed out", StringComparison.OrdinalIgnoreCase)
            => $"Bazaga (Supabase) ulanib bo'lmadi: ulanish vaqti tugadi — {Net}.",
        DbException db when db.Message.Contains("reading from stream", StringComparison.OrdinalIgnoreCase)
            => $"Baza (Supabase) bilan aloqa uzildi — {Net}.",
        SocketException s => DescribeSocket(s),
        // O'z xabari bor bo'lsa (masalan "unsplash 403") manba saqlanadi; standart "Response status code ..." matni almashtiriladi.
        HttpRequestException h when h.StatusCode is { } code => h.Message.StartsWith("Response status code", StringComparison.Ordinal)
            ? DescribeHttp((int)code) : $"{FirstLine(h.Message)}: {DescribeHttp((int)code)}",
        HttpRequestException h when h.HttpRequestError == HttpRequestError.NameResolutionError
            => "Server manzili topilmadi (DNS javob bermadi): internet ulanishini tekshiring.",
        TaskCanceledException t when t.InnerException is TimeoutException || !t.CancellationToken.IsCancellationRequested
            => $"So'rov vaqti tugadi: server javob bermadi — {Net}.",
        TimeoutException => $"Vaqt tugadi: server javob bermadi — {Net}.",
        IOException io when io.InnerException is null && io.Message.Contains("transport connection", StringComparison.OrdinalIgnoreCase)
            => $"Server bilan aloqa uzildi — {Net}.",
        _ => null,
    };

    private static string DescribeSocket(SocketException s) => s.SocketErrorCode switch
    {
        SocketError.HostNotFound or SocketError.TryAgain or SocketError.NoData
            => "Server manzili topilmadi (DNS javob bermadi): internet ulanishini tekshiring.",
        SocketError.ConnectionRefused => "Server ulanishni rad etdi: server ishlamayapti yoki port yopiq.",
        SocketError.ConnectionReset or SocketError.ConnectionAborted or SocketError.Shutdown
            => $"Server bilan aloqa uzildi — {Net}.",
        SocketError.TimedOut => $"Serverga ulanish vaqti tugadi — {Net}.",
        SocketError.NetworkUnreachable or SocketError.HostUnreachable or SocketError.NetworkDown
            => "Internet yo'q: tarmoqqa ulanib bo'lmadi.",
        _ => $"Tarmoq xatosi ({s.SocketErrorCode}) — {Net}.",
    };

    private static string DescribeSqlState(string st, string message) => st switch
    {
        "28P01" or "28000" => "Bazaga kirish rad etildi: ulanish ma'lumotlari eskirgan yoki noto'g'ri (ilovada «Sozlash»ni qayta bajaring).",
        "53300" => "Bazada bo'sh ulanish qolmagan (limit to'lgan) — birozdan keyin qayta uriniladi.",
        "57P01" or "57P02" or "57P03" => "Baza serveri vaqtincha ishlamayapti (qayta ishga tushmoqda) — birozdan keyin qayta uriniladi.",
        "57014" => "Baza so'rovi vaqt limitidan oshib bekor qilindi.",
        "42501" => "Bazada bu amalga ruxsat yo'q: hisob huquqlari yetarli emas.",
        "3D000" or "42P01" or "3F000" => "Baza tuzilmasi eski yoki topilmadi: botda «npm run db:migrate» bajarilishi kerak.",
        _ when st.StartsWith("08") => $"Baza bilan aloqa uzildi — {Net}.",
        _ => $"Baza xatosi ({st}): {FirstLine(message)}",
    };

    private static string DescribeHttp(int code) => code switch
    {
        400 => "Server so'rovni qabul qilmadi (400): yuborilgan ma'lumot noto'g'ri.",
        401 or 403 => $"Server ruxsat bermadi ({code}): kalit yoki token yaroqsiz yoki muddati o'tgan.",
        404 => "Server manzili topilmadi (404).",
        408 => $"Server so'rovni kutib charchadi (408) — {Net}.",
        429 => "Server so'rovlar limitiga yetdi (429) — keyinroq qayta uriniladi.",
        >= 500 => $"Server ichki xatosi ({code}): muammo server tomonda, keyinroq qayta uriniladi.",
        _ => $"Server {code} javob qaytardi.",
    };

    private static bool HasInner<T>(Exception e) where T : Exception
    {
        for (var x = e.InnerException; x is not null; x = x.InnerException) if (x is T) return true;
        return false;
    }

    private static string FirstLine(string s)
    {
        var i = s.IndexOfAny(['\r', '\n']);
        return (i < 0 ? s : s[..i]).Trim();
    }
}
