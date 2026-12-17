'use strict';
// Converts the PC copy of environments the PS4 also has and compares the result with the PS4's own files
// (same CAB names and path ids): the PS4's file is the expected answer. Dev only (needs ../GameDump).
//
//   node tools/oracle.js [--pc <PC folder>] [--examples] [env prefix ...]   (default: every shared environment)
const fs = require('fs'); const path = require('path');
const U = require('../converter/lib/unityfs');
const { PcGame, isResource } = require('../converter/lib/pcgame');
const { Converter } = require('../converter/lib/convert');
const { writeSerialized } = require('../converter/lib/writer');
const RULES = require('../converter/lib/rules');
const L = require('../converter/data/ps4-layouts.json');

const args = process.argv.slice(2); const opt = k => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const PC = opt('--pc') || 'D:/Software/SteamLibrary/steamapps/common/Beat Saber';
const examples = args.includes('--examples'); if (examples) args.splice(args.indexOf('--examples'), 1);
const GAME = path.resolve(__dirname, '../../GameDump/CUSA12878-patch0');
const PSDIR = path.join(GAME, 'Media/StreamingAssets/aa/PS4');
const psCommon = L.commonStrings.join('\0') + '\0';

const pc = new PcGame(PC);
const psFiles = new Map(); // CAB -> { sf, env }
const psRes = new Map(); // resource file name -> data
const T = require('../converter/lib/textures');
// Bytes of a tiled texture that hold texels (1) rather than tile padding (0): the PS4's padding holds leftovers.
function textureMask(v) {
  let n = 0, w = v.m_Width, h = v.m_Height;
  for (let m = 0; m < v.m_MipCount; m++) { n += T.linearSize(v.m_TextureFormat, w, h); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
  return T.toPS4({ format: v.m_TextureFormat, width: v.m_Width, height: v.m_Height, mips: v.m_MipCount }, Buffer.alloc(n, 0xff));
}
for (const f of fs.readdirSync(PSDIR)) {
  const env = (f.match(/^([a-z0-9]+environment)_/) || [])[1];
  if (!env || fs.statSync(path.join(PSDIR, f)).size === 0) continue;
  for (const x of U.readBundle(path.join(PSDIR, f)).files) if (!isResource(x.path)) psFiles.set(x.path, { sf: U.readSerialized(x.data, psCommon), env }); else psRes.set(x.path, x.data);
}
const envs = args.length ? args : [...new Set([...psFiles.values()].map(v => v.env))].sort();

const diffs = {}; const ex = {}; const tot = { texData: {}, objects: 0, same: 0, pcOnly: {}, psOnly: {}, files: 0, externalsDiffer: 0 };
const count = (m, k, n = 1) => { m[k] = (m[k] || 0) + n; };
const show = v => typeof v === 'bigint' ? v + 'n' : Buffer.isBuffer(v) ? `<${v.length} bytes>` : JSON.stringify(v, (k, x) => typeof x === 'bigint' ? x + 'n' : Buffer.isBuffer(x) ? `<${x.length} bytes>` : x)?.slice(0, 120);
function diff(a, b, key, where, ra, rb) {
  if (a && b && typeof a === 'object' && 'm_FileID' in a && 'm_PathID' in a && Object.keys(a).length === 2) { const x = ra(a), y = rb(b); if (x !== y) note(key, x, y, where); return; }
  if (Buffer.isBuffer(a) || Buffer.isBuffer(b)) { if (!(Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.equals(b))) note(key + ' <bytes>', a, b, where); return; }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) { note(key + ' <length>', a?.length, b?.length, where); return; }
    a.forEach((x, k) => diff(x, b[k], key + '[]', where, ra, rb)); return;
  }
  if (a && typeof a === 'object' && b && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], key + '.' + k, where, ra, rb); return; }
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return;
  note(key, a, b, where);
}
let bad = false;
function note(key, a, b, where) { bad = true; count(diffs, key); if (!ex[key]) ex[key] = `${where}: ours ${show(a)}, PS4 ${show(b)}`; }

