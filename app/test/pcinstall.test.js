'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { check } = require('../lib/pcinstall');

// A fake install: a version string in globalgamemanagers, a catalog listing the given scenes.
function fakeInstall(version, scenes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ep-'));
  fs.mkdirSync(path.join(dir, 'Beat Saber_Data/StreamingAssets/aa/StandaloneWindows64'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Beat Saber_Data/globalgamemanagers'), `\0\0 6000.3.20f1 \0 ${version} \0`);
  fs.writeFileSync(path.join(dir, 'Beat Saber_Data/StreamingAssets/aa/catalog.json'), JSON.stringify(scenes.map(s => `Packages/x/Scenes/${s}.unity`)));
  return dir;
}

test('a newer, untested version is allowed with a warning', () => {
  const c = check(fakeInstall('1.48.0_40000', ['PrismEnvironment', 'GridEnvironment']));
  assert.strictEqual(c.ok, true); assert.strictEqual(c.status, 'untested');
  assert.deepStrictEqual(c.available, ['prismenvironment', 'gridenvironment']);
  assert.match(c.message, /hasn't been tested.*unstable or crash/);
  assert.match(c.advice, /newer than the ones.*1\.47\.0 \(all 8 environments\)/);
});
test('an older, untested version is allowed; updating is suggested', () => {
  const c = check(fakeInstall('1.45.2_30000', ['HipHopMixtape2Environment']));
  assert.strictEqual(c.status, 'untested'); assert.match(c.advice, /Updating the game to 1\.47\.0/);
});
test('a tested version with changed files is untested: verify the files', () => {
  const c = check(fakeInstall('1.47.0_38915', ['PrismEnvironment']));
  assert.strictEqual(c.status, 'untested'); assert.match(c.advice, /Verify integrity/);
});
test('a version with none of the environments cannot be used', () => {
  const c = check(fakeInstall('1.40.8_7379', ['DefaultEnvironment']));
  assert.strictEqual(c.ok, false); assert.strictEqual(c.status, 'invalid');
});
test('a folder that is not the game cannot be used', () => {
  assert.strictEqual(check(os.tmpdir()).ok, false);
});
