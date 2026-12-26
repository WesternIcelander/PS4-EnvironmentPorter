// Shaders of our own for the PS4 (PLAN.md step 16, docs/ps4-shaders.md): writes a Unity 2022.3 Shader object for the PS4
// player around GPU programs assembled from our sources (shaders/, built into data/ps4-shaders.json). No program or
// data of either game goes in: the formats were worked out from the game's own shaders (docs/recon/custom-shaders.md).
'use strict';
const crypto = require('crypto');
const { writeObject } = require('./writer');
const { lz4Compress } = require('./writer');

const PS4 = 11; // platform id
const ENTRY_MAGIC = 0x0c0a75ba;
const VCC_HI = 0xbeeb03ff;
const PRE_FOOTER = Buffer.from('42030000dae25f1a', 'hex'); // what every program carries before its footer

// Input-usage slot types (the PS4 graphics library's names).
const SLOT = { resource: 0x00, sampler: 0x01, constBuffer: 0x02, fetchShader: 0x12, vertexBufferTable: 0x17, extendedUserData: 0x1b };
const slot = (type, api, reg, flags = 0) => (SLOT[type] | (api << 8) | (reg << 16) | (flags << 24)) >>> 0;

const u32 = (...xs) => { const b = Buffer.alloc(4 * xs.length); xs.forEach((x, i) => b.writeUInt32LE(x >>> 0, i * 4)); return b; };
const str = s => { const raw = Buffer.from(s, 'latin1'); const b = Buffer.alloc(4 + ((raw.length + 3) & ~3)); b.writeUInt32LE(raw.length, 0); raw.copy(b, 4); return b; };
const hash32 = (...parts) => crypto.createHash('md5').update(Buffer.concat(parts.map(p => Buffer.isBuffer(p) ? p : Buffer.from(String(p))))).digest().readUInt32LE(0);

// Register count fields: VGPRs in blocks of 4, SGPRs (plus VCC) in blocks of 8.
const vgprField = n => Math.max(0, Math.ceil(n / 4) - 1);
const sgprField = n => Math.max(0, Math.ceil((n + 2) / 8) - 1);
const RSRC1_MODES = 0x002c0000; // float denorm modes and DX10 clamp, as the game's programs

