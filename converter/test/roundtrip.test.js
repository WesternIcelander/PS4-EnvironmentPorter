'use strict';
// Reading and writing back the PS4's own bundles gives the same bytes (PLAN.md step 2). Needs ../GameDump (not in
// git): skipped without it. A few bundles by default; FULL=1 for all of them (about 25 s).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const U = require('../lib/unityfs'); const W = require('../lib/writer');

const GAME = path.resolve(__dirname, '../../../GameDump/CUSA12878-patch0');
const DIR = path.join(GAME, 'Media/StreamingAssets/aa/PS4');
const have = fs.existsSync(path.join(GAME, 'eboot.bin'));
const PICK = process.env.FULL ? /./ : /^(timbalandenvironment|maincore_assets|0f6ffd593b5cc9f4c930676fe30cfcc3_monoscripts)_/;

test('PS4 bundles: objects, files and bundles write back identically', { skip: !have && 'no ../GameDump' }, () => {
  const common = U.readCommonStrings(path.join(GAME, 'eboot.bin'));
  let objects = 0, files = 0, bundles = 0;
  for (const f of fs.readdirSync(DIR)) {
    if (!PICK.test(f) || !f.endsWith('.bundle') || fs.statSync(path.join(DIR, f)).size === 0) continue;
    const bu = U.readBundle(path.join(DIR, f)); bundles++;
    for (const x of bu.files) {
      if (/\.res[S]?$|\.resource$/.test(x.path)) continue;
      const sf = U.readSerialized(x.data, common); files++;
      for (const o of sf.objects) {
        objects++;
        const { value, consumed, size } = U.readObject(o, sf.le, sf.refTypes);
        assert.strictEqual(consumed, size, `${f} ${x.path} ${o.pathID}: read ${consumed} of ${size}`);
        assert.ok(W.writeObject(value, o.type.tree, sf.le, sf.refTypes).equals(o.data), `${f} ${x.path} ${o.pathID}: object differs`);
      }
      assert.ok(W.writeSerialized(sf, common, { keepDataOrder: true }).equals(x.data), `${f} ${x.path}: file differs`);
    }
    const back = U.readBundle(W.writeBundle({ player: bu.player, engine: bu.engine, files: bu.files }));
    assert.deepStrictEqual(back.files.map(y => [y.path, y.flags]), bu.files.map(y => [y.path, y.flags]), f);
    back.files.forEach((y, k) => assert.ok(y.data.equals(bu.files[k].data), `${f} ${y.path}: bundle content differs`));
  }
  assert.ok(bundles >= 3 && files > 0 && objects > 0);
});
