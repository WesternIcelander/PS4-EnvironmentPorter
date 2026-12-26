'use strict';
// PLAN.md step 3: convert the serialized files of a PC environment (Unity 6 layouts) into PS4 ones (Unity 2022.3,
// platform 31), with the layouts in converter/data/ps4-layouts.json.
//
// - Every object is rebuilt on its PS4 layout: fields by name, values cast where only the number type changed,
//   PS4-only fields get defaults (or a rule's value), PC-only fields are left out. All of it is counted in the report.
// - Components of script classes the PS4 lacks are dropped; references to them become null, and GameObjects lose
//   them from their component list.
// - References to MonoScripts point at the PS4's MonoScripts (by class name).
// - Class-specific rules (lib/rules.js) handle what can't be done by name.
const { readObject, treeKids, fileCab, BYTE_TYPES } = require('./unityfs');
const { writeObject } = require('./writer');
const { convertTexture } = require('./textures');
const { propertyRenames } = require('./remap');
const { buildShader } = require('./ps4shader');
const { SHADERS } = require('./ownshaders');
const crypto = require('crypto');

// Path id for an object the converter adds: from its name, so it is the same on every run (as in rules.js).
function newPathID(name) {
  const id = crypto.createHash('md5').update('EnvironmentPorter/' + name).digest().readBigInt64LE(0);
  return id === 0n ? 1n : id;
}

const NUM = new Set(['SInt8', 'UInt8', 'char', 'bool', 'SInt16', 'short', 'UInt16', 'unsigned short', 'SInt32', 'int', 'UInt32',
  'unsigned int', 'Type*', 'SInt64', 'long long', 'UInt64', 'unsigned long long', 'FileSize', 'float', 'double']);
const BIG = new Set(['SInt64', 'long long', 'UInt64', 'unsigned long long', 'FileSize']);
const ZERO_GUID = '0'.repeat(32);
const STUB_CLASS = 'FloatFxGroupEffectCollectionTarget';

// The stubbed effect targets the plugin runs (src/effects.c), as written into environment.json: (PC value, place of a
// Transform reference, of a GameObject reference, of a component reference's GameObject) -> the effect's data. A place
// is null for a null reference. SDFArrayManager isn't a stub (nothing calls it; it is dropped) but the plugin does its
// work too: Coldplay's SDF points (PLAN.md step 16). So are TextureProcessor3D and GridElementController: Cube's moving
// grid, which the plugin computes on the CPU (step 17, docs/grid.md). x: other files' objects (x.obj(ref): the value, or
// null), x.red(texture ref): a texture's red channel (w, h, values 0..1), x.lookup(material ref): its lookup values.
const f32 = x => Math.fround(x);
const EFFECTS = {
  FloatLocalScaleEffect: (v, t) => ({ scale: { transforms: v._transforms.map(t), min: f32(v._valueBounds.x), max: f32(v._valueBounds.y) } }),
  SwitchGameObjectEffectTarget: (v, t, g) => ({ switch: [g(v._gameObject01), g(v._gameObject02)] }),
  SwitchGameObjectArrayEffectTarget: (v, t, g) => ({ switchArray: v.gameObjects.map(x => ({ threshold: f32(x.threshold), gameObject: g(x.gameObject) })) }),
  RotateToTargetEffect: (v, t) => ({ rotate: { transform: t(v._transform), euler: [v._targetLocalEulerAngles.x, v._targetLocalEulerAngles.y, v._targetLocalEulerAngles.z].map(f32) } }),
  FloatSDFPointScaleEffect: (v, t, g, c) => ({ sdfScale: { point: c(v._colorPoints), min: f32(v._valueBounds.x), max: f32(v._valueBounds.y) } }),
  SDFArrayManager: (v, t, g, c) => ({ sdfArray: { points: v._sdfPointArray.map(c) } }),
  // Not a stub: the PS4 has the class, without PC's _granularityMultiplier (PC sets clamp(value * multiplier, bounds)).
  // The plugin multiplies the value before the PS4's class clamps it. Only where the multiplier isn't 1.
  // Cube's moving grid (PLAN.md step 17): the animation's state and its cubes; the plugin runs both.
  TextureProcessor3D: (v, t, g, c, x) => ({ texProcessor: {
    size: [v._rowSize, v._columnSize, v._depthSize], active: v._activePresetIndex,
    presets: v._presetArray.map(pr => ['channelA', 'channelB', 'channelC', 'channelD'].map(ch => { const q = pr[ch];
      return [q._computeKernel, q._inputTextureIndex, ...[q._speed, q._spatialScale, q._phase, q._param1, q._param2, q._outputOffset].map(f32)]; })),
    textures: v._inputTextures.map(r => x.red(r)),
    materials: v._MaterialsUsingOutput.map(r => x.lookup(r)).filter(Boolean),
  } }),
  GridElementController: (v, t, g, c, x) => ({ gridElement: {
    renderer: c(v._gridElementRenderer), pivot: t(v._gridPivotAnchor), mpb: c(v._materialPropertyBlockController),
    id: [v._idVector.x, v._idVector.y, v._idVector.z].map(f32),
    material: x.materialOf(v._gridElementRenderer),
    pivot0: x.pivotIn(v._gridElementRenderer, v._gridPivotAnchor), // what Awake gives _LookupGridObjectSpacePivot
  } }),
  FloatTextureProcessor3DParameterEffectTarget: v => ({ tpParam: { parameter: v._parameter, channel: v._channel, min: f32(v._valueBounds.x), max: f32(v._valueBounds.y) } }),
  FloatTextureProcessor3DPresetEffectTarget: v => ({ tpPreset: { min: f32(v._valueBounds.x), max: f32(v._valueBounds.y) } }),
  FloatTextureProcessor3DMaterialSwitchEffectTarget: (v, t, g, c, x) => ({ tpSwitch: {
    materials: v._materialArray.map(r => x.name(r)), elements: v._gridElementControllers.map(c),
    index: v._materialIndex, min: f32(v._valueBounds.x), max: f32(v._valueBounds.y),
  } }),
  FloatArrayMaterialPropertyEffectTarget: v => (v._granularityMultiplier === undefined || v._granularityMultiplier === 1 ? null
    : { granularity: { property: v._propertyName, multiplier: f32(v._granularityMultiplier) } }),
};
const KEPT_EFFECTS = new Set(['FloatArrayMaterialPropertyEffectTarget']); // PS4 classes with an effect entry
const DROPPED_EFFECTS = new Set(['SDFArrayManager', 'TextureProcessor3D', 'GridElementController']);

