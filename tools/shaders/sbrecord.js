// Sony programs inside Unity's PS4 program records (docs/recon/custom-shaders.md): parse() splits one into its parts,
// build() writes one from parts, computing every size, offset and pointer from the code. Layout:
//   prefix (36 B): 0xa5fe0400, hash0, hash1, flags (0x03000101 pixel, 0x03000100 vertex), Sony binary size, 16 zero bytes
//   'Shdr' header (16 B): magic, u16 7, u16 2, u8 type (1 vertex, 2 pixel), u8 body size in dwords, u8 0, u8 3, u32 0
//   body: common data (program size | slot count << 24, u32 0), stage registers (first one: code offset from the body),
//         counts, input-usage slots, semantics
//   program: s_mov_b32 vcc_hi, N (the footer is at (N + 1) * 8 bytes), code up to s_endpgm, then fill, the slot count
//            * 4, the slots again, 0 or 4 bytes of padding, the constant 42030000 dae25f1a
//   footer (28 B): 'OrbShdr', 7, bits (1 | type << 2 | 1 << 6 | code length << 8), usage offset in dwords back from
//                  the footer to the end of the slot copy, slot count, 0x14, 0x05, hash0, hash1, crc
//   reflection: the rest (PSSL names of buffers and members), passed through.
'use strict';
const VCC_HI = 0xbeeb03ff;
const TAIL = Buffer.from('42030000dae25f1a', 'hex');

function parse(b) {
  const p = { prefix: b.subarray(0, 36), hash0: b.readUInt32LE(4), hash1: b.readUInt32LE(8), flags: b.readUInt32LE(12) };
  const h = 36; if (b.readUInt32LE(h) !== 0x72646853) throw new Error('no Shdr');
  p.type = b[h + 8]; p.bodyDW = b[h + 9]; p.hdr = b.subarray(h, h + 16);
  const body = h + 16; p.body = []; for (let i = 0; i < p.bodyDW; i++) p.body.push(b.readUInt32LE(body + i * 4));
  const code = body + p.bodyDW * 4; if (b.readUInt32LE(code) !== VCC_HI) throw new Error('no vcc_hi marker');
  const footer = code + (b.readUInt32LE(code + 4) + 1) * 8; if (b.toString('latin1', footer, footer + 7) !== 'OrbShdr') throw new Error('no footer');
  const bits = b.readUInt32LE(footer + 8);
  p.codeLen = bits >>> 8; p.code = b.subarray(code + 8, code + p.codeLen); // without the marker
  p.post = b.subarray(code + p.codeLen, footer);
  p.footer = { version: b[footer + 7], bits, usageOff: b[footer + 12], nSlots: b[footer + 13], f14: b[footer + 14], f15: b[footer + 15], crc: b.readUInt32LE(footer + 24) };
  p.slots = []; const se = footer - p.footer.usageOff * 4; for (let i = 0; i < p.footer.nSlots; i++) p.slots.push(b.readUInt32LE(se - (p.footer.nSlots - i) * 4));
  p.reflection = b.subarray(footer + 28);
  p.sbSize = b.readUInt32LE(16);
  return p;
}

