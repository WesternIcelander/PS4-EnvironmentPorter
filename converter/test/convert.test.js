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
    // Our own shaders (lib/ownshaders.js) are the only other objects a conversion adds.
    const own = { hiphopmixtape2environment: ['SimpleLit Fence', 'SimpleLit Dice'], halloween2026environment: [] }[env];
    assert.deepStrictEqual(c.report.addedObjects, { SceneInfo: 1, ...Object.fromEntries(own.map(n => ['Shader EnvironmentPorter/' + n, 1])) }, env);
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

test('LutFire2D, which the PS4 has under the same id with other content, is copied from the PC', { skip: !havePc && 'no PC install (BS_PC)' }, () => {
  const { convertEnvironment } = require('../convert'); const { PcGame } = require('../lib/pcgame');
  const U = require('../lib/unityfs'); const L = require('../data/ps4-layouts.json'); const common = L.commonStrings.join('\0') + '\0';
  const r = convertEnvironment(new PcGame(PC), 'prodigyenvironment');
  assert.ok(Object.keys(r.report.textures).some(k => k.endsWith('(borrowed: LutFire2D)')), JSON.stringify(r.report.textures));
  const lut = r.files.flatMap(b => U.readBundle(b.data).files).filter(x => !/\.res/.test(x.path))
    .flatMap(x => U.readSerialized(x.data, common).objects.filter(o => o.classID === 28).map(o => U.readObject(o, true).value))
    .filter(v => v.m_Name === 'LutFire2D');
  assert.strictEqual(lut.length, 1);
  assert.strictEqual(lut[0].m_Width, 64); assert.strictEqual(lut[0].m_TextureSettings.m_WrapU, 0); // PC 1.47.0's: 64x64, repeat
});

// Unit: a SimpleLit gradient material moves to CustomParticles with what that shader reads (PLAN.md step 14).
test('gradient emission: SimpleLit material moved to CustomParticles', () => {
  const { gradientToParticles, CUSTOM_PARTICLES } = require('../lib/remap');
  const tex = id => ({ m_Texture: { m_FileID: 0, m_PathID: BigInt(id) }, m_Scale: { x: 2, y: 1 }, m_Offset: { x: 0, y: 0 } });
  const mat = sdf => ({ m_Shader: { m_FileID: 2, m_PathID: -8174873418960511343n }, m_ValidKeywords: ['_EMISSIONCOLORTYPE_GRADIENT', 'HEIGHT_FOG'], m_InvalidKeywords: [],
    m_SavedProperties: { m_TexEnvs: [{ first: '_EmissionTex', second: tex(5) }, { first: '_EmissionGradientTex', second: tex(6) }],
      m_Floats: [{ first: '_EmissionBrightness', second: 1.5 }, { first: '_EmissionGradientPosition', second: 1.68 }, { first: '_SDFNoiseIntensity', second: 0.5 }, { first: '_Cull', second: 2 }],
      m_Colors: [{ first: '_EmissionTexColor', second: { r: 1, g: 0.5, b: 0.25, a: 1 } }] } });
  const get = (v, list, n) => v.m_SavedProperties[list].find(p => p.first === n).second;
  const v = mat(false);
  assert.strictEqual(gradientToParticles(v), true);
  assert.strictEqual(v.m_Shader.m_PathID, CUSTOM_PARTICLES); assert.strictEqual(v.m_Shader.m_FileID, 2);
  assert.ok(v.m_ValidKeywords.includes('COLOR_GRADIENT') && !v.m_ValidKeywords.includes('HEIGHT_FOG'));
  assert.strictEqual(get(v, 'm_TexEnvs', '_MainTex').m_Texture.m_PathID, 5n);
  assert.strictEqual(get(v, 'm_TexEnvs', '_ColorGradient').m_Texture.m_PathID, 6n);
  assert.strictEqual(get(v, 'm_Floats', '_GradientPosition'), 1.68);
  assert.strictEqual(get(v, 'm_Colors', '_Color').a, Math.fround(3)); // u scale: brightness * gradient tiling
  assert.strictEqual(get(v, 'm_Colors', '_Color').g, 0.5);
  // Pass state CustomParticles reads (0, missing, fails the depth and stencil tests).
  assert.strictEqual(get(v, 'm_Floats', '_ZTest'), 4); assert.strictEqual(get(v, 'm_Floats', '_StencilComp'), 8);
  assert.strictEqual(get(v, 'm_Floats', '_CustomZWrite'), 1); assert.strictEqual(get(v, 'm_Floats', '_CullMode'), 2);
  const s = mat(true); gradientToParticles(s, { sdf: true }); // SDF: coarse noise, times the noise intensity
  assert.strictEqual(get(s, 'm_TexEnvs', '_MainTex').m_Scale.x, 0.1);
  assert.strictEqual(get(s, 'm_Colors', '_Color').a, Math.fround(1.5));
  const flat = mat(false); flat.m_ValidKeywords = ['_EMISSIONCOLORTYPE_FLAT'];
  assert.strictEqual(gradientToParticles(flat), false);
});

