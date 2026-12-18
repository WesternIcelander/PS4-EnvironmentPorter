#!/usr/bin/env node
'use strict';
// EnvironmentPorter converter: environments of a Beat Saber PC install -> bundles the PS4 version (CUSA12878 2.04)
// loads. Writes one folder per environment:
//   <out>/<SerializedName>/<bundle>.bundle   the PC bundles, converted (assets, scenes)
//   <out>/<SerializedName>/environment.json  what the plugin needs: scene, bundles, the PS4 game bundles they use
//
//   node converter/convert.js [--pc <Beat Saber folder>] [--out <folder>] [environment ...]
// Environments are bundle prefixes (e.g. hiphopmixtape2environment); default: HipHopMixtape2.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const U = require('./lib/unityfs');
const { PcGame, isResource } = require('./lib/pcgame');
const { Converter } = require('./lib/convert');
const { writeSerialized, writeBundle } = require('./lib/writer');
const RULES = require('./lib/rules');
const L = require('./data/ps4-layouts.json');

const DEFAULT_PC = 'C:/Program Files (x86)/Steam/steamapps/common/Beat Saber';
const COMMON = L.commonStrings.join('\0') + '\0';

function parseArgs(argv) {
  const o = { pc: process.env.BS_PC || null, out: path.resolve(__dirname, '..', 'out'), envs: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--pc') o.pc = argv[++i];
    else if (argv[i] === '--out') o.out = path.resolve(argv[++i]);
    else if (argv[i].startsWith('--')) throw new Error('unknown option ' + argv[i]);
    else o.envs.push(argv[i].toLowerCase());
  }
  if (!o.envs.length) o.envs.push('hiphopmixtape2environment');
  if (!o.pc) for (const p of ['D:/Software/SteamLibrary/steamapps/common/Beat Saber', DEFAULT_PC]) if (fs.existsSync(path.join(p, 'UnityPlayer.dll'))) { o.pc = p; break; }
  if (!o.pc || !fs.existsSync(path.join(o.pc, 'UnityPlayer.dll'))) throw new Error('Beat Saber PC folder not found: give --pc');
  return o;
}

// Converts one environment (all bundles with its prefix). Returns { name, files: [{ name, data }], manifest, report }.
// Environments that live in another environment's bundles on PC. Only their own scene is taken from the scenes bundle;
// the assets file (shared with the other environment, which the PS4 has) is converted whole under a new name.
const SPLIT = {
  halloween2environment: { bundles: 'halloweenenvironment', scene: 'Halloween2Environment' },
};

// A new name for a converted file or bundle, the same on every run.
const newName = (env, old) => crypto.createHash('md5').update('EnvironmentPorter/' + env + '/' + old).digest('hex');

