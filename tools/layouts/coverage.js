'use strict';
// Checks converter/data/ps4-layouts.json against a PC install: for each environment the PS4 lacks, the Unity classes
// and script classes its bundles use that have no PS4 layout (those components get dropped, PLAN.md step 3).
//
//   node tools/layouts/coverage.js [<PC Beat Saber folder>]
const fs = require('fs'); const path = require('path');
const U = require('../../converter/lib/unityfs');
const L = require('../../converter/data/ps4-layouts.json');

const PC = process.argv[2] || 'D:/Software/SteamLibrary/steamapps/common/Beat Saber';
const DIR = path.join(PC, 'Beat Saber_Data/StreamingAssets/aa/StandaloneWindows64');
const common = U.readCommonStrings(path.join(PC, 'UnityPlayer.dll'));
const ENVS = ['coldplay', 'grid', 'halloween2026', 'halloween', 'hiphopmixtape2', 'prism', 'prodigy', 'rockmixtape2'];

const files = {}; // CAB -> { sf, env }
for (const f of fs.readdirSync(DIR)) {
  const env = (f.match(/^([a-z0-9]+)environment_/) || [])[1];
  if (!f.endsWith('.bundle') || (env && !ENVS.includes(env))) continue;
  if (!env && !/^(maincore|sharedassets|coretrackdefinitions|textmeshprofonts)_/.test(f)) continue;
  for (const x of U.readBundle(path.join(DIR, f)).files)
    if (!/\.res[S]?$|\.resource$/.test(x.path)) files[x.path] = { sf: U.readSerialized(x.data, common), env };
}
const monoScripts = {};
for (const [cab, { sf }] of Object.entries(files)) for (const o of sf.objects) if (o.classID === 115) {
  const v = U.readObject(o, sf.le).value; monoScripts[cab + ':' + o.pathID] = (v.m_Namespace ? v.m_Namespace + '.' : '') + v.m_ClassName;
}
const report = {};
for (const [cab, { sf, env }] of Object.entries(files)) {
  if (!env) continue;
  const r = report[env] ||= { classes: new Set(), scripts: new Set() };
  for (const ty of sf.types) {
    if (ty.classID !== 114) { if (!L.classes[ty.classID]) r.classes.add(`${ty.classID} ${ty.tree[0].type}`); continue; }
    const sc = sf.scripts[ty.scriptIndex];
    const name = monoScripts[U.fileCab(sf, cab, sc.file) + ':' + sc.id] || `? ${U.fileCab(sf, cab, sc.file)}:${sc.id}`;
    if (!L.scripts[name]?.tree) r.scripts.add(name);
  }
}
for (const env of ENVS) {
  const r = report[env]; if (!r) { console.log(`${env}: no bundle`); continue; }
  const c = [...r.classes], s = [...r.scripts].sort();
  console.log(`${env}: ${c.length || s.length ? '' : 'all covered'}` + (c.length ? `\n  classes without a PS4 layout: ${c.join(', ')}` : '') + (s.length ? `\n  scripts without a PS4 layout: ${s.join(', ')}` : ''));
}
