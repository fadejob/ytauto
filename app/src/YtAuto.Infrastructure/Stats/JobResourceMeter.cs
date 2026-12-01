using System.Diagnostics;
using YtAuto.Core.Pipeline;

namespace YtAuto.Infrastructure.Stats;

/// <summary>
/// Bitta video davomida worker va u ishga tushirgan barcha jarayonlar (VoiceStudio, OpenFilm, render, Python, Claude Code...)
/// sarflagan CPU vaqti va RAM×vaqt (GB·soniya). Har ~2 soniyada namuna olinadi: har jarayon uchun CPU o'sishi (birinchi ko'rilgan
/// qiymatdan, video boshlanganidan keyin tug'ilgan jarayon uchun 0 dan) yig'iladi. Juda qisqa (2 soniyadan kam) jarayonlar
/// qisman ko'rinmasligi mumkin - bu taxminiy, lekin video xarajatini server narxiga solishtirish uchun yetarli.
/// </summary>
public sealed class JobResourceMeter : IJobResourceMeter
{
    private readonly Timer _timer;
    private readonly object _gate = new();
    private readonly DateTime _startLocal = DateTime.Now;
    private readonly Dictionary<int, (double Base, double Last)> _cpu = new();
    private readonly Stopwatch _sw = Stopwatch.StartNew();
    private double _lastAt;
    private double _ramGbSec, _peakMb;
    private bool _sampling, _stopped;

    public JobResourceMeter()
    {
        Sample();
        _timer = new Timer(_ => Sample(), null, TimeSpan.FromSeconds(2), TimeSpan.FromSeconds(2));
    }

    private void Sample()
    {
        lock (_gate)
        {
            if (_sampling || _stopped) return;
            _sampling = true;
        }
        try
        {
            var mine = RunStatsSampler.Descendants(Environment.ProcessId);
            double ramMb = 0;
            var seen = new List<(int Pid, double Cpu, bool Fresh)>();
            foreach (var p in Process.GetProcesses())
            {
                try
                {
                    if (!mine.Contains(p.Id)) continue;
                    ramMb += p.WorkingSet64 / 1048576.0;
                    bool fresh;
                    try { fresh = p.StartTime >= _startLocal; } catch { fresh = false; }
                    seen.Add((p.Id, p.TotalProcessorTime.TotalSeconds, fresh));
                }
                catch { /* jarayon tugab qolgan yoki kirish rad etilgan */ }
                finally { p.Dispose(); }
            }
            lock (_gate)
            {
                var now = _sw.Elapsed.TotalSeconds;
                var dt = now - _lastAt;
                _lastAt = now;
                _ramGbSec += ramMb / 1024.0 * dt;
                _peakMb = Math.Max(_peakMb, ramMb);
                foreach (var (pid, cpu, fresh) in seen)
                {
                    if (_cpu.TryGetValue(pid, out var v)) _cpu[pid] = (v.Base, Math.Max(v.Last, cpu));
                    else _cpu[pid] = (fresh ? 0 : cpu, cpu);
                }
            }
        }
        catch { }
        finally { lock (_gate) _sampling = false; }
    }

    public (double CpuSeconds, double RamGbSeconds, double PeakRamMb) Stop()
    {
        _timer.Dispose();
        Sample();
        lock (_gate)
        {
            _stopped = true;
            return (_cpu.Values.Sum(v => Math.Max(0, v.Last - v.Base)), _ramGbSec, _peakMb);
        }
    }

    public void Dispose() => _timer.Dispose();
}
