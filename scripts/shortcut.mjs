// Puts a Musinder icon on the Windows desktop. Run through `npm run app:install`.
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { writeIcon } from './icon.mjs';

if (process.platform !== 'win32') {
  console.log('The desktop icon is for Windows. Start Musinder with: npm run app');
  process.exit(0);
}
const root = resolve(import.meta.dirname, '..');

const icon = join(root, 'desktop/musinder.ico');
writeIcon(join(root, 'public/icon-192.png'), icon);

const made = execFileSync(
  'powershell',
  [
    '-NoProfile',
    '-Command',
    `$l = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Musinder.lnk'))
     $l.TargetPath = "$env:SystemRoot\\System32\\conhost.exe"; $l.Arguments = $env:M_ARGS; $l.WorkingDirectory = $env:M_ROOT
     $l.IconLocation = $env:M_ICON; $l.Description = 'Clean up your Apple Music'; $l.Save(); $l.FullName`,
  ],
  {
    encoding: 'utf8',
    // conhost --headless runs Node without a console window.
    env: { ...process.env, M_ARGS: `--headless "${process.execPath}" "${join(root, 'desktop/main.ts')}"`, M_ROOT: root, M_ICON: icon },
  },
);
console.log(`Made ${made.trim()}`);