// The lookup values of a grid material (PC's TEXTURE3D_LOOKUP: what moves each cube, docs/grid.md), or null.
const LOOKUP_VECTORS = { x: '_LookupXDisplacementMapping', y: '_LookupYDisplacementMapping', z: '_LookupZDisplacementMapping',
  radial: '_LookupRadialDisplacementMapping', scale: '_LookupScaleMapping', rotation: '_LookupRotationMapping', emission: '_LookupEmissiveMapping' };
const LOOKUP_FLOATS = { xyzScale: '_LookupXYZDisplacementScale', radialScale: '_LookupRadialDisplacementScale', maxScale: '_LookupMaxScale',
  rotationMultiplier: '_LookupRotationMultiplier', emissionStrength: '_LookupEmissiveModulationStrength', brightness: '_EmissionBrightness' };
// Rotates v by the unit quaternion q (x, y, z, w).
function qrot(q, v) {
  const [x, y, z, w] = q; const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

function lookupValues(m) {
  const kw = m.m_ValidKeywords || (m.m_ShaderKeywords || '').split(' ');
  if (!kw.includes('TEXTURE3D_LOOKUP')) return null;
  const col = n => { const e = m.m_SavedProperties.m_Colors.find(x => x.first === n); return e ? [e.second.r, e.second.g, e.second.b, e.second.a].map(f32) : [0, 0, 0, 0]; };
  const flt = (n, d) => { const e = m.m_SavedProperties.m_Floats.find(x => x.first === n); return f32(e ? e.second : d); };
  const r = { name: m.m_Name };
  for (const [k, n] of Object.entries(LOOKUP_VECTORS)) r[k] = col(n);
  for (const [k, n] of Object.entries(LOOKUP_FLOATS)) r[k] = flt(n, k === 'brightness' ? 1 : 0);
  r.gridSize = col('_LookupGridSize').slice(0, 3);
  return r;
}

// Layout entry (classes/scripts of the layouts file) -> type tree nodes as the reader makes them.
function layoutTree(entry) {
  if (!entry._nodes) Object.defineProperty(entry, '_nodes', {
    value: entry.tree.map(([level, type, name, size, flags, version, meta], index) => ({ level, type, name, size, flags, version, meta, index, refHash: 0n })),
  });
  return entry._nodes;
}

function isByteArray(tree, idx) {
  const kids = treeKids(tree); const ch = kids[idx];
  if (ch.length !== 1 || tree[ch[0]].type !== 'Array') return false;
  const el = kids[ch[0]][1]; return BYTE_TYPES.includes(tree[el].type) && !kids[el].length;
}

function defaultValue(tree, idx) {
  const kids = treeKids(tree); const n = tree[idx];
  if (NUM.has(n.type)) return BIG.has(n.type) ? 0n : n.type === 'bool' ? false : 0;
  if (n.type === 'string') return '';
  if (n.type === 'TypelessData') return Buffer.alloc(0);
  const ch = kids[idx];
  if (ch.length === 1 && tree[ch[0]].type === 'Array') return isByteArray(tree, idx) ? Buffer.alloc(0) : [];
  if (n.type === 'Array' || (n.flags & 1)) return [];
  const v = {}; for (const c of ch) v[tree[c].name] = defaultValue(tree, c); return v;
}

function castNumber(v, to) {
  if (BIG.has(to)) return typeof v === 'bigint' ? v : BigInt(typeof v === 'boolean' ? +v : Math.trunc(v));
  if (typeof v === 'bigint') v = Number(v);
  if (typeof v === 'boolean') v = +v;
  if (to === 'bool') return v !== 0;
  if (to === 'float' || to === 'double') return v;
  return Math.trunc(v);
}

const isPtr = t => t.startsWith('PPtr<');
const count = (m, k, n = 1) => { m[k] = (m[k] || 0) + n; };

// Rebuild value v (PC tree pt, node pi) on PS4 tree st, node si. key: "Class.path" for the report.
function convertValue(pt, pi, v, st, si, key, report) {
  const pn = pt[pi], sn = st[si];
  if (NUM.has(sn.type)) {
    if (!NUM.has(pn.type)) throw new Error(`${key}: ${pn.type} -> ${sn.type}`);
    return pn.type === sn.type ? v : castNumber(v, sn.type);
  }
  if (sn.type === 'string' || sn.type === 'TypelessData') {
    if (pn.type !== sn.type) throw new Error(`${key}: ${pn.type} -> ${sn.type}`);
    return v;
  }
  const pk = treeKids(pt)[pi], sk = treeKids(st)[si];
  if (sk.length === 1 && st[sk[0]].type === 'Array') {
    if (!(pk.length === 1 && pt[pk[0]].type === 'Array')) throw new Error(`${key}: ${pn.type} -> array ${sn.type}`);
    if (isByteArray(st, si)) { if (!isByteArray(pt, pi)) throw new Error(`${key}: array -> bytes`); return v; }
    const pe = treeKids(pt)[pk[0]][1], se = treeKids(st)[sk[0]][1];
    return v.map(e => convertValue(pt, pe, e, st, se, key + '[]', report));
  }
  if (sn.type === 'Array' || (sn.flags & 1)) {
    const pe = pk[1], se = sk[1];
    return v.map(e => convertValue(pt, pe, e, st, se, key + '[]', report));
  }
  if (sn.type !== pn.type && !(isPtr(sn.type) && isPtr(pn.type))) count(report.retyped, `${key}: ${pn.type} -> ${sn.type}`);
  const out = {}; const byName = new Map(pk.map(c => [pt[c].name, c]));
  for (const c of sk) {
    const name = st[c].name; const pc = byName.get(name);
    if (pc === undefined) { out[name] = defaultValue(st, c); count(report.defaulted, key + '.' + name); }
    else { out[name] = convertValue(pt, pc, v[name], st, c, key + '.' + name, report); byName.delete(name); }
  }
  for (const name of byName.keys()) count(report.dropped, key + '.' + name);
  return out;
}

// Visit every PPtr in value v (tree t, node i); fn(ptr, key) returns the replacement.
function mapPtrs(t, i, v, fn, key) {
  const n = t[i];
  if (isPtr(n.type)) return fn(v, key);
  if (NUM.has(n.type) || n.type === 'string' || n.type === 'TypelessData') return v;
  const kids = treeKids(t)[i];
  if (kids.length === 1 && t[kids[0]].type === 'Array') {
    if (isByteArray(t, i)) return v;
    const el = treeKids(t)[kids[0]][1]; return v.map(e => mapPtrs(t, el, e, fn, key + '[]'));
  }
  if (n.type === 'Array' || (n.flags & 1)) return v.map(e => mapPtrs(t, kids[1], e, fn, key + '[]'));
  for (const c of kids) v[t[c].name] = mapPtrs(t, c, v[t[c].name], fn, key + '.' + t[c].name);
  return v;
}

// Shared assets the PS4 game has under the same file and path id as the PC game, but with other content, so a reference
// to them gets a copy of the PC's (borrow). Found with tools/analysis/shared-assets.js; docs/conversion.md has the list.
const REPLACED = { 'CAB-cb38b3e2985c65d4cf8a63437da74a89:-6328736594426680809': 'LutFire2D' };

const emptyReport = () => ({ preloadAdded: {}, textures: {}, addedObjects: {}, droppedObjects: {}, stubbed: {}, dropped: {}, defaulted: {}, retyped: {}, nulledRefs: {}, borrowed: {}, unresolved: {}, unresolvedRefs: [], builtinRefs: {}, removedComponents: 0, rules: {}, effects: {}, effectsSkipped: {} });

class Converter {
  // layouts: converter/data/ps4-layouts.json; pc: PcGame; rules: { name: fn(ctx) } (lib/rules.js).
  // editAssetBundle(value, cab): optional, changes an AssetBundle object before it is written.
  constructor({ layouts, pc, rules = {}, editAssetBundle = null }) {
    this.L = layouts; this.pc = pc; this.rules = rules; this.editAssetBundle = editAssetBundle;
    this.common = layouts.commonStrings.join('\0') + '\0';
    this.report = emptyReport();
  }

  // Class name of a PC object: "Namespace.Class" for MonoBehaviours, else the Unity class.
  className(sf, cab, o) {
    if (o.classID !== 114) return o.type.tree[0].type;
    const sc = sf.scripts[o.type.scriptIndex];
    return sc ? this.pc.monoScript(fileCab(sf, cab, sc.file), sc.id) || '?script' : '?script';
  }
  layoutOf(sf, cab, o) {
    if (o.classID === 114) { const s = this.L.scripts[this.className(sf, cab, o)]; return s && s.tree ? s : null; }
    // ComputeShaders (Grid's, for TextureProcessor3D, a class the PS4 lacks) hold DirectX bytecode: useless on the PS4.
    if (o.classID === 72) return null;
    return this.L.classes[o.classID] || null;
  }

  // Does a reference outside the converted files exist on the PS4? Counted in the report: unresolved (a PS4 file
  // without that object, or a file the PS4 doesn't have), builtinRefs (found in Unity's built-in resources).
  checkTarget(target, pathID, key) {
    if (this.cabs.has(target)) return;
    if (!/^CAB-/.test(target)) { // Unity's built-in resources
      const byClass = this.L.builtin[target]; const ok = byClass && Object.values(byClass).some(ids => ids.includes(String(pathID)));
      if (ok) { count(this.report.builtinRefs, target); return; }
      count(this.report.unresolved, `${key} -> ${target} (${byClass ? 'object not on PS4' : 'file not on PS4'})`);
      this.report.unresolvedRefs.push({ key, target, pathID: String(pathID), what: 'builtin' }); return;
    }
    let ids = this.psObjects.get(target);
    if (ids === undefined) {
      const byClass = this.L.objects[target]; ids = byClass ? new Set(Object.values(byClass).flat()) : null;
      this.psObjects.set(target, ids);
    }
    const what = !ids ? (this.L.bundles[target] ? 'PS4 scene file' : 'file not on PS4') : ids.has(String(pathID)) ? null : 'object not on PS4';
    if (what) { count(this.report.unresolved, `${key} -> ${target} (${what})`); this.report.unresolvedRefs.push({ key, target, pathID: String(pathID), what }); }
  }

  // A scene file's places: Transform path id -> its path of sibling indices from the scene root ("28.0.12"), and
  // GameObject path id -> the same for its Transform. Null when the file has no Transforms or more than one root.
  places(cab, sf) {
    this._places ||= new Map();
    if (this._places.has(cab)) return this._places.get(cab);
    const tr = new Map(); const goTr = new Map();
    for (const o of sf.objects) if (o.classID === 4 || o.classID === 224) {
      const v = readObject(o, sf.le, sf.refTypes).value; tr.set(o.pathID, v); goTr.set(v.m_GameObject.m_PathID, o.pathID);
    }
    const roots = [...tr.values()].filter(v => v.m_Father.m_PathID === 0n);
    let r = null;
    if (roots.length === 1) {
      const byTr = new Map();
      const walk = (id, place) => { byTr.set(id, place); tr.get(id).m_Children.forEach((c, i) => walk(c.m_PathID, place === '' ? String(i) : place + '.' + i)); };
      walk(goTr.get(roots[0].m_GameObject.m_PathID), '');
      r = { transform: byTr, gameObject: new Map([...goTr].map(([go, t]) => [go, byTr.get(t)])) };
    }
    this._places.set(cab, r);
    return r;
  }

  // A stubbed effect target the plugin can run (docs/recon/missing-classes.md): its class's data, with the stub's
  // and its references' places in the scene, goes into this.effects (environment.json "effects").
  effectOf(cab, sf, o, name) {
    const make = EFFECTS[name]; if (!make) return;
    const places = this.places(cab, sf);
    if (!places) { count(this.report.effectsSkipped, name + ' (not in a scene with one root)'); return; }
    const v = readObject(o, sf.le, sf.refTypes).value;
    let missing = 0;
    const ref = kind => p => {
      if (p.m_PathID === 0n) return null;
      const at = p.m_FileID === 0 ? places[kind].get(p.m_PathID) : undefined;
      if (at === undefined) { missing++; return null; }
      return at;
    };
    const byId = new Map(sf.objects.map(x => [x.pathID, x]));
    const component = p => { // the place of a component's GameObject
      if (p.m_PathID === 0n) return null;
      const x = p.m_FileID === 0 && byId.get(p.m_PathID);
      const at = x ? places.gameObject.get(readObject(x, sf.le, sf.refTypes).value.m_GameObject.m_PathID) : undefined;
      if (at === undefined) { missing++; return null; }
      return at;
    };
    const objOf = p => { // a referenced object's value, in any file of the PC game
      if (!p || p.m_PathID === 0n) return null;
      const f = p.m_FileID === 0 ? { sf } : this.pc.file(sf.externals[p.m_FileID - 1].cab);
      f.sf.byPath ||= new Map(f.sf.objects.map(y => [y.pathID, y])); const y = f.sf.byPath.get(p.m_PathID);
      return y ? readObject(y, f.sf.le, f.sf.refTypes).value : null;
    };
    const x = {
      obj: objOf,
      // The pivot's position in the renderer's object space, from the scene's transforms (renderer.InverseTransformPoint
      // (pivot.position)): through the transforms from the renderer up to the pivot. Null if the pivot isn't above it.
      pivotIn: (rp, pp) => {
        const r = objOf(rp); if (!r) return null; const go = objOf(r.m_GameObject); if (!go) return null;
        let tp = go.m_Component[0].component; const chain = [];
        for (let n = 0; tp.m_PathID !== pp.m_PathID; n++) { const tv = objOf(tp); if (!tv || n > 64) return null; chain.push(tv); tp = tv.m_Father; }
        let q = [0, 0, 0];
        for (let i = chain.length - 1; i >= 0; i--) { // into each child's space: S^-1 R^-1 (q - t)
          const { m_LocalPosition: t, m_LocalRotation: r4, m_LocalScale: sc } = chain[i];
          const d = [q[0] - t.x, q[1] - t.y, q[2] - t.z];
          const rv = qrot([-r4.x, -r4.y, -r4.z, r4.w], d); q = [rv[0] / sc.x, rv[1] / sc.y, rv[2] / sc.z];
        }
        return q.map(f32);
      },
      name: p => { const m = objOf(p); return m ? m.m_Name : null; },
      lookup: p => { const m = objOf(p); return m && lookupValues(m); },
      materialOf: p => { const r = objOf(p); const m = r && r.m_Materials && r.m_Materials[0]; if (!m) return null;
        const f = p.m_FileID === 0 ? sf : this.pc.file(sf.externals[p.m_FileID - 1].cab).sf; // the renderer's file
        const mv = m.m_FileID === 0 ? (f.byPath ||= new Map(f.objects.map(y => [y.pathID, y])), f.byPath.get(m.m_PathID)) : null;
        if (mv) return readObject(mv, f.le, f.refTypes).value.m_Name;
        const ext = this.pc.file(f.externals[m.m_FileID - 1].cab).sf; ext.byPath ||= new Map(ext.objects.map(y => [y.pathID, y]));
        const o2 = ext.byPath.get(m.m_PathID); return o2 ? readObject(o2, ext.le, ext.refTypes).value.m_Name : null; },
      red: p => { const tex = objOf(p); if (!tex) return null; // RGB24 / RGBA32 / R8 / Alpha8: the red channel (alpha for Alpha8)
        const sd = tex.m_StreamData; let data = tex['image data'];
        if ((!data || !data.length) && sd && sd.size) data = this.pc.resource(sd.path.split('/').pop()).subarray(Number(sd.offset), Number(sd.offset) + sd.size);
        const bpp = { 1: 1, 3: 3, 4: 4, 5: 4, 63: 1 }[tex.m_TextureFormat]; const off = tex.m_TextureFormat === 5 ? 1 : 0; // ARGB32: red second
        if (!bpp || !data) { count(this.report.effectsSkipped, 'TextureProcessor3D input texture (format ' + tex.m_TextureFormat + ')'); return null; }
        const n = tex.m_Width * tex.m_Height; const values = [];
        for (let i = 0; i < n; i++) values.push(Math.round(data[i * bpp + off] / 255 * 1e4) / 1e4);
        return { w: tex.m_Width, h: tex.m_Height, values }; },
    };
    const data = make(v, ref('transform'), ref('gameObject'), component, x); if (!data) return;
    const effect = { at: places.gameObject.get(v.m_GameObject.m_PathID), ...data };
    if (effect.at === undefined) { count(this.report.effectsSkipped, name + ' (GameObject not found)'); return; }
    if (missing) count(this.report.effectsSkipped, name + ' (references outside its scene: left out)', missing);
    count(this.report.effects, name);
    this.effects.push(effect);
  }

  // Convert the PC files (CAB names) of one environment. Returns [{ cab, sf }] with PS4 serialized files.
  convert(cabs) {
    this.cabs = new Set(cabs); this.psObjects ||= new Map();
    const files = cabs.map(cab => ({ cab, ...this.pc.file(cab) }));
    // Pre-pass, across all files (references between them are common): objects without a PS4 layout are dropped,
    // except effect targets a FloatFxGroup lists: those become stubs (STUB_CLASS, a no-op target the PS4 has) with the
    // same path id, so the group's element ids (positions in its list) stay right and nothing calls a null target.
    const groupTargets = new Set();
    for (const { cab, sf } of files) for (const o of sf.objects) if (o.classID === 114 && this.className(sf, cab, o) === 'FloatFxGroup') {
      for (const t of readObject(o, sf.le, sf.refTypes).value._targets)
        if (t.m_PathID !== 0n) groupTargets.add((t.m_FileID === 0 ? cab : sf.externals[t.m_FileID - 1].cab) + ':' + t.m_PathID);
    }
    this.droppedSet = new Set(); this.stubSet = new Set(); this.effects = [];
    for (const { cab, sf } of files) for (const o of sf.objects) if (o.classID === 114 && this.layoutOf(sf, cab, o)) {
      const name = this.className(sf, cab, o); if (KEPT_EFFECTS.has(name)) this.effectOf(cab, sf, o, name);
    }
    for (const { cab, sf } of files) for (const o of sf.objects) if (!this.layoutOf(sf, cab, o)) {
      const key = cab + ':' + o.pathID; const name = this.className(sf, cab, o);
      if (groupTargets.has(key)) { this.stubSet.add(key); count(this.report.stubbed, name + ' -> ' + STUB_CLASS); this.effectOf(cab, sf, o, name); }
      else { this.droppedSet.add(key); count(this.report.droppedObjects, name); if (DROPPED_EFFECTS.has(name)) this.effectOf(cab, sf, o, name); }
    }
    // Property setters of renderers whose material moves to another shader (rules.js Material, lib/remap.js).
    this.renames = propertyRenames(files, (sf, o) => readObject(o, sf.le, sf.refTypes).value);
    this.resources = new Map(); // resource file name -> { parts, size }
    const out = files.map(f => ({ cab: f.cab, sf: this.convertFile(f.cab, f.sf) }));
    out.resources = [...this.resources].map(([name, r]) => ({ name, data: Buffer.concat(r.parts) }));
    for (const f of out) if (f.sf._assetBundle) this.finishAssetBundle(f, out);
    for (const f of out) if (f.sf._preloadData) this.finishPreloadData(f, out);
    return out;
  }

  // The files of f's bundle (CAB names), and the bundles they reference: the union of the archive externals of those
  // files minus their own, lowercased and sorted (the PS4's AssetBundle and PreloadData dependencies).
  bundleFiles(f, all) {
    const bundle = this.pc.cabIndex.get(f.cab);
    const own = new Set(all.filter(g => this.pc.cabIndex.get(g.cab) === bundle).map(g => g.cab));
    const deps = new Set();
    for (const g of all) if (own.has(g.cab)) for (const e of g.sf.externals) if (e.path.startsWith('archive:/') && !own.has(e.cab)) deps.add(e.cab.toLowerCase());
    return { own, deps: [...deps].sort() };
  }

  // A scene's PreloadData (in its sharedAssets file), written last. On PC the scene's MonoScripts are local copies in
  // the sharedAssets file, loaded with it; on the PS4 they are in the MonoScripts bundle, and PreloadData lists every
  // one the scene's files use (sorted by path id, grouped by file like the other entries) so Unity loads them before
  // the scene's objects. Without them every script in the scene is missing. Its dependencies are the bundle's.
  finishPreloadData(f, all) {
    const { index, value, tree, externalIndex } = f.sf._preloadData; delete f.sf._preloadData;
    const { own, deps } = this.bundleFiles(f, all);
    const scripts = new Map(); // 'cab:pathID' -> { cab, pathID }
    for (const g of all) if (own.has(g.cab)) for (const sc of g.sf.scripts) {
      const cab = sc.file === 0 ? g.cab : g.sf.externals[sc.file - 1].cab;
      scripts.set(cab + ':' + sc.id, { cab, pathID: BigInt(sc.id) });
    }
    const have = new Set(value.m_Assets.map(a => a.m_FileID + ':' + a.m_PathID));
    let added = 0;
    for (const { cab, pathID } of [...scripts.values()].sort((a, b) => (a.pathID < b.pathID ? -1 : a.pathID > b.pathID ? 1 : 0))) {
      const p = { m_FileID: externalIndex(cab), m_PathID: pathID };
      if (!have.has(p.m_FileID + ':' + p.m_PathID)) { value.m_Assets.push(p); added++; }
    }
    // Stable: entries stay grouped by file in external order, the existing ones in their order.
    value.m_Assets = value.m_Assets.map((a, i) => ({ a, i })).sort((x, y) => x.a.m_FileID - y.a.m_FileID || x.i - y.i).map(x => x.a);
    value.m_Dependencies = deps;
    this.report.preloadScripts = (this.report.preloadScripts || 0) + added;
    f.sf.objects[index].data = writeObject(value, tree, true);
  }

  // The AssetBundle object, written last: its dependencies are the bundles its files reference (as on the PS4: the
  // union of the externals of all files of the bundle, minus its own files, lowercased, sorted), which now include
  // the PS4's MonoScripts. Objects a rule added go into their owner's preload range (the PS4's SceneInfos are there).
  finishAssetBundle(f, all) {
    const { index, value, tree } = f.sf._assetBundle; delete f.sf._assetBundle;
    const { own, deps } = this.bundleFiles(f, all);
    value.m_Dependencies = deps;
    for (const g of all) if (own.has(g.cab)) for (const a of g.sf._added || []) {
      if (g.cab !== f.cab) throw new Error('added object outside the AssetBundle file: not handled');
      const owner = value.m_Container.find(x => x.second.asset.m_FileID === 0 && x.second.asset.m_PathID === a.owner);
      if (!owner) continue;
      const at = owner.second.preloadIndex + owner.second.preloadSize;
      value.m_PreloadTable.splice(at, 0, { m_FileID: 0, m_PathID: a.pathID });
      for (const x of [...value.m_Container.map(y => y.second), value.m_MainAsset]) if (x !== owner.second && x.preloadIndex >= at && x.preloadSize > 0) x.preloadIndex++;
      owner.second.preloadSize++;
      count(this.report.preloadAdded, a.scriptName);
    }
    if (this.editAssetBundle) this.editAssetBundle(value, f.cab);
    f.sf.objects[index].data = writeObject(value, tree, true);
    delete f.sf._added;
  }

  // Streamed data (textures, meshes): copied into the new resource file of the same name, 16-byte aligned (as the
  // PS4's), textures converted on the way. Returns the new { offset, size }.
  streamData(sd, convert) {
    const name = sd.path.split('/').pop();
    const src = this.pc.resource(name).subarray(Number(sd.offset), Number(sd.offset) + sd.size);
    if (src.length !== sd.size) throw new Error(`${name}: ${sd.size} bytes at ${sd.offset} out of range`);
    const data = convert ? convert(src) : src;
    let r = this.resources.get(name); if (!r) this.resources.set(name, r = { parts: [], size: 0 });
    const pad = (16 - (r.size % 16)) % 16; if (pad) { r.parts.push(Buffer.alloc(pad)); r.size += pad; }
    const offset = r.size; r.parts.push(data); r.size += data.length;
    return { offset: BigInt(offset), size: data.length };
  }

  // A texture of the PS4 game's shared bundles that the PS4's copy lacks (Coldplay: LutAzure, LaserGlowSprite2Wider
  // in sharedassets) is copied from the user's PC file into the file that uses it, with its pixels stored in the
  // object (no resource file). So is one the PS4 has under the same id with other content (REPLACED: LutFire2D).
  // Returns the copy's path id, or null when the reference needs no copy.
  borrow(target, pathID, out, borrowed) {
    const key = target + ':' + pathID;
    if (borrowed.has(key)) return borrowed.get(key).pathID;
    if (this.cabs.has(target) || !this.L.objects[target] || !this.pc.cabIndex.has(target)) return null;
    if (!REPLACED[key] && Object.values(this.L.objects[target]).some(ids => ids.includes(String(pathID)))) return null;
    return this.copyTexture(target, pathID, out, borrowed);
  }

  // A copy of a texture of the user's PC files (any of them) in the file being written, its pixels in the object, with
  // transform applied to its PC data (Texture2D value, data) -> data, or null when it can't. transformName keeps copies
  // apart. Returns the copy's path id, or null.
  copyTexture(target, pathID, out, borrowed, transform = null, transformName = '') {
    const key = (transformName ? transformName + ':' : '') + target + ':' + pathID;
    if (borrowed.has(key)) return borrowed.get(key).pathID;
    const { sf } = this.pc.file(target);
    sf.byPath ||= new Map(sf.objects.map(x => [x.pathID, x])); const o = sf.byPath.get(BigInt(pathID));
    if (!o || o.classID !== 28) return null;
    const entry = this.L.classes[28]; const st = layoutTree(entry);
    const pcValue = readObject(o, sf.le, sf.refTypes).value;
    const value = convertValue(o.type.tree, 0, pcValue, st, 0, 'Texture2D', this.report);
    this.rules.Texture2D?.({ pc: pcValue, value });
    let data = value['image data'];
    if (value.m_StreamData && value.m_StreamData.size > 0) {
      const sd = value.m_StreamData; const res = this.pc.resource(sd.path.split('/').pop());
      data = res.subarray(Number(sd.offset), Number(sd.offset) + sd.size);
      value.m_StreamData = { offset: 0n, size: 0, path: '' };
    }
    if (transform) { data = transform(value, data); if (!data) return null; }
    value['image data'] = convertTexture(28, value, data);
    value.m_CompleteImageSize = value['image data'].length;
    const copyID = newPathID((transformName ? 'derived/' : 'borrowed/') + key);
    borrowed.set(key, { pathID: copyID, object: null });
    count(this.report.textures, `Texture2D ${value.m_IsPreProcessed ? 'tiled' : 'in PC layout'} (${transformName || 'borrowed'}: ${value.m_Name})`);
    borrowed.get(key).object = { pathID: copyID, typeIndex: out._typeFor(28, 'Texture2D', entry), data: writeObject(value, st, true) };
    return copyID;
  }

  convertFile(cab, pcSf) {
    const L = this.L;
    const out = { version: 22, unityVersion: L.unity, platform: L.platform, hasTT: true, types: [], objects: [], scripts: [],
      externals: pcSf.externals.map(e => ({ tmp: e.tmp, guid: e.guid, type: e.type, path: e.path, cab: e.cab })), refTypes: [], userInfo: pcSf.userInfo };
    const typeIndex = new Map(); const scriptIndex = new Map();
    const externalIndex = cabName => {
      if (cabName === cab) return 0;
      let k = out.externals.findIndex(e => e.cab === cabName);
      if (k < 0) { out.externals.push({ tmp: '', guid: ZERO_GUID, type: 0, path: `archive:/${cabName}/${cabName}`, cab: cabName }); k = out.externals.length - 1; }
      return k + 1;
    };
    const scriptRef = name => {
      const ms = L.scripts[name].monoScript; const file = externalIndex(ms.cab); const key = file + ':' + ms.pathID;
      if (!scriptIndex.has(key)) { scriptIndex.set(key, out.scripts.length); out.scripts.push({ file, id: BigInt(ms.pathID) }); }
      return scriptIndex.get(key);
    };
    const typeFor = (classID, name, entry) => {
      const key = classID === 114 ? 'script ' + name : 'class ' + classID;
      if (!typeIndex.has(key)) {
        const t = { classID, stripped: false, scriptIndex: -1, hash: entry.hash || ZERO_GUID, tree: layoutTree(entry), deps: [] };
        if (classID === 114) { t.scriptIndex = scriptRef(name); t.scriptID = entry.scriptID; }
        typeIndex.set(key, out.types.length); out.types.push(t);
      }
      return typeIndex.get(key);
    };
    out._typeFor = typeFor;
    // References: dropped objects -> null, PC MonoScripts -> PS4 MonoScripts, missing PS4 textures -> copies (borrow).
    const mapPtr = (p, key) => {
      if (p.m_FileID === 0 && p.m_PathID === 0n) return p;
      const target = p.m_FileID === 0 ? cab : pcSf.externals[p.m_FileID - 1]?.cab;
      if (!target) return p;
      if (this.droppedSet.has(target + ':' + p.m_PathID)) { count(this.report.nulledRefs, key); return { m_FileID: 0, m_PathID: 0n, _dropped: true }; }
      const ms = this.pc.cabIndex.has(target) ? this.pc.monoScript(target, p.m_PathID) : null;
      if (ms) {
        if (!L.scripts[ms]) { count(this.report.nulledRefs, key + ' (MonoScript ' + ms + ')'); return { m_FileID: 0, m_PathID: 0n }; }
        const m = L.scripts[ms].monoScript; return { m_FileID: externalIndex(m.cab), m_PathID: BigInt(m.pathID) };
      }
      const copy = this.borrow(target, p.m_PathID, out, borrowed);
      if (copy !== null) { count(this.report.borrowed, key); return { m_FileID: 0, m_PathID: copy }; }
      this.checkTarget(target, p.m_PathID, key);
      return p;
    };
    const borrowed = new Map(); // 'cab:pathID' -> path id of the copy in this file
    // Our own shaders (lib/ownshaders.js), one object per shader in each file that uses it.
    const ownShaders = new Map();
    const ownShader = name => {
      if (!ownShaders.has(name)) {
        const entry = L.classes['48']; const pathID = newPathID(cab + '/shader/' + name);
        const data = buildShader({ name, ...SHADERS[name] }, layoutTree(entry), defaultValue);
        ownShaders.set(name, { pathID, typeIndex: typeFor(48, 'Shader', entry), data });
        count(this.report.addedObjects, 'Shader ' + name);
      }
      return { m_FileID: 0, m_PathID: ownShaders.get(name).pathID };
    };

    const added = [];
    for (const o of pcSf.objects) {
      if (this.droppedSet.has(cab + ':' + o.pathID)) continue;
      // PC files carry copies of their MonoScripts; references go to the PS4's own (mapPtr), so the copies go.
      if (o.classID === 115) { count(this.report.droppedObjects, 'MonoScript (copy; the PS4 has its own)'); continue; }
      const stub = this.stubSet.has(cab + ':' + o.pathID);
      const name = stub ? STUB_CLASS : this.className(pcSf, cab, o); const entry = stub ? L.scripts[STUB_CLASS] : this.layoutOf(pcSf, cab, o);
      const st = layoutTree(entry);
      const pcValue = readObject(o, pcSf.le, pcSf.refTypes).value;
      let value;
      if (stub) { // the MonoBehaviour fields of the dropped component, an empty target list
        value = defaultValue(st, 0);
        for (const k of ['m_GameObject', 'm_Enabled', 'm_Name']) value[k] = pcValue[k];
      } else value = convertValue(o.type.tree, 0, pcValue, st, 0, name, this.report);
      value = mapPtrs(st, 0, value, mapPtr, name);
      if (stub) { const ms = entry.monoScript; value.m_Script = { m_FileID: externalIndex(ms.cab), m_PathID: BigInt(ms.pathID) }; }
      if (o.classID === 1) { // GameObject: forget dropped components
        const before = value.m_Component.length;
        value.m_Component = value.m_Component.filter(c => !c.component._dropped);
        this.report.removedComponents += before - value.m_Component.length;
      }
      // Data: textures converted (tiled where the PS4 tiles), streamed data moved into the new resource files.
      const isTexture = o.classID === 28 || o.classID === 89 || o.classID === 117;
      const tex = isTexture ? src => { const d = convertTexture(o.classID, value, src); count(this.report.textures, `${name} ${value.m_IsPreProcessed ? 'tiled' : 'in PC layout'}`); return d; } : null;
      if (value.m_StreamData && value.m_StreamData.size > 0) Object.assign(value.m_StreamData, this.streamData(value.m_StreamData, tex));
      else if (tex && value['image data']) value['image data'] = tex(value['image data']);
      const rule = this.rules[name];
      if (rule) {
        count(this.report.rules, name);
        // derive: a copy of the texture a PC pointer names, transformed (copyTexture), in this file; its pointer or null.
        const derive = (p, transform, transformName) => {
          if (!p || p.m_PathID === 0n) return null;
          const target = p.m_FileID === 0 ? cab : pcSf.externals[p.m_FileID - 1]?.cab;
          const id = target && this.pc.cabIndex.has(target) ? this.copyTexture(target, p.m_PathID, out, borrowed, transform, transformName) : null;
          return id === null ? null : { m_FileID: 0, m_PathID: id };
        };
        rule({ pc: pcValue, value, pathID: o.pathID, cab, pcSf, out, converter: this, layouts: L, derive,
          addObject: (scriptName, v, pathID) => added.push({ scriptName, v, pathID, owner: o.pathID }), externalIndex, ownShader });
      }
      const rename = this.renames && this.renames.get(cab + ':' + o.pathID);
      if (rename) { value[rename.field] = rename.to; count(this.report.rules, 'property ' + pcValue[rename.field] + ' -> ' + rename.to); }
      // PC's MaterialPropertyBlockColorSetter can also send the colour's alpha to a float property (_sendAlphaToProperty,
      // _alphaProperty: Coldplay's spheres and ribbons, _EmissionGradientIntensity). The PS4's class lacks both fields;
      // the plugin reads them from the property name, "<colour>|<alpha>" (src/setters.c).
      if (name === 'MaterialPropertyBlockColorSetter' && pcValue._sendAlphaToProperty && pcValue._alphaProperty && typeof value._property === 'string') {
        value._property += '|' + pcValue._alphaProperty; count(this.report.rules, 'colour alpha -> ' + pcValue._alphaProperty);
      }
      const deferred = o.classID === 142 || o.classID === 150;
      if (o.classID === 142) out._assetBundle = { index: out.objects.length, value: stripMarks(value), tree: st }; // finishAssetBundle
      if (o.classID === 150) out._preloadData = { index: out.objects.length, value: stripMarks(value), tree: st, externalIndex }; // finishPreloadData
      out.objects.push({ pathID: o.pathID, typeIndex: typeFor(o.classID, name, entry), data: deferred ? null : writeObject(stripMarks(value), st, true) });
    }
    for (const a of added) {
      const entry = L.scripts[a.scriptName]; const ms = entry.monoScript;
      a.v.m_Script = { m_FileID: externalIndex(ms.cab), m_PathID: BigInt(ms.pathID) };
      count(this.report.addedObjects, a.scriptName);
      out.objects.push({ pathID: a.pathID, typeIndex: typeFor(114, a.scriptName, entry), data: writeObject(a.v, layoutTree(entry), true) });
    }
    out.objects.push(...[...borrowed.values()].map(b => b.object).filter(Boolean));
    out.objects.push(...ownShaders.values());
    delete out._typeFor;
    out._added = added.map(a => ({ scriptName: a.scriptName, pathID: a.pathID, owner: a.owner }));
    return out;
  }
}

function stripMarks(v) {
  if (v && typeof v === 'object' && !Buffer.isBuffer(v)) {
    if (Array.isArray(v)) v.forEach(stripMarks); else { delete v._dropped; for (const k in v) stripMarks(v[k]); }
  }
  return v;
}

module.exports = { Converter, convertValue, defaultValue, mapPtrs, layoutTree, emptyReport };
