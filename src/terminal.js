import { SCREEN, RESET } from './colors.js';

let installed = false;
let onExitCallbacks = [];

function writeRaw(s) {
  process.stdout.write(s);
}

export function enterAltScreen() {
  if (installed) return;
  installed = true;
  writeRaw(SCREEN.enterAlt + SCREEN.hideCursor + SCREEN.clear + SCREEN.home);
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
  }
  process.stdin.resume();
  process.stdin.setEncoding('utf8');

  const cleanup = () => {
    if (!installed) return;
    installed = false;
    try {
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
    } catch {}
    try {
      process.stdin.pause();
    } catch {}
    writeRaw(RESET + SCREEN.showCursor + SCREEN.leaveAlt);
    for (const cb of onExitCallbacks) {
      try {
        cb();
      } catch {}
    }
  };

  process.on('exit', cleanup);
  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });
  process.on('uncaughtException', (err) => {
    cleanup();
    console.error(err);
    process.exit(1);
  });
}

export function onExit(cb) {
  onExitCallbacks.push(cb);
}

export function onKey(handler) {
  process.stdin.on('data', (chunk) => {
    const s = String(chunk);
    handler(s);
  });
}

export function getSize() {
  return {
    cols: process.stdout.columns || 80,
    rows: process.stdout.rows || 24,
  };
}

export function onResize(cb) {
  process.stdout.on('resize', cb);
}
