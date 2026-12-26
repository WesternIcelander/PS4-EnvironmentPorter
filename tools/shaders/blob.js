// A Shader object's compressed blob (Unity 2022.3, one platform): unpacks it into entries and packs it back.
// Segment 0 starts with the index (count, then offset, length, segment per entry); entries follow in their segments.
'use strict';
const U = require('../../converter/lib/unityfs');
const W = require('../../converter/lib/writer');

const flat = a => a.flatMap(x => x.vector || x);
function unpack(v) {
  const blob = Buffer.from(v.compressedBlob);
  const offs = flat(v.offsets), cl = flat(v.compressedLengths), dl = flat(v.decompressedLengths);
  const segs = offs.map((o, i) => Buffer.from(U.lz4(blob.subarray(o, o + cl[i]), dl[i])));
  const idx = segs[0]; const n = idx.readUInt32LE(0); const entries = [];
  for (let i = 0; i < n; i++) {
    const o = idx.readUInt32LE(4 + i * 12), l = idx.readUInt32LE(8 + i * 12), s = idx.readUInt32LE(12 + i * 12);
    entries.push({ seg: s, off: o, data: Buffer.from(segs[s].subarray(o, o + l)) });
  }
  return { entries, segCount: segs.length, segs };
}
// Packs entries back into the same segments, each in its original order, 4-byte aligned like Unity.
function pack(v, { entries, segCount }) {
  const n = entries.length; const indexSize = 4 + n * 12;
  const parts = Array.from({ length: segCount }, () => []); const pos = new Array(segCount).fill(0); pos[0] = indexSize;
  const order = entries.map((e, i) => i).sort((a, b) => entries[a].seg - entries[b].seg || entries[a].off - entries[b].off);
  const idx = Buffer.alloc(indexSize); idx.writeUInt32LE(n, 0);
  for (const i of order) {
    const e = entries[i]; const s = e.seg;
    const pad = (4 - (pos[s] & 3)) & 3; if (pad) { parts[s].push(Buffer.alloc(pad)); pos[s] += pad; }
    idx.writeUInt32LE(pos[s], 4 + i * 12); idx.writeUInt32LE(e.data.length, 8 + i * 12); idx.writeUInt32LE(s, 12 + i * 12);
    parts[s].push(e.data); pos[s] += e.data.length;
  }
  const segs = parts.map((p, s) => Buffer.concat(s === 0 ? [idx, ...p] : p));
  const comp = segs.map(s => W.lz4Compress(s)); let o = 0; const newOffs = comp.map(c => { const x = o; o += c.length; return x; });
  const setArr = (arr, vals) => { let k = 0; for (const a of arr) { const x = a.vector || a; for (let i = 0; i < x.length; i++) x[i] = vals[k++]; } };
  setArr(v.offsets, newOffs); setArr(v.compressedLengths, comp.map(c => c.length)); setArr(v.decompressedLengths, segs.map(s => s.length));
  v.compressedBlob = Buffer.concat(comp);
  return segs;
}
module.exports = { unpack, pack };

if (require.main === module) { // round trip check: node tools/shaders/blob.js <PS4 shader path id>
  const { ps4Shader } = require('./disasm');
  const { v } = ps4Shader(process.argv[2]); const u = unpack(v);
  const before = u.segs.map(s => s.toString('hex'));
  const segs = pack(v, u); const same = segs.every((s, i) => s.toString('hex') === before[i]);
  console.log(u.entries.length, 'entries in', u.segCount, 'segments; repacked identical:', same);
  if (!same) segs.forEach((s, i) => { if (s.toString('hex') !== before[i]) { let k = 0; while (s[k] === u.segs[i][k]) k++; console.log('segment', i, 'differs at', k, 'lengths', s.length, u.segs[i].length); } });
}
