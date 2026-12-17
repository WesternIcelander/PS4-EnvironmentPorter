'use strict';
// Writes converter/data/ps4-layouts.json: the PS4 game's serialized layouts, structure only (PLAN.md step 1).
// Dev only: reads the PS4 game dump, never run by users.
//
//   node tools/layouts/extract.js [--ps4 <CUSA12878-patch0 dir>] [--unity-dump <2022.3.33f1.json>]
//
// --unity-dump: Unity's own 2022.3.33f1 type trees from AssetRipper's TypeTreeDumps
// (https://github.com/AssetRipper/TypeTreeDumps, InfoJson/2022.3.33f1.json). Used for the Unity classes no PS4 bundle
// has a type tree for, after checking that it agrees with every class the PS4 bundles do have.
//
// What goes in (and nothing else; converter/test/layouts.test.js checks it):
// - commonStrings: Unity 2022.3's common type-tree strings (type and field names), from the PS4 player.
// - classes: classID -> type tree and type hash, per Unity class.
// - scripts: script class -> assembly, MonoScript (CAB, path id), script hash, type hash, type tree.
// - bundles: CAB name -> PS4 bundle file name.
// - objects: for the PS4's asset (non-scene) bundles, CAB -> classID -> path ids, to check references.
// - builtin: the same for Unity's built-in resources (by the external path files use for them).
// Type trees are [level, type, name, byteSize, typeFlags, version, metaFlags] per node.
const fs = require('fs'); const path = require('path');
const U = require('../../converter/lib/unityfs');

const REPO = path.resolve(__dirname, '../..');
const args = process.argv.slice(2); const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const PS4 = opt('--ps4') || path.resolve(REPO, '../GameDump/CUSA12878-patch0');
const DUMP = opt('--unity-dump');
const OUT = opt('--out') || path.join(REPO, 'converter/data/ps4-layouts.json');
const BUNDLES = path.join(PS4, 'Media/StreamingAssets/aa/PS4');
const fail = m => { console.error('extract: ' + m); process.exit(1); };

