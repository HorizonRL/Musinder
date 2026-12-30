// Started by the Musinder icon. There is no console window, so problems go to a message box and a log file.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { start } from './app.ts';

const port = Number(process.env.MUSINDER_PORT ?? 4747);
const home = process.env.MUSINDER_HOME ?? join(homedir(), '.musinder');

async function alreadyRunning() {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/show`, { method: 'POST', headers: { 'X-Musinder': '1' } });
    return ((await r.json()) as { musinder?: boolean }).musinder === true;
  } catch {
    return false;
  }
}

try {
  if (!(await alreadyRunning())) {
    const app = await start({ home, dist: resolve(import.meta.dirname, '../dist-app'), port });
    await app.closed;
  }
  process.exit(0);
} catch (e) {
  const first = (e as Error).message.split('\n')[0]!;
  const problem = /distribution '\w+' is not found/.test(first) ? 'It needs Microsoft Edge, which is not installed on this PC.' : first;
  mkdirSync(home, { recursive: true });
  appendFileSync(join(home, 'musinder.log'), `${new Date().toISOString()} ${(e as Error).stack}\n`);
  console.error(e);
  if (process.platform === 'win32')
    execFileSync(
      'powershell',
      ['-NoProfile', '-Command', "Add-Type -A System.Windows.Forms; [Windows.Forms.MessageBox]::Show($env:MUSINDER_PROBLEM, 'Musinder') | Out-Null"],
      { windowsHide: true, env: { ...process.env, MUSINDER_PROBLEM: `Musinder could not start.\n\n${problem}\n\nDetails: ${join(home, 'musinder.log')}` } },
    );
  process.exit(1);
}