// Sony's reflection data, after the footer. Unity needs it (without it our vertex programs drew garbage, 2026-12-26):
// it names the constant buffers, textures and samplers and the vertex inputs' semantics. Layout:
// - header: buffer count, 0, element count, sampler count, inputs | outputs << 8, 0, string table size;
// - buffers, textures first: (index, size, kind, element count, first element, name); kind 0x006a0416 for a
//   constant buffer, 0x000301nn for a texture (nn: 02 2D, 03 3D, 04 cube; named "<texture>.t", size and elements 0);
// - elements: (type | used << 8 | 3 << 24, offset, size, 0, -1, 0, -1, name, type name);
// - samplers: (0, 0, index, name "<texture>.s");
// - input and output attributes: (components - 1 | class << 8 | semantic index << 16 | position << 24, 0, name,
//   semantic);
// - the strings. Names are self-relative offsets.
// A texture of a program's interface: its name, or { name, dim } (Unity's TextureDimension: 2 2D, 3 3D, 4 cube).
const texName = t => (typeof t === 'string' ? t : t.name); const texDim = t => (typeof t === 'string' ? 2 : t.dim || 2);
// The game's parameter bindings give a texture's dimension as 4 (2D), 6 (3D), 8 (cube).
const BINDING_DIM = { 2: 4, 3: 6, 4: 8 };
const ELEMENT_TYPE = { float: 0x00, float2: 0x01, float3: 0x02, float4: 0x03, float4x4: 0x23, int: 0x08 };
const ATTR_CLASS = { generic: 0x24, position: 0x2e, target: 0x38, rtIndex: 0x36 };
const ATTR_TYPE = { rtIndex: 0x0c }; // the low byte for the render target index (a uint), as the game's stereo programs
function reflection({ textures = [], buffers = [], inputs = [], outputs = [] }) {
  const elements = buffers.flatMap(b => b.elements);
  const texBufs = textures.map((t, i) => ({ slot: i, name: texName(t) + '.t', dim: texDim(t) })); const samplers = textures.map((t, i) => ({ slot: i, name: texName(t) + '.s' }));
  const strings = []; const strIndex = new Map(); const addStr = x => { if (!strIndex.has(x)) { strIndex.set(x, strings.length); strings.push(x); } };
  for (const b of [...texBufs, ...buffers]) addStr(b.name); for (const e of elements) { addStr(e.name); addStr('(no_name)'); }
  for (const x of samplers) addStr(x.name);
  for (const a of [...inputs, ...outputs]) { addStr(a.name); addStr(a.semantic); }
  const strOff = []; let so = 0; for (const x of strings) { strOff.push(so); so += Buffer.byteLength(x, 'latin1') + 1; }
  const tableStart = 28 + (texBufs.length + buffers.length) * 24 + elements.length * 36 + samplers.length * 16 + (inputs.length + outputs.length) * 16;
  const out = Buffer.alloc((tableStart + so + 3) & ~3); // zero-padded to 4 bytes, as every record in the game is
  const rel = (at, str) => out.writeUInt32LE(tableStart + strOff[strIndex.get(str)] - at, at);
  [texBufs.length + buffers.length, 0, elements.length, samplers.length, inputs.length | (outputs.length << 8), 0, so].forEach((w, i) => out.writeUInt32LE(w, i * 4));
  let p = 28, first = 0;
  for (const t of texBufs) { [t.slot, 0, 0x00030100 | t.dim, 0, 0].forEach((w, i) => out.writeUInt32LE(w >>> 0, p + i * 4)); rel(p + 20, t.name); p += 24; }
  for (const b of buffers) { [b.slot, b.size, 0x006a0416, b.elements.length, first].forEach((w, i) => out.writeUInt32LE(w >>> 0, p + i * 4)); rel(p + 20, b.name); first += b.elements.length; p += 24; }
  for (const e of elements) {
    [ELEMENT_TYPE[e.type] | ((e.used === false ? 0 : 1) << 8) | (3 << 24), e.offset, e.size, 0, 0xffffffff, 0, 0xffffffff].forEach((w, i) => out.writeUInt32LE(w >>> 0, p + i * 4));
    rel(p + 28, e.name); rel(p + 32, '(no_name)'); p += 36;
  }
  for (const x of samplers) { out.writeUInt32LE(x.slot, p + 8); rel(p + 12, x.name); p += 16; }
  for (const a of [...inputs, ...outputs]) { out.writeUInt32LE(((ATTR_TYPE[a.cls] ?? (a.comps - 1)) | (ATTR_CLASS[a.cls || 'generic'] << 8) | ((a.semIndex || 0) << 16) | (a.index << 24)) >>> 0, p); rel(p + 8, a.name); rel(p + 12, a.semantic); p += 16; }
  let t = tableStart; for (const x of strings) { out.write(x, t, 'latin1'); t += Buffer.byteLength(x, 'latin1') + 1; }
  return out;
}

