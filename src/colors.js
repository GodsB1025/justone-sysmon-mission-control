const ESC = '\x1b[';

export const RESET = ESC + '0m';
export const BOLD = ESC + '1m';
export const DIM = ESC + '2m';
export const ITALIC = ESC + '3m';

export const FG = {
  amber: ESC + '38;5;214m',
  amberDim: ESC + '38;5;172m',
  cyan: ESC + '38;5;51m',
  cyanDim: ESC + '38;5;37m',
  steel: ESC + '38;5;110m',
  bone: ESC + '38;5;230m',
  gray: ESC + '38;5;245m',
  grayDim: ESC + '38;5;240m',
  grayMid: ESC + '38;5;243m',
  green: ESC + '38;5;83m',
  yellow: ESC + '38;5;220m',
  red: ESC + '38;5;196m',
  redDim: ESC + '38;5;124m',
};

export const SCREEN = {
  enterAlt: ESC + '?1049h',
  leaveAlt: ESC + '?1049l',
  hideCursor: ESC + '?25l',
  showCursor: ESC + '?25h',
  home: ESC + 'H',
  clear: ESC + '2J',
  clearFromCursor: ESC + '0J',
};

export function moveTo(row, col) {
  return ESC + row + ';' + col + 'H';
}

export function severityColor(pct) {
  if (pct >= 90) return FG.red;
  if (pct >= 75) return FG.yellow;
  if (pct >= 50) return FG.amber;
  if (pct >= 25) return FG.cyan;
  return FG.green;
}
