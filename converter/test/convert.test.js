'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { convertValue, defaultValue, emptyReport } = require('../lib/convert');

// Type tree nodes from [level, type, name, flags] (meta 0, sizes unused by the converter).
const tree = rows => rows.map(([level, type, name, flags = 0], index) => ({ level, type, name, size: -1, flags, version: 1, meta: 0, index, refHash: 0n }));

test('fields by name: kept, cast, defaulted, dropped, renamed pointer types', () => {
  const pc = tree([[0, 'Thing', 'Base'], [1, 'int', 'a'], [1, 'SInt64', 'b'], [1, 'float', 'onlyPc'], [1, 'PPtr<PhysicsMaterial>', 'm'], [2, 'int', 'm_FileID'], [2, 'SInt64', 'm_PathID'],
    [1, 'vector', 'list'], [2, 'Array', 'Array', 1], [3, 'int', 'size'], [3, 'Item', 'data'], [4, 'int', 'x'], [4, 'int', 'pcOnly']]);
  const ps = tree([[0, 'Thing', 'Base'], [1, 'int', 'b'], [1, 'SInt64', 'a'], [1, 'bool', 'onlyPs'], [1, 'PPtr<PhysicMaterial>', 'm'], [2, 'int', 'm_FileID'], [2, 'SInt64', 'm_PathID'],
    [1, 'vector', 'list'], [2, 'Array', 'Array', 1], [3, 'int', 'size'], [3, 'Item', 'data'], [4, 'int', 'x'], [4, 'string', 'psOnly']]);
  const report = emptyReport();
  const v = convertValue(pc, 0, { a: 7, b: 9n, onlyPc: 1.5, m: { m_FileID: 2, m_PathID: 5n }, list: [{ x: 1, pcOnly: 2 }, { x: 3, pcOnly: 4 }] }, ps, 0, 'Thing', report);
  assert.deepStrictEqual(v, { b: 9, a: 7n, onlyPs: false, m: { m_FileID: 2, m_PathID: 5n }, list: [{ x: 1, psOnly: '' }, { x: 3, psOnly: '' }] });
  assert.deepStrictEqual(report.defaulted, { 'Thing.onlyPs': 1, 'Thing.list[].psOnly': 2 });
  assert.deepStrictEqual(report.dropped, { 'Thing.onlyPc': 1, 'Thing.list[].pcOnly': 2 });
  assert.deepStrictEqual(report.retyped, {});
});

test('defaults: numbers, strings, byte arrays, nested', () => {
  const t = tree([[0, 'T', 'Base'], [1, 'UInt64', 'u'], [1, 'string', 's'], [1, 'vector', 'bytes'], [2, 'Array', 'Array', 1], [3, 'int', 'size'], [3, 'UInt8', 'data'], [1, 'Vector3f', 'v'], [2, 'float', 'x']]);
  const d = defaultValue(t, 0);
  assert.strictEqual(d.u, 0n); assert.strictEqual(d.s, ''); assert.ok(Buffer.isBuffer(d.bytes) && d.bytes.length === 0); assert.deepStrictEqual(d.v, { x: 0 });
});

test('incompatible types fail loudly', () => {
  const a = tree([[0, 'T', 'Base'], [1, 'string', 'f']]), b = tree([[0, 'T', 'Base'], [1, 'int', 'f']]);
  assert.throws(() => convertValue(a, 0, { f: 'x' }, b, 0, 'T', emptyReport()), /string -> int/);
});

// Converts real environments from the PC install (not in git): skipped without it. BS_PC = the PC Beat Saber folder.
const PC = process.env.BS_PC || 'D:/Software/SteamLibrary/steamapps/common/Beat Saber';
const havePc = fs.existsSync(path.join(PC, 'UnityPlayer.dll'));
test('HipHopMixtape2 and Halloween2026 convert completely, with their textures', { skip: !havePc && 'no PC install (BS_PC)' }, () => {
  const U = require('../lib/unityfs'); const { PcGame, isResource } = require('../lib/pcgame'); const { Converter } = require('../lib/convert');
  const { writeSerialized } = require('../lib/writer'); const RULES = require('../lib/rules'); const L = require('../data/ps4-layouts.json');
  const pc = new PcGame(PC); const common = L.commonStrings.join('\0') + '\0';
  for (const env of ['hiphopmixtape2environment', 'halloween2026environment']) {
    const cabs = pc.bundlesOf(env).flatMap(b => pc.bundle(b).files.map(x => x.path)).filter(p => !isResource(p));
    const c = new Converter({ layouts: L, pc, rules: RULES }); const out = c.convert(cabs);
    assert.deepStrictEqual(c.report.unresolved, {}, env + ': unresolved references');
    assert.deepStrictEqual(c.report.nulledRefs, {}, env + ': nulled references');
    assert.deepStrictEqual(c.report.addedObjects, { SceneInfo: 1 }, env);
    assert.deepStrictEqual(Object.keys(c.report.droppedObjects), ['MonoScript (copy; the PS4 has its own)'], env);
    let objects = 0;
    for (const { sf } of out) {
      const back = U.readSerialized(writeSerialized(sf, common), common);
      assert.strictEqual(back.unityVersion, '2022.3.33f1'); assert.strictEqual(back.platform, 31); assert.strictEqual(back.refTypes.length, 0);
      for (const o of back.objects) { const r = U.readObject(o, true); assert.strictEqual(r.consumed, r.size); objects++; }
    }
    assert.ok(objects > 8000, env + ': ' + objects + ' objects');
    // Streamed data: every texture and mesh points into the new resource file, the textures tiled.
    const T = require('../lib/textures'); const res = new Map(out.resources.map(r => [r.name, r.data])); let streamed = 0;
    for (const { sf } of out) for (const o of U.readSerialized(writeSerialized(sf, common), common).objects) {
      if (![28, 43, 89, 117].includes(o.classID)) continue;
      const v = U.readObject(o, true).value; const sd = v.m_StreamData; if (!sd || !sd.size) continue; streamed++;
      const data = res.get(sd.path.split('/').pop()); assert.ok(data, sd.path);
      assert.ok(Number(sd.offset) % 16 === 0 && Number(sd.offset) + sd.size <= data.length, env + ': ' + v.m_Name);
      if (v.m_IsPreProcessed) assert.strictEqual(sd.size, v.m_CompleteImageSize, v.m_Name);
    }
    assert.ok(streamed > 20, env + ': ' + streamed + ' streamed objects');
    assert.ok(c.report.textures['Texture2D tiled'] > 10, env + ': ' + JSON.stringify(c.report.textures));
  }
});