// Where a program finds its resources (user data SGPRs), laid out as the game's compiler does:
// - vertex with textures: fetch shader, vertex buffers, the first texture at s[4:11], the pointer at s[12:13]; its table
//   holds the other textures, every sampler, then the constant buffers.
// - vertex: fetch shader s[0:1], vertex buffer table s[2:3], constant buffers at s4 and s8; more constant buffers go in
//   a table that an extended user data pointer at s[12:13] points to (entries at "register" 16 + dword offset).
// - pixel, no textures: constant buffers at s0, s4, ...
// - pixel with textures: the first texture at s[0:7], its sampler at s[8:11]; then a single constant buffer at s12, or
//   the pointer at s[12:13] and the rest in its table: the other textures, their samplers, the constant buffers.
// Returns { slots, userSgprs, table: [{ kind, index, offset (bytes) }] } (table: what the program loads through s[12:13]).
function userData(stage, { textures = 0, cbs = 0 }) {
  const slots = []; const table = []; let user;
  const tabled = (items, start) => { let reg = 16; for (const [kind, index, size] of items) { slots.push(kind === 'tex' ? slot('resource', index, reg, 3) : kind === 'samp' ? slot('sampler', index, reg) : slot('constBuffer', index, reg)); table.push({ kind, index, offset: (reg - 16) * 4 }); reg += size; } };
  if (stage === 'vertex' && textures) { // as the game's (Custom/NoteLW, Custom/SimpleLightning)
    slots.push(slot('fetchShader', 0, 0), slot('vertexBufferTable', 0, 2), slot('resource', 0, 4, 3), slot('extendedUserData', 1, 12)); user = 14;
    tabled([...Array.from({ length: textures - 1 }, (_, i) => ['tex', i + 1, 8]), ...Array.from({ length: textures }, (_, i) => ['samp', i, 4]), ...Array.from({ length: cbs }, (_, i) => ['cb', i, 4])]);
  } else if (stage === 'vertex') {
    slots.push(slot('fetchShader', 0, 0), slot('vertexBufferTable', 0, 2));
    for (let i = 0; i < Math.min(cbs, 2); i++) slots.push(slot('constBuffer', i, 4 + i * 4));
    user = 4 + Math.min(cbs, 2) * 4;
    if (cbs > 2) { slots.push(slot('extendedUserData', 1, 12)); user = 14; tabled(Array.from({ length: cbs - 2 }, (_, i) => ['cb', i + 2, 4])); }
  } else if (!textures) {
    if (cbs > 4) throw new Error('more than 4 constant buffers');
    for (let i = 0; i < cbs; i++) slots.push(slot('constBuffer', i, i * 4)); user = cbs * 4;
  } else {
    slots.push(slot('resource', 0, 0, 3), slot('sampler', 0, 8));
    const rest = [...Array.from({ length: textures - 1 }, (_, i) => ['tex', i + 1, 8]), ...Array.from({ length: textures - 1 }, (_, i) => ['samp', i + 1, 4]), ...Array.from({ length: cbs }, (_, i) => ['cb', i, 4])];
    if (rest.length === 0) user = 12;
    else if (rest.length === 1 && rest[0][0] === 'cb') { slots.push(slot('constBuffer', 0, 12)); user = 16; }
    else { slots.push(slot('extendedUserData', 1, 12)); user = 14; tabled(rest); }
  }
  return { slots, userSgprs: user, table };
}

// One Sony program (a record of a program entry). type 1 vertex, 2 pixel. body: the stage registers after the common
// data's two dwords and the code offset, up to the counts; tail: the dwords after the slots (semantics).
function sonyProgram({ type, code, slots, regs, counts, semantics, hash, refl }) {
  const body = [0, 0, 0, 0xffffffff, ...regs, counts, ...slots, ...semantics];
  const codeLen = 8 + code.length;
  const tail = Buffer.concat([u32(slots.length * 4, ...slots), PRE_FOOTER]);
  let fill = 0; while ((codeLen + fill + tail.length) % 8) fill++;
  const fillBuf = Buffer.alloc(fill); for (let i = 0; i + 3 <= fill; i += 3) fillBuf.set([0xcd, 0xe8, 0x01], i);
  const progLen = codeLen + fill + tail.length;
  const shaderSize = progLen + 28;
  body[0] = (shaderSize | (slots.length << 24)) >>> 0;
  body[2] = body.length * 4;
  const h0 = hash32('h0', code, ...slots), h1 = hash32('h1', hash || '', code);
  const hdr = Buffer.alloc(16); hdr.writeUInt32LE(0x72646853, 0); hdr.writeUInt16LE(7, 4); hdr.writeUInt16LE(2, 6); hdr[8] = type; hdr[9] = body.length; hdr[11] = 3;
  const prefix = Buffer.alloc(36); prefix.writeUInt32LE(0xa5fe0400, 0); prefix.writeUInt32LE(h0, 4); prefix.writeUInt32LE(h1, 8);
  prefix.writeUInt32LE(type === 1 ? 0x03000100 : 0x03000101, 12); prefix.writeUInt32LE(16 + body.length * 4 + shaderSize, 16);
  const footer = Buffer.alloc(28); footer.write('OrbShdr', 0, 'latin1'); footer[7] = 7;
  footer.writeUInt32LE((1 | ((type === 1 ? 1 : 0) << 2) | (1 << 6) | (codeLen << 8)) >>> 0, 8);
  footer[12] = 2; footer[13] = slots.length; footer[14] = 0x14; footer[15] = 0x05;
  footer.writeUInt32LE(h0, 16); footer.writeUInt32LE(h1, 20);
  return Buffer.concat([prefix, hdr, u32(...body), u32(VCC_HI, progLen / 8 - 1), code, fillBuf, tail, footer, refl || Buffer.alloc(0)]);
}

