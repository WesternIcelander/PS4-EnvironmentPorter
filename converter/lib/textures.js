'use strict';
// PLAN.md step 4: texture data, PC layout -> PS4 layout.
// The PS4 stores textures tiled: blocks (pixels, or 4x4 blocks for BC formats) in 8x8 tiles, Morton order inside a
// tile, tiles in rows, each mip padded to whole tiles (docs/recon/environments.md, "Textures").

// TextureFormat -> [block size in pixels, bytes per block].
const FORMATS = {
  1: [1, 1], // Alpha8
  3: [1, 3], // RGB24
  4: [1, 4], // RGBA32
  5: [1, 4], // ARGB32
  9: [1, 2], // R16
  10: [4, 8], // DXT1
  12: [4, 16], // DXT5
  13: [1, 2], // RGBA4444
  14: [1, 4], // BGRA32
  15: [1, 2], // RHalf
  16: [1, 4], // RGHalf
  17: [1, 8], // RGBAHalf
  18: [1, 4], // RFloat
  20: [1, 16], // RGBAFloat
  24: [4, 16], // BC6H
  25: [4, 16], // BC7
  26: [4, 8], // BC4
  27: [4, 16], // BC5
  62: [1, 2], // RG16
  63: [1, 1], // R8
};
const NAMES = { 1: 'Alpha8', 3: 'RGB24', 4: 'RGBA32', 5: 'ARGB32', 9: 'R16', 10: 'DXT1', 12: 'DXT5', 13: 'RGBA4444', 14: 'BGRA32', 15: 'RHalf', 16: 'RGHalf', 17: 'RGBAHalf', 18: 'RFloat', 20: 'RGBAFloat', 24: 'BC6H', 25: 'BC7', 26: 'BC4', 27: 'BC5', 28: 'DXT1Crunched', 29: 'DXT5Crunched', 62: 'RG16', 63: 'R8' };

function morton3(x, y) { let m = 0; for (let i = 0; i < 3; i++) m |= (((x >> i) & 1) << (2 * i)) | (((y >> i) & 1) << (2 * i + 1)); return m; }

// Size in bytes of one mip on PC (linear).
function linearSize(format, w, h) {
  const [bs, bpb] = FORMATS[format];
  return Math.max(1, Math.ceil(w / bs)) * Math.max(1, Math.ceil(h / bs)) * bpb;
}

// One mip, linear -> tiled.
function tileMip(src, w, h, bs, bpb) {
  const bw = Math.max(1, Math.ceil(w / bs)), bh = Math.max(1, Math.ceil(h / bs));
  // Rows of tiles: 8-bit formats pad the pitch to 16 pixels (2 tiles).
  let tw = Math.ceil(bw / 8); if (bpb === 1 && bs === 1) tw = Math.ceil(tw / 2) * 2;
  const th = Math.ceil(bh / 8);
  // Each mip takes at least 256 bytes (seen with 8-bit formats; one tile of a 32-bit or BC format is already that).
  const out = Buffer.alloc(Math.max(tw * th * 64 * bpb, 256));
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const t = (y >> 3) * tw + (x >> 3);
    src.copy(out, (t * 64 + morton3(x & 7, y & 7)) * bpb, (y * bw + x) * bpb, (y * bw + x + 1) * bpb);
  }
  return out;
}

// RGB24 -> RGBX (X = 0xff): tiled RGB24 is stored with 4 bytes per pixel (the format stays RGB24).
function rgb24to32(src) {
  const n = src.length / 3; const out = Buffer.alloc(n * 4, 0xff);
  for (let i = 0; i < n; i++) { out[i * 4] = src[i * 3]; out[i * 4 + 1] = src[i * 3 + 1]; out[i * 4 + 2] = src[i * 3 + 2]; }
  return out;
}

// All mips (and faces) of a texture: PC data -> tiled PS4 data. faces: 1, or 6 for cubemaps (each face with its mips).
function toPS4({ format, width, height, mips, faces = 1 }, data) {
  const f = FORMATS[format]; if (!f) throw new Error('texture format ' + (NAMES[format] || format) + ' not supported');
  let [bs, bpb] = f; const parts = []; let p = 0;
  for (let face = 0; face < faces; face++) {
    let w = width, h = height;
    for (let m = 0; m < mips; m++) {
      const n = linearSize(format, w, h);
      if (p + n > data.length) throw new Error(`texture data too short (${data.length}) for ${width}x${height} ${NAMES[format]} ${mips} mips`);
      const mip = data.subarray(p, p + n);
      parts.push(format === 3 ? tileMip(rgb24to32(mip), w, h, 1, 4) : tileMip(mip, w, h, bs, bpb));
      p += n; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
    }
  }
  if (p !== data.length) throw new Error(`texture data ${data.length} bytes, expected ${p}`);
  return Buffer.concat(parts);
}

module.exports = { FORMATS, NAMES, morton3, linearSize, tileMip, rgb24to32, toPS4 };

// Formats whose tiling is checked against the PS4's own textures (tools/texoracle.js). Other formats stay untiled.
const TILED = new Set([1, 3, 4, 10, 12, 25, 63]); // Alpha8, RGB24, RGBA32, DXT1, DXT5, BC7, R8
const isPow2 = n => n > 0 && (n & (n - 1)) === 0;

// Like the PS4 build: 2D textures with power-of-two sizes that aren't readable are tiled ("preprocessed"); cubemaps,
// other sizes, readable and crunched textures stay in PC layout and the PS4 lays them out when it loads them.
function shouldTile(classID, v) {
  return classID === 28 && !v.m_IsReadable && isPow2(v.m_Width) && isPow2(v.m_Height) && TILED.has(v.m_TextureFormat);
}

// Converts a texture's data in place of its PC data. v: the converted object (PS4 layout), changed in place.
// Returns the PS4 data.
function convertTexture(classID, v, data) {
  if (!shouldTile(classID, v)) { if ('m_IsPreProcessed' in v) v.m_IsPreProcessed = false; return data; }
  const out = toPS4({ format: v.m_TextureFormat, width: v.m_Width, height: v.m_Height, mips: v.m_MipCount }, data);
  v.m_IsPreProcessed = true; v.m_CompleteImageSize = out.length;
  return out;
}

module.exports.TILED = TILED;
module.exports.shouldTile = shouldTile;
module.exports.convertTexture = convertTexture;