const scriptNames = new Map(Object.entries(L.scripts).filter(([, s]) => s.scriptID).map(([n, s]) => [s.scriptID, n]));
const classOf = o => o.classID === 114 ? scriptNames.get(o.type.scriptID) || '?script' : o.type.tree[0].type;
const { objectKeys } = require('./oracle-keys');
for (const env of envs) {
  const cabs = pc.bundlesOf(env).flatMap(b => pc.bundle(b).files.map(x => x.path)).filter(p => !isResource(p) && psFiles.has(p));
  if (!cabs.length) { console.log(env + ': no shared files'); continue; }
  const conv = new Converter({ layouts: L, pc, rules: RULES });
  const out = conv.convert(cabs);
  // Keys of every file of the environment on both sides, so references between its files compare by identity.
  const side = { ours: new Map(), ps: new Map() };
  for (const { cab, sf } of out) {
    const ours = U.readSerialized(writeSerialized(sf, psCommon), psCommon); const ps = psFiles.get(cab).sf;
    side.ours.set(cab, { sf: ours, ...objectKeys(ours, classOf) }); side.ps.set(cab, { sf: ps, ...objectKeys(ps, classOf) });
  }
  for (const { cab } of out) {
    tot.files++;
    const { sf: ours } = side.ours.get(cab), { sf: ps } = side.ps.get(cab);
    if (JSON.stringify(ours.externals.map(e => e.path)) !== JSON.stringify(ps.externals.map(e => e.path))) { tot.externalsDiffer++; if (!ex.externals) ex.externals = `${env} ${cab}: ours ${ours.externals.map(e => e.path).join(' ')} | PS4 ${ps.externals.map(e => e.path).join(' ')}`; }
    const A = side.ours.get(cab), B = side.ps.get(cab);
    const refOf = (all, x) => p => {
      if (p.m_FileID === 0 && p.m_PathID === 0n) return 'null';
      const c = p.m_FileID === 0 ? cab : x.sf.externals[p.m_FileID - 1].cab; const f = all.get(c);
      return f ? c + ':' + (f.keys.get(p.m_PathID) || 'missing ' + p.m_PathID) : c + ':' + p.m_PathID;
    };
    const byKeyB = new Map([...B.keys].map(([id, k]) => [k, id]));
    const seenB = new Set();
    for (const [id, k] of A.keys) {
      const x = A.objs.get(id); const bid = byKeyB.get(k);
      if (bid === undefined) { count(tot.pcOnly, x.cls); if (!ex['only ours ' + x.cls]) ex['only ours ' + x.cls] = env + ' ' + k; continue; }
      seenB.add(bid); tot.objects++;
      bad = false; diff(x.v, B.objs.get(bid).v, x.cls, `${env} ${k}`, refOf(side.ours, A), refOf(side.ps, B)); if (!bad) tot.same++;
      // Texture data end to end: through the rebuilt resource files, against the PS4's (padding inside tiles ignored).
      const y = B.objs.get(bid).v;
      if ((x.cls === 'Texture2D' || x.cls === 'Cubemap') && x.v.m_TextureFormat === y.m_TextureFormat && x.v.m_Width === y.m_Width && x.v.m_Height === y.m_Height) {
        const get = (v, res) => v.m_StreamData.size ? res(v.m_StreamData.path.split('/').pop()).subarray(Number(v.m_StreamData.offset), Number(v.m_StreamData.offset) + v.m_StreamData.size) : v['image data'];
        const da = get(x.v, n => out.resources.find(r => r.name === n).data), db = get(y, n => psRes.get(n));
        let same = da.length === db.length;
        if (same && x.v.m_IsPreProcessed) {
          const mask = textureMask(x.v);
          for (let i = 0; i < da.length; i++) if (mask[i] && da[i] !== db[i]) { same = false; break; }
        } else if (same) same = da.equals(db);
        count(tot.texData, `${x.cls} ${x.v.m_IsPreProcessed ? 'tiled' : 'in PC layout'} ${same ? 'same' : 'DIFFERENT'}`);
        if (!same) (ex['texture data differs'] ||= []).push(`${env} ${k}`);
      }
    }
    for (const [id, k] of B.keys) if (!seenB.has(id)) { const c = B.objs.get(id).cls; count(tot.psOnly, c); if (!ex['only PS4 ' + c]) ex['only PS4 ' + c] = env + ' ' + k; }
  }
  process.stdout.write('.');
}
console.log(`\n${envs.length} environments, ${tot.files} files, externals differ in ${tot.externalsDiffer}; objects compared ${tot.objects}, identical ${tot.same}`);
console.log('texture data:', JSON.stringify(tot.texData)); console.log('only in ours (by class):', JSON.stringify(tot.pcOnly)); console.log('only on PS4 (by class):', JSON.stringify(tot.psOnly));
for (const [k, n] of Object.entries(diffs).sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(7)}  ${k}${examples ? '\n           ' + ex[k] : ''}`);
for (const [k, v] of Object.entries(ex)) if (/^only |^externals/.test(k)) console.log(k + ': ' + v);
if (ex['texture data differs']) console.log('texture data differs: ' + ex['texture data differs'].join(', '));
