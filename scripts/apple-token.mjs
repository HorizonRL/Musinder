// Creates the Apple Music developer token that MusicKit needs. Runs entirely on your machine.
// Usage: npm run apple-token -- <path to AuthKey_XXXXXXXXXX.p8> <key id> <team id>
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [file, keyId, teamId] = process.argv.slice(2);
if (!file || !keyId || !teamId) {
  console.error('Usage: npm run apple-token -- <path to .p8 file> <key id> <team id>');
  process.exit(1);
}
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const days = 180; // Apple's maximum is six months.
const head = `${enc({ alg: 'ES256', kid: keyId })}.${enc({ iss: teamId, iat: now, exp: now + days * 86400 })}`;
const signature = sign('sha256', Buffer.from(head), {
  key: createPrivateKey(readFileSync(file)),
  dsaEncoding: 'ieee-p1363',
}).toString('base64url');
console.log(`${head}.${signature}`);
console.error(`\nValid for ${days} days. Paste it into Musinder, or set VITE_APPLE_DEVELOPER_TOKEN in .env`);
