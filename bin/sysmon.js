#!/usr/bin/env node
import { startApp } from '../src/app.js';

startApp().catch((err) => {
  process.stderr.write('sysmon: fatal: ' + (err && err.stack ? err.stack : String(err)) + '\n');
  process.exit(1);
});
