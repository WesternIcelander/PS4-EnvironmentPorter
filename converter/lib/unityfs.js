'use strict';
// UnityFS bundles (format 8, LZ4/LZ4HC) and SerializedFiles (format 22) with type trees: reading.
// Grown from tools/analysis/unityfs.js. Keeps every header field needed to write a file back.
const fs = require('fs');

function lz4(src, outSize) {
  const out = Buffer.alloc(outSize); let i = 0, o = 0;
  while (i < src.length) {
    const tok = src[i++]; let lit = tok >> 4;
    if (lit === 15) { let b; do { b = src[i++]; lit += b; } while (b === 255); }
    src.copy(out, o, i, i + lit); i += lit; o += lit;
    if (i >= src.length) break;
    const off = src[i] | (src[i + 1] << 8); i += 2;
    let ml = tok & 15;
    if (ml === 15) { let b; do { b = src[i++]; ml += b; } while (b === 255); }
    ml += 4; let p = o - off;
    for (let k = 0; k < ml; k++) out[o++] = out[p++];
  }
  if (o !== outSize) throw new Error(`lz4: ${o} bytes, expected ${outSize}`);
  return out;
}

class Reader {
  constructor(b, le = false) { this.b = b; this.p = 0; this.le = le; }
  u8() { return this.b[this.p++]; }
  i8() { return this.b.readInt8(this.p++); }
  bool() { return this.b[this.p++] !== 0; }
  i16() { const v = this.le ? this.b.readInt16LE(this.p) : this.b.readInt16BE(this.p); this.p += 2; return v; }
  u16() { const v = this.le ? this.b.readUInt16LE(this.p) : this.b.readUInt16BE(this.p); this.p += 2; return v; }
  i32() { const v = this.le ? this.b.readInt32LE(this.p) : this.b.readInt32BE(this.p); this.p += 4; return v; }
  u32() { const v = this.le ? this.b.readUInt32LE(this.p) : this.b.readUInt32BE(this.p); this.p += 4; return v; }
  i64() { const v = this.le ? this.b.readBigInt64LE(this.p) : this.b.readBigInt64BE(this.p); this.p += 8; return v; }
  u64() { const v = this.le ? this.b.readBigUInt64LE(this.p) : this.b.readBigUInt64BE(this.p); this.p += 8; return v; }
  f32() { const v = this.le ? this.b.readFloatLE(this.p) : this.b.readFloatBE(this.p); this.p += 4; return v; }
  f64() { const v = this.le ? this.b.readDoubleLE(this.p) : this.b.readDoubleBE(this.p); this.p += 8; return v; }
  cstr() { const e = this.b.indexOf(0, this.p); if (e < 0) throw new Error('unterminated string'); const s = this.b.toString('utf8', this.p, e); this.p = e + 1; return s; }
  bytes(n) { const s = this.b.subarray(this.p, this.p + n); this.p += n; return s; }
  align(n = 4) { this.p = (this.p + n - 1) & ~(n - 1); }
}

// Unity's common type-tree strings, as a NUL-separated table, from a player binary (UnityPlayer.dll, eboot.bin).
function readCommonStrings(file) {
  const b = fs.readFileSync(file); const i = b.indexOf(Buffer.from('AABB\0AnimationClip\0'));
  if (i < 0) throw new Error('common type-tree strings not found in ' + file);
  let e = i; while (!(b[e] === 0 && b[e + 1] === 0)) e++;
  return b.subarray(i, e + 1).toString('latin1');
}

function readBundle(fileOrBuf) {
  const b = Buffer.isBuffer(fileOrBuf) ? fileOrBuf : fs.readFileSync(fileOrBuf); const r = new Reader(b);
  const sig = r.cstr(); if (sig !== 'UnityFS') throw new Error('not UnityFS: ' + sig);
  const fmt = r.u32(); const player = r.cstr(); const engine = r.cstr();
  r.i64(); const csize = r.u32(); const usize = r.u32(); const flags = r.u32();
  if (fmt >= 7) r.align(16);
  let infoBuf;
  if (flags & 0x80) infoBuf = b.subarray(b.length - csize); else infoBuf = r.bytes(csize);
  const ct = flags & 0x3f;
  const info = ct === 0 ? infoBuf : (ct === 2 || ct === 3) ? lz4(infoBuf, usize) : null;
  if (!info) throw new Error('blocks info compression ' + ct);
  if (flags & 0x200) r.align(16);
  const ir = new Reader(info); ir.bytes(16);
  const blocks = []; for (let n = ir.i32(), k = 0; k < n; k++) blocks.push({ u: ir.u32(), c: ir.u32(), f: ir.u16() });
  const nodes = []; for (let n = ir.i32(), k = 0; k < n; k++) nodes.push({ off: Number(ir.i64()), size: Number(ir.i64()), flags: ir.u32(), path: ir.cstr() });
  const parts = []; const comp = new Set();
  for (const bl of blocks) {
    const c = b.subarray(r.p, r.p + bl.c); r.p += bl.c; const t = bl.f & 0x3f; comp.add(t);
    if (t === 0) parts.push(c); else if (t === 2 || t === 3) parts.push(lz4(c, bl.u)); else throw new Error('block compression ' + t);
  }
  const data = Buffer.concat(parts);
  return { fmt, player, engine, flags, blockSizes: blocks.map(bl => bl.u), compression: [...comp],
    files: nodes.map(n => ({ path: n.path, flags: n.flags, data: data.subarray(n.off, n.off + n.size) })) };
}

