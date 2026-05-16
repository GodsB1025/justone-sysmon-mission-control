# sysmon

A NASA-mission-control-flavored, full-screen terminal system monitor for Linux,
macOS, and Windows. Refreshes once per second, zero npm dependencies — just
Node's standard library (`os`, `child_process`, `process.stdout`).

```
┌─ SYSMON · MISSION CONTROL ─ HOST DESKTOP ─────── 2026-05-16 11:08:06 UTC ─┐
│ ┌─ CPU ───────────────────────┐ ┌─ MEMORY ──────────────────────┐         │
│ │ TOTAL ▓▓▓░░░░░░░  13.9%      │ │ USED  ▓▓▓▓▓▓░░░░  27.3%       │         │
│ │ CORES 20 logical             │ │ BYTES 8.7G / 32G  free 23G    │         │
│ │ CORE  ▁▅▂▂▂▁▄▁▁▁▁▁▁▃▁▃▂▁▂▂    │ │ HOST  DESKTOP                 │         │
│ │ PEAK  core  1   @ 58.7%      │ │ NODE  win32 x64               │         │
│ └─────────────────────────────┘ └───────────────────────────────┘         │
│ ┌─ DISK ──────────────────────┐ ┌─ NETWORK ─────────────────────┐         │
│ │ C:    ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░ 335G │ │ ↓ RX     2.4 MB/s   total 5.9G │         │
│ │ D:    ▓▓▓▓░░░░░░░░░░░░░ 197G │ │ ↑ TX     0.4 MB/s   total 1.0G │         │
│ └─────────────────────────────┘ └───────────────────────────────┘         │
│ ┌─ PROCESSES · TOP 5 BY MEM ──────────────────────────────────────────────┐│
│ │   PID  NAME                CPU·s    MEM%       MEM                      ││
│ │  6260  node                 43.8     3.8       1.2G                     ││
│ │ ...                                                                     ││
│ └─────────────────────────────────────────────────────────────────────────┘│
│  [q] quit   [Ctrl-C] exit                              sampling 1.00 Hz   │
└────────────────────────────────────────────────────────────────────────────┘
```

> 📸 _Replace this ASCII placeholder with a real screenshot at
> `assets/sysmon.png` once you've captured one — point your terminal at a
> monospace font with good Unicode block-character coverage (Cascadia Mono,
> Fira Code, JetBrains Mono, MesloLGS NF all work) and grab a frame after
> ~5 seconds so CPU and network rates have settled._

## What you get

- **Total CPU + per-core sparkline** — each logical core rendered as a single
  vertical block character colored by load (green → cyan → amber → yellow →
  red). The hottest core is called out separately.
- **Memory** — used/total bar plus free, host, platform, and uptime.
- **Disk** — usage bar per mounted filesystem.
- **Network** — instantaneous RX/TX throughput plus cumulative totals and
  per-interface counters.
- **Top 5 processes by working-set memory** — PID, name, accumulated CPU
  seconds, %MEM, and resident size.
- **Mission-control aesthetic** — dim-gray box frames, amber labels, cyan
  primary data, dark background. Severity-colored bars (green/cyan/amber/
  yellow/red). All in a monospace, fixed-grid layout.

## Requirements

- **Node.js ≥ 20**
- A terminal at least **78×20** that can render Unicode box-drawing
  (`─│┌┐└┘`) and block characters (`▓░▁▂▃▄▅▆▇█`) — Windows Terminal,
  iTerm2, Alacritty, WezTerm, kitty, gnome-terminal, etc. all qualify.
- **Windows** uses PowerShell under the hood to read disk/network/process
  counters; PowerShell ships with Windows so nothing to install.
- No npm packages. None. Zero. The `dependencies` field in `package.json`
  doesn't even exist.

## Install

```sh
git clone <this repo> sysmon
cd sysmon
npm install     # no-op, no deps — leaves only package-lock + npm metadata
npm link        # registers the global `sysmon` command
sysmon          # run it
```

Or run directly without linking:

```sh
node bin/sysmon.js
```

To uninstall:

```sh
npm unlink -g sysmon-tui
```

## Usage

```sh
sysmon
```

Quit with **q** or **Ctrl-C**. Resize the terminal at any time — the layout
re-flows on the next tick.

If the terminal is smaller than 78×20 you'll see a "terminal too small"
message until you make it bigger.

## How it works (no-deps internals)

| Metric | Source |
|---|---|
| CPU % (total + per-core) | `os.cpus()` delta between ticks |
| Memory | `os.totalmem()` / `os.freemem()` |
| Load average | `os.loadavg()` (Unix only — always 0 on Windows) |
| Disk (Windows) | `Get-PSDrive -PSProvider FileSystem` via PowerShell |
| Disk (Linux/macOS) | `df -Pk` |
| Network (Windows) | `Get-NetAdapterStatistics` via PowerShell |
| Network (Linux) | `/proc/net/dev` via `cat` |
| Network (macOS) | `netstat -ibn` |
| Processes (Windows) | `Get-Process` via PowerShell, sorted by working set |
| Processes (Linux/macOS) | `ps -eo pid,pcpu,pmem,rss,comm` |
| Terminal control | Raw ANSI escape sequences, alternate screen buffer |

On Windows every tick spawns a single PowerShell process that returns all
three collections (disks + net + procs) as one JSON blob — the typical
cold-start cost is ~250–400 ms, well within the 1-second tick budget.

## Project layout

```
bin/sysmon.js       # CLI entry; just calls startApp()
src/app.js          # main loop, key handling, error handling
src/terminal.js     # alt-screen, raw-mode stdin, cleanup on exit
src/collectors.js   # platform-aware metric collection
src/ui.js           # frame composition, panels, box drawing
src/colors.js       # ANSI palette (256-color)
src/format.js       # bytes / percent / duration formatters
```

## License

MIT
