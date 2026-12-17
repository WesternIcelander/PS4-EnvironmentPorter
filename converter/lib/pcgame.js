'use strict';
// A PC Beat Saber install: its bundles, read on demand, and its MonoScripts.
const fs = require('fs'); const path = require('path');
const U = require('./unityfs');

const isResource = p => /\.res[S]?$|\.resource$/.test(p);

// The file names in a bundle, from its header and directory only (no block data).
function bundleDirectory(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(4096); const n = fs.readSync(fd, head, 0, head.length, 0);
    const r = new U.Reader(head.subarray(0, n));
    if (r.cstr() !== 'UnityFS') return [];
    r.u32(); r.cstr(); r.cstr(); r.i64(); const csize = r.u32(); const usize = r.u32(); const flags = r.u32();
    if (flags & 0x80) return null; // directory at the end: read the whole bundle instead
    r.align(16);
    const infoBuf = Buffer.alloc(csize); fs.readSync(fd, infoBuf, 0, csize, r.p);
    const ct = flags & 0x3f; const info = ct === 0 ? infoBuf : U.lz4(infoBuf, usize);
    const ir = new U.Reader(info); ir.bytes(16);
    for (let k = ir.i32(); k > 0; k--) ir.bytes(10);
    const names = []; for (let k = ir.i32(); k > 0; k--) { ir.i64(); ir.i64(); ir.u32(); names.push(ir.cstr()); }
    return names;
  } finally { fs.closeSync(fd); }
}

class PcGame {
  constructor(folder) {
    this.folder = folder;
    this.dir = path.join(folder, 'Beat Saber_Data/StreamingAssets/aa/StandaloneWindows64');
    if (!fs.existsSync(this.dir)) throw new Error('not a Beat Saber PC folder (no ' + this.dir + ')');
    this.common = U.readCommonStrings(path.join(folder, 'UnityPlayer.dll'));
    this.bundleFiles = fs.readdirSync(this.dir).filter(f => f.endsWith('.bundle') && fs.statSync(path.join(this.dir, f)).size > 0).sort();
    this._cabIndex = null; this._bundles = new Map(); this._files = new Map(); this._monoScripts = new Map();
  }
  get cabIndex() {
    if (!this._cabIndex) {
      this._cabIndex = new Map();
      for (const f of this.bundleFiles) {
        const names = bundleDirectory(path.join(this.dir, f)) || this.bundle(f).files.map(x => x.path);
        for (const n of names) this._cabIndex.set(n, f);
      }
    }
    return this._cabIndex;
  }
  bundle(file) {
    if (!this._bundles.has(file)) this._bundles.set(file, U.readBundle(path.join(this.dir, file)));
    return this._bundles.get(file);
  }
  // Bundle files whose name starts with "<prefix>_", e.g. "hiphopmixtape2environment".
  bundlesOf(prefix) { return this.bundleFiles.filter(f => f.startsWith(prefix + '_')); }
  // A serialized file by CAB name: { cab, bundle, sf }.
  file(cab) {
    if (!this._files.has(cab)) {
      const b = this.cabIndex.get(cab); if (!b) throw new Error('no PC bundle has ' + cab);
      const x = this.bundle(b).files.find(y => y.path === cab);
      this._files.set(cab, { cab, bundle: b, sf: U.readSerialized(x.data, this.common) });
    }
    return this._files.get(cab);
  }
  // A resource file (.resS, .resource) by name, from whichever bundle has it.
  resource(name) {
    const b = this.cabIndex.get(name); if (!b) throw new Error('no PC bundle has ' + name);
    return this.bundle(b).files.find(y => y.path === name).data;
  }
  // Full class name ("Namespace.Class") of the MonoScript at cab:pathID, or null.
  monoScript(cab, pathID) {
    const key = cab + ':' + pathID;
    if (!this._monoScripts.has(key)) {
      let name = null;
      if (this.cabIndex.has(cab)) {
        const { sf } = this.file(cab);
        sf.byPath ||= new Map(sf.objects.map(x => [x.pathID, x])); const o = sf.byPath.get(BigInt(pathID));
        if (o && o.classID === 115) { const v = U.readObject(o, sf.le).value; name = (v.m_Namespace ? v.m_Namespace + '.' : '') + v.m_ClassName; }
      }
      this._monoScripts.set(key, name);
    }
    return this._monoScripts.get(key);
  }
}

module.exports = { PcGame, bundleDirectory, isResource };
