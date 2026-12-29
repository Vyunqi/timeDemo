#!/usr/bin/env node
/**
 * timeDemo 奶油像素风 App 图标零依赖生成器
 * 仅使用 Node.js 内置 node:fs / node:path / node:zlib / node:url。
 * 运行：node scripts/generate-icons.mjs
 * 产物（均为不透明 #FDF6F4 暖底 + 整数倍 Nearest-Neighbor 无损放大）：
 *   icons/icon-192.png            32×32 逻辑 × 6  = 192×192（24×24 主体居中，四周 4px 留白）
 *   icons/icon-512.png            32×32 逻辑 × 16 = 512×512
 *   icons/icon-maskable-512.png   32×32 逻辑 × 16 = 512×512（四周 4px 安全出血）
 *   icons/apple-touch-icon-180.png 30×30 逻辑 × 6 = 180×180（24×24 主体居中，四周 3px 留白）
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BACKGROUND = '#FDF6F4';

/**
 * 24×24 逻辑像素图稿：奶油番茄抱枕 × 探头橘猫
 * 图例：k 暖可可描边、t 番茄红、T 番茄高光、d 番茄暗部、g 嫩绿叶蒂、G 叶亮部、
 *       f 小橘猫毛色、l 毛色亮部、b 奶油脸颊/下巴、p 粉腮红与内耳、e 瞳仁、
 *       w 眼神高光、m 粉鼻头。严禁出现纯黑 #000000。
 */
export const PALETTE = Object.freeze({
  k: '#5A392B',
  t: '#D94E3B',
  T: '#F06A52',
  d: '#B83B2B',
  g: '#5C9A62',
  G: '#7BB87F',
  f: '#F5CB9E',
  l: '#FCE4C6',
  b: '#FFF8F0',
  p: '#F4A3A3',
  e: '#3A231B',
  w: '#FFFFFF',
  m: '#E48989',
});

/** 24×24 字符矩阵（每一行严格 24 字符） */
export const ART_ROWS = Object.freeze([
  '.......kk......kk.......',
  '......kppk....kppk......',
  '......kffkkkkkkffk......',
  '......kffffffffffk......',
  '.....kffllffffllffk.....',
  '.....kffweffffweffk.....',
  '.....kffeeffffeeffk.....',
  '.....kppfffmmfffppk.....',
  '.....kffffbkkbffffk.....',
  '......kkkkkkkkkkkk......',
  '......kkkkGGgGkkkk......',
  '.....ktkgGggGgGgktk.....',
  '....kTTtkkkkkkkktdtk....',
  '...kTTtttttttttttddtk...',
  '...kTttttttttttttddtk...',
  '..kTtttttttttttttttddk..',
  '..kttttttttttttttdddk...',
  '..kttttttttttttttdddk...',
  '..kttttttttttttttdddk...',
  '...ktttttttttttttdddk...',
  '....kktttttttttdddkk....',
  '......kttttttttddk......',
  '.......kkkkkkkkkk.......',
  '........................',
]);

export const ICON_SPECS = Object.freeze([
  Object.freeze({ file: 'icon-192.png', logical: 32, offset: 4, scale: 6 }),
  Object.freeze({ file: 'icon-512.png', logical: 32, offset: 4, scale: 16 }),
  Object.freeze({ file: 'icon-maskable-512.png', logical: 32, offset: 4, scale: 16 }),
  Object.freeze({ file: 'apple-touch-icon-180.png', logical: 30, offset: 3, scale: 6 }),
]);

