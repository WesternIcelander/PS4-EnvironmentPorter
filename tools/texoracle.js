'use strict';
// Texture oracle (PLAN.md step 4): textures that exist on both platforms (same environment, class, name, size and
// format), PC data through converter/lib/textures.js against the PS4's data, by format. Tile padding is ignored (the
// PS4's holds leftover bytes). Dev only (needs ../GameDump). tools/oracle.js checks the same end to end.
//
//   node tools/texoracle.js [--all-bundles] [--show N]
const fs = require('fs'); const path = require('path');
const U = require('../converter/lib/unityfs');
const { PcGame, isResource } = require('../converter/lib/pcgame');
const T = require('../converter/lib/textures');
const L = require('../converter/data/ps4-layouts.json');

const args = process.argv.slice(2);
const show = args.includes('--show') ? +args[args.indexOf('--show') + 1] : 3;
const allBundles = args.includes('--all-bundles');
const PSDIR = path.resolve(__dirname, '../../GameDump/CUSA12878-patch0/Media/StreamingAssets/aa/PS4');
const psCommon = L.commonStrings.join('\0') + '\0';
const pc = new PcGame('D:/Software/SteamLibrary/steamapps/common/Beat Saber');
const group = f => f.replace(/_[0-9a-f]{32}\.bundle$/, '');

// Textures of a bundle: key -> { v, data, cls }.
function textures(b, common) {
  const res = {}; for (const x of b.files) res[x.path] = x.data;
  const out = {};
  for (const x of b.files) {
    if (isResource(x.path)) continue;
    const sf = U.readSerialized(x.data, common);
    for (const o of sf.objects) {
      if (![28, 89, 117].includes(o.classID)) continue;
      const v = U.readObject(o, sf.le).value; const sd = v.m_StreamData;
      const data = sd && sd.size ? res[sd.path.split('/').pop()].subarray(Number(sd.offset), Number(sd.offset) + sd.size) : v['image data'];
      out[`${o.classID} ${v.m_Name} ${v.m_Width}x${v.m_Height}`] = { v, data, cls: o.classID };
    }
  }
  return out;
}
const psGroups = new Map();
for (const f of fs.readdirSync(PSDIR)) if (fs.statSync(path.join(PSDIR, f)).size > 0) psGroups.set(group(f), f);

const results = {}; const add = (k, s) => (results[k] ||= []).push(s);
for (const pf of pc.bundleFiles) {
  if (!allBundles && !/environment_/.test(pf)) continue;
  const psf = psGroups.get(group(pf)); if (!psf) continue;
  let A, B;
  try { A = textures(pc.bundle(pf), pc.common); B = textures(U.readBundle(path.join(PSDIR, psf)), psCommon); } catch (e) { add('error reading', pf + ': ' + e.message); continue; }
  for (const [k, a] of Object.entries(A)) {
    const b = B[k]; if (!b) continue;
    const fa = a.v.m_TextureFormat, fb = b.v.m_TextureFormat;
    const pot = (a.v.m_Width & (a.v.m_Width - 1)) === 0 && (a.v.m_Height & (a.v.m_Height - 1)) === 0;
    const desc = `${a.cls === 89 ? 'Cubemap ' : a.cls === 117 ? 'Texture3D ' : ''}${T.NAMES[fa] || fa}${pot ? '' : ' NPOT'}`;
    if (fa !== fb) { add(`format changed ${T.NAMES[fa] || fa} -> ${T.NAMES[fb] || fb}`, `${pf.split('_')[0]} ${k}`); continue; }
    if (a.cls === 117) { add(desc + ': skipped', k); continue; }
    const faces = a.cls === 89 ? 6 : 1;
    let ours;
    const tiled = b.v.m_IsPreProcessed; // the PS4 build's choice; converter/lib/textures.js shouldTile() follows it
    try { ours = tiled ? T.toPS4({ format: fa, width: a.v.m_Width, height: a.v.m_Height, mips: a.v.m_MipCount, faces }, a.data) : a.data; }
    catch (e) { add(desc + ': error', `${k}: ${e.message}`); continue; }
    // Padding inside tiles is never sampled: the PS4's holds leftover bytes, ours zeros. Compare texture bytes only.
    const mask = tiled ? T.toPS4({ format: fa, width: a.v.m_Width, height: a.v.m_Height, mips: a.v.m_MipCount, faces }, Buffer.alloc(a.data.length, 0xff)) : Buffer.alloc(a.data.length, 0xff);
    if (tiled !== T.shouldTile(a.cls, b.v)) add('shouldTile() disagrees with the PS4', `${pf.split('_')[0]} ${k}`);
    let same = ours.length === b.data.length;
    if (same) for (let i = 0; i < ours.length; i++) if (mask[i] && ours[i] !== b.data[i]) { same = false; break; }
    let note = '';
    if (!same) {
      const untiled = a.data.equals(b.data);
      let i = 0; const n = Math.min(ours.length, b.data.length); while (i < n && (!mask[i] || ours[i] === b.data[i])) i++;
      note = `${pf.split("_")[0]} ${k} mips ${a.v.m_MipCount} | PC ${a.data.length} ours ${ours.length} PS4 ${b.data.length}${untiled ? ' | PS4 = PC (untiled)' : ''} | first diff at ${i}` +
        ` | PS4 m_IsPreProcessed ${b.v.m_IsPreProcessed} PC ${a.v.m_IsPreProcessed}`;
    }
    add(`${desc} ${tiled ? 'tiled' : 'in PC layout'}: ${same ? 'OK' : 'DIFFERS'}`, same ? k : note);
  }
}
for (const [k, v] of Object.entries(results).sort()) { console.log(`${String(v.length).padStart(5)}  ${k}`); for (const s of v.slice(0, show)) console.log('         ' + s); }