test('Coldplay: the dome, the spheres and the ribbons get our shaders and keep their properties; other gradient materials move, their setters renamed', { skip: !havePc && 'no PC install (BS_PC)' }, () => {
  const { convertEnvironment } = require('../convert'); const { PcGame } = require('../lib/pcgame');
  const r = convertEnvironment(new PcGame(PC), 'coldplayenvironment');
  const G = 'EnvironmentPorter/SimpleLit Gradient', SDFG = 'EnvironmentPorter/SimpleLit SDF Gradient', SDF = 'EnvironmentPorter/SimpleLit SDF';
  const RG = 'EnvironmentPorter/SimpleLit SDF Gradient Masked', RF = 'EnvironmentPorter/SimpleLit SDF Masked';
  assert.deepStrictEqual(r.report.ownShaders, { Hemisphere: G, HemisphereRBW: G, SpheresWithNoise: SDFG, SpheresWithNoiseRBW: SDFG, SpheresFlat: SDF,
    RibbonsCircleWithNoise: RG, RibbonsCircleWithNoiseRBW: RG, RibbonsSpiralWithNoise: RG, RibbonsSpiralWithNoiseRBW: RG, RibbonsCircleFlat: RF, RibbonsSpiralFlat: RF,
    LasersSpheresFlat: 'EnvironmentPorter/SimpleLit SDF Static', BGBakedBloom: 'EnvironmentPorter/SimpleLit Masked Distortion',
    RunwayNoise: 'EnvironmentPorter/CustomParticles Masked Distortion', ParticleStars: 'EnvironmentPorter/CustomParticles Stars' });
  for (const n of [G, SDFG, SDF, RG, RF, 'EnvironmentPorter/SimpleLit SDF Static', 'EnvironmentPorter/SimpleLit Masked Distortion',
    'EnvironmentPorter/CustomParticles Masked Distortion']) assert.strictEqual(r.report.addedObjects['Shader ' + n], 1);
  // 37 before step 16: the setters of the dome (1), the spheres (32) and the ribbons (4) all keep _EmissionGradientPosition.
  assert.strictEqual(r.report.rules['property _EmissionGradientPosition -> _GradientPosition'], undefined);
  assert.strictEqual(r.report.rules['property _EmissionTexColor -> _Color'], undefined);
});

test('Coldplay: SDF points, their scale effects and the granularity multipliers PS4 lacks become effect entries', { skip: !havePc && 'no PC install (BS_PC)' }, () => {
  const { convertEnvironment } = require('../convert'); const { PcGame } = require('../lib/pcgame');
  const fx = convertEnvironment(new PcGame(PC), 'coldplayenvironment').manifest.effects;
  const arr = fx.filter(e => e.sdfArray);
  assert.strictEqual(arr.length, 1); assert.strictEqual(arr[0].sdfArray.points.length, 3);
  const scales = fx.filter(e => e.sdfScale);
  assert.ok(scales.length > 0);
  for (const e of scales) { assert.ok(arr[0].sdfArray.points.includes(e.sdfScale.point)); assert.deepStrictEqual([e.sdfScale.min, e.sdfScale.max], [0, 10]); }
  const gran = {}; for (const e of fx.filter(e => e.granularity)) { const k = e.granularity.property + ' x' + e.granularity.multiplier; gran[k] = (gran[k] || 0) + 1; }
  assert.deepStrictEqual(gran, { '_SDFNoiseScale x0.25': 32, '_TimeOffset x10': 32, '_DisplacementStrength x0.019999999552965164': 4 });
});

