import os from 'node:os';
import { spawn } from 'node:child_process';

const PLATFORM = process.platform;

let prevCpuTimes = null;
let prevNetTotals = null;
let prevNetTs = 0;

// ---------- CPU ----------

function readCpuTimes() {
  const cpus = os.cpus() || [];
  return cpus.map((c) => {
    const t = c.times;
    const idle = t.idle;
    const total = t.user + t.nice + t.sys + t.idle + t.irq;
    return { idle, total };
  });
}

function diffCpu(prev, curr) {
  if (!prev || prev.length !== curr.length) {
    return curr.map(() => 0);
  }
  return curr.map((c, i) => {
    const p = prev[i];
    const idleDelta = c.idle - p.idle;
    const totalDelta = c.total - p.total;
    if (totalDelta <= 0) return 0;
    const used = 1 - idleDelta / totalDelta;
    return Math.max(0, Math.min(1, used)) * 100;
  });
}

export function initBaseline() {
  prevCpuTimes = readCpuTimes();
  prevNetTotals = null;
  prevNetTs = 0;
}

function collectCpu() {
  const curr = readCpuTimes();
  const perCore = diffCpu(prevCpuTimes, curr);
  prevCpuTimes = curr;
  const total =
    perCore.length === 0
      ? 0
      : perCore.reduce((a, b) => a + b, 0) / perCore.length;
  const loadAvg = os.loadavg();
  return { total, perCore, loadAvg };
}

// ---------- Memory ----------

function collectMem() {
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  return { total, free, used, usedPct: total ? (used / total) * 100 : 0 };
}

// ---------- Shell helper ----------

function runOnce(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let done = false;
    const timeoutMs = opts.timeout ?? 4000;
    let timer = null;
    let child;
    try {
      child = spawn(cmd, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      resolve({ ok: false, stdout: '', stderr: String(e), code: -1 });
      return;
    }
    const finish = (result) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      try {
        child.kill();
      } catch {}
      resolve(result);
    };
    timer = setTimeout(() => finish({ ok: false, stdout: out, stderr: 'timeout', code: -1 }), timeoutMs);
    child.stdout.on('data', (b) => {
      out += b.toString('utf8');
    });
    child.stderr.on('data', (b) => {
      err += b.toString('utf8');
    });
    child.on('error', (e) => finish({ ok: false, stdout: out, stderr: String(e), code: -1 }));
    child.on('close', (code) => finish({ ok: code === 0, stdout: out, stderr: err, code }));
  });
}

// ---------- Windows: combined PowerShell probe ----------

