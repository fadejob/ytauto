using System.Net;
using System.Net.Sockets;
using Npgsql;
using YtAuto.Infrastructure;

namespace YtAuto.Tests;

public class ErrorTextTests
{
    [Fact]
    public void NpgsqlReadTimeout_IsDescribedAsDatabaseNotResponding()
    {
        var e = new NpgsqlException("Exception while reading from stream", new TimeoutException("Timeout during reading attempt"));
        var text = ErrorText.Describe(e);
        Assert.Contains("Baza (Supabase) javob bermadi", text);
        Assert.DoesNotContain("Exception while reading", text);
        Assert.True(ErrorText.IsTransient(e));
    }

    [Fact]
    public void NpgsqlConnectTimeout_IsDescribedAsConnectFailure()
    {
        var e = new NpgsqlException("The operation has timed out", new TimeoutException("The operation has timed out."));
        Assert.Contains("ulanish vaqti tugadi", ErrorText.Describe(e));
        Assert.True(ErrorText.IsTransient(e));
    }

    [Fact]
    public void WrappedStartupError_KeepsClearReasonAndIsTransient()
    {
        // AppServices bazaga ulanolmaganda shunday o'raydi - kunlik ish qayta urinishi uchun ichki sabab ko'rinishi shart.
        var e = new InvalidOperationException("Online bazaga ulanib bo'lmadi", new NpgsqlException("Exception while reading from stream",
            new IOException("Unable to read data from the transport connection", new SocketException((int)SocketError.ConnectionReset))));
        Assert.Contains("aloqa uzildi", ErrorText.Describe(e));
        Assert.True(ErrorText.IsTransient(e));
    }

    [Fact]
    public void DnsFailure_IsDescribedAsHostNotFound()
    {
        var e = new HttpRequestException("No such host is known.", new SocketException((int)SocketError.HostNotFound));
        Assert.Contains("DNS", ErrorText.Describe(e));
        Assert.True(ErrorText.IsTransient(e));
    }

    [Fact]
    public void AuthFailure_IsPermanent()
    {
        var e = new PostgresException("password authentication failed", "FATAL", "FATAL", "28P01");
        Assert.Contains("kirish rad etildi", ErrorText.Describe(e));
        Assert.False(ErrorText.IsTransient(e));
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, true, "429")]
    [InlineData(HttpStatusCode.BadGateway, true, "502")]
    [InlineData(HttpStatusCode.Unauthorized, false, "401")]
    public void HttpStatus_IsDescribedWithCode(HttpStatusCode code, bool transient, string expected)
    {
        var e = new HttpRequestException("Response status code does not indicate success", null, code);
        Assert.Contains(expected, ErrorText.Describe(e));
        Assert.Equal(transient, ErrorText.IsTransient(e));
    }

    [Fact]
    public void UnknownError_KeepsOriginalMessage()
    {
        var e = new InvalidOperationException("Shablon topilmadi: ovoz.wav");
        Assert.Equal("Shablon topilmadi: ovoz.wav", ErrorText.Describe(e));
        Assert.False(ErrorText.IsTransient(e));
    }

    [Fact]
    public void HttpErrorWithOwnMessage_KeepsSource()
    {
        var e = new HttpRequestException("unsplash 403", null, HttpStatusCode.Forbidden);
        var text = ErrorText.Describe(e);
        Assert.StartsWith("unsplash 403:", text);
        Assert.Contains("ruxsat bermadi", text);
    }

    [Fact]
    public void HttpErrorWithoutInner_KeepsOriginalText()
    {
        var e = new HttpRequestException("VoiceStudio o'rnatish holatini qaytarmadi.");
        Assert.Equal("VoiceStudio o'rnatish holatini qaytarmadi.", ErrorText.Describe(e));
    }

    [Fact]
    public void RollingFileLog_CreatesFolderOnlyOnFirstWrite()
    {
        using var t = new TempDir();
        var dir = Path.Combine(t.Path, "records", "job-44");
        var log = new RollingFileLog(Path.Combine(dir, "job.log"));
        Assert.False(Directory.Exists(dir)); // faqat ochilgan log bo'sh papka qoldirmaydi
        log.Write("INFO", null, "salom");
        Assert.True(File.Exists(Path.Combine(dir, "job.log")));
    }
}
