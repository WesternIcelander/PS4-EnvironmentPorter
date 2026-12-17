'use strict';
// Writing: objects from values and type trees, SerializedFiles (format 22) and UnityFS bundles (format 8, LZ4).
// The inverse of unityfs.js. Layout rules are those of the PS4's own files (PLAN.md step 2):
// - SerializedFile: 48-byte header, metadata, data at a 16-byte boundary, each object at an 8-byte boundary.
// - UnityFS: blocks info (LZ4) right after the header at a 16-byte boundary, zero hash, files back to back,
//   128 KiB blocks, LZ4 or stored when a block doesn't compress.
const { treeKids, findRefType, ALIGN, BYTE_TYPES } = require('./unityfs');

class Writer {
  constructor(le = true, size = 1 << 16) { this.b = Buffer.alloc(size); this.p = 0; this.le = le; }
  ensure(n) { if (this.p + n <= this.b.length) return; let s = this.b.length * 2; while (s < this.p + n) s *= 2; const nb = Buffer.alloc(s); this.b.copy(nb, 0, 0, this.p); this.b = nb; }
  u8(v) { this.ensure(1); this.b[this.p++] = v & 0xff; }
  i8(v) { this.ensure(1); this.b.writeInt8(v, this.p++); }
  bool(v) { this.u8(v ? 1 : 0); }
  i16(v) { this.ensure(2); this.le ? this.b.writeInt16LE(v, this.p) : this.b.writeInt16BE(v, this.p); this.p += 2; }
  u16(v) { this.ensure(2); this.le ? this.b.writeUInt16LE(v, this.p) : this.b.writeUInt16BE(v, this.p); this.p += 2; }
  i32(v) { this.ensure(4); this.le ? this.b.writeInt32LE(v, this.p) : this.b.writeInt32BE(v, this.p); this.p += 4; }
  u32(v) { this.ensure(4); this.le ? this.b.writeUInt32LE(v >>> 0, this.p) : this.b.writeUInt32BE(v >>> 0, this.p); this.p += 4; }
  i64(v) { this.ensure(8); v = BigInt(v); this.le ? this.b.writeBigInt64LE(v, this.p) : this.b.writeBigInt64BE(v, this.p); this.p += 8; }
  u64(v) { this.ensure(8); v = BigInt(v); this.le ? this.b.writeBigUInt64LE(v, this.p) : this.b.writeBigUInt64BE(v, this.p); this.p += 8; }
  f32(v) { this.ensure(4); this.le ? this.b.writeFloatLE(v, this.p) : this.b.writeFloatBE(v, this.p); this.p += 4; }
  f64(v) { this.ensure(8); this.le ? this.b.writeDoubleLE(v, this.p) : this.b.writeDoubleBE(v, this.p); this.p += 8; }
  bytes(buf) { this.ensure(buf.length); buf.copy(this.b, this.p); this.p += buf.length; }
  cstr(s) { this.bytes(Buffer.from(s + '\0', 'utf8')); }
  align(n = 4) { const q = (this.p + n - 1) & ~(n - 1); this.ensure(q - this.p); this.b.fill(0, this.p, q); this.p = q; }
  at(pos, fn) { const save = this.p; this.p = pos; fn(); this.p = save; }
  result() { return this.b.subarray(0, this.p); }
}

const fail = (path, m) => { throw new Error(`${path}: ${m}`); };

// Serialize a value (as readObject returns it) with a type tree. refTypes as for readObject.
function writeObject(value, tree, le = true, refTypes = []) {
  const w = new Writer(le);
  function write(tree, idx, v, path) {
    const kids = treeKids(tree); const n = tree[idx]; let align = (n.meta & ALIGN) !== 0;
    switch (n.type) {
      case 'SInt8': w.i8(v); break;
      case 'UInt8': case 'char': w.u8(v); break;
      case 'bool': w.bool(v); break;
      case 'SInt16': case 'short': w.i16(v); break;
      case 'UInt16': case 'unsigned short': w.u16(v); break;
      case 'SInt32': case 'int': w.i32(v); break;
      case 'UInt32': case 'unsigned int': case 'Type*': w.u32(v); break;
      case 'SInt64': case 'long long': w.i64(v); break;
      case 'UInt64': case 'unsigned long long': case 'FileSize': w.u64(v); break;
      case 'float': w.f32(v); break;
      case 'double': w.f64(v); break;
      case 'string': {
        const raw = Buffer.isBuffer(v) ? v : typeof v === 'string' ? Buffer.from(v, 'utf8') : fail(path, 'not a string');
        w.i32(raw.length); w.bytes(raw);
        const ch = kids[idx]; if (ch.length && (tree[ch[0]].meta & ALIGN)) align = true; break;
      }
      case 'TypelessData': w.i32(v.length); w.bytes(v); break;
      case 'ReferencedObject':
        for (const c of kids[idx]) {
          const name = tree[c].name;
          if (tree[c].type === 'ReferencedObjectData') { const rt = findRefType(refTypes, v.type); if (rt) write(rt.tree, 0, v[name], path + '.' + name); }
          else write(tree, c, v[name], path + '.' + name);
        }
        break;
      default: {
        const ch = kids[idx];
        if (ch.length === 1 && tree[ch[0]].type === 'Array') {
          const arr = ch[0]; const el = kids[arr][1];
          if (tree[arr].meta & ALIGN) align = true;
          if (BYTE_TYPES.includes(tree[el].type) && !kids[el].length) {
            if (!Buffer.isBuffer(v)) fail(path, 'byte array is not a Buffer');
            w.i32(v.length); w.bytes(v);
          } else {
            if (!Array.isArray(v)) fail(path, 'not an array');
            w.i32(v.length); v.forEach((e, k) => write(tree, el, e, `${path}[${k}]`));
          }
        } else if (n.type === 'Array' || (n.flags & 1)) {
          if (!Array.isArray(v)) fail(path, 'not an array');
          w.i32(v.length); v.forEach((e, k) => write(tree, kids[idx][1], e, `${path}[${k}]`));
        } else {
          if (v === null || typeof v !== 'object') fail(path, 'not an object');
          for (const c of ch) { const name = tree[c].name; if (!(name in v)) fail(path, `missing field ${name}`); write(tree, c, v[name], path + '.' + name); }
        }
      }
    }
    if (align) w.align(4);
  }
  write(tree, 0, value, tree[0].type);
  return w.result();
}

