import {
  FG,
  RESET,
  BOLD,
  DIM,
  SCREEN,
  severityColor,
} from './colors.js';
import {
  bytes,
  bytesRate,
  percent,
  pad,
  padL,
  trunc,
  fitRight,
  fitLeft,
  durationFromSec,
  isoUtc,
} from './format.js';

const BOX = {
  h: '─',
  v: '│',
  tl: '┌',
  tr: '┐',
  bl: '└',
  br: '┘',
  lt: '├',
  rt: '┤',
  cross: '┼',
};

const BAR_FULL = '▓';
const BAR_EMPTY = '░';

const C = FG;
const ACCENT = C.amber;
const PRIMARY = C.cyan;
const LABEL = C.amberDim;
const FRAME = C.grayDim;
const TEXT = C.bone;
const MUTED = C.gray;

// -- Primitive components --

export function makeBar(pct, width) {
  if (width <= 0) return '';
  const clamped = Math.max(0, Math.min(100, pct));
  const filled = Math.round((clamped / 100) * width);
  const empty = width - filled;
  const color = severityColor(clamped);
  return color + BAR_FULL.repeat(filled) + FRAME + BAR_EMPTY.repeat(empty) + RESET;
}

function boxTop(width, title) {
  const inner = width - 2;
  const lbl = title ? ' ' + title + ' ' : '';
  const lblColored = title ? ACCENT + BOLD + lbl + RESET + FRAME : '';
  const remaining = inner - 1 - lbl.length;
  const right = remaining > 0 ? BOX.h.repeat(remaining) : '';
  return FRAME + BOX.tl + BOX.h + lblColored + right + BOX.tr + RESET;
}

function boxBottom(width) {
  return FRAME + BOX.bl + BOX.h.repeat(width - 2) + BOX.br + RESET;
}

function boxLine(width, content) {
  const inner = width - 4;
  const padded = padVisible(content, inner);
  return FRAME + BOX.v + RESET + ' ' + padded + ' ' + FRAME + BOX.v + RESET;
}

