// PS4 shader programs as Unity 2022.3's PS4 player stores them (docs/recon/custom-shaders.md): the program entry
// (Unity header, keywords, records of Sony programs), and a minimal GCN (gfx7) instruction length decoder.
'use strict';
function parseEntry(e) {
  let p = 0; const u = () => { const x = e.readUInt32LE(p); p += 4; return x; };
  const r = { magic: u(), type: u(), pad: [u(), u(), u(), u()], keywords: [], progs: [] };
  for (let n = u(), i = 0; i < n; i++) { const l = u(); r.keywords.push(e.toString('latin1', p, p + l)); p = (p + l + 3) & ~3; }
  r.rest = u(); const stop = p + r.rest; // records: (tag, size, Sony program); tag 0 for vertex programs, 3 and 4 for pixel
  // programs with 16-bit (compressed) and 32-bit colour exports
  while (p + 8 <= stop) { const tag = u(); const size = u(); const start = p; r.progs.push(parseSony(e.subarray(start, start + size), tag, start)); p = start + size; }
  r.end = p; return r;
}
function parseSony(b, tag, off) {
  const shdr = b.indexOf('Shdr'); const orb = b.indexOf('OrbShdr');
  if (shdr < 0) return { tag, off, size: b.length, header: null, code: -1, orb, info: null, strings: [] };
  const pre = b.subarray(0, shdr);
  // Shdr header: magic, u16 major, u16 minor, u8 type, ...
  const h = { major: b.readUInt16LE(shdr + 4), minor: b.readUInt16LE(shdr + 6), type: b[shdr + 8] };
  const info = orb >= 0 ? { version: b[orb + 7], bits: b.readUInt32LE(orb + 8), length: b.readUInt32LE(orb + 8) >>> 8, usageOff: b[orb + 12], nSlots: b[orb + 13], hash0: b.readUInt32LE(orb + 16).toString(16), hash1: b.readUInt32LE(orb + 20).toString(16), crc: b.readUInt32LE(orb + 24).toString(16) } : null;
  // Code: ends at the OrbShdr footer; starts length bytes before it... find s_mov_b32 vcc_hi, lit (ff03ebbe).
  const code = b.indexOf(Buffer.from('ff03ebbe', 'hex'), shdr);
  const strs = (b.subarray(orb).toString('latin1').match(/[\x20-\x7e]{3,}/g) || []);
  return { tag, off, size: b.length, preHex: pre.toString('hex'), shdr, header: h, code, orb, codeLen: orb - code, info, strings: strs.slice(1) };
}

function insnLen(b, p) {
  const w = b.readUInt32LE(p); const t = w >>> 0;
  const lit = s => (s === 255 ? 4 : 0);
  if ((t >>> 23) === 0x17d) return 4 + lit(t & 0xff);                      // SOP1
  if ((t >>> 23) === 0x17e) return 4 + lit(t & 0xff) + (lit((t >>> 8) & 0xff) && !lit(t & 0xff) ? 4 : 0); // SOPC
  if ((t >>> 23) === 0x17f) return 4;                                      // SOPP
  if ((t >>> 28) === 0xb) return 4;                                        // SOPK
  if ((t >>> 30) === 0x2) return 4 + ((t & 0xff) === 255 || ((t >>> 8) & 0xff) === 255 ? 4 : 0); // SOP2
  if ((t >>> 27) === 0x18) return 4 + (((t >>> 8) & 1) === 0 && (t & 0xff) === 255 ? 4 : 0); // SMRD
  if ((t >>> 25) === 0x3f) return 4 + lit(t & 0x1ff);                      // VOP1
  if ((t >>> 25) === 0x3e) return 4 + lit(t & 0x1ff);                      // VOPC
  if ((t >>> 31) === 0) return 4 + lit(t & 0x1ff) + ((((t >>> 25) & 0x3f) === 0x20 || ((t >>> 25) & 0x3f) === 0x21) ? 4 : 0); // VOP2 (madmk/madak carry a constant)
  const top6 = t >>> 26;
  if (top6 === 0x32) return 4;                                             // VINTRP
  if ([0x34, 0x36, 0x38, 0x3a, 0x3c, 0x3e].includes(top6)) return 8;       // VOP3, DS, MUBUF, MTBUF, MIMG, EXP
  throw new Error('unknown encoding ' + t.toString(16) + ' at ' + p);
}
function walk(b, start, end) { const out = []; for (let p = start; p < end;) { const n = insnLen(b, p); out.push({ p, n, w: b.readUInt32LE(p) >>> 0 }); if ((b.readUInt32LE(p) >>> 0) === 0xbf810000) break; p += n; } return out; }
const isExp = w => (w >>> 26) === 0x3e;

// A shader's program entries: blob index -> Buffer (segments are LZ4-compressed; segment 0 starts with the index).
function shaderEntries(U, v) {
  const blob = Buffer.from(v.compressedBlob);
  const offs = v.offsets.flatMap(a => a.vector || a), cl = v.compressedLengths.flatMap(a => a.vector || a), dl = v.decompressedLengths.flatMap(a => a.vector || a);
  const segs = offs.map((o, i) => Buffer.from(U.lz4(blob.subarray(o, o + cl[i]), dl[i])));
  const idx = segs[0]; const count = idx.readUInt32LE(0);
  const entry = i => { const o = idx.readUInt32LE(4 + i * 12), l = idx.readUInt32LE(8 + i * 12), s = idx.readUInt32LE(12 + i * 12); return segs[s].subarray(o, o + l); };
  return { segs, count, entry };
}
module.exports = { parseEntry, parseSony, insnLen, walk, isExp, shaderEntries };