// Type tree with Unity's string table: common strings by offset (high bit set), others in the local buffer in
// order of first use.
function commonIndex(common) {
  const m = new Map(); let o = 0;
  for (const s of common.split('\0').slice(0, -1)) { if (!m.has(s)) m.set(s, o); o += Buffer.byteLength(s, 'latin1') + 1; }
  return m;
}
function writeTypeTree(w, tree, commonMap) {
  const local = new Map(); const parts = []; let size = 0;
  const off = s => {
    if (commonMap.has(s)) return (commonMap.get(s) | 0x80000000) >>> 0;
    if (!local.has(s)) { local.set(s, size); const b = Buffer.from(s + '\0', 'utf8'); parts.push(b); size += b.length; }
    return local.get(s);
  };
  const offs = tree.map(n => [off(n.type), off(n.name)]);
  w.i32(tree.length); w.i32(size);
  tree.forEach((n, i) => {
    w.u16(n.version); w.u8(n.level); w.u8(n.flags); w.u32(offs[i][0]); w.u32(offs[i][1]);
    w.i32(n.size); w.i32(n.index ?? i); w.u32(n.meta); w.u64(n.refHash ?? 0n);
  });
  for (const b of parts) w.bytes(b);
}

const hex16 = (h, what) => { const b = Buffer.from(h || '', 'hex'); if (b.length === 0) return Buffer.alloc(16); if (b.length !== 16) throw new Error(what + ': hash not 16 bytes'); return b; };

// sf: { unityVersion, platform, hasTT, types, objects: [{ pathID, typeIndex, data }], scripts, externals, refTypes,
// userInfo } as readSerialized returns it. common: the target Unity's common strings.
function writeSerialized(sf, common, { keepDataOrder = false } = {}) {
  const commonMap = commonIndex(common);
  const m = new Writer(true);
  m.cstr(sf.unityVersion); m.i32(sf.platform); m.bool(sf.hasTT);
  const writeType = (t, isRef) => {
    m.i32(t.classID); m.bool(t.stripped); m.i16(t.scriptIndex);
    if (isRef || t.classID === 114 || t.classID < 0) m.bytes(hex16(t.scriptID, 'script id'));
    m.bytes(hex16(t.hash, 'type hash'));
    if (sf.hasTT) {
      writeTypeTree(m, t.tree, commonMap);
      if (isRef) { m.cstr(t.klass); m.cstr(t.ns); m.cstr(t.asm); }
      else { const deps = t.deps || []; m.i32(deps.length); for (const d of deps) m.i32(d); }
    }
  };
  m.i32(sf.types.length); for (const t of sf.types) writeType(t, false);
  // Object table sorted by path id (as Unity writes it). Data in table order, each object at an 8-byte boundary from
  // the start of the data; keepDataOrder keeps the order of the objects' original offsets (o.start) instead.
  const objects = [...sf.objects].sort((a, b) => (BigInt(a.pathID) < BigInt(b.pathID) ? -1 : BigInt(a.pathID) > BigInt(b.pathID) ? 1 : 0));
  for (let k = 1; k < objects.length; k++) if (BigInt(objects[k].pathID) === BigInt(objects[k - 1].pathID)) throw new Error('path id ' + objects[k].pathID + ' twice');
  const dataOrder = keepDataOrder ? [...objects].sort((a, b) => a.start - b.start) : objects;
  let pos = 0; const starts = new Map(); for (const o of dataOrder) { pos = (pos + 7) & ~7; starts.set(o, pos); pos += o.data.length; }
  m.i32(objects.length);
  for (const o of objects) { m.align(4); m.i64(o.pathID); m.i64(starts.get(o)); m.u32(o.data.length); m.i32(o.typeIndex); }
  m.i32(sf.scripts.length); for (const s of sf.scripts) { m.i32(s.file); m.align(4); m.i64(s.id); }
  m.i32(sf.externals.length);
  for (const e of sf.externals) { m.cstr(e.tmp || ''); m.bytes(hex16(e.guid, 'external guid')); m.i32(e.type); m.cstr(e.path); }
  m.i32(sf.refTypes.length); for (const t of sf.refTypes) writeType(t, true);
  m.cstr(sf.userInfo || '');
  const meta = m.result();

  const HEADER = 48;
  const dataOffset = (HEADER + meta.length + 15) & ~15;
  const fileSize = dataOffset + pos;
  const out = Buffer.alloc(fileSize);
  const h = new Writer(false, HEADER);
  h.u32(0); h.u32(0); h.u32(sf.version || 22); h.u32(0);
  h.u8(0); h.bytes(Buffer.alloc(3)); // little-endian metadata
  h.u32(meta.length); h.i64(fileSize); h.i64(dataOffset); h.i64(0);
  h.result().copy(out, 0); meta.copy(out, HEADER);
  for (const o of objects) o.data.copy(out, dataOffset + starts.get(o));
  return out;
}

