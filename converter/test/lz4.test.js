'use strict';
const test = require('node:test'); const assert = require('node:assert');
const crypto = require('crypto');
const { lz4 } = require('../lib/unityfs'); const { lz4Compress, writeBundle } = require('../lib/writer'); const { readBundle } = require('../lib/unityfs');

test('lz4 round trip', () => {
  const rnd = crypto.randomBytes(70000);
  const cases = [Buffer.alloc(0), Buffer.from('a'), Buffer.alloc(12, 7), Buffer.alloc(13, 7), Buffer.alloc(200000, 0), rnd,
    Buffer.concat([rnd.subarray(0, 1000), rnd.subarray(0, 1000), Buffer.alloc(5000, 1), rnd.subarray(500, 3000)]),
    Buffer.from('abcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabc'.repeat(300))];
  for (const c of cases) assert.ok(lz4(lz4Compress(c), c.length).equals(c), 'length ' + c.length);
  assert.ok(lz4Compress(Buffer.alloc(200000)).length < 2000, 'compresses');
});

test('bundle round trip', () => {
  const files = [{ path: 'CAB-00000000000000000000000000000001', flags: 4, data: crypto.randomBytes(300000) },
    { path: 'CAB-00000000000000000000000000000001.resS', flags: 0, data: Buffer.alloc(200000, 3) }, { path: 'empty', flags: 0, data: Buffer.alloc(0) }];
  const back = readBundle(writeBundle({ engine: '2022.3.33f1', files }));
  assert.strictEqual(back.engine, '2022.3.33f1'); assert.strictEqual(back.player, '5.x.x');
  assert.deepStrictEqual(back.files.map(f => [f.path, f.flags]), files.map(f => [f.path, f.flags]));
  back.files.forEach((f, k) => assert.ok(f.data.equals(files[k].data), f.path));
});