function convertEnvironment(pc, env) {
  const split = SPLIT[env];
  const pcBundles = pc.bundlesOf(split ? split.bundles : env);
  if (!pcBundles.length) throw new Error(`${env}: no such bundle in the PC install`);
  let cabs = pcBundles.flatMap(b => pc.bundle(b).files.map(x => x.path)).filter(p => !isResource(p));
  let sceneCab = null;
  if (split) { // keep the scene's own files: <scene CAB> and <scene CAB>.sharedAssets
    for (const cab of cabs) for (const o of pc.file(cab).sf.objects) if (o.classID === 142) {
      const v = U.readObject(o, pc.file(cab).sf.le, pc.file(cab).sf.refTypes).value;
      const h = (v.m_SceneHashes || []).find(x => path.basename(x.first, '.unity') === split.scene);
      if (h) { sceneCab = h.second; if (!cab.startsWith(sceneCab)) throw new Error(`${env}: the scenes bundle's AssetBundle is in another scene's file`); }
    }
    if (!sceneCab) throw new Error(`${env}: scene ${split.scene} not found`);
    const scenes = new Set(cabs.filter(c => /^CAB-[0-9a-f]+$/.test(c) && pc.file(c).sf.objects.some(o => o.classID === 104)));
    cabs = cabs.filter(c => { const base = c.replace(/\.sharedAssets$/, ''); return !scenes.has(base) || base === sceneCab; });
  }
  // A file the PS4 game already has (by name) can't be loaded next to it: it gets a new name.
  const renamed = new Map(cabs.filter(c => L.bundles[c]).map(c => [c, 'CAB-' + newName(env, c)]));
  const bundleName = new Map(); // CAB -> the new AssetBundle name of its bundle (split environments)
  const c = new Converter({ layouts: L, pc, rules: RULES, editAssetBundle: split ? (v, cab) => {
    v.m_AssetBundleName = bundleName.get(cab);
    if (v.m_IsStreamedSceneAssetBundle) {
      v.m_SceneHashes = v.m_SceneHashes.filter(x => x.second === sceneCab);
      const keep = new Set(v.m_SceneHashes.map(x => x.first));
      v.m_Container = v.m_Container.filter(x => keep.has(x.first));
    }
  } : null });
  if (split) for (const b of pcBundles) for (const x of pc.bundle(b).files) bundleName.set(x.path, newName(env, b) + '.bundle');
  const out = c.convert(cabs);
  for (const f of out) for (const e of f.sf.externals) if (renamed.has(e.cab)) throw new Error(`${env}: ${f.cab} references renamed ${e.cab}: not handled`);
  const keepFile = new Set(cabs.flatMap(c => [c, c + '.resS', c + '.resource']));
  const byCab = new Map(out.map(f => [f.cab, f])); const res = new Map(out.resources.map(r => [r.name, r.data]));

  // The bundles, same files in the same order as PC's.
  const files = [];
  for (const b of pcBundles) {
    const pcb = pc.bundle(b);
    const inner = pcb.files.filter(x => keepFile.has(x.path)).map(x => {
      if (isResource(x.path)) { if (!res.has(x.path)) return null; return { path: x.path, flags: x.flags, data: res.get(x.path) }; }
      return { path: renamed.get(x.path) || x.path, flags: x.flags, data: writeSerialized(byCab.get(x.path).sf, COMMON) };
    }).filter(Boolean);
    if (!inner.length) continue;
    files.push({ name: (split ? b.replace(split.bundles, env) : b).replace(/_[0-9a-f]{32}\.bundle$/, '.bundle'), pcName: b, data: writeBundle({ player: '5.x.x', engine: L.unity, files: inner }) });
  }
  const manifest = check(env, files, split && split.scene);
  // The effect targets the plugin runs in place of the PC classes (src/effects.c).
  if (c.effects.length) manifest.effects = c.effects;
  return { name: manifest.serializedName, files, manifest, report: c.report };
}