// A vertex program. prog: { code, sgprs, vgprs } from data/ps4-shaders.json. Inputs come from the fetch shader the
// graphics library makes from inputs: [{ channel (Unity's: 0 position, 1 normal, 2 tangent, 3 colour, 4.. texcoords),
// vgpr, size (dwords) }]. cbs: constant buffer slots in order, at s4, s8, ... exports: parameter count.
// Semantics are 16-bit values, two to a dword (as in the game's programs: two interpolants are 0x0010000f).
const packHalves = h => { const w = []; for (let i = 0; i < h.length; i += 2) w.push((h[i] | ((h[i + 1] || 0) << 16)) >>> 0); return w; };
const VERTEX_COMPONENT = ch => (ch < 4 ? ch : ch + 1);
// stereo: the STEREO_INSTANCING_ON variant (the instance id in v3, the render target layer exported as pos1): its
// register words as the game's stereo programs.
function vertexProgram(prog, { inputs, cbs, exports, cbParams, textures = [], refl: withRefl = true, stereo = false }) {
  const { slots, userSgprs } = userData('vertex', { cbs: cbs.length, textures: textures.length });
  const nParams = Math.max(1, exports);
  const regs = [
    (RSRC1_MODES | (stereo ? 3 << 24 : 0) | (sgprField(prog.sgprs) << 6) | vgprField(prog.vgprs)) >>> 0, // SPI_SHADER_PGM_RSRC1_VS (+ VGPR_COMP_CNT)
    (userSgprs << 1) >>> 0,                                                     // SPI_SHADER_PGM_RSRC2_VS
    ((nParams - 1) << 1) >>> 0,                                                 // SPI_VS_OUT_CONFIG
    stereo ? 0x44 : 4,                                                          // SPI_SHADER_POS_FORMAT: pos0 (and pos1) 4 components
    stereo ? 0x01240000 : 0,                                                    // PA_CL_VS_OUT_CNTL: render target index from pos1
  ];
  const inSem = inputs.map((x, i) => (i | (x.vgpr << 8) | (x.size << 16)) >>> 0);
  const exp = []; for (let i = 0; i < nParams; i++) exp.push(0x0f + i | (i << 8));
  const expWords = packHalves(exp);
  const SEMANTIC = ['POSITION', 'NORMAL', 'TANGENT', 'COLOR'];
  const refl = withRefl && reflection({
    textures,
    buffers: (cbParams || []).map((c, i) => ({ slot: i, size: c.size, name: c.name, elements: c.members.map(m => ({ name: m.name, type: m.matrix ? 'float4x4' : m.cols === 1 ? (m.type === 1 ? 'int' : 'float') : 'float' + m.cols, offset: m.offset, size: m.matrix ? 64 : m.array ? 16 * m.array : (m.cols || 1) * 4 })) })),
    inputs: inputs.map((x, i) => ({ name: 'v.in' + i, semantic: SEMANTIC[x.channel] || 'TEXCOORD', semIndex: x.channel >= 4 ? x.channel - 4 : 0, comps: x.channel === 0 ? 4 : x.size, index: i })),
    outputs: [...Array.from({ length: nParams }, (_, i) => ({ name: 'o.param' + i, semantic: 'TEXCOORD', semIndex: i, comps: 4, index: i })), { name: 'o.pos', semantic: 'S_POSITION', comps: 4, index: nParams, cls: 'position' },
      ...(stereo ? [{ name: 'o.eye', semantic: 'S_RENDER_TARGET_INDEX', comps: 1, index: 1, cls: 'rtIndex' }] : [])],
  });
  const record = sonyProgram({ type: 1, code: prog.code, slots, regs, counts: inputs.length | (nParams << 8), semantics: [...inSem, ...expWords], hash: 'vs', refl });
  const mask = inputs.reduce((m, x) => m | (1 << x.channel), 0);
  const tail = u32(mask, inputs.length, ...inputs.flatMap(x => [x.channel, VERTEX_COMPONENT(x.channel)]));
  return { records: [[0, record], [1, Buffer.alloc(0)], [2, Buffer.alloc(0)]], tail };
}

