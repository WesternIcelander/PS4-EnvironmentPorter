'use strict';
// PLAN.md step 14: materials whose look the PS4's shaders can't draw as they are, moved to a PS4 shader variant that
// can. Each mapping follows the two shaders' compiled code (PC 1.47.0, disassembled; docs/conversion.md, "Gradient
// emission"), not guesses.
//
// The PS4's Custom/SimpleLit has no _EMISSIONCOLORTYPE_GRADIENT variant (its build keeps only the 340 keyword sets the
// PS4's own environments use), so a material that colours its emission through a gradient texture draws black there.
// Custom/CustomParticles has gradient variants (the PS4's fire uses them) that compute the same thing:
//   SimpleLit:       u = emission.g * _EmissionBrightness * _EmissionGradientTex_ST.x
//                    v = frac(_EmissionGradientPosition + _EmissionGradientPanningSpeed * t)
//                    rgb = saturate(a * gradient(u, v).rgb) * _EmissionGradientIntensity * _EmissionTexColor.rgb * .a
//   CustomParticles: u = _MainTex.r * _Color.a
//                    v = frac(_GradientPosition + _GradientPanningSpeed * t)
//                    a = gradient.a * _AlphaMultiplier * _Color.a;  rgb = gradient(u, v).rgb * _Intensity * _Color.rgb * a * saturate(a)

const SIMPLE_LIT = '-8174873418960511343';
const CUSTOM_PARTICLES = 3606750565062988113n; // same file (sharedassets) as SimpleLit, in both games
// The keywords of the PS4's own plain gradient material (FireBloom, Pyro): a variant that exists.
const GRADIENT_KEYWORDS = ['COLOR_GRADIENT', 'DISTORTION_TARGET_MAIN', 'SQUARE_ALPHA', '_ALPHACHANNEL_RED', '_MASK2BLEND_MULTIPLY', '_MASKBLEND_MULTIPLY'];

const get = (list, name) => (list.find(p => p.first === name) || {}).second;
function set(list, name, value) { const p = list.find(q => q.first === name); if (p) p.second = value; else list.push({ first: name, second: value }); }

// Renames material properties that components set (MaterialPropertyBlockColorSetter and the float effect targets) on
// renderers whose material moved, from the SimpleLit name to the CustomParticles one.
const PROPERTY_RENAMES = { _EmissionTexColor: '_Color', _EmissionGradientPosition: '_GradientPosition' };

function isGradientSimpleLit(value) {
  return String(value.m_Shader.m_PathID) === SIMPLE_LIT && value.m_ValidKeywords.includes('_EMISSIONCOLORTYPE_GRADIENT');
}

// value: the converted material (keywords already merged by the Material rule); sdf: it took its emission from the SDF
// source (rules.js Material). Returns true if it was moved.
function gradientToParticles(value, { sdf = false } = {}) {
  if (!isGradientSimpleLit(value)) return false;
  const sp = value.m_SavedProperties; const f = sp.m_Floats, c = sp.m_Colors, t = sp.m_TexEnvs;
  const num = (n, d) => { const x = get(f, n); return x === undefined ? d : x; };
  const emission = get(t, '_EmissionTex'); const gradient = get(t, '_EmissionGradientTex');
  if (!emission || !gradient || !gradient.m_Texture.m_PathID) return false;
  const texColor = get(c, '_EmissionTexColor') || { r: 1, g: 1, b: 1, a: 1 };
  let scale = num('_EmissionBrightness', 1) * gradient.m_Scale.x; // u = emission * scale
  let mainScale = emission.m_Scale;
  // SDF emission (Coldplay's spheres and ribbons): with no SDF points set, u = (1 + noise * _SDFNoiseIntensity) *
  // brightness, the noise a 3D texture sampled at world position * _SDFNoiseScale (0.01 or 0): nearly constant over an
  // object. The nearest 2D stand-in: the emission noise, tiled 20 times coarser (smooth), times the noise intensity.
  if (sdf) { scale *= num('_SDFNoiseIntensity', 1); mainScale = { x: emission.m_Scale.x / 20, y: emission.m_Scale.y / 20 }; }
  value.m_Shader = { m_FileID: value.m_Shader.m_FileID, m_PathID: CUSTOM_PARTICLES };
  value.m_ValidKeywords = GRADIENT_KEYWORDS.slice(); value.m_InvalidKeywords = [];
  set(t, '_MainTex', { m_Texture: emission.m_Texture, m_Scale: mainScale, m_Offset: emission.m_Offset });
  set(t, '_ColorGradient', { m_Texture: gradient.m_Texture, m_Scale: { x: 1, y: 1 }, m_Offset: { x: 0, y: 0 } });
  set(c, '_Color', { r: texColor.r, g: texColor.g, b: texColor.b, a: Math.fround(scale) });
  set(f, '_Intensity', Math.fround(num('_EmissionGradientIntensity', 1) * texColor.a));
  set(f, '_AlphaMultiplier', Math.fround(scale > 0 ? 1 / scale : 1)); // alpha = the gradient's, as in SimpleLit's opaque draw
  set(f, '_GradientPosition', num('_EmissionGradientPosition', 0));
  set(f, '_GradientPanningSpeed', num('_EmissionGradientPanningSpeed', 0));
  set(f, '_GradientUseAlpha', 0);
  // CustomParticles reads its pass state from properties SimpleLit's materials don't have; missing, they are 0, which
  // fails every depth and stencil test (the shapes vanish). Opaque, as the SimpleLit material was; the rest as the
  // PS4's own CustomParticles materials have it.
  set(f, '_BlendSrcFactor', 1); set(f, '_BlendDstFactor', 0); set(f, '_BlendSrcFactorA', 1); set(f, '_BlendDstFactorA', 0); set(f, '_BlendOp', 0);
  set(f, '_CustomZWrite', num('_ZWrite', 1)); set(f, '_ZTest', 4); set(f, '_CullMode', num('_Cull', 2));
  set(f, '_StencilComp', 8); set(f, '_StencilPass', 0); set(f, '_StencilRefValue', 0); set(f, '_OffsetFactor', 0); set(f, '_OffsetUnits', 0);
  return true;
}