// Offline checks of the written bundles (PLAN.md step 5); returns the manifest. Throws on a problem.
// serializedName: which EnvironmentInfoSO, when the bundles have more than one (split environments).
function check(env, files, serializedName) {
  const fail = m => { throw new Error(`${env}: ${m}`); };
  const ours = new Set(); const read = [];
  for (const f of files) {
    const b = U.readBundle(f.data);
    if (b.engine !== L.unity) fail(`${f.name}: engine ${b.engine}`);
    for (const x of b.files) ours.add(x.path);
    read.push({ f, b });
  }
  const ps4Cabs = new Set(); let env_ = null; let scene = null; let objects = 0; const containers = new Map(); // pathID -> path
  for (const { f, b } of read) {
    const res = new Map(b.files.filter(x => isResource(x.path)).map(x => [x.path, x.data.length]));
    for (const x of b.files) {
      if (isResource(x.path)) continue;
      const sf = U.readSerialized(x.data, COMMON);
      if (sf.unityVersion !== L.unity || sf.platform !== L.platform) fail(`${x.path}: ${sf.unityVersion} platform ${sf.platform}`);
      for (const e of sf.externals) {
        if (!e.path.startsWith('archive:/')) { if (!L.builtin[e.path]) fail(`${x.path}: unknown external ${e.path}`); continue; }
        const file = e.path.split('/').pop();
        if (ours.has(file)) continue;
        if (!L.bundles[e.cab]) fail(`${x.path}: external ${e.cab} is neither ours nor a PS4 bundle`);
        ps4Cabs.add(e.cab);
      }
      for (const o of sf.objects) {
        const r = U.readObject(o, true); objects++;
        if (r.consumed !== r.size) fail(`${x.path}: object ${o.pathID} reads ${r.consumed} of ${r.size} bytes`);
        const v = r.value;
        const sd = v && v.m_StreamData;
        if (sd && sd.size) {
          const n = res.get(sd.path.split('/').pop());
          if (n === undefined || Number(sd.offset) + sd.size > n) fail(`${x.path}: ${v.m_Name} stream data outside ${sd.path}`);
        }
        if (o.classID === 142) {
          for (const c of v.m_Container) if (c.second.asset.m_FileID === 0) containers.set(c.second.asset.m_PathID.toString(), c.first);
          for (const d of v.m_Dependencies) if (![...ours].some(p => p.toLowerCase() === d) && !Object.keys(L.bundles).some(c => c.toLowerCase() === d)) fail(`${f.name}: dependency ${d} unknown`);
          if (v.m_IsStreamedSceneAssetBundle) {
            if (v.m_SceneHashes.length !== 1) fail(`${f.name}: ${v.m_SceneHashes.length} scenes`);
            scene = { path: v.m_SceneHashes[0].first, file: v.m_SceneHashes[0].second, bundle: f.name };
          }
        }
        if ('_serializedName' in (v || {}) && '_sceneInfo' in v && (!serializedName || v._serializedName === serializedName)) {
          if (env_) fail('more than one EnvironmentInfoSO');
          env_ = { serializedName: v._serializedName, name: v._environmentName, type: v._environmentType, bundle: f.name, pathID: o.pathID.toString() };
        }
      }
    }
  }
  if (!env_) fail('no EnvironmentInfoSO');
  const asset = containers.get(env_.pathID); if (!asset) fail('the EnvironmentInfoSO is not in its bundle\'s container');
  if (!scene) fail('no scene bundle');
  const sceneName = path.basename(scene.path, '.unity');
  if (sceneName !== env_.serializedName) fail(`scene ${sceneName} is not ${env_.serializedName}`);
  return {
    format: 1,
    serializedName: env_.serializedName,
    environmentInfo: { bundle: env_.bundle, asset, pathID: env_.pathID }, // asset: its container path, to load it by
    scene: { name: sceneName, path: scene.path, bundle: scene.bundle },
    bundles: files.map(f => f.name),
    // The PS4 game's bundles these reference: loaded (by the game or the plugin) before ours are used.
    ps4Bundles: [...new Set([...ps4Cabs].map(c => L.bundles[c]))].sort(),
    objects,
  };
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const pc = new PcGame(o.pc);
  console.log(`PC: ${o.pc}\nout: ${o.out}`);
  for (const env of o.envs) {
    const t0 = Date.now();
    const r = convertEnvironment(pc, env);
    const dir = path.join(o.out, r.name); fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.bundle') || f === 'environment.json') fs.unlinkSync(path.join(dir, f));
    for (const f of r.files) fs.writeFileSync(path.join(dir, f.name), f.data);
    fs.writeFileSync(path.join(dir, 'environment.json'), JSON.stringify(r.manifest, null, 2) + '\n');
    const rp = r.report; const n = x => Object.values(x).reduce((a, b) => a + b, 0);
    console.log(`${r.name}: ${r.files.map(f => `${f.name} (${(f.data.length / 1048576).toFixed(1)} MB)`).join(', ')}; ${r.manifest.objects} objects;` +
      ` dropped ${n(rp.droppedObjects) - (rp.droppedObjects['MonoScript (copy; the PS4 has its own)'] || 0)} objects, stubbed ${n(rp.stubbed)} (${n(rp.effects)} run by the plugin), ${n(rp.unresolved)} unresolved references; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    console.log(`  scene ${r.manifest.scene.name}; uses PS4 bundles: ${r.manifest.ps4Bundles.join(', ')}`);
  }
}

if (require.main === module) {
  try { main(); } catch (e) { console.error('error: ' + e.message); process.exit(1); }
}
module.exports = { convertEnvironment, check };
