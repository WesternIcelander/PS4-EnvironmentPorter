// Lists a PS4 shader's programs (docs/recon/custom-shaders.md): per pass and stage, the keywords, and for each Sony
// program its record tag, sizes, code length, instruction count and exports. Reads the PS4 dump; prints no code.
// node tools/shaders/dump.js <shader path id in the PS4's sharedassets>
'use strict';
const path = require('path');
const U = require('../../converter/lib/unityfs');
const L = require('../../converter/data/ps4-layouts.json');
const { parseEntry, walk, isExp, shaderEntries } = require('./ps4program');
const C = L.commonStrings.join('\0') + '\0';
const b = U.readBundle(path.join(__dirname, '../../../GameDump/CUSA12878-patch0/Media/StreamingAssets/aa/PS4/sharedassets_assets_all_068cd59e9a6fba13da706dc9269bf759.bundle'));
const sf = U.readSerialized(b.files.find(f => f.path === 'CAB-cb38b3e2985c65d4cf8a63437da74a89').data, C);
const o = sf.objects.find(o => String(o.pathID) === process.argv[2]); if (!o) { console.error('no such shader'); process.exit(1); }
const v = U.readObject(o, sf.le, sf.refTypes).value; const p = v.m_ParsedForm; const { entry } = shaderEntries(U, v);
console.log(p.m_Name, '| properties:', p.m_PropInfo.m_Props.map(x => x.m_Name).join(' '));
for (const ss of p.m_SubShaders) for (const [pi, ps] of ss.m_Passes.entries()) for (const st of ['progVertex', 'progFragment']) for (const t of ps[st].m_PlayerSubPrograms) for (const sp of t) {
  const e = entry(sp.m_BlobIndex); const r = parseEntry(e);
  console.log(`${st} pass ${pi} blob ${sp.m_BlobIndex} [${r.keywords.join(' ')}]`);
  for (const g of r.progs) {
    const bb = e.subarray(g.off, g.off + g.size); let ins = []; try { ins = g.code >= 0 && g.orb > g.code ? walk(bb, g.code, g.orb) : []; } catch {}
    console.log(`  record ${g.tag}: ${g.size} B, code ${g.info ? g.info.length : '?'} B, ${ins.length} instructions, exports ${ins.filter(i => isExp(i.w)).map(i => i.w.toString(16)).join(' ')}, input slots ${g.info ? g.info.nSlots : '?'}`);
  }
}
