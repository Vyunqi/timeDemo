#!/usr/bin/env node
/**
 * timeDemo 桌面壳前端 staging + 图标准备脚本（零 npm 依赖）
 *
 * 作用：
 *   1. 从仓库根目录同步 Web 静态资源到 desktop/.dist/（不手工维护第二套 src/ 源码）；
 *   2. 复制 desktop/pet-overlay.* 与 desktop/shared/* 到 desktop/.dist/desktop/；
 *   3. 从根 icons/icon-512.png 零依赖生成 desktop/src-tauri/icons/ 所需多尺寸 PNG 与 icon.ico。
 *
 * 运行：
 *   node desktop/scripts/prepare-assets.mjs
 *
 * 所有复制均基于根目录原始文件；.dist/ 已被 .gitignore 忽略。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_DIR = path.resolve(SCRIPT_DIR, '..');
const ROOT_DIR = path.resolve(DESKTOP_DIR, '..');
const DIST_DIR = path.join(DESKTOP_DIR, '.dist');
const ICONS_OUT_DIR = path.join(DESKTOP_DIR, 'src-tauri', 'icons');

const ROOT_WEB_FILES = [
  'index.html',
  'styles.css',
  'pet.css',
  'bond.css',
  'pwa.css',
  'shop.css',
  'desktop-pet.css',
  'pet-play.css',
  'standby.css',
  'manifest.webmanifest',
  'sw.js',
];
const ROOT_WEB_DIRS = ['src', 'icons'];
const DESKTOP_WEB_FILES = ['pet-overlay.html', 'pet-overlay.css', 'pet-overlay.js'];
const DESKTOP_SHARED_FILES = [
  'contract.js',
  'dpi-canvas.js',
  'pet-backgrounds.js',
  'pet-scene-ai.js',
  'host-adapter.js',
];

const ICON_SIZES = [16, 24, 32, 48, 64, 128, 256];
const PNG_OUTPUTS = [
  { size: 32, file: '32x32.png' },
  { size: 128, file: '128x128.png' },
  { size: 256, file: '128x128@2x.png' },
  { size: 512, file: 'icon.png' },
];

function fail(message) {
  console.error(`[prepare-assets] ${message}`);
  process.exit(1);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFileCounted(src, dest) {
  if (!fs.existsSync(src)) {
    fail(`缺少源文件：${src}`);
  }
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
  return fs.statSync(dest).size;
}

function copyDirCounted(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) {
    fail(`缺少源目录：${srcDir}`);
  }
  let files = 0;
  let bytes = 0;
  const walk = (currentSrc, currentDest) => {
    ensureDir(currentDest);
    for (const entry of fs.readdirSync(currentSrc, { withFileTypes: true })) {
      const s = path.join(currentSrc, entry.name);
      const d = path.join(currentDest, entry.name);
      if (entry.isDirectory()) {
        walk(s, d);
      } else if (entry.isFile()) {
        fs.copyFileSync(s, d);
        files += 1;
        bytes += fs.statSync(d).size;
      }
    }
  };
  walk(srcDir, destDir);
  return { files, bytes };
}

/* ----------------------------------------------------------------------------
 * 零依赖 PNG 解码（支持 8-bit RGB/RGBA、非隔行；覆盖根图标实际产物）
 * -------------------------------------------------------------------------- */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readUInt32BE(buffer, offset) {
  return buffer.readUInt32BE(offset);
}

