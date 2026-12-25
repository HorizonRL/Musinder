// Puts a Musinder icon on the Windows desktop. Run through `npm run app:install`.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

if (process.platform !== 'win32') {
  console.log('The desktop icon is for Windows. Start Musinder with: npm run app');
  process.exit(0);
}
const root = resolve(import.meta.dirname, '..');

// An .ico file can simply wrap a PNG. A width and height of 0 mean 256 or more.
const png = readFileSync(join(root, 'public/icon-192.png'));
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(1, 4);
head[6] = head[7] = 192;
head.writeUInt16LE(1, 10);
head.writeUInt16LE(32, 12);
head.writeUInt32LE(png.length, 14);
head.writeUInt32LE(22, 18);
const icon = join(root, 'desktop/musinder.ico');
writeFileSync(icon, Buffer.concat([head, png]));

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