test('convert.js: HipHopMixtape2 bundles pass the offline checks, manifest as the plugin expects', { skip: !havePc && 'no PC install (BS_PC)' }, () => {
  const { convertEnvironment } = require('../convert'); const { PcGame } = require('../lib/pcgame');
  const U = require('../lib/unityfs'); const L = require('../data/ps4-layouts.json'); const common = L.commonStrings.join('\0') + '\0';
  const r = convertEnvironment(new PcGame(PC), 'hiphopmixtape2environment'); // throws if a check fails
  const m = r.manifest;
  assert.strictEqual(m.serializedName, 'HipHopMixtape2Environment');
  assert.deepStrictEqual(m.bundles, ['hiphopmixtape2environment_assets_all.bundle', 'hiphopmixtape2environment_scenes_all.bundle']);
  assert.strictEqual(m.scene.name, 'HipHopMixtape2Environment');
  assert.match(m.environmentInfo.asset, /\/HipHopMixtape2EnvironmentInfo\.asset$/); assert.strictEqual(m.scene.bundle, m.bundles[1]);
  assert.ok(m.ps4Bundles.some(b => /_monoscripts_/.test(b)), 'depends on the PS4 MonoScripts');
  // AssetBundle objects: dependencies are the other bundles' CABs; the SceneInfo is in its EnvironmentInfo's preload range.
  const files = r.files.map(f => U.readBundle(f.data).files);
  const sf = U.readSerialized(files[0][0].data, common);
  const ab = U.readObject(sf.objects.find(o => o.classID === 142), true).value;
  assert.ok(ab.m_Dependencies.includes('cab-cf9ac86c2ed77ac060bd45558343938a') && !ab.m_Dependencies.some(d => d === files[0][0].path.toLowerCase()));
  const info = ab.m_Container.find(c => c.second.asset.m_PathID === BigInt(m.environmentInfo.pathID)).second;
  const si = sf.objects.find(o => o.classID === 114 && U.readObject(o, true).value.m_Name === 'HipHopMixtape2EnvironmentSceneInfo');
  const at = ab.m_PreloadTable.findIndex(p => p.m_FileID === 0 && p.m_PathID === si.pathID);
  assert.ok(at >= info.preloadIndex && at < info.preloadIndex + info.preloadSize);
  const scenes = U.readSerialized(files[1][0].data, common);
  const sab = U.readObject(scenes.objects.find(o => o.classID === 142), true).value;
  assert.ok(sab.m_Dependencies.includes(files[0][0].path.toLowerCase()), 'scenes depend on assets');
  assert.ok(!sab.m_Dependencies.some(d => files[1].some(x => x.path.toLowerCase() === d)), 'not on its own files');
});

test('effects: stubbed effect targets get their data and places in environment.json', { skip: !havePc && 'no PC install (BS_PC)' }, () => {
  const { convertEnvironment } = require('../convert'); const { PcGame } = require('../lib/pcgame');
  const r = convertEnvironment(new PcGame(PC), 'rockmixtape2environment');
  const fx = r.manifest.effects;
  assert.strictEqual(fx.length, 3); assert.deepStrictEqual(r.report.effects, { RotateToTargetEffect: 3 }); assert.deepStrictEqual(r.report.effectsSkipped, {});
  const place = /^(0|[1-9]\d*)(\.(0|[1-9]\d*))*$/;
  for (const e of fx) {
    assert.match(e.at, place); assert.match(e.rotate.transform, place);
    assert.strictEqual(e.rotate.euler.length, 3); assert.ok(e.rotate.euler.every(Number.isFinite));
  }
  assert.ok(fx.some(e => e.rotate.euler[0] === -45));
  // Environments without effect stubs have no "effects" key.
  assert.ok(!('effects' in convertEnvironment(new PcGame(PC), 'hiphopmixtape2environment').manifest));
});