function hexToRgb(hex) {
  if (typeof hex !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    throw new Error(`非法颜色值：${hex}`);
  }
  if (hex.toUpperCase() === '#000000') {
    throw new Error('像素图稿禁止使用纯黑 #000000');
  }
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

export function validateArt(rows) {
  const source = Array.isArray(rows) ? rows : ART_ROWS;
  if (source.length !== 24) {
    throw new Error(`图稿必须为 24 行，当前 ${source.length} 行`);
  }
  const paletteKeys = new Set(Object.keys(PALETTE));
  const rgbMap = {};
  paletteKeys.forEach((key) => {
    const rgb = hexToRgb(PALETTE[key]);
    rgbMap[key] = rgb;
  });
  // 校验背景色与调色板均不含纯黑
  hexToRgb(BACKGROUND);

  let opaqueCount = 0;
  let outlineCount = 0;
  for (let y = 0; y < 24; y += 1) {
    const row = source[y];
    if (typeof row !== 'string' || row.length !== 24) {
      throw new Error(`图稿第 ${y} 行长度必须为 24，当前 ${row ? row.length : 0}`);
    }
    for (let x = 0; x < 24; x += 1) {
      const ch = row[x];
      if (ch === '.') continue;
      if (!paletteKeys.has(ch)) {
        throw new Error(`图稿 (${x},${y}) 含未知色键：${ch}`);
      }
      opaqueCount += 1;
      if (ch === 'k') outlineCount += 1;
      // 4 邻域外缘必须是暖可可描边 k
      const neighbors = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (let i = 0; i < neighbors.length; i += 1) {
        const nx = neighbors[i][0];
        const ny = neighbors[i][1];
        if (nx < 0 || nx >= 24 || ny < 0 || ny >= 24) {
          if (ch !== 'k') {
            throw new Error(`图稿 (${x},${y}) 触及画布边缘但不是描边 k`);
          }
          continue;
        }
        const neighbor = source[ny][nx];
        if (neighbor === '.' && ch !== 'k') {
          throw new Error(`图稿 (${x},${y}) 与透明像素相邻却不是描边 k`);
        }
      }
    }
  }
  if (opaqueCount < 120) {
    throw new Error(`图稿主体像素过少：${opaqueCount}`);
  }
  if (outlineCount < 40) {
    throw new Error(`图稿描边像素过少：${outlineCount}`);
  }
  return { opaqueCount, outlineCount };
}

function buildLogicalGrid(logical, offset) {
  const bg = hexToRgb(BACKGROUND);
  const grid = new Array(logical * logical);
  for (let i = 0; i < grid.length; i += 1) {
    grid[i] = bg;
  }
  for (let y = 0; y < 24; y += 1) {
    for (let x = 0; x < 24; x += 1) {
      const ch = ART_ROWS[y][x];
      if (ch === '.') continue;
      const tx = x + offset;
      const ty = y + offset;
      if (tx < 0 || tx >= logical || ty < 0 || ty >= logical) {
        throw new Error(`图稿 (${x},${y}) 超出 ${logical}×${logical} 逻辑画布`);
      }
      grid[ty * logical + tx] = hexToRgb(PALETTE[ch]);
    }
  }
  return grid;
}

function buildRawScanlines(logicalGrid, logical, scale) {
  const size = logical * scale;
  const stride = 1 + size * 3;
  const raw = Buffer.alloc(stride * size);
  for (let py = 0; py < size; py += 1) {
    const logicalY = Math.floor(py / scale);
    const rowStart = py * stride;
    raw[rowStart] = 0; // PNG filter type 0 (None)
    for (let px = 0; px < size; px += 1) {
      const logicalX = Math.floor(px / scale);
      const rgb = logicalGrid[logicalY * logical + logicalX];
      const offset = rowStart + 1 + px * 3;
      raw[offset] = rgb[0];
      raw[offset + 1] = rgb[1];
      raw[offset + 2] = rgb[2];
    }
  }
  return raw;
}

const CRC_TABLE = (function buildCrcTable() {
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
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

export function encodePng(width, height, rawScanlines) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor RGB (opaque)
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = zlib.deflateSync(rawScanlines, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function renderIcon(spec) {
  const logicalGrid = buildLogicalGrid(spec.logical, spec.offset);
  const size = spec.logical * spec.scale;
  const raw = buildRawScanlines(logicalGrid, spec.logical, spec.scale);
  return encodePng(size, size, raw);
}

export function generateAll(targetDir) {
  validateArt(ART_ROWS);
  const dir = targetDir || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'icons');
  fs.mkdirSync(dir, { recursive: true });
  const outputs = [];
  ICON_SPECS.forEach((spec) => {
    const buffer = renderIcon(spec);
    const filePath = path.join(dir, spec.file);
    fs.writeFileSync(filePath, buffer);
    outputs.push({
      file: filePath,
      width: spec.logical * spec.scale,
      height: spec.logical * spec.scale,
      bytes: buffer.length,
    });
  });
  return outputs;
}

const isMain = (function () {
  try {
    if (!process.argv[1]) return false;
    return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
  } catch (error) {
    return false;
  }
})();

if (isMain) {
  const stats = validateArt(ART_ROWS);
  const outputs = generateAll();
  console.log(`图稿校验通过：非透明像素 ${stats.opaqueCount}，描边像素 ${stats.outlineCount}`);
  outputs.forEach((out) => {
    console.log(`${path.basename(out.file)}: ${out.width}×${out.height}, ${out.bytes} bytes`);
  });
}
