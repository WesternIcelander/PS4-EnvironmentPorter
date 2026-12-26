// Step 15's console test (docs/recon/custom-shaders.md): copies a shader from the PS4 dump into a converted scene bundle,
// replaces the code of every pixel shader with our own (a constant colour) and points materials at it. Dev-only: the
// output holds the PS4 game's shader and stays in out/.
// node tools/shaders/solid-test.js <scenes bundle> <out bundle> <material>[,<material>…] [shader path id] [r,g,b,a]
//   shader: a path id in the PS4's sharedassets (default Custom/Glowing); channels 0, 0.5, 1 or 2. NOPATCH=1 copies it unchanged.
'use strict';
const U = require('../../converter/lib/unityfs');
const W = require('../../converter/lib/writer');
const L = require('../../converter/data/ps4-layouts.json');
const { parseEntry, walk, isExp } = require('./ps4program');
const fs = require('fs'); const C = L.commonStrings.join('\0') + '\0';
const [src, dst, matName, shaderId = '-8907512664028916274', rgba = '1,0,1,1'] = process.argv.slice(2);
const PATCH = process.env.NOPATCH ? false : true;
const sb = U.readBundle(require('path').join(__dirname, '../../../GameDump/CUSA12878-patch0/Media/StreamingAssets/aa/PS4/sharedassets_assets_all_068cd59e9a6fba13da706dc9269bf759.bundle'));
const ssf = U.readSerialized(sb.files.find(f => f.path === 'CAB-cb38b3e2985c65d4cf8a63437da74a89').data, C);
const so = ssf.objects.find(o => String(o.pathID) === shaderId); const v = U.readObject(so, ssf.le, ssf.refTypes).value;

// Inline constants for 0, 0.5 and 1.0 (VOP src0 field).
const K = { 0: 128, 0.5: 240, 1: 242, '-1': 243, 2: 244 }; const col = rgba.split(',').map(Number).map(x => { if (!(String(x) in K)) throw new Error('colour channels must be 0, 0.5, 1 or 2'); return K[x]; });
const vmov = (d, s) => 0x7e000200 | (d << 17) | s;               // v_mov_b32 vd, src
const pkrtz = (d, a, b) => (0x2f << 25) | (d << 17) | (b << 9) | (256 + a); // v_cvt_pkrtz_f16_f32 vd, va, vb
function patchProgram(b, g) {
  const ins = walk(b, g.code, g.orb); const ex = ins.filter(i => isExp(i.w)); if (ex.length !== 1) throw new Error('exports ' + ex.length);
  const e0 = ex[0].w, compr = (e0 >>> 10) & 1;
  const words = [vmov(0, col[0]), vmov(1, col[1]), vmov(2, col[2]), vmov(3, col[3])];
  if (compr) words.push(pkrtz(0, 0, 1) >>> 0, pkrtz(1, 2, 3) >>> 0, e0, 0x00000100); else words.push(e0, 0x03020100);
  words.push(0xbf810000);
  const at = g.code + 8; if (at + words.length * 4 > g.orb) throw new Error('no room');
  words.forEach((w, i) => b.writeUInt32LE(w >>> 0, at + i * 4));
  return compr;
}
// Decompress, patch fragment programs, recompress.
const blob = Buffer.from(v.compressedBlob);
const offs = v.offsets.flatMap(a => a.vector || a), cl = v.compressedLengths.flatMap(a => a.vector || a), dl = v.decompressedLengths.flatMap(a => a.vector || a);
const segs = offs.map((o, i) => Buffer.from(U.lz4(blob.subarray(o, o + cl[i]), dl[i])));
const idx = segs[0]; const ent = i => [idx.readUInt32LE(4 + i * 12), idx.readUInt32LE(8 + i * 12), idx.readUInt32LE(12 + i * 12)];
let n = 0;
for (const ss of v.m_ParsedForm.m_SubShaders) for (const ps of ss.m_Passes) {
  const st = ps.m_State; st.rtBlend0.srcBlend.val = 1; st.rtBlend0.destBlend.val = 0; st.rtBlend0.srcBlend.name = st.rtBlend0.destBlend.name = '<noninit>';
  st.zWrite.val = 1; st.zWrite.name = '<noninit>'; st.zTest.val = 4; st.zTest.name = '<noninit>';
  for (const t of ps.progFragment.m_PlayerSubPrograms) for (const sp of t) {
    const [o, l, s] = ent(sp.m_BlobIndex); const e = segs[s].subarray(o, o + l); const r = parseEntry(e);
    for (const g of r.progs) { if (PATCH) patchProgram(e.subarray(g.off, g.off + g.size), g); n++; }
  }
}
const comp = segs.map(s => W.lz4Compress(s)); let pos = 0; const newOffs = comp.map(c => { const o = pos; pos += c.length; return o; });
const setArr = (arr, vals) => { let k = 0; for (const a of arr) { const x = a.vector || a; for (let i = 0; i < x.length; i++) x[i] = vals[k++]; } };
setArr(v.offsets, newOffs); setArr(v.compressedLengths, comp.map(c => c.length)); setArr(v.decompressedLengths, segs.map(s => s.length));
v.compressedBlob = Buffer.concat(comp);
v.m_ParsedForm.m_Name = 'EnvironmentPorter/Test' + (PATCH ? 'Solid' : 'Copy');
console.log('programs', n, PATCH ? 'patched' : 'copied');

const b = U.readBundle(src); const newId = 7700000000000000001n;
const files = b.files.map(f => {
  if (!/\.sharedAssets$/.test(f.path)) return f;
  const sf = U.readSerialized(f.data, C);
  let ti = sf.types.findIndex(t => t.classID === 48);
  if (ti < 0) { sf.types.push({ ...so.type, deps: [] }); ti = sf.types.length - 1; }
  const data = W.writeObject(v, so.type.tree, true, []);
  sf.objects.push({ pathID: newId, typeIndex: ti, type: sf.types[ti], classID: 48, data });
  let hit = 0;
  for (const o of sf.objects.filter(o => o.classID === 21)) { const m = U.readObject(o, sf.le, sf.refTypes).value; if (!matName.split(',').includes(m.m_Name)) continue; m.m_Shader = { m_FileID: 0, m_PathID: newId }; o.data = W.writeObject(m, o.type.tree, sf.le, sf.refTypes); hit++; }
  console.log(f.path, 'materials pointed at it:', hit);
  return { ...f, data: W.writeSerialized(sf, C) };
});
fs.writeFileSync(dst, W.writeBundle({ player: b.player, engine: b.engine, files }));
