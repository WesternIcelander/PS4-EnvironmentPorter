// Disassembles the programs of one PS4 shader entry (gcn-disasm.js) and prints each Sony program's header words,
// input-usage slots and footer. Reads the PS4 dump; prints to the console only (game code: never commit the output).
// node tools/shaders/disasm.js <shader path id> <blob index> [record tag]
'use strict';
const path = require('path');
const U = require('../../converter/lib/unityfs');
const L = require('../../converter/data/ps4-layouts.json');
const { parseEntry, walk, shaderEntries } = require('./ps4program');
const C = L.commonStrings.join('\0') + '\0';
function ps4Shader(id) {
  const b = U.readBundle(path.join(__dirname, '../../../GameDump/CUSA12878-patch0/Media/StreamingAssets/aa/PS4/sharedassets_assets_all_068cd59e9a6fba13da706dc9269bf759.bundle'));
  const sf = U.readSerialized(b.files.find(f => f.path === 'CAB-cb38b3e2985c65d4cf8a63437da74a89').data, C);
  const o = sf.objects.find(o => String(o.pathID) === String(id)); return { o, sf, v: U.readObject(o, sf.le, sf.refTypes).value };
}
const { disassemble: disasm } = require('./gcn-disasm');
module.exports = { ps4Shader, disasm };
if (require.main === module) {
  const [id, bi, tagArg] = process.argv.slice(2);
  const { v } = ps4Shader(id); const e = shaderEntries(U, v).entry(Number(bi)); const r = parseEntry(e);
  console.log(v.m_ParsedForm.m_Name, 'blob', bi, 'keywords', r.keywords.join(' '));
  for (const g of r.progs) {
    if (!g.header || (tagArg !== undefined && String(g.tag) !== tagArg)) continue;
    const b = e.subarray(g.off, g.off + g.size); const w = []; for (let p = 0; p < g.code; p += 4) w.push(b.readUInt32LE(p).toString(16).padStart(8, '0'));
    console.log(`\n== record ${g.tag}, ${g.size} B; words before code:\n${w.join(' ')}`);
    const end = g.orb; const tail = []; for (let p = walk(b, g.code, end).at(-1).p + 4; p < end + 28; p += 4) tail.push(b.readUInt32LE(p).toString(16).padStart(8, '0'));
    console.log('after s_endpgm to the end of the footer:\n' + tail.join(' '));
    console.log(disasm(b.subarray(g.code, walk(b, g.code, end).at(-1).p + 4)));
    const rest = b.subarray(g.orb + 28); console.log('reflection', rest.length, 'B:', rest.toString('hex').match(/.{1,64}/g).join('\n'));
  }
}