// A pixel program: prog16 and prog32 export colour as 16-bit pairs and as 32-bit values (the game picks one by the
// render target's format). cbs: constant buffer slots at s0, s4, ... inputs: interpolated parameters read (count).
function pixelProgram(prog16, prog32, { cbs, textures = [], inputs = 0, refl: withRefl = true }) {
  const refl = withRefl && reflection({
    textures,
    buffers: cbs.map((c, i) => ({ slot: i, size: c.size, name: c.name, elements: c.members.map(m => ({ name: m.name, type: m.cols === 1 ? 'float' : 'float' + m.cols, offset: m.offset, size: m.array ? 16 * m.array : (m.cols || 1) * 4 })) })),
    inputs: Array.from({ length: inputs }, (_, i) => ({ name: 'i.param' + i, semantic: 'TEXCOORD', semIndex: i, comps: 4, index: i })),
    outputs: [{ name: 'frag', semantic: 'S_TARGET_OUTPUT', comps: 4, index: 0, cls: 'target' }],
  });
  const { slots, userSgprs } = userData('pixel', { textures: textures.length, cbs: cbs.length });
  const one = (prog, colFormat) => sonyProgram({
    type: 2, code: prog.code, slots, hash: 'ps' + colFormat, refl,
    regs: [
      (RSRC1_MODES | (sgprField(prog.sgprs) << 6) | vgprField(prog.vgprs)) >>> 0, // SPI_SHADER_PGM_RSRC1_PS
      (userSgprs << 1) >>> 0,                                                     // SPI_SHADER_PGM_RSRC2_PS
      0,                                                                          // SPI_SHADER_Z_FORMAT
      colFormat,                                                                  // SPI_SHADER_COL_FORMAT: 4 fp16, 9 32-bit
      2, 2,                                                                       // SPI_PS_INPUT_ENA/ADDR: perspective centre
      inputs,                                                                     // SPI_PS_IN_CONTROL: interpolants
      0,                                                                          // SPI_BARYC_CNTL
      0x10,                                                                       // DB_SHADER_CONTROL: early then late Z
      0xf,                                                                        // CB_SHADER_MASK
    ],
    counts: inputs, semantics: packHalves(Array.from({ length: inputs }, (_, i) => 0x0f + i)),
  });
  return { records: [[3, one(prog16, 4)], [4, one(prog32, 9)]], tail: u32(0, 0) };
}

function programEntry(type, keywords, { records, tail }) {
  const recs = Buffer.concat(records.flatMap(([tag, data]) => [u32(tag, data.length), data]));
  return Buffer.concat([u32(ENTRY_MAGIC, type, 0, 0, 0, 0, keywords.length), ...keywords.map(str), u32(recs.length), recs, tail]);
}

// Unity's parameters for one program: cbs [{ name, size, members: [{ name, type (0 float, 1 int), rows, cols, matrix,
// array, offset }] }], bindings: [name, constant buffer index] or [name, { texture: index }] (its sampler has the
// same index).
function parameterEntry(cbs, bindings) {
  const parts = [u32(ENTRY_MAGIC, cbs.length + 1, 0, 0, 0, 0)];
  for (const cb of cbs) {
    parts.push(str(cb.name), u32(cb.size, cb.members.length));
    for (const m of cb.members) parts.push(str(m.name), u32(m.type || 0, m.rows || 1, m.cols, m.matrix ? 1 : 0, m.array || 0, m.offset));
    parts.push(u32(0)); // structs
  }
  parts.push(u32(bindings.length));
  for (const [name, s] of bindings) parts.push(str(name), typeof s === 'object' ? u32(0, s.texture, s.texture, BINDING_DIM[s.dim || 2]) : u32(1, s, 0));
  return Buffer.concat(parts);
}

// The blob: segment 0 holds the index and every entry.
function packBlob(entries) {
  const indexSize = 4 + entries.length * 12; const idx = Buffer.alloc(indexSize); idx.writeUInt32LE(entries.length, 0);
  const parts = [idx]; let pos = indexSize;
  entries.forEach((e, i) => { const pad = (4 - (pos & 3)) & 3; if (pad) { parts.push(Buffer.alloc(pad)); pos += pad; }
    idx.writeUInt32LE(pos, 4 + i * 12); idx.writeUInt32LE(e.length, 8 + i * 12); idx.writeUInt32LE(0, 12 + i * 12); parts.push(e); pos += e.length; });
  const seg = Buffer.concat(parts); const comp = lz4Compress(seg);
  return { offsets: [[0]], compressedLengths: [[comp.length]], decompressedLengths: [[seg.length]], compressedBlob: comp };
}

