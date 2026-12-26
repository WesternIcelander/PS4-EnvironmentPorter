'use strict';
// Writes converter/data/ps4-shader-variants.json: which keyword sets the PS4 game's Custom/SimpleLit and
// Custom/CustomParticles were built with (PLAN.md step 14). Dev only: reads the PS4 game dump, never run by users.
//
//   node tools/layouts/variants.js [--ps4 <CUSA12878-patch0 dir>]
//
// The PS4's build of these shaders keeps only the variants its own environments use; a material whose keywords have no
// variant draws with another one (lib/variants.js picks one for some). Names only: per shader
// (sharedassets CAB:path id), its keyword names in declared order and, for the forward pass's fragment programs, the
// distinct keyword sets (indices into those names) without the global keywords.
const fs = require('fs'); const path = require('path');
const U = require('../../converter/lib/unityfs');
const L = require('../../converter/data/ps4-layouts.json');
const { GLOBAL } = require('../../converter/lib/variants');

const REPO = path.resolve(__dirname, '../..');
const args = process.argv.slice(2); const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const PS4 = opt('--ps4') || path.resolve(REPO, '../GameDump/CUSA12878-patch0');
const OUT = path.join(REPO, 'converter/data/ps4-shader-variants.json');
const CAB = 'CAB-cb38b3e2985c65d4cf8a63437da74a89';
const SHADERS = { '-8174873418960511343': 'Custom/SimpleLit', '3606750565062988113': 'Custom/CustomParticles' };

const file = L.bundles[CAB]; if (!file) throw new Error(CAB + ' not in the layouts file');
const x = U.readBundle(path.join(PS4, 'Media/StreamingAssets/aa/PS4', file)).files.find(f => f.path === CAB);
const sf = U.readSerialized(x.data, L.commonStrings.join('\0') + '\0');
const out = {};
for (const [id, name] of Object.entries(SHADERS)) {
  const o = sf.objects.find(q => q.pathID === BigInt(id)); const p = U.readObject(o, sf.le).value.m_ParsedForm;
  if (p.m_Name !== name) throw new Error(`${id} is ${p.m_Name}, not ${name}`);
  const names = p.m_KeywordNames; const sets = new Map();
  for (const s of p.m_SubShaders[0].m_Passes[0].progFragment.m_PlayerSubPrograms.flat()) {
    const ks = [...new Set(s.m_KeywordIndices)].filter(i => !GLOBAL.has(names[i])).sort((a, b) => a - b);
    sets.set(ks.join(','), ks);
  }
  out[CAB + ':' + id] = { name, keywords: names, sets: [...sets.values()].sort((a, b) => a.join(',').localeCompare(b.join(','))) };
  console.log(`${name}: ${names.length} keywords, ${sets.size} keyword sets`);
}
fs.writeFileSync(OUT, '{\n' + Object.entries(out).map(([k, v]) => `  ${JSON.stringify(k)}: {\n    "name": ${JSON.stringify(v.name)},\n` +
  `    "keywords": ${JSON.stringify(v.keywords)},\n    "sets": [\n${v.sets.map(s => '      ' + JSON.stringify(s)).join(',\n')}\n    ]\n  }`).join(',\n') + '\n}\n');
console.log('-> ' + path.relative(REPO, OUT));
