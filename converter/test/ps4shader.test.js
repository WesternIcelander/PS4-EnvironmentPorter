'use strict';
// PLAN.md step 16: the PS4 Shader writer (lib/ps4shader.js). Layouts are the game's (docs/ps4-shaders.md); the
// programs are ours (shaders/, data/ps4-shaders.json).
const test = require('node:test'); const assert = require('node:assert');
const S = require('../lib/ps4shader');
const { layoutTree, defaultValue } = require('../lib/convert');
const U = require('../lib/unityfs'); const L = require('../data/ps4-layouts.json');

const hex = xs => xs.map(x => x.toString(16).padStart(8, '0')).join(' ');

test('user data layouts match the game compiler\'s', () => {
  assert.strictEqual(hex(S.userData('vertex', { cbs: 2 }).slots), '00000012 00020017 00040002 00080102');
  assert.strictEqual(hex(S.userData('vertex', { cbs: 4 }).slots), '00000012 00020017 00040002 00080102 000c011b 00100202 00140302');
  assert.strictEqual(hex(S.userData('pixel', { textures: 1, cbs: 1 }).slots), '03000000 00080001 000c0002');
  assert.strictEqual(hex(S.userData('pixel', { textures: 1, cbs: 2 }).slots), '03000000 00080001 000c011b 00100002 00140102');
  assert.strictEqual(hex(S.userData('pixel', { textures: 2, cbs: 3 }).slots), '03000000 00080001 000c011b 03100100 00180101 001c0002 00200102 00240202');
  assert.deepStrictEqual(S.userData('pixel', { textures: 2, cbs: 1 }).table.map(t => t.offset), [0, 32, 48]);
});

test('reflection names resolve to their strings', () => {
  const r = S.reflection({ textures: ['_MainTex'], buffers: [{ slot: 0, size: 16, name: '__GLOBAL_CB__', elements: [{ name: '_Color', type: 'float4', offset: 0, size: 16 }] }],
    inputs: [{ name: 'i.p0', semantic: 'TEXCOORD', comps: 4, index: 0 }], outputs: [{ name: 'frag', semantic: 'S_TARGET_OUTPUT', comps: 4, index: 0, cls: 'target' }] });
  const at = off => { const p = off + r.readUInt32LE(off); return r.toString('latin1', p, r.indexOf(0, p)); };
  assert.deepStrictEqual([r.readUInt32LE(0), r.readUInt32LE(8), r.readUInt32LE(12), r.readUInt32LE(16)], [2, 1, 1, 0x101]);
  assert.strictEqual(at(28 + 20), '_MainTex.t'); assert.strictEqual(r.readUInt32LE(28 + 8), 0x00030102);
  assert.strictEqual(at(52 + 20), '__GLOBAL_CB__'); assert.strictEqual(at(76 + 28), '_Color');
  assert.strictEqual(at(112 + 12), '_MainTex.s'); assert.strictEqual(at(128 + 12), 'TEXCOORD'); assert.strictEqual(at(144 + 12), 'S_TARGET_OUTPUT');
});

