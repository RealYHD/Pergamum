// Packs the built extension targets into zips for /api/extension/download.
// Dependency-free (node:zlib) so CI and the image need no extra packages.
// Run from the repo root after both wxt builds.
import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';

const walk = (dir: string, base: string = dir): string[] =>
	readdirSync(dir).flatMap((e) => {
		const p = join(dir, e);
		return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p)];
	});

const zip = (srcDir: string, out: string) => {
	const files = walk(srcDir);
	const chunks = [];
	const central = [];
	let offset = 0;
	for (const rel of files) {
		const data = readFileSync(join(srcDir, rel));
		const comp = deflateRawSync(data);
		const name = Buffer.from(rel.replaceAll('\\', '/'), 'utf8');
		const crc = crc32(data);
		const lh = Buffer.alloc(30);
		lh.writeUInt32LE(0x04034b50, 0);
		lh.writeUInt16LE(20, 4);
		lh.writeUInt16LE(0x0800, 6); // UTF-8 names
		lh.writeUInt16LE(8, 8); // deflate
		lh.writeUInt32LE(crc, 14);
		lh.writeUInt32LE(comp.length, 18);
		lh.writeUInt32LE(data.length, 22);
		lh.writeUInt16LE(name.length, 26);
		chunks.push(lh, name, comp);
		const ch = Buffer.alloc(46);
		ch.writeUInt32LE(0x02014b50, 0);
		ch.writeUInt16LE(20, 4);
		ch.writeUInt16LE(20, 6);
		ch.writeUInt16LE(0x0800, 8);
		ch.writeUInt16LE(8, 10);
		ch.writeUInt32LE(crc, 16);
		ch.writeUInt32LE(comp.length, 20);
		ch.writeUInt32LE(data.length, 24);
		ch.writeUInt16LE(name.length, 28);
		ch.writeUInt32LE(offset, 42);
		central.push(ch, name);
		offset += 30 + name.length + comp.length;
	}
	const centralSize = central.reduce((s, b) => s + b.length, 0);
	const eocd = Buffer.alloc(22);
	eocd.writeUInt32LE(0x06054b50, 0);
	eocd.writeUInt16LE(files.length, 8);
	eocd.writeUInt16LE(files.length, 10);
	eocd.writeUInt32LE(centralSize, 12);
	eocd.writeUInt32LE(offset, 16);
	writeFileSync(out, Buffer.concat([...chunks, ...central, eocd]));
};

mkdirSync('extension-dist', { recursive: true });
zip('extension/.output/chrome-mv3', 'extension-dist/chrome-mv3.zip');
zip('extension/.output/firefox-mv2', 'extension-dist/firefox-mv2.zip');