function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    fail('根图标不是有效 PNG：签名不匹配');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatParts = [];
  while (offset + 8 <= buffer.length) {
    const length = readUInt32BE(buffer, offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buffer.length) fail('PNG 数据块越界');
    if (type === 'IHDR') {
      width = readUInt32BE(buffer, offset + 8);
      height = readUInt32BE(buffer, offset + 12);
      bitDepth = buffer[offset + 16];
      colorType = buffer[offset + 17];
      interlace = buffer[offset + 20];
    } else if (type === 'IDAT') {
      idatParts.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }
  if (!width || !height) fail('PNG 缺少 IHDR');
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    fail(`暂不支持的 PNG 格式：bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace}`);
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const stride = width * channels;
  const expected = (stride + 1) * height;
  if (raw.length < expected) fail('PNG IDAT 解压长度不足');
  const pixels = Buffer.alloc(width * height * 4);
  const previous = Buffer.alloc(stride);
  const current = Buffer.alloc(stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    for (let x = 0; x < stride; x += 1) {
      const value = raw[rowStart + 1 + x];
      const left = x >= channels ? current[x - channels] : 0;
      const up = previous[x];
      const upLeft = x >= channels ? previous[x - channels] : 0;
      let out;
      if (filter === 0) out = value;
      else if (filter === 1) out = (value + left) & 0xff;
      else if (filter === 2) out = (value + up) & 0xff;
      else if (filter === 3) out = (value + Math.floor((left + up) / 2)) & 0xff;
      else if (filter === 4) out = (value + paeth(left, up, upLeft)) & 0xff;
      else fail(`不支持的 PNG filter：${filter}`);
      current[x] = out;
    }
    for (let x = 0; x < width; x += 1) {
      const src = x * channels;
      const dst = (y * width + x) * 4;
      pixels[dst] = current[src];
      pixels[dst + 1] = current[src + 1];
      pixels[dst + 2] = current[src + 2];
      pixels[dst + 3] = channels === 4 ? current[src + 3] : 255;
    }
    current.copy(previous);
  }
  return { width, height, pixels };
}

