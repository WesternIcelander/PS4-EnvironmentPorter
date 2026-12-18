// Debugging aid: writes a copy of a converted scene bundle with chosen GameObjects switched off (m_IsActive = 0), to
// find which part of a scene crashes the game (bisection on the console). Inactive objects still load, but don't wake
// up or render.
// Usage: node tools/variant.js <scenes bundle> <out bundle> <what>[,<what>…]
//   what: a script class name (e.g. SpriteArrayLightWithId), a Unity class id (e.g. 212 = SpriteRenderer), or
//   "name:<GameObject name>". GameObjects carrying a matching component (or with that name) are switched off.
//   "del:<class id>" (e.g. del:28 = every Texture2D) or "del:#<path id>" removes objects instead: references to
//   them become null. Meant for assets (textures, sprites, meshes, materials), not for components.
'use strict';
const fs = require('fs');
const U = require('../converter/lib/unityfs');
const { writeObject, writeSerialized, writeBundle } = require('../converter/lib/writer');
const L = require('../converter/data/ps4-layouts.json');
const COMMON = L.commonStrings.join('\0') + '\0';

const [src, dst, whatArg] = process.argv.slice(2);
if (!whatArg) { console.error('usage: node tools/variant.js <scenes bundle> <out bundle> <what>[,<what>…]'); process.exit(1); }
const what = new Set(whatArg.split(','));

const scriptName = new Map(); // PS4 MonoScript path id -> class name
for (const [name, e] of Object.entries(L.scripts)) if (e.monoScript) scriptName.set(String(e.monoScript.pathID), name);

const b = U.readBundle(src);
let off = 0; const hits = {}; const removed = {};
const files = b.files.map(f => {
  let sf; try { sf = U.readSerialized(f.data, COMMON); } catch { return f; }
  const byId = new Map(sf.objects.map(o => [String(o.pathID), o]));
  const matches = o => {
    if (what.has(String(o.classID))) return String(o.classID);
    if (o.classID !== 114) return null;
    const n = scriptName.get(String(U.readObject(o, sf.le, sf.refTypes).value.m_Script.m_PathID));
    return n && what.has(n) ? n : null;
  };
  let changed = false;
  const before = sf.objects.length;
  sf.objects = sf.objects.filter(o => { const k = what.has('del:' + o.classID) ? 'del:' + o.classID : what.has('del:#' + o.pathID) ? 'del:#' + o.pathID : null; if (k) removed[k] = (removed[k] || 0) + 1; return !k; });
  if (sf.objects.length !== before) changed = true;
  for (const o of sf.objects.filter(o => o.classID === 1)) {
    const v = U.readObject(o, sf.le, sf.refTypes).value;
    let hit = what.has('name:' + v.m_Name) ? 'name:' + v.m_Name : null;
    for (const c of v.m_Component) { if (hit) break; const t = byId.get(String(c.component.m_PathID)); if (t && c.component.m_FileID === 0) hit = matches(t); }
    if (!hit || !v.m_IsActive) continue;
    v.m_IsActive = 0; o.data = writeObject(v, o.type.tree, sf.le, sf.refTypes); changed = true; off++;
    hits[hit] = (hits[hit] || 0) + 1;
  }
  return changed ? { ...f, data: writeSerialized(sf, COMMON) } : f;
});
fs.writeFileSync(dst, writeBundle({ player: b.player, engine: b.engine, files }));
console.log(`${off} GameObjects switched off:`, JSON.stringify(hits));
if (Object.keys(removed).length) console.log('objects removed:', JSON.stringify(removed));
