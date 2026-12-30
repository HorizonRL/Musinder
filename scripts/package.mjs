// Makes the Windows downloads: an installer and a portable zip. Run through `npm run package`.
// Needs Inno Setup 6 for the installer. Set ISCC to its ISCC.exe if it isn't in the usual place.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { writeIcon } from './icon.mjs';

const root = resolve(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const out = join(root, 'release');
const files = join(out, 'Musinder');
const run = (exe, args, opts = {}) => execFileSync(exe, args, { stdio: ['ignore', 'ignore', 'inherit'], ...opts });

rmSync(out, { recursive: true, force: true });
mkdirSync(files, { recursive: true });

// The same files the app runs from in the repo, in the same places.
for (const f of ['desktop/app.ts', 'desktop/main.ts', 'src/providers/applePage.ts', 'dist-app', 'node_modules/playwright-core'])
  cpSync(join(root, f), join(files, 'app', f), { recursive: true });
writeFileSync(join(files, 'app/package.json'), JSON.stringify({ name: 'musinder', version, type: 'module', private: true }));
mkdirSync(join(files, 'runtime'));
cpSync(process.execPath, join(files, 'runtime/node.exe'));

// Everything bundled has to come with its licence.
const node = await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`);
if (!node.ok) throw new Error(`Could not get the Node.js licence (${node.status})`);
const licence = (p) => [p, readFileSync(['LICENSE', 'LICENSE.md', 'license'].map((n) => join(root, 'node_modules', p, n)).find(existsSync), 'utf8')];
const parts = [
  ...['react', 'react-dom', 'scheduler', 'uqr', 'playwright-core', '@fontsource-variable/bricolage-grotesque', '@fontsource-variable/figtree'].map(licence),
  [`Node.js ${process.version}`, await node.text()],
];
writeFileSync(join(files, 'LICENSES.txt'), parts.map(([name, text]) => `==== ${name} ====\n\n${text.trim()}\n`).join('\n'));

const icon = join(out, 'musinder.ico');
writeIcon(join(root, 'public/icon-192.png'), icon);
const source = join(out, 'Launcher.cs');
writeFileSync(source, readFileSync(join(root, 'packaging/Launcher.cs'), 'utf8').replace('VERSION', version));
run(join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), [
  '/nologo', '/target:winexe', '/reference:System.Windows.Forms.dll', `/win32icon:${icon}`, `/out:${join(files, 'Musinder.exe')}`, source,
]);

const iscc = [process.env.ISCC, 'C:/Program Files (x86)/Inno Setup 6/ISCC.exe', join(process.env.LOCALAPPDATA, 'Programs/Inno Setup 6/ISCC.exe')].find(
  (p) => p && existsSync(p),
);
if (!iscc) throw new Error('Inno Setup 6 not found. Install it, or set ISCC to its ISCC.exe.');
run(iscc, ['/Q', `/DVersion=${version}`, `/DFiles=${files}`, `/DOut=${out}`, `/DIcon=${icon}`, join(root, 'packaging/installer.iss')]);

writeFileSync(
  join(files, 'portable.txt'),
  'This file makes Musinder portable: your sign-in and progress stay in the "data" folder next to it.\r\nDo not share that folder. Delete this file to use the same data as the installed version.\r\n',
);
// Windows' own tar writes zip files. Git's, which may come first on the path, does not.
run(join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', join(out, `Musinder-Portable-${version}.zip`), 'Musinder'], { cwd: out });

for (const f of [`Musinder-Setup-${version}.exe`, `Musinder-Portable-${version}.zip`]) {
  const data = readFileSync(join(out, f));
  console.log(`${f}  ${(data.length / 1e6).toFixed(0)} MB  sha256 ${createHash('sha256').update(data).digest('hex')}`);
}