// LZ4 block compression (greedy, hash table of 4-byte sequences). Output any LZ4 decoder reads.
function lz4Compress(src) {
  const n = src.length; const out = Buffer.alloc(n + Math.ceil(n / 255) + 16); let o = 0;
  const HASH_LOG = 16; const table = new Int32Array(1 << HASH_LOG).fill(-1);
  const hash = i => (Math.imul(src.readUInt32LE(i), 2654435761) >>> (32 - HASH_LOG));
  const MFLIMIT = 12, LAST_LITERALS = 5;
  let anchor = 0, i = 0;
  const putLen = (len) => { while (len >= 255) { out[o++] = 255; len -= 255; } out[o++] = len; };
  const emit = (litEnd, matchLen, offset) => {
    const lit = litEnd - anchor; const tokPos = o++;
    out[tokPos] = (Math.min(lit, 15) << 4) | (matchLen === null ? 0 : Math.min(matchLen - 4, 15));
    if (lit >= 15) putLen(lit - 15);
    src.copy(out, o, anchor, litEnd); o += lit;
    if (matchLen !== null) { out[o++] = offset & 0xff; out[o++] = offset >> 8; if (matchLen - 4 >= 15) putLen(matchLen - 4 - 15); }
  };
  if (n >= MFLIMIT + 1) {
    const limit = n - MFLIMIT;
    while (i < limit) {
      const hsh = hash(i); const ref = table[hsh]; table[hsh] = i;
      if (ref >= 0 && i - ref <= 65535 && src.readUInt32LE(ref) === src.readUInt32LE(i)) {
        let len = 4; const maxLen = n - LAST_LITERALS - i;
        while (len < maxLen && src[ref + len] === src[i + len]) len++;
        emit(i, len, i - ref); i += len; anchor = i;
        if (i < limit) table[hash(i - 2)] = i - 2;
      } else i++;
    }
  }
  emit(n, null, 0);
  return out.subarray(0, o);
}

// files: [{ path, flags, data }]. flags: 4 for SerializedFiles, 0 for .resS/.resource (as the PS4's bundles).
function writeBundle({ player = '5.x.x', engine, files }, { blockSize = 131072, compress = true } = {}) {
  const data = Buffer.concat(files.map(f => f.data));
  const blocks = []; const parts = [];
  for (let p = 0; p < data.length || (p === 0 && blocks.length === 0); p += blockSize) {
    const raw = data.subarray(p, Math.min(p + blockSize, data.length));
    const c = compress ? lz4Compress(raw) : null;
    if (c && c.length < raw.length) { blocks.push({ u: raw.length, c: c.length, f: 2 }); parts.push(c); }
    else { blocks.push({ u: raw.length, c: raw.length, f: 0 }); parts.push(raw); }
    if (data.length === 0) break;
  }
  const iw = new Writer(false);
  iw.bytes(Buffer.alloc(16));
  iw.i32(blocks.length); for (const b of blocks) { iw.u32(b.u); iw.u32(b.c); iw.u16(b.f); }
  iw.i32(files.length); let off = 0;
  for (const f of files) { iw.i64(off); iw.i64(f.data.length); iw.u32(f.flags); iw.cstr(f.path); off += f.data.length; }
  const info = iw.result(); const infoC = lz4Compress(info);

  const hw = new Writer(false);
  hw.cstr('UnityFS'); hw.u32(8); hw.cstr(player); hw.cstr(engine);
  const sizePos = hw.p; hw.i64(0); hw.u32(infoC.length); hw.u32(info.length);
  hw.u32(0x40 | 0x200 | 2); // blocks and directory combined, padding before blocks, info LZ4
  hw.align(16); hw.bytes(infoC); hw.align(16);
  for (const p of parts) hw.bytes(p);
  const total = hw.p; hw.at(sizePos, () => hw.i64(total));
  return hw.result();
}

module.exports = { Writer, writeObject, writeTypeTree, commonIndex, writeSerialized, lz4Compress, writeBundle };