// Unity's builtin constant buffers as the PS4 player fills them (names and offsets, from the game's parameters).
const UNITY_CB = {
  UnityPerDraw: { size: 0xb0, members: { unity_ObjectToWorld: { cols: 4, rows: 4, matrix: true, offset: 0 }, unity_WorldToObject: { cols: 4, rows: 4, matrix: true, offset: 0x40 } } },
  UnityPerFrame: { size: 0x170, members: { unity_MatrixVP: { cols: 4, rows: 4, matrix: true, offset: 0x110 }, unity_StereoEyeIndex: { cols: 1, type: 1, offset: 0x150 } } },
  UnityPerCamera: { size: 0x90, members: { _Time: { cols: 4, offset: 0 }, _WorldSpaceCameraPos: { cols: 3, offset: 0x40 }, _ProjectionParams: { cols: 4, offset: 0x50 } } },
  // the stereo programs' (STEREO_INSTANCING_ON): UnityPerCamera without _WorldSpaceCameraPos, and the per-eye globals
  'UnityPerCamera/stereo': { name: 'UnityPerCamera', size: 0x80, members: { _Time: { cols: 4, offset: 0 }, _ProjectionParams: { cols: 4, offset: 0x40 } } },
  UnityStereoGlobals: { size: 0x440, members: { unity_StereoMatrixVP: { cols: 4, rows: 4, matrix: true, array: 2, offset: 0x180 }, unity_StereoWorldSpaceCameraPos: { cols: 3, array: 2, offset: 0x400 } } },
};
function unityCB(name) {
  const d = UNITY_CB[name]; if (!d) throw new Error('unknown builtin constant buffer ' + name);
  return { name: d.name || name, size: d.size, members: Object.entries(d.members).map(([m, x]) => ({ name: m, ...x })) };
}

// Our programs, as tools/shaders/build.js writes them: { name: { code (base64), sgprs, vgprs, iface } }.
let shipped;
function program(name, programs) {
  const all = programs || (shipped = shipped || require('../data/ps4-shaders.json'));
  const p = all[name]; if (!p) throw new Error('no PS4 program ' + name);
  return { ...p, code: Buffer.from(p.code, 'base64') };
}

function propValue(def) { return def.length === 4 ? def : [def[0] || 0, 0, 0, 0]; }