function visibleLen(s) {
  return s.replace(/\x1b\[[0-9;]*m/g, '').length;
}

function padVisible(s, n) {
  const v = visibleLen(s);
  if (v >= n) return s;
  return s + ' '.repeat(n - v);
}

function truncVisible(s, n) {
  if (visibleLen(s) <= n) return s;
  let out = '';
  let count = 0;
  let i = 0;
  while (i < s.length && count < n - 1) {
    if (s[i] === '\x1b' && s[i + 1] === '[') {
      const end = s.indexOf('m', i);
      if (end > -1) {
        out += s.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    out += s[i];
    count++;
    i++;
  }
  return out + '…' + RESET;
}

// -- Panels --

function panel(title, lines, width, targetHeight) {
  const out = [boxTop(width, title)];
  for (const line of lines) {
    out.push(boxLine(width, line));
  }
  while (out.length < targetHeight - 1) {
    out.push(boxLine(width, ''));
  }
  out.push(boxBottom(width));
  return out;
}

const SPARK_LEVELS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

function sparkChar(pct) {
  const clamped = Math.max(0, Math.min(100, pct));
  const idx = Math.min(
    SPARK_LEVELS.length - 1,
    Math.floor((clamped / 100) * SPARK_LEVELS.length),
  );
  return SPARK_LEVELS[idx];
}

function renderCoreStrip(cores, width) {
  // Map each core to a single block char colored by severity.
  let s = '';
  for (let i = 0; i < cores.length && i < width; i++) {
    s += severityColor(cores[i]) + sparkChar(cores[i]);
  }
  return s + RESET;
}

function panelCpu(data, width, height) {
  const lines = [];
  const cpuColor = severityColor(data.cpu.total);
  const inner = width - 4;

  const barW = Math.max(8, inner - 14);
  lines.push(
    LABEL +
      'TOTAL ' +
      RESET +
      makeBar(data.cpu.total, barW) +
      ' ' +
      cpuColor +
      BOLD +
      percent(data.cpu.total) +
      RESET,
  );

  // Load average (Unix) or core count (Windows)
  const la = data.cpu.loadAvg;
  if (la && la.some((x) => x > 0)) {
    lines.push(
      LABEL +
        'LOAD  ' +
        RESET +
        TEXT +
        la.map((x) => x.toFixed(2)).join('  ') +
        MUTED +
        '   ' +
        data.cpu.perCore.length +
        ' cores' +
        RESET,
    );
  } else {
    lines.push(
      LABEL + 'CORES ' + TEXT + data.cpu.perCore.length + RESET + MUTED + ' logical' + RESET,
    );
  }

  lines.push('');

  // Per-core strip(s) — wrap to inner width
  const cores = data.cpu.perCore;
  const stripW = inner - 6;
  const numStrips = Math.ceil(cores.length / stripW);
  for (let s = 0; s < numStrips; s++) {
    const chunk = cores.slice(s * stripW, (s + 1) * stripW);
    const label = s === 0 ? LABEL + 'CORE  ' + RESET : LABEL + '      ' + RESET;
    lines.push(label + renderCoreStrip(chunk, stripW));
  }

  // Highest-utilization core for context
  if (cores.length > 0) {
    let maxIdx = 0;
    for (let i = 1; i < cores.length; i++) if (cores[i] > cores[maxIdx]) maxIdx = i;
    const maxV = cores[maxIdx];
    lines.push(
      LABEL +
        'PEAK  ' +
        RESET +
        MUTED +
        'core ' +
        RESET +
        TEXT +
        padL(maxIdx, 2) +
        MUTED +
        '   @ ' +
        RESET +
        severityColor(maxV) +
        percent(maxV) +
        RESET,
    );
  }

  return panel('CPU', lines, width, height);
}

function panelMem(data, width, height) {
  const lines = [];
  const inner = width - 4;
  const mem = data.mem;
  const barW = Math.max(8, inner - 14);

  lines.push(
    LABEL +
      'USED  ' +
      RESET +
      makeBar(mem.usedPct, barW) +
      ' ' +
      severityColor(mem.usedPct) +
      BOLD +
      percent(mem.usedPct) +
      RESET,
  );
  lines.push(
    LABEL +
      'BYTES ' +
      RESET +
      TEXT +
      bytes(mem.used) +
      MUTED +
      ' / ' +
      RESET +
      TEXT +
      bytes(mem.total) +
      MUTED +
      '   free ' +
      RESET +
      TEXT +
      bytes(mem.free) +
      RESET,
  );
  lines.push('');
  lines.push(LABEL + 'HOST  ' + RESET + TEXT + trunc(data.host.hostname, inner - 6) + RESET);
  lines.push(
    LABEL +
      'NODE  ' +
      RESET +
      TEXT +
      data.host.platform +
      ' ' +
      data.host.arch +
      MUTED +
      '  rel ' +
      data.host.release.split('-')[0] +
      RESET,
  );
  lines.push(LABEL + 'UP    ' + RESET + TEXT + durationFromSec(data.host.uptime) + RESET);

  return panel('MEMORY', lines, width, height);
}

function panelDisk(data, width, height) {
  const lines = [];
  const inner = width - 4;
  const disks = data.disks || [];
  if (disks.length === 0) {
    lines.push(MUTED + '(no disks detected)' + RESET);
  } else {
    for (const d of disks.slice(0, height - 3)) {
      const total = d.total || d.used + d.free;
      const pct = total > 0 ? (d.used / total) * 100 : 0;
      const barW = Math.max(6, inner - 26);
      const name = fitRight(d.name || '?', 6);
      lines.push(
        LABEL +
          name +
          RESET +
          makeBar(pct, barW) +
          ' ' +
          severityColor(pct) +
          (bytes(d.used) + '/' + bytes(total)).padStart(13) +
          RESET,
      );
    }
  }
  return panel('DISK', lines, width, height);
}

function panelNet(data, width, height) {
  const lines = [];
  const inner = width - 4;
  const net = data.netRate;
  const rxStr = bytesRate(net.rxRate);
  const txStr = bytesRate(net.txRate);
  lines.push(
    PRIMARY +
      BOLD +
      '↓ RX  ' +
      RESET +
      C.cyan +
      rxStr.padStart(11) +
      RESET +
      MUTED +
      '   total ' +
      RESET +
      TEXT +
      bytes(net.rxTotal) +
      RESET,
  );
  lines.push(
    ACCENT +
      BOLD +
      '↑ TX  ' +
      RESET +
      C.amber +
      txStr.padStart(11) +
      RESET +
      MUTED +
      '   total ' +
      RESET +
      TEXT +
      bytes(net.txTotal) +
      RESET,
  );
  lines.push('');
  lines.push(LABEL + 'IFACES' + RESET);
  // height - 2 borders - 4 above = remaining for interfaces
  const slots = Math.max(1, height - 6);
  const ifs = (data.netInterfaces || []).slice(0, slots);
  if (ifs.length === 0) {
    lines.push(MUTED + '  (no active interfaces)' + RESET);
  } else {
    const nameW = Math.max(8, Math.floor(inner * 0.45));
    for (const i of ifs) {
      lines.push(
        '  ' +
          TEXT +
          fitRight(i.name, nameW) +
          RESET +
          MUTED +
          ' rx ' +
          RESET +
          TEXT +
          bytes(i.rx).padStart(6) +
          MUTED +
          '  tx ' +
          RESET +
          TEXT +
          bytes(i.tx).padStart(6) +
          RESET,
      );
    }
  }
  return panel('NETWORK', lines, width, height);
}

function panelProcs(data, width) {
  const lines = [];
  const inner = width - 4;
  const procs = data.procs || [];

  const wPid = 7;
  const wCpu = 10;
  const wMemPct = 8;
  const wMem = 10;
  const wName = inner - (wPid + wCpu + wMemPct + wMem) - 4;

  // Header
  lines.push(
    LABEL +
      padL('PID', wPid) +
      '  ' +
      pad('NAME', wName) +
      padL('CPU·s', wCpu) +
      padL('MEM%', wMemPct) +
      padL('MEM', wMem) +
      RESET,
  );
  lines.push(FRAME + '─'.repeat(inner) + RESET);

  // Compute total system mem for pct fallback
  const totalMem = data.mem.total;

  if (procs.length === 0) {
    lines.push(MUTED + '(unable to read process table)' + RESET);
  } else {
    for (const p of procs.slice(0, 5)) {
      const memPct = totalMem ? (p.mem / totalMem) * 100 : 0;
      const cpuStr = Number.isFinite(p.cpu) ? p.cpu.toFixed(1) : '--';
      lines.push(
        PRIMARY +
          padL(p.pid, wPid) +
          RESET +
          '  ' +
          TEXT +
          pad(trunc(String(p.name), wName - 1), wName) +
          RESET +
          C.cyanDim +
          padL(cpuStr, wCpu) +
          RESET +
          severityColor(memPct) +
          padL(memPct.toFixed(1), wMemPct) +
          RESET +
          ACCENT +
          padL(bytes(p.mem), wMem) +
          RESET,
      );
    }
  }

  const targetHeight = 2 + 5 + 2; // header + sep + 5 rows + top/bot
  return panel('PROCESSES · TOP 5 BY MEM', lines, width, targetHeight);
}

// -- Layout --

function header(width, host) {
  const inner = width - 2;
  const title = ' SYSMON · MISSION CONTROL ';
  const ts = ' ' + isoUtc() + ' ';
  const remaining = inner - title.length - ts.length - 1;
  const hostSeg = remaining > 14
    ? ACCENT +
      ' HOST ' +
      RESET +
      TEXT +
      trunc(host.hostname, Math.max(0, remaining - 8)) +
      RESET
    : '';
  const padHost = remaining > 0 ? padVisible(hostSeg, remaining) : '';
  return (
    FRAME +
    BOX.tl +
    BOX.h +
    ACCENT +
    BOLD +
    title +
    RESET +
    FRAME +
    BOX.h +
    RESET +
    padHost +
    FRAME +
    BOX.h +
    PRIMARY +
    ts +
    RESET +
    FRAME +
    BOX.tr +
    RESET
  );
}

function footer(width) {
  const inner = width - 2;
  const left =
    '  ' +
    ACCENT +
    BOLD +
    '[q]' +
    RESET +
    MUTED +
    ' quit   ' +
    RESET +
    ACCENT +
    BOLD +
    '[Ctrl-C]' +
    RESET +
    MUTED +
    ' exit' +
    RESET;
  const right = MUTED + 'sampling 1.00 Hz  ' + RESET;
  const lLen = visibleLen(left);
  const rLen = visibleLen(right);
  const filler = Math.max(1, inner - lLen - rLen);
  const content = left + ' '.repeat(filler) + right;
  return FRAME + BOX.bl + BOX.h + content + BOX.h + BOX.br + RESET;
}

function emptyRow(width) {
  return FRAME + BOX.v + RESET + ' '.repeat(width - 2) + FRAME + BOX.v + RESET;
}

function joinRow(left, right, gap = 1) {
  const out = [];
  const h = Math.max(left.length, right.length);
  for (let i = 0; i < h; i++) {
    const l = left[i] || ' '.repeat(visibleLen(left[0] || ''));
    const r = right[i] || ' '.repeat(visibleLen(right[0] || ''));
    out.push(l + ' '.repeat(gap) + r);
  }
  return out;
}

function wrapInOuter(innerLines, totalWidth) {
  const inner = totalWidth - 4;
  return innerLines.map((l) => {
    return (
      FRAME +
      BOX.v +
      RESET +
      ' ' +
      padVisible(l, inner) +
      ' ' +
      FRAME +
      BOX.v +
      RESET
    );
  });
}

export function buildFrame(data, size) {
  const totalW = Math.max(78, Math.min(size.cols, 140));
  const lines = [];

  lines.push(header(totalW, data.host));

  const innerW = totalW - 4;
  const halfW = Math.floor((innerW - 1) / 2);
  const halfWRight = innerW - 1 - halfW;

  // Row 1: CPU + MEMORY
  const innerHalf = halfW - 4;
  const stripCapacity = Math.max(8, innerHalf - 6);
  const numStrips = Math.max(1, Math.ceil(data.cpu.perCore.length / stripCapacity));
  const cpuH = Math.max(8, 5 + numStrips); // top + total + load + blank + strips + peak + bottom
  const memH = cpuH;
  const cpuPanel = panelCpu(data, halfW, cpuH);
  const memPanel = panelMem(data, halfWRight, memH);
  const row1 = joinRow(cpuPanel, memPanel, 1);
  for (const l of wrapInOuter(row1, totalW)) lines.push(l);

  lines.push(emptyRow(totalW));

  // Row 2: DISK + NETWORK
  const diskH = 7;
  const netH = diskH;
  const diskPanel = panelDisk(data, halfW, diskH);
  const netPanel = panelNet(data, halfWRight, netH);
  const row2 = joinRow(diskPanel, netPanel, 1);
  for (const l of wrapInOuter(row2, totalW)) lines.push(l);

  lines.push(emptyRow(totalW));

  // Row 3: PROCESSES (full width)
  const procPanel = panelProcs(data, innerW);
  for (const l of wrapInOuter(procPanel, totalW)) lines.push(l);

  lines.push(emptyRow(totalW));
  lines.push(footer(totalW));

  return lines;
}

export function renderFrame(data, size) {
  const lines = buildFrame(data, size);
  return SCREEN.home + SCREEN.clearFromCursor + lines.join('\n');
}

export function renderTooSmall(size) {
  return (
    SCREEN.home +
    SCREEN.clear +
    FG.amber +
    BOLD +
    'sysmon: terminal too small (' +
    size.cols +
    'x' +
    size.rows +
    '). need at least 80x20.' +
    RESET +
    '\n'
  );
}
