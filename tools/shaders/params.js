// Decodes a parameter entry of a PS4 shader blob (docs/ps4-shaders.md). Reads the PS4 dump; prints names and numbers.
// node tools/shaders/params.js <shader path id> <entry index>   (or require: decodeParams(buffer))
'use strict';
function decodeParams(b) {
  let p = 0; const u = () => { const x = b.readUInt32LE(p); p += 4; return x; };
  const s = () => { const n = u(); const t = b.toString('latin1', p, p + n); p += (n + 3) & ~3; return t; };
  const magic = u(); const ncb = u() - 1; const hdr = [u(), u(), u(), u()]; const cbs = [];
  const members = n => { const out = []; for (let j = 0; j < n; j++) { const name = s(); out.push({ name, type: u(), rows: u(), cols: u(), matrix: u(), array: u(), offset: u() }); } return out; };
  for (let i = 0; i < ncb; i++) {
    const name = s(); const size = u(); const ms = members(u()); const ns = u(); const structs = [];
    for (let k = 0; k < ns; k++) { const sn = s(); structs.push({ name: sn, a: u(), array: u(), size: u(), members: members(u()) }); }
    cbs.push({ name, size, members: ms, structs });
  }
  const rest = []; const nb = u(); const bindings = [];
  for (let i = 0; i < nb; i++) { const name = s(); bindings.push({ name, w: [u(), u(), u()] }); }
  while (p + 4 <= b.length) rest.push(u());
  return { magic: magic.toString(16), hdr, cbs, bindings, rest };
}
module.exports = { decodeParams };
if (require.main === module) {
  const { ps4Shader } = require('./disasm'); const { unpack } = require('./blob');
  const [id, i] = process.argv.slice(2); const { v } = ps4Shader(id);
  console.log(JSON.stringify(decodeParams(unpack(v).entries[Number(i)].data), null, 1));
}