// The Shader object. desc: { name, properties: [{ name, description, type: 'Color'|'Vector'|'Float'|'Range'|'Texture',
// default, dim (textures: 2 2D, 3 3D) }], tags, state (overrides of the render state: { srcBlend, dstBlend, zWrite, zTest, cull, ... }, numbers or
// property names), vertex: program name (data/ps4-shaders.json, without ".vert"), fragment: likewise (without
// ".frag16"/".frag32") }. The programs' interfaces say what they bind. Options for experiments: reflection (default
// true), perDrawCommon (default true). tree: the PS4 layout's type tree for class 48; defaultValue: convert.js's.
function buildShader(desc, tree, defaultValue, programs) {
  const kidsOf = path => { // default value of a field of the Shader tree, by path of names
    let idx = 0; const { treeKids } = require('./unityfs'); const kids = treeKids(tree);
    for (const name of path) { let ch = kids[idx]; if (ch.length === 1 && tree[ch[0]].type === 'Array') ch = [kids[ch[0]][1]]; idx = ch.find(c => tree[c].name === name || tree[c].name === 'data' && name === '[]'); if (idx === undefined) throw new Error('no field ' + path.join('.')); }
    return defaultValue(tree, idx);
  };
  const v = defaultValue(tree, 0);
  const pf = v.m_ParsedForm; pf.m_Name = desc.name;
  const TYPES = { Color: 0, Vector: 1, Float: 2, Range: 3, Texture: 4 };
  pf.m_PropInfo.m_Props = (desc.properties || []).map(p => {
    const x = kidsOf(['m_ParsedForm', 'm_PropInfo', 'm_Props', '[]']);
    const d = propValue(p.default || []); Object.assign(x, { m_Name: p.name, m_Description: p.description || p.name, m_Type: TYPES[p.type], m_Flags: 0 });
    x['m_DefValue[0]'] = d[0]; x['m_DefValue[1]'] = d[1]; x['m_DefValue[2]'] = d[2]; x['m_DefValue[3]'] = d[3];
    x.m_DefTexture = { m_DefaultName: p.type === 'Texture' ? (p.default || 'white') : '', m_TexDim: p.type === 'Texture' ? (p.dim || 2) : 1 }; return x;
  });
  const pass = kidsOf(['m_ParsedForm', 'm_SubShaders', '[]', 'm_Passes', '[]']);
  pass.m_Platforms = Buffer.from([PS4]); pass.m_Type = 0; pass.m_ProgramMask = 6;
  pass.m_EditorDataHash = [Object.fromEntries(crypto.createHash('md5').update('ep-shader:' + desc.name).digest().reduce((a, b, i) => (a.push(['bytes[' + i + ']', b]), a), []))];
  const st = pass.m_State; const F = (val, name = '<noninit>') => ({ val, name });
  const S = desc.state || {}; const val = (k, d) => (S[k] === undefined ? F(d) : typeof S[k] === 'string' ? F(d, S[k]) : F(S[k]));
  for (let i = 0; i < 8; i++) st['rtBlend' + i] = { srcBlend: val('srcBlend', 1), destBlend: val('dstBlend', 0), srcBlendAlpha: val('srcBlendAlpha', 1), destBlendAlpha: val('dstBlendAlpha', 0), blendOp: val('blendOp', 0), blendOpAlpha: val('blendOpAlpha', 0), colMask: val('colMask', 15) };
  if (!(S.srcBlend !== undefined)) for (let i = 1; i < 8; i++) st['rtBlend' + i] = JSON.parse(JSON.stringify(st.rtBlend0));
  Object.assign(st, { zClip: F(1), zTest: val('zTest', 4), zWrite: val('zWrite', 1), culling: val('cull', 2), conservative: F(0), offsetFactor: val('offsetFactor', 0), offsetUnits: val('offsetUnits', 0), alphaToMask: F(0),
    stencilReadMask: F(255), stencilWriteMask: F(255), stencilRef: val('stencilRef', 0), fogStart: F(0), fogEnd: F(0), fogDensity: F(0), fogMode: -1, lighting: false, m_LOD: 0, m_Name: '', gpuProgramID: hash32('gpu', desc.name) & 0xffff });
  for (const k of ['stencilOp', 'stencilOpFront', 'stencilOpBack']) st[k] = { pass: val('stencilPass', 0), fail: F(0), zFail: F(0), comp: val('stencilComp', 8) };
  st.fogColor = { x: F(0), y: F(0), z: F(0), w: F(0), name: '<noninit>' };
  const tags = Object.entries(desc.tags || { QUEUE: 'Geometry', RenderType: 'Opaque' }).map(([first, second]) => ({ first, second }));
  st.m_Tags = { tags };

  // Blob entries: parameters first, then the programs. Each stage has the mono program and, where the build made one,
  // its STEREO_INSTANCING_ON variant (<name>/stereo), as the game's shaders: blobs [mono vs params, mono fs params,
  // (stereo vs params, stereo fs params,) programs in the same order].
  const names = []; const nameIndex = n => { let i = names.indexOf(n); if (i < 0) { i = names.length; names.push(n); } return i; };
  const cbOf = c => (typeof c === 'string' ? unityCB(c) : { name: c.name, size: c.size, members: c.members.map(m => ({ ...m, rows: 1 })) });
  const texBindings = ts => ts.map((t, i) => [texName(t), { texture: i, dim: texDim(t) }]);
  // UnityPerDraw goes in the pass's common parameters, as in some of the game's shaders: the per-variant blob lists it
  // with no members and no binding.
  const COMMON = new Set(desc.perDrawCommon === false ? [] : ['UnityPerDraw']);
  const common = { cbs: [], bindings: [] };
  const has = n => (programs || (shipped = shipped || require('../data/ps4-shaders.json')))[n] !== undefined;
  const variants = [false, ...(desc.stereo !== false && has(desc.vertex + '.vert/stereo') && has(desc.fragment + '.frag16/stereo') ? [true] : [])];
  const params = [], progs = [];
  for (const st of variants) {
    const sfx = st ? '/stereo' : '';
    const vp = program(desc.vertex + '.vert' + sfx, programs), fp16 = program(desc.fragment + '.frag16' + sfx, programs), fp32 = program(desc.fragment + '.frag32' + sfx, programs);
    const vi = vp.iface, fi = fp16.iface;
    const vsParams = vi.cbs.map(cbOf), fsParams = fi.cbs.map(cbOf);
    const textures = fi.textures || [], vsTextures = vi.textures || [];
    if (!st) vsParams.forEach((c, i) => { if (!COMMON.has(c.name)) return;
      common.cbs.push({ m_NameIndex: nameIndex(c.name), m_MatrixParams: c.members.filter(m => m.matrix).map(m => ({ m_NameIndex: nameIndex(m.name), m_Index: m.offset, m_ArraySize: m.array || 0, m_Type: 0, m_RowCount: 4 })),
        m_VectorParams: c.members.filter(m => !m.matrix).map(m => ({ m_NameIndex: nameIndex(m.name), m_Index: m.offset, m_ArraySize: m.array || 0, m_Type: m.type || 0, m_Dim: m.cols })), m_StructParams: [], m_Size: c.size, m_IsPartialCB: true });
      common.bindings.push({ m_NameIndex: nameIndex(c.name), m_Index: i, m_ArraySize: 1 }); });
    const vsBlobCbs = vsParams.map(c => (COMMON.has(c.name) ? { ...c, members: [] } : c));
    params.push(parameterEntry(vsBlobCbs, [...texBindings(vsTextures), ...vsParams.map((c, i) => [c.name, i]).filter(([n]) => !COMMON.has(n))]),
      parameterEntry(fsParams, [...texBindings(textures), ...fsParams.map((c, i) => [c.name, i])]));
    const kw = st ? ['STEREO_INSTANCING_ON'] : []; // each program entry names its variant's keywords, as the game's
    progs.push(programEntry(26, kw, vertexProgram(vp, { inputs: vi.inputs, cbs: vi.cbs, exports: vi.exports, cbParams: vsParams, textures: vsTextures, refl: desc.reflection !== false, stereo: st })),
      programEntry(27, kw, pixelProgram(fp16, fp32, { cbs: fsParams, textures, inputs: fi.inputs || 0, refl: desc.reflection !== false })));
  }
  const entries = [...params, ...progs];
  const nv = variants.length;
  const sub = (blob, type, st) => ({ m_BlobIndex: blob, m_KeywordIndices: st ? [0] : [], m_ShaderRequirements: st ? 4075n : 33n, m_GpuProgramType: type });
  const prog = (stage, type) => { const p = kidsOf(['m_ParsedForm', 'm_SubShaders', '[]', 'm_Passes', '[]', 'progVertex']);
    p.m_PlayerSubPrograms = [[], [], [], variants.map((st, i) => sub(2 * nv + 2 * i + stage, type, st))];
    p.m_ParameterBlobIndices = [[], [], [], variants.map((st, i) => 2 * i + stage)];
    if (nv > 1) p.m_SerializedKeywordStateMask = STEREO_KEYWORDS.map((_, i) => i);
    return p; };
  pass.progVertex = prog(0, 26); pass.progFragment = prog(1, 27);
  Object.assign(pass.progVertex.m_CommonParameters, { m_ConstantBuffers: common.cbs, m_ConstantBufferBindings: common.bindings });
  pass.m_NameIndices = names.map((first, second) => ({ first, second })).sort((a, b) => (a.first < b.first ? -1 : 1));
  pf.m_SubShaders = [{ m_Passes: [pass], m_Tags: { tags }, m_LOD: 0 }];
  pf.m_KeywordNames = nv > 1 ? STEREO_KEYWORDS.slice() : []; pf.m_KeywordFlags = Buffer.alloc(nv > 1 ? STEREO_KEYWORDS.length : 0);
  Object.assign(v, { m_Name: '', platforms: [PS4], stageCounts: [2], m_Dependencies: [], m_NonModifiableTextures: [], m_ShaderIsBaked: true }, packBlob(entries));
  return writeObject(v, tree, true, []);
}

// The keyword space of the game's shaders with a stereo variant (Custom/SimpleStencil, Custom/SimpleLit, ...): all four
// declared, STEREO_INSTANCING_ON the one with programs.
const STEREO_KEYWORDS = ['STEREO_INSTANCING_ON', 'UNITY_SINGLE_PASS_STEREO', 'STEREO_MULTIVIEW_ON', 'STEREO_CUBEMAP_RENDER_ON'];

module.exports = { userData, program, reflection, buildShader, sonyProgram, programEntry, parameterEntry, packBlob, vertexProgram, pixelProgram, SLOT, slot };
