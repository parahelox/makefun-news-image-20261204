import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1048576;
const MAX_DIM = 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function buildCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) >>> 0 : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = buildCrcTable();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function verifyPngAsset(buf: Buffer): { width: number; height: number; bytes: number; chunks: number } {
  if (buf.length < 33) {
    throw new Error(`Invalid PNG: file too short (${buf.length} bytes)`);
  }
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error('Invalid PNG: missing 8-byte PNG signature');
  }
  if (buf.length > MAX_BYTES) {
    throw new Error(`PNG exceeds 1 MiB cap: ${buf.length} bytes (max ${MAX_BYTES})`);
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let chunks = 0;
  let sawIhdr = false;
  let sawIdat = false;
  let sawIend = false;

  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const typeStart = offset + 4;
    const dataStart = offset + 8;
    const crcStart = dataStart + length;
    const nextOffset = crcStart + 4;
    if (nextOffset > buf.length) {
      throw new Error(`Invalid PNG: truncated chunk at byte ${offset}`);
    }

    const type = buf.subarray(typeStart, dataStart).toString('ascii');
    const expectedCrc = buf.readUInt32BE(crcStart);
    const actualCrc = crc32(buf.subarray(typeStart, crcStart));
    if (actualCrc !== expectedCrc) {
      throw new Error(`Invalid PNG: CRC mismatch in ${type} chunk`);
    }

    if (chunks === 0) {
      if (type !== 'IHDR' || length !== 13) {
        throw new Error(`Invalid PNG: expected 13-byte IHDR first chunk, got ${type} (${length})`);
      }
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      sawIhdr = true;
    } else if (type === 'IDAT') {
      sawIdat = true;
    } else if (type === 'IEND') {
      if (length !== 0 || nextOffset !== buf.length) {
        throw new Error('Invalid PNG: malformed IEND or trailing bytes after IEND');
      }
      sawIend = true;
    }

    chunks += 1;
    offset = nextOffset;
  }

  if (!sawIhdr || !sawIdat || !sawIend || offset !== buf.length) {
    throw new Error('Invalid PNG: incomplete chunk stream');
  }
  if (width < 1 || height < 1 || width > MAX_DIM || height > MAX_DIM) {
    throw new Error(`PNG dimensions out of range: ${width}x${height} (max ${MAX_DIM}x${MAX_DIM})`);
  }
  return { width, height, bytes: buf.length, chunks };
}

function main(): void {
  const rootDir = dirname(fileURLToPath(import.meta.url));
  const sourcePath = join(rootDir, 'entry.png');
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const targetPath = join(outputDir, 'entry.png');

  const imageBytes = readFileSync(sourcePath);
  const meta = verifyPngAsset(imageBytes);

  mkdirSync(outputDir, { recursive: true });
  writeFileSync(targetPath, imageBytes);
  process.stderr.write(
    `Wrote ${targetPath} (${meta.width}x${meta.height}, ${meta.bytes} bytes, ${meta.chunks} verified PNG chunks)\n`,
  );
}

main();
