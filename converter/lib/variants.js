'use strict';
// The keyword variants the PS4's builds of Custom/SimpleLit and Custom/CustomParticles have
// (data/ps4-shader-variants.json, from tools/layouts/variants.js; PLAN.md step 14).
//
// Those builds keep only the keyword sets the PS4's own environments use. A material whose keywords match none draws
// with whichever variant Unity finds nearest. Mostly that looks right, but not always: Coldplay's runway
// (CustomParticles, two masks) got one without its masks and drew as a hard white strip. pickMasked() gives such
// materials a variant that keeps their masks.
//
// Matching, as checked against the PS4's own materials: global keywords (set by the game, not the material) don't
// count, and a keyword group (members that share a prefix, never occur together and one of which every variant has; a
// group may have one member left, the others stripped) gets its first-declared member when the material has none.

const GLOBAL = new Set(['STEREO_INSTANCING_ON', 'UNITY_SINGLE_PASS_STEREO', 'STEREO_MULTIVIEW_ON', 'STEREO_CUBEMAP_RENDER_ON',
  'LIGHTMAP_ON', 'ENABLE_BLOOM_FOG', 'ACES_TONE_MAPPING', 'MAIN_EFFECT_ENABLED', 'OVERDRAW_VIEW', 'INSTANCING_ON',
  'HEIGHT_FOG_DEPTH_SOFTEN', 'NOISE_DITHERING']);

let data;
const shaders = new Map(); // 'cab:pathID' -> { known, sets, groups } or null
function shader(key) {
  if (shaders.has(key)) return shaders.get(key);
  data ||= require('../data/ps4-shader-variants.json');
  const d = data[key]; if (!d) { shaders.set(key, null); return null; }
  const names = d.keywords; const sets = d.sets.map(s => new Set(s.map(i => names[i])));
  const used = new Set(sets.flatMap(s => [...s])); const groups = []; const inGroup = new Set();
  const together = (a, b) => sets.some(s => s.has(a) && s.has(b));
  for (const k of used) {
    if (inGroup.has(k)) continue;
    const pre = k.replace(/_[^_]+$/, '');
    const ks = [k, ...[...used].filter(o => o !== k && o.startsWith(pre + '_') && !together(o, k))];
    const excl = ks.filter((a, i) => ks.every((b, j) => i === j || !together(a, b)));
    if (excl.includes(k) && sets.every(s => excl.filter(x => s.has(x)).length === 1)) {
      groups.push({ ks: excl, def: excl.slice().sort((a, b) => names.indexOf(a) - names.indexOf(b))[0] });
      excl.forEach(x => inGroup.add(x));
    }
  }
  const s = { known: new Set(names), sets, groups }; shaders.set(key, s); return s;
}

// The keywords that select the material's variant: its own, those the shader knows, not global, groups filled in.
function effective(sh, keywords) {
  const s = new Set(keywords.filter(k => sh.known.has(k) && !GLOBAL.has(k)));
  for (const g of sh.groups) if (!g.ks.some(k => s.has(k))) s.add(g.def);
  return s;
}

function hasVariant(key, keywords) {
  const sh = shader(key); if (!sh) return null;
  const mk = effective(sh, keywords);
  return sh.sets.some(s => s.size === mk.size && [...s].every(k => mk.has(k)));
}

// What a CustomParticles variant must keep of a masked material, and what it may differ in: the distortion and time
// mode (every PS4 variant with two masks freezes time), and the red-as-alpha flags the material has, once their
// textures read the same either way (remap.js redAsAlphaCopies). It must not add such a flag: the texture's alpha would
// be read as red then.
const MUST = [/^MASK$/, /^MASK2$/, /^COLOR_GRADIENT$/, /^SQUARE_ALPHA$/, /^VERTEX_COLOR$/, /^_WHITEBOOSTTYPE_/, /^_VERTEXCHANNELS_/, /^_BILLBOARD_/];
const RED_ALPHA = /^(MASK_RED_IS_ALPHA|MASK2_RED_IS_ALPHA|_ALPHACHANNEL_\w+)$/;
const FREE = /^(DISTORTION_\w+|_CUSTOM_TIME_\w+)$/;

// key: the shader ('cab:pathID'); keywords: the material's (it reads its masks' red, or has copies that make red and
// alpha the same). Returns null if the material has a variant, has no mask or no variant keeps the above; else the
// chosen variant's keywords.
function pickMasked(key, keywords) {
  const sh = shader(key); if (!sh) return null;
  const mk = effective(sh, keywords);
  if (!mk.has('MASK') && !mk.has('MASK2')) return null;
  if (sh.sets.some(s => s.size === mk.size && [...s].every(k => mk.has(k)))) return null;
  const member = (s, re) => [...s].filter(k => re.test(k)).sort().join(',');
  let best = null;
  for (const s of sh.sets) {
    if (!MUST.every(re => member(s, re) === member(mk, re))) continue;
    const gained = [...s].filter(k => !mk.has(k)), lost = [...mk].filter(k => !s.has(k));
    if (gained.some(k => RED_ALPHA.test(k) && k !== '_ALPHACHANNEL_ALPHA')) continue;
    const cost = lost.filter(k => !FREE.test(k) && !RED_ALPHA.test(k)).length + gained.filter(k => !FREE.test(k) && !RED_ALPHA.test(k)).length;
    const name = [...s].sort().join(' ');
    if (!best || cost < best.cost || (cost === best.cost && name < best.name)) best = { cost, name, s };
  }
  return best ? [...best.s].sort() : null;
}

module.exports = { shader, effective, hasVariant, pickMasked, GLOBAL };
