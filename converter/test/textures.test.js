'use strict';
const test = require('node:test'); const assert = require('node:assert');
const T = require('../lib/textures');

// Pixel (x, y) of a linear w x h image with 1-byte pixels -> its byte offset in the tiled mip.
function tiledOffset(x, y, w, bpb, pitchTiles) { return (((y >> 3) * pitchTiles + (x >> 3)) * 64 + T.morton3(x & 7, y & 7)) * bpb; }

test('Morton order inside an 8x8 tile', () => {
  assert.deepStrictEqual([[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [7, 7]].map(([x, y]) => T.morton3(x, y)), [0, 1, 2, 3, 4, 63]);
});

test('32-bit texture: tiles in rows, padded to whole tiles', () => {
  const w = 16, h = 8; const src = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) src.writeUInt32LE(i, i * 4);
  const out = T.tileMip(src, w, h, 1, 4); assert.strictEqual(out.length, 2 * 64 * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) assert.strictEqual(out.readUInt32LE(tiledOffset(x, y, w, 4, 2)), y * w + x);
  assert.strictEqual(T.tileMip(Buffer.alloc(4 * 4 * 4), 4, 4, 1, 4).length, 256); // 4x4 -> one tile
});

test('8-bit formats: pitch of 2 tiles, at least 256 bytes a mip', () => {
  const w = 8, h = 16; const src = Buffer.alloc(w * h); for (let i = 0; i < w * h; i++) src[i] = i;
  const out = T.tileMip(src, w, h, 1, 1); assert.strictEqual(out.length, 4 * 64); // 2x2 tiles, not 1x2
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) assert.strictEqual(out[tiledOffset(x, y, w, 1, 2)], y * w + x);
  assert.strictEqual(T.tileMip(Buffer.alloc(1), 1, 1, 1, 1).length, 256);
});

test('BC formats tile 4x4 blocks', () => {
  const src = Buffer.alloc(16 * 16 / 16 * 16); for (let b = 0; b < 16; b++) src.fill(b, b * 16, b * 16 + 16); // BC7 16x16: 4x4 blocks
  const out = T.tileMip(src, 16, 16, 4, 16); assert.strictEqual(out.length, 64 * 16);
  for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) assert.strictEqual(out[T.morton3(bx, by) * 16], by * 4 + bx);
});

test('RGB24 is stored as RGBX, X = 0xff', () => {
  assert.deepStrictEqual([...T.rgb24to32(Buffer.from([1, 2, 3, 4, 5, 6]))], [1, 2, 3, 255, 4, 5, 6, 255]);
  const out = T.toPS4({ format: 3, width: 2, height: 2, mips: 2 }, Buffer.alloc((4 + 1) * 3, 7));
  assert.strictEqual(out.length, 512); assert.deepStrictEqual([...out.subarray(0, 4)], [7, 7, 7, 255]);
});

test('toPS4 checks the data size; which textures get tiled', () => {
  assert.throws(() => T.toPS4({ format: 4, width: 4, height: 4, mips: 2 }, Buffer.alloc(64)), /too short/);
  assert.throws(() => T.toPS4({ format: 4, width: 4, height: 4, mips: 1 }, Buffer.alloc(68)), /expected 64/);
  const v = (o) => ({ m_Width: 256, m_Height: 256, m_IsReadable: false, m_TextureFormat: 25, ...o });
  assert.strictEqual(T.shouldTile(28, v()), true);
  assert.strictEqual(T.shouldTile(28, v({ m_Width: 28 })), false); // not a power of two
  assert.strictEqual(T.shouldTile(28, v({ m_IsReadable: true })), false);
  assert.strictEqual(T.shouldTile(28, v({ m_TextureFormat: 27 })), false); // BC5: tiling not checked yet
  assert.strictEqual(T.shouldTile(89, v()), false); // cubemaps stay in PC layout
  const t = { m_Width: 4, m_Height: 4, m_IsReadable: false, m_TextureFormat: 4, m_MipCount: 1, m_IsPreProcessed: false, m_CompleteImageSize: 64 };
  assert.strictEqual(T.convertTexture(28, t, Buffer.alloc(64)).length, 256);
  assert.strictEqual(t.m_IsPreProcessed, true); assert.strictEqual(t.m_CompleteImageSize, 256);
});
