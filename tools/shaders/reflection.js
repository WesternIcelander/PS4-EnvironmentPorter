// Dumps the Sony reflection data after a program's footer (docs/ps4-shaders.md) as dwords, resolving self-relative
// offsets that point at the string table. Reads the PS4 dump; prints names and numbers only.
// node tools/shaders/reflection.js <shader path id> <blob index> [record tag]
'use strict';
const { ps4Shader } = require('./disasm'); const { unpack } = require('./blob'); const { parseEntry } = require('./ps4program'); const SB = require('./sbrecord');
const [id, bi, tag] = process.argv.slice(2);
const { v } = ps4Shader(id); const e = unpack(v).entries[Number(bi)].data; const r = parseEntry(e);
for (const g of r.progs) {
  if (!g.header || (tag !== undefined && String(g.tag) !== tag)) continue;
  const p = SB.parse(e.subarray(g.off, g.off + g.size)); const b = p.reflection;
  // String table: the run of NUL-terminated names at the end.
  let s = b.length - 1; while (s > 0 && (b[s - 1] === 0 || (b[s - 1] >= 0x20 && b[s - 1] < 0x7f))) s--; s = (s + 3) & ~3;
  const strs = new Map(); for (let k = s; k < b.length;) { const z = b.indexOf(0, k); if (z < 0 || z === k) { k++; continue; } strs.set(k, b.toString('latin1', k, z)); k = z + 1; }
  console.log(`record ${g.tag}: reflection ${b.length} B, strings from 0x${s.toString(16)}`);
  const rows = [];
  for (let k = 0; k < s; k += 4) {
    const w = b.readUInt32LE(k); const t = strs.get(k + w);
    rows.push(`${k.toString(16).padStart(4, '0')}: ${w.toString(16).padStart(8, '0')}${t !== undefined ? '  -> "' + t + '"' : (w > 0 && w < 0x4000 && k + w < s && (k + w) % 4 === 0 ? '  -> @' + (k + w).toString(16) : '')}`);
  }
  console.log(rows.join('\n')); console.log('strings:', [...strs.values()].join(' | '));
}
