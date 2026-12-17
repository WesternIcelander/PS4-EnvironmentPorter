'use strict';
// Field-level differences between the PC layouts the missing environments use and the PS4 layouts
// (converter/data/ps4-layouts.json): fields only on PC, only on PS4, and fields whose type changed.
//
//   node tools/layouts/diff.js [<PC Beat Saber folder>] [--json out.json]
const fs = require('fs'); const path = require('path');
const U = require('../../converter/lib/unityfs');
const L = require('../../converter/data/ps4-layouts.json');

const args = process.argv.slice(2); const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const PC = args.find(a => !a.startsWith('--') && a !== jsonOut) || 'D:/Software/SteamLibrary/steamapps/common/Beat Saber';
const DIR = path.join(PC, 'Beat Saber_Data/StreamingAssets/aa/StandaloneWindows64');
const common = U.readCommonStrings(path.join(PC, 'UnityPlayer.dll'));
const ENVS = /^(coldplay|grid|halloween2026|halloween|hiphopmixtape2|prism|prodigy|rockmixtape2)environment_/;

const files = {};
for (const f of fs.readdirSync(DIR)) {
  const env = ENVS.test(f);
  if (!f.endsWith('.bundle') || (!env && !/^(maincore|sharedassets|coretrackdefinitions|textmeshprofonts)_/.test(f))) continue;
  for (const x of U.readBundle(path.join(DIR, f)).files)
    if (!/\.res[S]?$|\.resource$/.test(x.path)) files[x.path] = { sf: U.readSerialized(x.data, common), env };
}
const monoScripts = {};
for (const [cab, { sf }] of Object.entries(files)) for (const o of sf.objects) if (o.classID === 115) {
  const v = U.readObject(o, sf.le).value; monoScripts[cab + ':' + o.pathID] = (v.m_Namespace ? v.m_Namespace + '.' : '') + v.m_ClassName;
}
// Field paths of a tree: "a.b.c" -> type (array elements as "[]").
function paths(tree) {
  const out = new Map(); const stack = [];
  tree.forEach((n, i) => {
    stack.length = n.level; stack.push(n.type === 'Array' ? '[]' : n.name);
    if (i === 0) return;
    const p = stack.slice(1).filter(s => s !== 'size' || n.type !== 'int').join('.');
    if (!(n.name === 'size' && stack[stack.length - 2] === '[]')) out.set(p, n.type);
  });
  return out;
}
const asTree = t => t.map(([level, type, name]) => ({ level, type, name }));
const result = {}; const counts = {};
for (const [cab, { sf, env }] of Object.entries(files)) {
  if (!env) continue;
  for (const o of sf.objects) {
    const ty = o.type; let key, ps;
    if (ty.classID === 114) {
      const sc = sf.scripts[ty.scriptIndex]; const name = monoScripts[U.fileCab(sf, cab, sc.file) + ':' + sc.id];
      key = 'script ' + name; ps = L.scripts[name]?.tree;
    } else { key = `class ${ty.classID} ${ty.tree[0].type}`; ps = L.classes[ty.classID]?.tree; }
    counts[key] = (counts[key] || 0) + 1;
    if (result[key] || !ps) { if (!ps) result[key] ||= { missing: true }; continue; }
    const a = paths(ty.tree), b = paths(asTree(ps));
    const pcOnly = [...a].filter(([p]) => !b.has(p)).map(([p, t]) => `${p}: ${t}`);
    const psOnly = [...b].filter(([p]) => !a.has(p)).map(([p, t]) => `${p}: ${t}`);
    const changed = [...a].filter(([p, t]) => b.has(p) && b.get(p) !== t).map(([p, t]) => `${p}: ${t} -> ${b.get(p)}`);
    const rootVersion = ty.tree[0].version !== ps[0][5] ? `${ty.tree[0].version} -> ${ps[0][5]}` : undefined;
    result[key] = pcOnly.length || psOnly.length || changed.length || rootVersion ? { pcOnly, psOnly, changed, rootVersion } : 'same';
  }
}
for (const [k, v] of Object.entries(result).sort()) {
  if (v === 'same') continue;
  console.log(`${k} (${counts[k]} objects)${v.missing ? ': no PS4 layout (dropped)' : ''}`);
  if (v.missing) continue;
  if (v.rootVersion) console.log(`  version ${v.rootVersion}`);
  for (const s of v.pcOnly) console.log('  - PC only   ' + s);
  for (const s of v.psOnly) console.log('  + PS4 only  ' + s);
  for (const s of v.changed) console.log('  ~ changed   ' + s);
}
console.log(`same layout: ${Object.values(result).filter(v => v === 'same').length} classes/scripts`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ result, counts }, null, 1));
