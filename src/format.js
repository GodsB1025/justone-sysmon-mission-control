const UNITS = ['B', 'K', 'M', 'G', 'T', 'P'];

export function bytes(n, decimals = 1) {
  if (!Number.isFinite(n) || n < 0) return '   --';
  let i = 0;
  let v = n;
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  const d = v < 10 ? decimals : 0;
  return v.toFixed(d) + UNITS[i];
}

export function bytesRate(n) {
  return bytes(n) + '/s';
}

export function percent(n, width = 5) {
  if (!Number.isFinite(n)) return ' --.-%'.slice(-width - 1);
  const clamped = Math.max(0, Math.min(100, n));
  return (clamped.toFixed(1) + '%').padStart(width + 1);
}

export function pad(s, n) {
  s = String(s);
  return s.length >= n ? s : s + ' '.repeat(n - s.length);
}

export function padL(s, n) {
  s = String(s);
  return s.length >= n ? s : ' '.repeat(n - s.length) + s;
}

export function trunc(s, n) {
  s = String(s);
  if (s.length <= n) return s;
  if (n <= 1) return s.slice(0, n);
  return s.slice(0, n - 1) + '…';
}

export function fitRight(s, n) {
  return pad(trunc(s, n), n);
}

export function fitLeft(s, n) {
  return padL(trunc(s, n), n);
}

export function durationFromSec(sec) {
  sec = Math.max(0, Math.floor(sec));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pp = (x) => String(x).padStart(2, '0');
  if (d > 0) return d + 'd ' + pp(h) + ':' + pp(m) + ':' + pp(s);
  return pp(h) + ':' + pp(m) + ':' + pp(s);
}

export function isoUtc(d = new Date()) {
  const pp = (n) => String(n).padStart(2, '0');
  return (
    d.getUTCFullYear() +
    '-' +
    pp(d.getUTCMonth() + 1) +
    '-' +
    pp(d.getUTCDate()) +
    ' ' +
    pp(d.getUTCHours()) +
    ':' +
    pp(d.getUTCMinutes()) +
    ':' +
    pp(d.getUTCSeconds()) +
    ' UTC'
  );
}
