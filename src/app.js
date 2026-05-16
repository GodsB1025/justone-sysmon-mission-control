import { collect, initBaseline } from './collectors.js';
import { renderFrame, renderTooSmall } from './ui.js';
import { enterAltScreen, onKey, getSize, onResize } from './terminal.js';

const TICK_MS = 1000;
const MIN_COLS = 78;
const MIN_ROWS = 20;

let running = true;
let inFlight = false;
let lastFrame = '';

function quit() {
  running = false;
  process.stdout.write('\n');
  process.exit(0);
}

async function tick() {
  if (!running || inFlight) return;
  inFlight = true;
  try {
    const data = await collect();
    const size = getSize();
    if (size.cols < MIN_COLS || size.rows < MIN_ROWS) {
      process.stdout.write(renderTooSmall(size));
      lastFrame = '';
      return;
    }
    const frame = renderFrame(data, size);
    if (frame !== lastFrame) {
      process.stdout.write(frame);
      lastFrame = frame;
    }
  } catch (e) {
    // Render errors should not crash the loop; surface a minimal error frame
    process.stdout.write('\x1b[H\x1b[J' + 'sysmon error: ' + (e && e.message ? e.message : String(e)) + '\n');
  } finally {
    inFlight = false;
  }
}

export async function startApp() {
  enterAltScreen();

  onKey((s) => {
    // q quits; Ctrl-C (\x03) quits
    if (s === 'q' || s === 'Q' || s === '\x03') quit();
  });

  onResize(() => {
    lastFrame = '';
    tick();
  });

  initBaseline();
  // Let a tiny moment pass so CPU/network baseline is meaningful by next tick
  await new Promise((r) => setTimeout(r, 150));
  await tick();

  const loop = () => {
    if (!running) return;
    setTimeout(async () => {
      await tick();
      loop();
    }, TICK_MS);
  };
  loop();
}