const common = U.readCommonStrings(path.join(PS4, 'eboot.bin'));
const treeOut = (tree, what) => tree.map((n, i) => {
  if (n.index !== i) fail(`${what}: node ${i} has index ${n.index}`);
  if (n.refHash !== 0n) fail(`${what}: node ${i} has a ref type hash`);
  return [n.level, n.type, n.name, n.size, n.flags, n.version, n.meta];
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const classes = {}, scriptsByID = {}, monoScripts = {}, bundles = {}, objects = {};
const scriptUses = []; // [cab, sf, type] for MonoBehaviour types, resolved once all MonoScripts are known
let nBundles = 0, nFiles = 0, unity, platform, sfVersion;
for (const f of fs.readdirSync(BUNDLES).sort()) {
  const full = path.join(BUNDLES, f);
  if (!f.endsWith('.bundle') || fs.statSync(full).size === 0) continue; // most are 0-byte placeholders
  nBundles++;
  const bu = U.readBundle(full);
  for (const x of bu.files) {
    if (/\.res[S]?$|\.resource$/.test(x.path)) continue;
    const sf = U.readSerialized(x.data, common); nFiles++;
    if (!sf.hasTT) fail(`${f}/${x.path}: no type trees`);
    if (sf.refTypes.length) fail(`${f}/${x.path}: managed reference types (not handled yet)`);
    for (const [k, v] of [['unity', sf.unityVersion], ['platform', sf.platform], ['sfVersion', sf.version]]) {
      const cur = { unity, platform, sfVersion }[k]; if (cur !== undefined && cur !== v) fail(`${f}: ${k} ${v} != ${cur}`);
    }
    unity = sf.unityVersion; platform = sf.platform; sfVersion = sf.version;
    if (bundles[x.path] && bundles[x.path] !== f) fail(`${x.path} in ${bundles[x.path]} and ${f}`);
    bundles[x.path] = f;
    for (const ty of sf.types) {
      if (ty.deps.length) fail(`${f}: type dependencies`);
      const tree = treeOut(ty.tree, `${f} class ${ty.classID}`);
      if (ty.classID === 114) {
        const e = { hash: ty.hash, tree };
        if (scriptsByID[ty.scriptID] && !same(scriptsByID[ty.scriptID], e)) fail(`script ${ty.scriptID}: two layouts`);
        scriptsByID[ty.scriptID] = e; scriptUses.push([x.path, sf, ty]);
      } else {
        const e = { name: ty.tree[0].type, source: 'ps4', hash: ty.hash, tree };
        if (classes[ty.classID] && !same(classes[ty.classID], e)) fail(`class ${ty.classID}: two layouts`);
        classes[ty.classID] = e;
      }
    }
    const isAssets = /_assets_/.test(f);
    for (const o of sf.objects) {
      if (o.classID === 115) {
        const v = U.readObject(o, sf.le).value;
        const name = (v.m_Namespace ? v.m_Namespace + '.' : '') + v.m_ClassName;
        if (monoScripts[name]) fail(`MonoScript ${name} twice`);
        monoScripts[name] = { assembly: v.m_AssemblyName, cab: x.path, pathID: String(o.pathID) };
      }
      if (isAssets) ((objects[x.path] ||= {})[o.classID] ||= []).push(String(o.pathID));
    }
  }
}

// Script classes: MonoBehaviour type -> m_Script via the file's script table -> MonoScript.
const byCabPath = {}; for (const [name, m] of Object.entries(monoScripts)) byCabPath[m.cab + ':' + m.pathID] = name;
const scripts = {};
for (const [name, m] of Object.entries(monoScripts)) scripts[name] = { assembly: m.assembly, monoScript: { cab: m.cab, pathID: m.pathID } };
for (const [cab, sf, ty] of scriptUses) {
  if (ty.scriptIndex < 0) fail(`${cab}: MonoBehaviour type without a script`);
  const sc = sf.scripts[ty.scriptIndex];
  const name = byCabPath[U.fileCab(sf, cab, sc.file) + ':' + sc.id];
  if (!name) fail(`${cab}: script ${sc.file}:${sc.id} has no MonoScript`);
  const s = scripts[name];
  if (s.scriptID && s.scriptID !== ty.scriptID) fail(`${name}: two script hashes`);
  Object.assign(s, { scriptID: ty.scriptID, hash: scriptsByID[ty.scriptID].hash, tree: scriptsByID[ty.scriptID].tree });
}

// Unity classes no PS4 bundle has a type tree for: from Unity's own dump, once it agrees with all the PS4 ones.
const FROM_DUMP = [72, 117, 136]; // ComputeShader (Grid), Texture3D (Coldplay), CapsuleCollider (Prodigy, RockMixtape2)
if (DUMP) {
  const d = JSON.parse(fs.readFileSync(DUMP, 'utf8'));
  if (d.Version !== unity) fail(`dump is ${d.Version}, PS4 is ${unity}`);
  const dumpStrings = d.Strings.map(s => s.String + '\0').join('');
  if (dumpStrings !== common) fail('dump common strings differ from the PS4 player');
  const flat = (n, out = []) => { out.push([n.Level, n.TypeName, n.Name, n.ByteSize, n.TypeFlags, n.Version, n.MetaFlag >>> 0]); n.SubNodes.forEach(s => flat(s, out)); return out; };
  const byId = {}; for (const c of d.Classes) if (c.ReleaseRootNode) byId[c.TypeID] = c;
  for (const [id, c] of Object.entries(classes)) {
    if (!byId[id] || !same(flat(byId[id].ReleaseRootNode), c.tree)) fail(`dump disagrees with the PS4 on class ${id} (${c.name})`);
  }
  console.log(`Unity dump agrees with all ${Object.keys(classes).length} PS4 class layouts`);
  for (const id of FROM_DUMP) {
    if (classes[id]) continue;
    const c = byId[id]; if (!c) fail(`class ${id} not in the dump`);
    // The type hash is a function of the tree, but how Unity computes it is not known: null (the writer then
    // writes zeros, and Unity reads the object through its type tree).
    classes[id] = { name: c.ReleaseRootNode.TypeName, source: 'unity-' + d.Version, hash: null, tree: flat(c.ReleaseRootNode) };
  }
} else console.warn('no --unity-dump: classes ' + FROM_DUMP.join(', ') + ' left out');

// Unity's built-in resources (no type trees): object ids by class, to check references into them.
const BUILTIN = { 'Library/unity default resources': 'Media/Resources/unity default resources', 'Resources/unity_builtin_extra': 'Media/Resources/unity_builtin_extra' };
const builtin = {};
for (const [ext, file] of Object.entries(BUILTIN)) {
  const sf = U.readSerialized(fs.readFileSync(path.join(PS4, file)), common); const byClass = {};
  for (const o of sf.objects) (byClass[o.classID] ||= []).push(String(o.pathID));
  builtin[ext] = byClass;
}

// Write: one entry per line, so diffs stay readable.
const sortKeys = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const sortedObjects = sortKeys(Object.fromEntries(Object.entries(objects).map(([cab, byClass]) => [cab,
  Object.fromEntries(Object.entries(byClass).map(([c, ids]) => [c, ids.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1))]))])));
const section = (name, o, last) => `  ${JSON.stringify(name)}: {\n` + Object.entries(o).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + `\n  }${last ? '' : ','}\n`;
const header = {
  format: 1,
  about: 'Serialized layouts of Beat Saber for PS4, structure only: type trees, script names, bundle names and object ids. No game content.',
  game: { title: 'CUSA12878', version: '2.04' }, unity, platform, serializedVersion: sfVersion,
};
let out = '{\n' + Object.entries(header).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('');
out += `  "commonStrings": ${JSON.stringify(common.split('\0').slice(0, -1))},\n`;
out += section('classes', Object.fromEntries(Object.entries(classes).sort(([a], [b]) => a - b)));
out += section('scripts', sortKeys(scripts));
out += section('bundles', sortKeys(bundles));
out += section('objects', sortedObjects);
out += section('builtin', builtin, true);
out += '}\n';
JSON.parse(out);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, out);
const nScriptsWithTree = Object.values(scripts).filter(s => s.tree).length;
console.log(`${nBundles} bundles, ${nFiles} files: ${Object.keys(classes).length} classes, ${Object.keys(scripts).length} scripts ` +
  `(${nScriptsWithTree} with a layout), ${Object.keys(objects).length} asset CABs with ` +
  `${Object.values(objects).reduce((s, c) => s + Object.values(c).reduce((t, a) => t + a.length, 0), 0)} objects -> ${path.relative(REPO, OUT)} ` +
  `(${(out.length / 1024).toFixed(0)} KiB)`);