// parts: { type, flags, hash0, hash1, body (dwords; body[0] and body[2] are set here), slots, code (Buffer, from the
// instruction after the marker to s_endpgm), reflection, crc, post (optional: keep an original's bytes after the code) }
function build(parts) {
  const { type, slots } = parts;
  const codeLen = 8 + parts.code.length;
  let post = parts.post;
  if (!post) { // our own: fill, slot count * 4, the slots, padding to make the footer 8-aligned, the constant
    const tail = Buffer.alloc(4 + slots.length * 4); tail.writeUInt32LE(slots.length * 4, 0); slots.forEach((s, i) => tail.writeUInt32LE(s >>> 0, 4 + i * 4));
    let fill = 0; while ((codeLen + fill + tail.length + TAIL.length) % 8) fill++;
    const fillBuf = Buffer.alloc(fill); for (let i = 0; i + 3 <= fill; i += 3) fillBuf.set([0xcd, 0xe8, 0x01], i); // Sony's fill: cd e8 01 repeated, then zeros
    post = Buffer.concat([fillBuf, tail, TAIL]);
  }
  const usageOff = parts.post ? parts.usageOff : 2;
  const progLen = codeLen + post.length; if (progLen % 8) throw new Error('footer not 8-aligned');
  const body = [...parts.body];
  const bodyBytes = body.length * 4;
  const shaderSize = progLen + 28;
  body[0] = (shaderSize & 0x7fffff) | (slots.length << 24) | (body[0] & 0x800000);
  body[2] = bodyBytes; // first stage register: the code's offset from the start of the body
  const hdr = Buffer.alloc(16); hdr.writeUInt32LE(0x72646853, 0); hdr.writeUInt16LE(7, 4); hdr.writeUInt16LE(2, 6);
  hdr[8] = type; hdr[9] = body.length; hdr[10] = 0; hdr[11] = 3;
  const sbSize = 16 + bodyBytes + shaderSize;
  const prefix = Buffer.alloc(36); prefix.writeUInt32LE(0xa5fe0400, 0); prefix.writeUInt32LE(parts.hash0 >>> 0, 4); prefix.writeUInt32LE(parts.hash1 >>> 0, 8);
  prefix.writeUInt32LE(parts.flags >>> 0, 12); prefix.writeUInt32LE(sbSize, 16);
  const bodyBuf = Buffer.alloc(bodyBytes); body.forEach((w, i) => bodyBuf.writeUInt32LE(w >>> 0, i * 4));
  const marker = Buffer.alloc(8); marker.writeUInt32LE(VCC_HI, 0); marker.writeUInt32LE(progLen / 8 - 1, 4);
  const footer = Buffer.alloc(28); footer.write('OrbShdr', 0, 'latin1'); footer[7] = 7;
  footer.writeUInt32LE((1 | ((type === 1 ? 1 : 0) << 2) | (1 << 6) | (codeLen << 8)) >>> 0, 8);
  footer[12] = usageOff; footer[13] = slots.length; footer[14] = 0x14; footer[15] = 0x05;
  footer.writeUInt32LE(parts.hash0 >>> 0, 16); footer.writeUInt32LE(parts.hash1 >>> 0, 20); footer.writeUInt32LE((parts.crc || 0) >>> 0, 24);
  return Buffer.concat([prefix, hdr, bodyBuf, marker, parts.code, post, footer, parts.reflection || Buffer.alloc(0)]);
}
module.exports = { parse, build, TAIL };

if (require.main === module) { // node tools/shaders/sbrecord.js <PS4 shader path id>: rebuilds every record from its parts
  const { ps4Shader } = require('./disasm'); const { unpack } = require('./blob'); const { parseEntry } = require('./ps4program');
  const { v } = ps4Shader(process.argv[2]); const { entries } = unpack(v); let same = 0, diff = 0, ownSame = 0;
  for (const e of entries) {
    let r; try { r = parseEntry(e.data); } catch { continue; }
    for (const g of r.progs) {
      if (!g.header) continue; const b = e.data.subarray(g.off, g.off + g.size); const p = parse(b);
      const keep = build({ ...p, usageOff: p.footer.usageOff, crc: p.footer.crc });
      if (keep.equals(b)) same++; else { diff++; if (diff < 3) console.log('differs', b.length, keep.length); }
      // Our own post-code layout: same as the original wherever the original has no usage masks.
      const own = build({ ...p, post: null, crc: p.footer.crc }); if (own.equals(b)) ownSame++;
    }
  }
  console.log(v.m_ParsedForm.m_Name, 'records rebuilt identical:', same, 'different:', diff, '| identical with our own post-code layout:', ownSame);
}