function resizeNearest(image, targetSize) {
  const out = Buffer.alloc(targetSize * targetSize * 4);
  for (let y = 0; y < targetSize; y += 1) {
    const srcY = Math.min(image.height - 1, Math.floor(((y + 0.5) * image.height) / targetSize));
    for (let x = 0; x < targetSize; x += 1) {
      const srcX = Math.min(image.width - 1, Math.floor(((x + 0.5) * image.width) / targetSize));
      const src = (srcY * image.width + srcX) * 4;
      const dst = (y * targetSize + x) * 4;
      out[dst] = image.pixels[src];
      out[dst + 1] = image.pixels[src + 1];
      out[dst + 2] = image.pixels[src + 2];
      out[dst + 3] = image.pixels[src + 3];
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodeRgbPng(size, rgba) {
  const stride = 1 + size * 3;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const src = (y * size + x) * 4;
      const dst = rowStart + 1 + x * 3;
      raw[dst] = rgba[src];
      raw[dst + 1] = rgba[src + 1];
      raw[dst + 2] = rgba[src + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* 32-bit BGRA DIB 条目（兼容性优先于 PNG-in-ICO） */
function buildIcoEntry(size, rgba) {
  const xorSize = size * size * 4;
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andSize = andRowBytes * size;
  const dib = Buffer.alloc(40 + xorSize + andSize);
  dib.writeUInt32LE(40, 0);
  dib.writeInt32LE(size, 4);
  dib.writeInt32LE(size * 2, 8);
  dib.writeUInt16LE(1, 12);
  dib.writeUInt16LE(32, 14);
  dib.writeUInt32LE(0, 16);
  dib.writeUInt32LE(xorSize + andSize, 20);
  dib.writeInt32LE(0, 24);
  dib.writeInt32LE(0, 28);
  dib.writeUInt32LE(0, 32);
  dib.writeUInt32LE(0, 36);
  let cursor = 40;
  for (let y = size - 1; y >= 0; y -= 1) {
    for (let x = 0; x < size; x += 1) {
      const src = (y * size + x) * 4;
      dib[cursor] = rgba[src + 2];
      dib[cursor + 1] = rgba[src + 1];
      dib[cursor + 2] = rgba[src];
      dib[cursor + 3] = rgba[src + 3];
      cursor += 4;
    }
  }
  for (let y = size - 1; y >= 0; y -= 1) {
    for (let x = 0; x < size; x += 1) {
      const src = (y * size + x) * 4;
      if (rgba[src + 3] < 128) {
        const maskOffset = cursor + Math.floor(x / 8);
        dib[maskOffset] |= 0x80 >> (x % 8);
      }
    }
    cursor += andRowBytes;
  }
  return dib;
}

function encodeIco(images) {
  const count = images.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  const entries = [];
  const dataParts = [];
  let offset = 6 + 16 * count;
  for (const image of images) {
    const data = buildIcoEntry(image.size, image.rgba);
    const entry = Buffer.alloc(16);
    entry[0] = image.size >= 256 ? 0 : image.size;
    entry[1] = image.size >= 256 ? 0 : image.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    dataParts.push(data);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...dataParts]);
}

function generateIcons() {
  const sourcePath = path.join(ROOT_DIR, 'icons', 'icon-512.png');
  if (!fs.existsSync(sourcePath)) fail(`缺少图标源：${sourcePath}`);
  const source = decodePng(fs.readFileSync(sourcePath));
  ensureDir(ICONS_OUT_DIR);
  const generated = [];
  for (const output of PNG_OUTPUTS) {
    if (output.size > source.width) {
      // 512 源足够所有输出；若未来源变更则直接跳过并提示
      fail(`源图标 ${source.width}px 小于输出尺寸 ${output.size}px`);
    }
    const rgba = resizeNearest(source, output.size);
    const png = encodeRgbPng(output.size, rgba);
    const filePath = path.join(ICONS_OUT_DIR, output.file);
    fs.writeFileSync(filePath, png);
    generated.push({ file: output.file, size: output.size, bytes: png.length });
  }
  const icoImages = ICON_SIZES.map((size) => ({ size, rgba: resizeNearest(source, size) }));
  const ico = encodeIco(icoImages);
  const icoPath = path.join(ICONS_OUT_DIR, 'icon.ico');
  fs.writeFileSync(icoPath, ico);
  generated.push({ file: 'icon.ico', size: `16,24,32,48,64,128,256`, bytes: ico.length });
  return { sourceSize: source.width, generated };
}

function stageWebAssets() {
  if (fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true, force: true });
  }
  ensureDir(DIST_DIR);
  let files = 0;
  let bytes = 0;
  for (const rel of ROOT_WEB_FILES) {
    bytes += copyFileCounted(path.join(ROOT_DIR, rel), path.join(DIST_DIR, rel));
    files += 1;
  }
  for (const relDir of ROOT_WEB_DIRS) {
    const stats = copyDirCounted(path.join(ROOT_DIR, relDir), path.join(DIST_DIR, relDir));
    files += stats.files;
    bytes += stats.bytes;
  }
  for (const rel of DESKTOP_WEB_FILES) {
    bytes += copyFileCounted(
      path.join(DESKTOP_DIR, rel),
      path.join(DIST_DIR, 'desktop', rel)
    );
    files += 1;
  }
  for (const rel of DESKTOP_SHARED_FILES) {
    bytes += copyFileCounted(
      path.join(DESKTOP_DIR, 'shared', rel),
      path.join(DIST_DIR, 'desktop', 'shared', rel)
    );
    files += 1;
  }
  return { files, bytes };
}

function main() {
  const stage = stageWebAssets();
  const icons = generateIcons();
  console.log('[prepare-assets] 前端 staging 完成');
  console.log(`  -> ${DIST_DIR}`);
  console.log(`  -> ${stage.files} 个文件，${(stage.bytes / 1024).toFixed(1)} KB`);
  console.log('[prepare-assets] 图标生成完成');
  console.log(`  -> ${ICONS_OUT_DIR}（源 ${icons.sourceSize}×${icons.sourceSize}）`);
  for (const item of icons.generated) {
    console.log(`  -> ${item.file} [${item.size}] ${item.bytes} bytes`);
  }
  console.log('[prepare-assets] 完成。根目录 Web 文件未做任何修改。');
}

main();
