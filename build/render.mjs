import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/home/kasim/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  '/home/kasim/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean);

function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error('Could not locate a headless Chromium binary.');
}

function readPngDimensions(filePath) {
  const buf = readFileSync(filePath);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buf.subarray(0, 8).equals(sig)) {
    throw new Error(`Not a valid PNG file: ${filePath}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: statSync(filePath).size,
  };
}

function main() {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const repoDir = resolve(scriptDir, '..');
  const htmlPath = join(scriptDir, 'frontpage.html');
  const outPath = join(repoDir, 'entry.png');
  const chrome = findChrome();

  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--window-size=1024,1024',
    '--virtual-time-budget=6000',
    `--screenshot=${outPath}`,
    pathToFileURL(htmlPath).href,
  ];

  execFileSync(chrome, args, { stdio: 'inherit' });
  const meta = readPngDimensions(outPath);
  console.log(`Rendered ${outPath}: ${meta.width}x${meta.height}, ${meta.bytes} bytes`);
  if (meta.width !== 1024 || meta.height !== 1024) {
    throw new Error(`Expected 1024x1024, got ${meta.width}x${meta.height}`);
  }
  if (meta.bytes > 1048576) {
    throw new Error(`Image exceeds 1 MiB limit: ${meta.bytes} bytes`);
  }
}

main();
