'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { withPlugin } = require('../lib/port');
const P = '/data/GoldHEN/plugins/environmentporter.prx';

test('plugins.ini: a missing file gets the game section', () => {
  assert.strictEqual(withPlugin(null), `[CUSA12878]\n${P}\n`);
});
test('plugins.ini: added to the existing game section, the rest kept', () => {
  const ini = '[default]\n/data/GoldHEN/plugins/a.prx\n\n[CUSA12878]\r\n/data/GoldHEN/plugins/fpfc.prx\r\n[CUSA00001]\n/x.prx\n';
  assert.strictEqual(withPlugin(ini), `[default]\n/data/GoldHEN/plugins/a.prx\n\n[CUSA12878]\n${P}\n/data/GoldHEN/plugins/fpfc.prx\n[CUSA00001]\n/x.prx\n`);
});
test('plugins.ini: a section is appended when the game has none', () => {
  assert.strictEqual(withPlugin('[CUSA00001]\n/x.prx\n'), `[CUSA00001]\n/x.prx\n\n[CUSA12878]\n${P}\n`);
});
test('plugins.ini: already there means no change', () => {
  assert.strictEqual(withPlugin(`[CUSA12878]\n${P}\n`), null);
  assert.strictEqual(withPlugin(`[default]\n${P}\n`), null);
});
