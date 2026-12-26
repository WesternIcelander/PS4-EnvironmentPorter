#!/usr/bin/env node
'use strict';
// Finds assets that the PS4 game has under the same file and path id as the PC game, but with other content, among those
// the converted environments in out/ refer to. The converter can't see this by itself: it takes an asset with a matching
// id for the same one. Adapted from the PC port's tools/shared-assets.js (../../EnvironmentPorter).
//
//   node tools/analysis/shared-assets.js [--pc <PC game folder>] [--ps4 <PS4 bundle folder>] [--out <conversions>]
//
// Prints textures, meshes, sprites and script objects in full (***; for script objects, only fields both games have),
// materials, shaders, fonts and the like in one line each. Run converter/convert.js first.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '../..');
const U = require(path.join(ROOT, 'converter/lib/unityfs'));
const { PcGame } = require(path.join(ROOT, 'converter/lib/pcgame'));
const L = require(path.join(ROOT, 'converter/data/ps4-layouts.json'));

const arg = (name, def) => { const k = process.argv.indexOf(name); return k > 0 ? process.argv[k + 1] : def; };
const PC = arg('--pc', 'D:/Software/SteamLibrary/steamapps/common/Beat Saber');
const PS4 = arg('--ps4', path.join(ROOT, '../GameDump/CUSA12878-patch0/Media/StreamingAssets/aa/PS4'));
const OUT = arg('--out', path.join(ROOT, 'out'));
const PS4_COMMON = L.commonStrings.join('\0') + '\0';

// The PS4 dump read through PcGame: same bundle lookup, the layouts' common strings, no 0-byte placeholders.
function ps4Game(dir) {
  const g = Object.create(PcGame.prototype);
  g.folder = dir; g.dir = dir; g.common = PS4_COMMON;
  g.bundleFiles = fs.readdirSync(dir).filter(f => f.endsWith('.bundle') && fs.statSync(path.join(dir, f)).size > 0).sort();
  g._cabIndex = null; g._bundles = new Map(); g._files = new Map(); g._monoScripts = new Map();
  return g;
}

const hash = b => crypto.createHash('md5').update(b).digest('hex').slice(0, 8);
const show = v => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? x + 'n'
  : ArrayBuffer.isView(x) ? hash(Buffer.from(x.buffer, x.byteOffset, x.byteLength))
  : typeof x === 'number' ? +x.toPrecision(6) : x);

const index = new Map();
function objectsOf(g, cab) {
  const key = g.folder + '|' + cab;
  if (!index.has(key)) {
    let m = null;
    try { const f = g.file(cab); m = new Map(f.sf.objects.map(o => [o.pathID, o])); m.sf = f.sf; } catch { /* not in this game */ }
    index.set(key, m);
  }
  return index.get(key);
}
// { classID, value, data: hash of streamed pixel or mesh data or null }, or null if the game has no such object.
function get(g, cab, id) {
  const m = objectsOf(g, cab); const o = m && m.get(id); if (!o) return null;
  const value = U.readObject(o, m.sf.le, m.sf.refTypes).value;
  let data = null; const sd = value.m_StreamData || value.m_StreamingInfo;
  if (sd && sd.size) {
    const res = g.bundle(g.cabIndex.get(cab)).files.find(x => x.path === sd.path.split('/').pop());
    data = hash(res.data.subarray(Number(sd.offset), Number(sd.offset) + sd.size));
  }
  return { classID: o.classID, value, data };
}

// Every reference from the converted files into another file: 'cab|pathID' -> { cab, id, by: env -> Set of users }.
const refs = new Map();
for (const env of fs.readdirSync(OUT).filter(e => /Environment$/.test(e))) {
  for (const f of fs.readdirSync(path.join(OUT, env)).filter(f => f.endsWith('.bundle'))) {
    for (const x of U.readBundle(path.join(OUT, env, f)).files) {
      if (/\.res/.test(x.path)) continue;
      const sf = U.readSerialized(x.data, PS4_COMMON);
      for (const o of sf.objects) {
        if ([1, 4, 142, 150].includes(o.classID)) continue; // GameObject, Transform, AssetBundle, PreloadData
        const v = U.readObject(o, sf.le).value;
        const walk = (q, field) => {
          if (!q || typeof q !== 'object' || ArrayBuffer.isView(q)) return;
          if ('m_FileID' in q && 'm_PathID' in q) {
            if (q.m_FileID && q.m_PathID) {
              const cab = sf.externals[q.m_FileID - 1].path.split('/').pop(); const key = cab + '|' + q.m_PathID;
              if (!refs.has(key)) refs.set(key, { cab, id: BigInt(q.m_PathID), by: new Map() });
              const by = refs.get(key).by; if (!by.has(env)) by.set(env, new Set());
              by.get(env).add((v.m_Name || 'class ' + o.classID) + (field || ''));
            }
            return;
          }
          for (const [k, y] of Object.entries(q)) walk(y, k === 'second' && q.first ? '.' + q.first : field);
        };
        walk(v, '');
      }
    }
  }
}

const pc = new PcGame(PC); const ps4 = ps4Game(PS4);
const counts = {}; let differ = 0;
for (const r of refs.values()) {
  const a = get(ps4, r.cab, r.id), b = get(pc, r.cab, r.id);
  if (!a || !b) continue;
  counts[a.classID] = (counts[a.classID] || 0) + 1;
  if ([48, 115].includes(a.classID)) continue; // Shader, MonoScript: the PS4's own by design
  const diffs = [];
  for (const k of Object.keys(a.value)) {
    if (['m_StreamData', 'm_StreamingInfo', 'm_Script', 'image data', 'm_IsPreProcessed', 'm_PlatformBlob', 'm_CompleteImageSize'].includes(k) || !(k in b.value)) continue;
    const x = show(a.value[k]), y = show(b.value[k]);
    if (x !== y) diffs.push(k + ' ' + x.slice(0, 110) + ' -> ' + y.slice(0, 110));
  }
  if (!diffs.length) continue;
  differ++;
  const users = [...r.by.keys()].map(e => e.replace('Environment', '')).join(',');
  if ([21, 91, 120, 128, 198].includes(a.classID)) { // Material, AnimatorController, LineRenderer, Font, ParticleSystem
    console.log(`(${a.classID}) ${b.value.m_Name || ''}: ${diffs.map(d => d.split(' ')[0]).join(',')} | ${users}`);
    continue;
  }
  console.log('*** class', a.classID, b.value.m_Name, r.cab.slice(0, 14), String(r.id));
  console.log('     PS4 -> PC: ' + diffs.join('\n     '));
  for (const [e, s] of r.by) console.log('     used in', e, ':', [...s].slice(0, 14).join(', '));
}
console.log(`${refs.size} references into other files, ${differ} with other content; compared by class: ${show(counts)}`);
