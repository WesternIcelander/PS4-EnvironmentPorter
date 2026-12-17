'use strict';
// The shipped layouts file holds structure only (PLAN.md decision 2): type trees, names and ids, no game content.
// Every value must have one of the shapes below; anything else (an asset, a blob, a long string) fails.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');

const FILE = path.join(__dirname, '../data/ps4-layouts.json');
const L = JSON.parse(fs.readFileSync(FILE, 'utf8'));

const NAME = /^[A-Za-z0-9_$&()*.<>[\]` ]{1,128}$/;    // type, field and class names
const CAB = /^CAB-[0-9a-f]{32}(\.sharedAssets)?$/;
const HASH = /^[0-9a-f]{32}$/;
const ID = /^-?[0-9]{1,20}$/;                          // path ids (64-bit, as strings)
const keysAre = (o, allowed, what) => { for (const k of Object.keys(o)) assert.ok(allowed.includes(k), `${what}: unexpected key ${k}`); };
const isInt = v => Number.isInteger(v);

function checkTree(tree, what) {
  assert.ok(Array.isArray(tree) && tree.length > 0, `${what}: tree`);
  tree.forEach((n, i) => {
    assert.ok(Array.isArray(n) && n.length === 7, `${what} node ${i}: shape`);
    const [level, type, name, size, flags, version, meta] = n;
    assert.ok([level, size, flags, version, meta].every(isInt), `${what} node ${i}: numbers`);
    assert.match(type, NAME, `${what} node ${i}: type`); assert.match(name, NAME, `${what} node ${i}: name`);
    assert.ok(i === 0 ? level === 0 : level > 0, `${what} node ${i}: level`);
  });
}

test('top level', () => {
  keysAre(L, ['format', 'about', 'game', 'unity', 'platform', 'serializedVersion', 'commonStrings', 'classes', 'scripts', 'bundles', 'objects', 'builtin'], 'file');
  assert.strictEqual(L.format, 1);
  assert.deepStrictEqual(L.game, { title: 'CUSA12878', version: '2.04' });
  assert.strictEqual(L.unity, '2022.3.33f1'); assert.strictEqual(L.platform, 31); assert.strictEqual(L.serializedVersion, 22);
  assert.ok(typeof L.about === 'string' && L.about.length < 300);
});

test('common strings are names', () => {
  assert.ok(L.commonStrings.length > 100);
  for (const s of L.commonStrings) assert.match(s, NAME);
});

test('classes: type trees only', () => {
  for (const [id, c] of Object.entries(L.classes)) {
    assert.match(id, /^[0-9]+$/); keysAre(c, ['name', 'source', 'hash', 'tree'], 'class ' + id);
    assert.match(c.name, NAME); assert.match(c.source, /^(ps4|unity-2022\.3\.33f1)$/);
    assert.ok(c.hash === null || HASH.test(c.hash), 'class ' + id + ': hash');
    checkTree(c.tree, 'class ' + id); assert.strictEqual(c.tree[0][1], c.name);
  }
  for (const id of [1, 4, 21, 23, 28, 43]) assert.ok(L.classes[id], 'class ' + id); // MonoBehaviours are under scripts
  for (const id of [72, 117, 136]) assert.ok(L.classes[id], 'class ' + id + ' (from the Unity dump)');
});

test('scripts: names, ids and type trees only', () => {
  for (const [name, s] of Object.entries(L.scripts)) {
    assert.match(name, NAME); keysAre(s, ['assembly', 'monoScript', 'scriptID', 'hash', 'tree'], name);
    assert.match(s.assembly, NAME);
    keysAre(s.monoScript, ['cab', 'pathID'], name + ' monoScript');
    assert.match(s.monoScript.cab, CAB); assert.match(s.monoScript.pathID, ID);
    if (s.tree) { assert.match(s.scriptID, HASH); assert.match(s.hash, HASH); checkTree(s.tree, name); assert.strictEqual(s.tree[0][1], 'MonoBehaviour'); }
    else assert.ok(s.scriptID === undefined && s.hash === undefined, name);
  }
});

test('bundles: CAB names to bundle file names', () => {
  for (const [cab, f] of Object.entries(L.bundles)) { assert.match(cab, CAB); assert.match(f, /^[a-z0-9_]+_[0-9a-f]{32}\.bundle$/); }
});

test('objects: class ids and path ids only', () => {
  for (const [cab, byClass] of Object.entries(L.objects)) {
    assert.match(cab, CAB); assert.ok(L.bundles[cab], cab + ' has a bundle');
    for (const [cls, ids] of Object.entries(byClass)) { assert.match(cls, /^[0-9]+$/); for (const id of ids) assert.match(id, ID); }
  }
});

test('builtin: class ids and path ids of Unity\'s built-in resources', () => {
  assert.deepStrictEqual(Object.keys(L.builtin).sort(), ['Library/unity default resources', 'Resources/unity_builtin_extra']);
  for (const byClass of Object.values(L.builtin)) for (const [cls, ids] of Object.entries(byClass)) { assert.match(cls, /^[0-9]+$/); for (const id of ids) assert.match(id, ID); }
});

test('the environments\' needs are covered', () => {
  // Script classes the PS4 has, used by the missing environments (docs/recon/environments.md).
  for (const n of ['EnvironmentInfoSO', 'LightGroupSO', 'TubeBloomPrePassLight', 'MaterialPropertyBlockController', 'HMUI.ImageView', 'SetParticleSystemSeed'])
    assert.ok(L.scripts[n] && L.scripts[n].tree, n);
});