// Type tree nodes: { level, type, name, size, flags (type flags: 1 = array), version, meta, index, refHash }.
function readTypeTree(r, common) {
  const nn = r.i32(), sl = r.i32(); const raw = [];
  for (let k = 0; k < nn; k++) raw.push({ version: r.u16(), level: r.u8(), flags: r.u8(), typeOff: r.u32(), nameOff: r.u32(), size: r.i32(), index: r.i32(), meta: r.u32(), refHash: r.u64() });
  const sb = r.bytes(sl);
  const str = o => {
    if (o & 0x80000000) { const s = o & 0x7fffffff; const e = common.indexOf('\0', s); if (e < 0) throw new Error('common string offset ' + s); return common.slice(s, e); }
    const e = sb.indexOf(0, o); return sb.toString('utf8', o, e);
  };
  return raw.map(n => ({ level: n.level, type: str(n.typeOff), name: str(n.nameOff), size: n.size, flags: n.flags, version: n.version, meta: n.meta, index: n.index, refHash: n.refHash }));
}

const stripArchive = p => p.replace(/^archive:\/[^/]+\//, '');

function readSerialized(buf, common) {
  const h = new Reader(buf);
  h.u32(); h.u32(); const version = h.u32(); h.u32();
  if (version < 22) throw new Error('serialized version ' + version);
  const bigEndian = h.u8(); h.bytes(3);
  h.u32(); h.i64(); const dataOffset = Number(h.i64()); h.i64();
  const r = new Reader(buf, !bigEndian); r.p = h.p;
  const unityVersion = r.cstr(); const platform = r.i32(); const hasTT = r.bool();
  const readType = (isRef) => {
    const t = { classID: r.i32(), stripped: r.bool(), scriptIndex: r.i16() };
    if (isRef || t.classID === 114 || t.classID < 0) t.scriptID = r.bytes(16).toString('hex');
    t.hash = r.bytes(16).toString('hex');
    if (hasTT) {
      t.tree = readTypeTree(r, common);
      if (isRef) { t.klass = r.cstr(); t.ns = r.cstr(); t.asm = r.cstr(); }
      else { const n = r.i32(); t.deps = []; for (let k = 0; k < n; k++) t.deps.push(r.i32()); }
    }
    return t;
  };
  const types = []; for (let n = r.i32(), k = 0; k < n; k++) types.push(readType(false));
  const objects = []; const on = r.i32();
  for (let k = 0; k < on; k++) { r.align(4); objects.push({ pathID: r.i64(), start: Number(r.i64()), size: r.u32(), typeIndex: r.i32() }); }
  const scripts = []; for (let n = r.i32(), k = 0; k < n; k++) { const file = r.i32(); r.align(4); scripts.push({ file, id: r.i64() }); }
  const externals = []; for (let n = r.i32(), k = 0; k < n; k++) { const tmp = r.cstr(); const guid = r.bytes(16).toString('hex'); const type = r.i32(); const path = r.cstr(); externals.push({ tmp, guid, type, path, cab: stripArchive(path) }); }
  const refTypes = []; for (let n = r.i32(), k = 0; k < n; k++) refTypes.push(readType(true));
  const userInfo = r.cstr();
  for (const o of objects) { o.type = types[o.typeIndex]; o.classID = o.type.classID; o.data = buf.subarray(dataOffset + o.start, dataOffset + o.start + o.size); }
  return { version, unityVersion, platform, hasTT, bigEndian: !!bigEndian, le: !bigEndian, dataOffset, types, objects, scripts, externals, refTypes, userInfo };
}

// Resolve a file index (0 = this file, n = externals[n-1]) to a CAB name.
function fileCab(sf, cab, fileIndex) { return fileIndex === 0 ? cab : sf.externals[fileIndex - 1].cab; }

// Children of each node of a type tree (indices), cached on the tree.
function treeKids(tree) {
  if (tree.kids) return tree.kids;
  const kids = tree.map(() => []); const stack = [];
  tree.forEach((n, i) => { while (stack.length && tree[stack[stack.length - 1]].level >= n.level) stack.pop(); if (stack.length) kids[stack[stack.length - 1]].push(i); stack.push(i); });
  Object.defineProperty(tree, 'kids', { value: kids }); return kids;
}

const ALIGN = 0x4000;
const BYTE_TYPES = ['UInt8', 'char', 'SInt8'];
// The managed reference type a ReferencedObjectData is read with: refTypes entry for its ReferencedManagedType.
function findRefType(refTypes, t) {
  if (!t || t.class === '') return null; // terminator / null reference: no data
  const rt = refTypes.find(x => x.klass === t.class && x.ns === t.ns && x.asm === t.asm);
  if (!rt) throw new Error(`managed reference type ${t.ns}.${t.class} (${t.asm}) not in the file`);
  return rt;
}

// Deserialize an object with its type tree into a JS value. 64-bit integers are BigInts, byte arrays and
// TypelessData are Buffers, strings that aren't valid UTF-8 stay Buffers. refTypes: the file's managed reference
// types (for ManagedReferencesRegistry).
function readObject(obj, le = true, refTypes = []) {
  if (!obj.type.tree) throw new Error('no type tree');
  const r = new Reader(obj.data, le);
  function read(tree, idx) {
    const kids = treeKids(tree);
    const n = tree[idx]; let v; let align = (n.meta & ALIGN) !== 0;
    switch (n.type) {
      case 'SInt8': v = r.i8(); break;
      case 'UInt8': case 'char': v = r.u8(); break;
      case 'bool': v = r.bool(); break;
      case 'SInt16': case 'short': v = r.i16(); break;
      case 'UInt16': case 'unsigned short': v = r.u16(); break;
      case 'SInt32': case 'int': v = r.i32(); break;
      case 'UInt32': case 'unsigned int': case 'Type*': v = r.u32(); break;
      case 'SInt64': case 'long long': v = r.i64(); break;
      case 'UInt64': case 'unsigned long long': case 'FileSize': v = r.u64(); break;
      case 'float': v = r.f32(); break;
      case 'double': v = r.f64(); break;
      case 'string': {
        const raw = r.bytes(r.i32()); const s = raw.toString('utf8');
        v = Buffer.byteLength(s) === raw.length && Buffer.from(s).equals(raw) ? s : Buffer.from(raw);
        const ch = kids[idx]; if (ch.length && (tree[ch[0]].meta & ALIGN)) align = true; break;
      }
      case 'TypelessData': v = r.bytes(r.i32()); break;
      case 'ReferencedObject': {
        // { rid, type, data }: data is laid out by the referenced class's own tree.
        v = {}; for (const c of kids[idx]) {
          if (tree[c].type === 'ReferencedObjectData') { const rt = findRefType(refTypes, v.type); v[tree[c].name] = rt ? read(rt.tree, 0) : null; }
          else v[tree[c].name] = read(tree, c);
        }
        break;
      }
      default: {
        const ch = kids[idx];
        if (ch.length === 1 && tree[ch[0]].type === 'Array') {
          const arr = ch[0]; const el = kids[arr][1]; const len = r.i32();
          if (tree[arr].meta & ALIGN) align = true;
          if (BYTE_TYPES.includes(tree[el].type) && !kids[el].length) v = r.bytes(len);
          else { v = []; for (let k = 0; k < len; k++) v.push(read(tree, el)); }
        } else if (n.type === 'Array' || (n.flags & 1)) {
          const len = r.i32(); v = []; for (let k = 0; k < len; k++) v.push(read(tree, kids[idx][1]));
        } else { v = {}; for (const c of ch) v[tree[c].name] = read(tree, c); }
      }
    }
    if (align) r.align(4);
    return v;
  }
  const value = read(obj.type.tree, 0);
  return { value, consumed: r.p, size: obj.data.length };
}

module.exports = { lz4, Reader, readCommonStrings, readBundle, readTypeTree, readSerialized, readObject, treeKids, findRefType, fileCab, stripArchive, ALIGN, BYTE_TYPES };