test('a built shader reads back as a PS4 Shader with our programs', () => {
  const tree = layoutTree(L.classes['48']);
  const bytes = S.buildShader({ name: 'EnvironmentPorter/Test', properties: [{ name: '_Color', type: 'Color', default: [1, 1, 1, 1] }, { name: '_MainTex', type: 'Texture' }],
    vertex: 'texture', fragment: 'texture' }, tree, defaultValue);
  const v = U.readObject({ data: bytes, type: { tree } }).value;
  assert.strictEqual(v.m_ParsedForm.m_Name, 'EnvironmentPorter/Test');
  assert.deepStrictEqual(v.platforms, [11]);
  const pass = v.m_ParsedForm.m_SubShaders[0].m_Passes[0];
  // mono and STEREO_INSTANCING_ON variants: parameter blobs 0-3, programs 4-7
  assert.deepStrictEqual(v.m_ParsedForm.m_KeywordNames, ['STEREO_INSTANCING_ON', 'UNITY_SINGLE_PASS_STEREO', 'STEREO_MULTIVIEW_ON', 'STEREO_CUBEMAP_RENDER_ON']);
  assert.deepStrictEqual(pass.progVertex.m_PlayerSubPrograms[3].map(x => [x.m_BlobIndex, x.m_KeywordIndices]), [[4, []], [6, [0]]]);
  assert.deepStrictEqual(pass.progFragment.m_PlayerSubPrograms[3].map(x => [x.m_BlobIndex, x.m_KeywordIndices]), [[5, []], [7, [0]]]);
  assert.deepStrictEqual(pass.progVertex.m_ParameterBlobIndices[3], [0, 2]);
  assert.deepStrictEqual(pass.progFragment.m_ParameterBlobIndices[3], [1, 3]);
  assert.deepStrictEqual(v.m_ParsedForm.m_PropInfo.m_Props.map(p => p.m_Name), ['_Color', '_MainTex']);
});

test('ps4-shaders.json is up to date with shaders/', () => {
  const fs = require('fs'), path = require('path'), crypto = require('crypto');
  const dir = path.join(__dirname, '../../shaders'); const common = fs.readFileSync(path.join(dir, 'common.ll'), 'utf8');
  const P = require('../data/ps4-shaders.json');
  for (const f of fs.readdirSync(dir).filter(f => /\.(s|ll)$/.test(f) && f !== 'common.ll')) {
    const h = crypto.createHash('sha1').update(fs.readFileSync(path.join(dir, f), 'utf8') + common).digest('hex').slice(0, 12);
    const names = f.endsWith('.frag.ll') ? ['frag16', 'frag32'].map(k => f.replace(/frag\.ll$/, k)) : [f.replace(/\.s$/, '').replace(/\.ll$/, '')];
    for (const n of names) assert.strictEqual(P[n] && P[n].source, h, n + ' is stale: run node tools/shaders/build.js');
  }
});

test('records are 4-byte aligned and pixel input semantics are packed two to a dword, as in the game', () => {
  const SB = require('../../tools/shaders/sbrecord');
  const fp = S.program('gradient.frag32'); const cbs = fp.iface.cbs.filter(c => typeof c === 'object').map(c => ({ ...c, members: c.members.map(m => ({ ...m, rows: 1 })) }));
  for (const inputs of [1, 2, 3]) {
    const recs = S.pixelProgram(fp, fp, { cbs, textures: fp.iface.textures, inputs }).records;
    assert.ok(recs.every(([, r]) => r.length % 4 === 0));
    const body = SB.parse(recs[1][1]).body;
    assert.deepStrictEqual(body.slice(-Math.ceil(inputs / 2)).map(x => x.toString(16)), { 1: ['f'], 2: ['10000f'], 3: ['10000f', '11'] }[inputs]);
  }
});

test('3D textures: reflection kind 0x00030103 and binding dimension 6, as the game binds _CutoutTex', () => {
  const { reflection, parameterEntry } = require('../lib/ps4shader');
  const r = reflection({ textures: ['_A', { name: '_B', dim: 3 }] });
  assert.strictEqual(r.readUInt32LE(28 + 8), 0x00030102);
  assert.strictEqual(r.readUInt32LE(28 + 24 + 8), 0x00030103);
  const p = parameterEntry([], [['_B', { texture: 1, dim: 3 }]]);
  assert.deepStrictEqual([...Array(4)].map((_, i) => p.readUInt32LE(p.length - 16 + i * 4)), [0, 1, 1, 6]);
});

test('vertex programs with a texture: the game\'s layout (Custom/NoteLW): texture at s4, table with sampler then constant buffers', () => {
  const u = S.userData('vertex', { textures: 1, cbs: 3 });
  assert.strictEqual(hex(u.slots), '00000012 00020017 03040000 000c011b 00100001 00140002 00180102 001c0202');
  assert.strictEqual(u.userSgprs, 14);
});