const WIN_PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue';
$drives = Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -ne $null -or $_.Free -ne $null } | ForEach-Object {
  $u = [int64]([double]($_.Used) + 0); $f = [int64]([double]($_.Free) + 0);
  [PSCustomObject]@{ name = ($_.Name + ':'); used = $u; free = $f; total = ($u + $f) }
};
$net = Get-NetAdapterStatistics | Where-Object { $_.ReceivedBytes -gt 0 -or $_.SentBytes -gt 0 } | ForEach-Object {
  [PSCustomObject]@{ name = $_.Name; rx = [int64]$_.ReceivedBytes; tx = [int64]$_.SentBytes }
};
$procs = Get-Process | Sort-Object -Property WorkingSet64 -Descending | Select-Object -First 5 | ForEach-Object {
  [PSCustomObject]@{ pid = $_.Id; name = $_.ProcessName; cpu = [double]($_.CPU + 0); mem = [int64]$_.WorkingSet64 }
};
$payload = [PSCustomObject]@{ disks = @($drives); net = @($net); procs = @($procs) };
$payload | ConvertTo-Json -Compress -Depth 5
`;

async function collectWindowsExtras() {
  const r = await runOnce(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', WIN_PS_SCRIPT],
    { timeout: 3500 },
  );
  if (!r.ok || !r.stdout.trim()) return { disks: [], net: [], procs: [] };
  try {
    const data = JSON.parse(r.stdout);
    const disks = (Array.isArray(data.disks) ? data.disks : [data.disks])
      .filter(Boolean)
      .filter((d) => d && (d.total > 0 || d.used > 0));
    const net = (Array.isArray(data.net) ? data.net : [data.net]).filter(Boolean);
    const procs = (Array.isArray(data.procs) ? data.procs : [data.procs]).filter(Boolean);
    return { disks, net, procs };
  } catch {
    return { disks: [], net: [], procs: [] };
  }
}

// ---------- Linux/Mac collectors ----------

function parseDfLinux(out) {
  const lines = out.trim().split(/\r?\n/).slice(1);
  const seen = new Set();
  const disks = [];
  for (const line of lines) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 6) continue;
    const fs = cols[0];
    const total = Number(cols[1]) * 1024;
    const used = Number(cols[2]) * 1024;
    const free = Number(cols[3]) * 1024;
    const mount = cols.slice(5).join(' ');
    if (!fs.startsWith('/dev/')) continue;
    if (seen.has(mount)) continue;
    seen.add(mount);
    disks.push({ name: mount, used, free, total });
    if (disks.length >= 6) break;
  }
  return disks;
}

function parseProcNetDev(out) {
  const lines = out.trim().split(/\r?\n/).slice(2);
  const nets = [];
  for (const line of lines) {
    const [name, rest] = line.split(':');
    if (!name || !rest) continue;
    const cols = rest.trim().split(/\s+/);
    const rx = Number(cols[0]);
    const tx = Number(cols[8]);
    if (name.trim() === 'lo') continue;
    if (rx === 0 && tx === 0) continue;
    nets.push({ name: name.trim(), rx, tx });
  }
  return nets;
}

function parsePsTop(out) {
  const lines = out.trim().split(/\r?\n/).slice(1);
  return lines.slice(0, 5).map((line) => {
    const cols = line.trim().split(/\s+/);
    const pid = Number(cols[0]);
    const cpu = Number(cols[1]);
    const rss = Number(cols[3]) * 1024;
    const name = cols.slice(4).join(' ');
    return { pid, name, cpu, mem: rss };
  });
}

async function collectUnixExtras() {
  const probes = await Promise.all([
    runOnce('df', ['-Pk'], { timeout: 1500 }),
    runOnce(
      'sh',
      ['-c', PLATFORM === 'darwin' ? 'netstat -ibn' : 'cat /proc/net/dev'],
      { timeout: 1500 },
    ),
    runOnce(
      'ps',
      PLATFORM === 'darwin'
        ? ['-Ao', 'pid,pcpu,pmem,rss,comm']
        : ['-eo', 'pid,pcpu,pmem,rss,comm', '--sort=-pcpu'],
      { timeout: 1500 },
    ),
  ]);

  const disks = probes[0].ok ? parseDfLinux(probes[0].stdout) : [];

  let net = [];
  if (probes[1].ok) {
    if (PLATFORM === 'darwin') {
      const lines = probes[1].stdout.trim().split(/\r?\n/).slice(1);
      const byName = new Map();
      for (const line of lines) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 10) continue;
        const name = cols[0];
        const rx = Number(cols[6]);
        const tx = Number(cols[9]);
        if (Number.isNaN(rx) || Number.isNaN(tx)) continue;
        if (name === 'lo0') continue;
        if (byName.has(name)) continue;
        byName.set(name, { name, rx, tx });
      }
      net = [...byName.values()];
    } else {
      net = parseProcNetDev(probes[1].stdout);
    }
  }

  let procs = [];
  if (probes[2].ok) {
    let out = probes[2].stdout;
    if (PLATFORM === 'darwin') {
      const lines = out.trim().split(/\r?\n/);
      const header = lines[0];
      const sorted = lines
        .slice(1)
        .sort((a, b) => {
          const ac = Number(a.trim().split(/\s+/)[1]);
          const bc = Number(b.trim().split(/\s+/)[1]);
          return bc - ac;
        });
      out = [header, ...sorted].join('\n');
    }
    procs = parsePsTop(out);
  }
  return { disks, net, procs };
}

// ---------- Aggregator ----------

function aggregateNetwork(nets) {
  let rx = 0;
  let tx = 0;
  for (const n of nets) {
    rx += Number.isFinite(n.rx) ? n.rx : 0;
    tx += Number.isFinite(n.tx) ? n.tx : 0;
  }
  return { rx, tx };
}

function rateNetwork(curr) {
  const now = Date.now();
  if (!prevNetTotals || !prevNetTs) {
    prevNetTotals = curr;
    prevNetTs = now;
    return { rxRate: 0, txRate: 0, rxTotal: curr.rx, txTotal: curr.tx };
  }
  const elapsed = Math.max(0.001, (now - prevNetTs) / 1000);
  const rxRate = Math.max(0, (curr.rx - prevNetTotals.rx) / elapsed);
  const txRate = Math.max(0, (curr.tx - prevNetTotals.tx) / elapsed);
  prevNetTotals = curr;
  prevNetTs = now;
  return { rxRate, txRate, rxTotal: curr.rx, txTotal: curr.tx };
}

export async function collect() {
  const cpu = collectCpu();
  const mem = collectMem();
  const extras =
    PLATFORM === 'win32' ? await collectWindowsExtras() : await collectUnixExtras();
  const netAgg = aggregateNetwork(extras.net);
  const netRate = rateNetwork(netAgg);
  return {
    cpu,
    mem,
    disks: extras.disks,
    netRate,
    netInterfaces: extras.net,
    procs: extras.procs,
    host: {
      hostname: os.hostname(),
      platform: PLATFORM,
      arch: os.arch(),
      release: os.release(),
      uptime: os.uptime(),
    },
  };
}