const { ownShaderFor } = require('./ownshaders');
module.exports = { gradientToParticles, isGradientSimpleLit, PROPERTY_RENAMES, CUSTOM_PARTICLES, SIMPLE_LIT };

// Components that set material properties through a MaterialPropertyBlockController (or on a renderer) whose renderers
// draw a material gradientToParticles moves: their property, renamed. pcFiles: [{ cab, sf }] of one environment; read:
// (sf, o) -> value. Returns Map 'cab:pathID' (the component) -> new property name.
function propertyRenames(pcFiles, read) {
  const moved = new Set();
  for (const { cab, sf } of pcFiles) for (const o of sf.objects) if (o.classID === 21) {
    const v = read(sf, o); if (ownShaderFor(v)) continue; // keeps its properties (lib/ownshaders.js)
    if (isGradientSimpleLit({ ...v, m_ValidKeywords: [...v.m_ValidKeywords, ...v.m_InvalidKeywords] })) moved.add(cab + ':' + o.pathID);
  }
  const renames = new Map(); if (!moved.size) return renames;
  for (const { cab, sf } of pcFiles) {
    const by = new Map(sf.objects.map(o => [o.pathID, o]));
    const local = p => p.m_FileID === 0 && by.get(p.m_PathID);
    const key = p => (p.m_FileID === 0 ? cab : sf.externals[p.m_FileID - 1].cab) + ':' + p.m_PathID;
    const drawsMoved = p => { const o = local(p); const v = o && read(sf, o); return !!(v && v.m_Materials && v.m_Materials.some(m => moved.has(key(m)))); };
    for (const o of sf.objects) if (o.classID === 114) {
      const v = read(sf, o); const prop = v._property !== undefined ? '_property' : v._propertyName !== undefined ? '_propertyName' : null;
      if (!prop || !PROPERTY_RENAMES[v[prop]]) continue;
      const ctrls = v._materialPropertyBlockControllers || (v._materialPropertyBlockController ? [v._materialPropertyBlockController] : []);
      const renderers = ctrls.flatMap(c => { const co = local(c); return co ? read(sf, co)._renderers || [] : []; });
      // Only gradient materials read _EmissionGradientPosition, and they all move; other properties are renamed only where
      // every renderer moved (a controller may also hold SimpleLit renderers that read them).
      const moves = v[prop] === '_EmissionGradientPosition' ? renderers.some(drawsMoved) : renderers.length > 0 && renderers.every(drawsMoved);
      if (moves) renames.set(cab + ':' + o.pathID, { field: prop, to: PROPERTY_RENAMES[v[prop]] });
    }
  }
  return renames;
}

// CustomParticles can read a texture's red channel as its alpha (_ALPHACHANNEL_RED for _MainTex, MASK_RED_IS_ALPHA and
// MASK2_RED_IS_ALPHA for the masks). The PS4's build lacks many of those keyword sets, and the variant it draws instead
// may read the alpha channel: of greyscale textures with opaque alpha (Coldplay's runway: PerlinNoise,
// VerticalMidGradient, GradientStripeShadow) that is 1 everywhere, and the fades go (a hard strip). Such slots get a
// copy of their texture with alpha = red, so either variant reads the same; the original shader never reads alpha there.
const RED_AS_ALPHA = [['_ALPHACHANNEL_RED', '_MainTex'], ['MASK_RED_IS_ALPHA', '_MaskTex'], ['MASK2_RED_IS_ALPHA', '_Mask2Tex']];

// (Texture2D value, PC data) -> RGBA32 data with alpha = red (value's format set to RGBA32), or null for other formats.
function alphaFromRed(tex, data) {
  if (tex.m_TextureFormat === 4) { const out = Buffer.from(data); for (let i = 0; i < out.length; i += 4) out[i + 3] = out[i]; return out; }
  if (tex.m_TextureFormat === 3) { // RGB24: all mips are tightly packed, so pixel by pixel over the whole buffer
    const n = data.length / 3; const out = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) { out[i * 4] = data[i * 3]; out[i * 4 + 1] = data[i * 3 + 1]; out[i * 4 + 2] = data[i * 3 + 2]; out[i * 4 + 3] = data[i * 3]; }
    tex.m_TextureFormat = 4; return out;
  }
  return null;
}

// value: a converted material, pc: its PC value, derive: the rule context's. Returns the slots that got a copy.
function redAsAlphaCopies(value, pc, derive) {
  if (String(value.m_Shader.m_PathID) !== String(CUSTOM_PARTICLES) || !derive) return [];
  const done = [];
  for (const [kw, slot] of RED_AS_ALPHA) {
    if (!value.m_ValidKeywords.includes(kw)) continue;
    const pcTex = get(pc.m_SavedProperties.m_TexEnvs, slot); const tex = get(value.m_SavedProperties.m_TexEnvs, slot);
    if (!pcTex || !tex) continue;
    const p = derive(pcTex.m_Texture, alphaFromRed, 'alpha from red');
    if (p) { tex.m_Texture = p; done.push(slot); }
  }
  return done;
}

module.exports.propertyRenames = propertyRenames;
module.exports.redAsAlphaCopies = redAsAlphaCopies;
module.exports.alphaFromRed = alphaFromRed;