test('Cube: the moving grid (TextureProcessor3D, its cubes and targets) becomes effect entries', { skip: !havePc && 'no PC install (BS_PC)' }, () => {
  const { convertEnvironment } = require('../convert'); const { PcGame } = require('../lib/pcgame');
  const fx = convertEnvironment(new PcGame(PC), 'gridenvironment').manifest.effects;
  const tp = fx.filter(e => e.texProcessor); assert.strictEqual(tp.length, 1);
  const t = tp[0].texProcessor;
  assert.deepStrictEqual(t.size, [6, 6, 6]);
  assert.strictEqual(t.presets.length, 11);
  for (const p of t.presets) { assert.strictEqual(p.length, 4); for (const c of p) assert.strictEqual(c.length, 8); }
  assert.strictEqual(t.textures.length, 16);
  for (const x of t.textures) { assert.deepStrictEqual([x.w, x.h], [6, 6]); assert.ok(x.values.every(v => v >= 0 && v <= 1)); }
  assert.strictEqual(t.materials.length, 27); // the Cube2D materials with TEXTURE3D_LOOKUP (not Cube2DStatic)
  const names = new Set(t.materials.map(m => m.name));
  const els = fx.filter(e => e.gridElement); assert.strictEqual(els.length, 216);
  for (const e of els) { assert.strictEqual(e.gridElement.renderer, e.at); assert.strictEqual(e.gridElement.pivot0.length, 3); }
  const sw = fx.filter(e => e.tpSwitch); assert.strictEqual(sw.length, 3);
  for (const e of sw) { assert.strictEqual(e.tpSwitch.materials.length, 9); assert.ok(e.tpSwitch.materials.every(n => names.has(n))); assert.strictEqual(e.tpSwitch.elements.length, 36); }
  assert.strictEqual(fx.filter(e => e.tpParam).length, 7);
  assert.strictEqual(fx.filter(e => e.tpPreset).length, 1);
});

test('alpha from red: RGBA32 and RGB24 (all mips) become RGBA32 with alpha = red; others are left alone', () => {
  const { alphaFromRed } = require('../lib/remap');
  const t4 = { m_TextureFormat: 4 };
  assert.deepStrictEqual([...alphaFromRed(t4, Buffer.from([10, 20, 30, 255, 40, 50, 60, 255]))], [10, 20, 30, 10, 40, 50, 60, 40]);
  const t3 = { m_TextureFormat: 3 }; // 2x1 mip 0 and 1x1 mip 1
  assert.deepStrictEqual([...alphaFromRed(t3, Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9]))], [1, 2, 3, 1, 4, 5, 6, 4, 7, 8, 9, 7]);
  assert.strictEqual(t3.m_TextureFormat, 4);
  assert.strictEqual(alphaFromRed({ m_TextureFormat: 10 }, Buffer.alloc(8)), null); // DXT1
});

test('PS4 shader variants: names only; a masked CustomParticles material gets a variant that keeps its masks', () => {
  const data = require('../data/ps4-shader-variants.json');
  for (const d of Object.values(data)) {
    assert.deepStrictEqual(Object.keys(d).sort(), ['keywords', 'name', 'sets']);
    assert.ok(d.keywords.every(k => typeof k === 'string' && /^[A-Za-z0-9_]*$/.test(k)));
    assert.ok(d.sets.every(s => s.every(i => Number.isInteger(i) && i >= 0 && i < d.keywords.length)));
  }
  const { pickMasked, hasVariant } = require('../lib/variants');
  const key = 'CAB-cb38b3e2985c65d4cf8a63437da74a89:3606750565062988113';
  const runway = ['DISTORTION_SIMPLE', 'HEIGHT_FOG', 'MAIN_TEXTURE', 'MASK', 'MASK2', 'MASK2_RED_IS_ALPHA', 'MASK_RED_IS_ALPHA', 'SQUARE_ALPHA',
    '_ALPHACHANNEL_RED', '_FOGTYPE_ALPHA', '_WHITEBOOSTTYPE_MAINEFFECT', 'DISTORTION_TARGET_MAIN', '_CUSTOM_TIME_STANDARD', '_MASK2BLEND_MULTIPLY', '_MASKBLEND_MULTIPLY'];
  assert.strictEqual(hasVariant(key, runway), false);
  const k = pickMasked(key, runway);
  assert.ok(k && hasVariant(key, k));
  for (const must of ['MASK', 'MASK2', 'SQUARE_ALPHA', '_WHITEBOOSTTYPE_MAINEFFECT']) assert.ok(k.includes(must), must);
  // A mask read from alpha must not become one read from red.
  const disc = ['HEIGHT_FOG', 'MASK', 'SQUARE_ALPHA', '_ALPHACHANNEL_RED', '_CUSTOM_TIME_FREEZE', '_FOGTYPE_ALPHA', '_WHITEBOOSTTYPE_MAINEFFECT', 'DISTORTION_TARGET_MAIN'];
  const d = pickMasked(key, disc); assert.ok(!d || !d.includes('MASK_RED_IS_ALPHA'));
});
