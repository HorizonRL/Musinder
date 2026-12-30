import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** An .ico file can simply wrap a PNG. A width and height of 0 mean 256 or more. */
export function writeIcon(png, to) {
  const image = readFileSync(png);
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head[6] = head[7] = 192;
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(image.length, 14);
  head.writeUInt32LE(22, 18);
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, Buffer.concat([head, image]));
}
