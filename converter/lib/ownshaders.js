'use strict';
// PLAN.md step 16: materials drawn with a shader of our own (lib/ps4shader.js, shaders/) instead of the PS4's, where the
// PS4's has no variant that draws them right. Each replacement computes what one PC 1.47.0 variant computes (written
// from its compiled code; docs/ps4-shaders.md) and reads the material's own properties, so a material keeps all of
// them. A material matches when it uses the PC shader, has every required keyword and no keyword outside required +
// allowed (allowed: keywords the replacement's output doesn't depend on, or globals). Anything else keeps the step 14
// rules (lib/remap.js).

const SIMPLE_LIT = '-8174873418960511343';
// Keywords every Coldplay SimpleLit material has that change nothing the replacements compute (global features the
// PS4 build handles elsewhere, or reflections and white boost the variants we replace don't use).
const SIMPLE_LIT_ALLOWED = ['FOG', 'MULTIPLY_REFLECTIONS', 'REFLECTION_PROBE_BOX_PROJECTION', '_ACES_APPROACH_BEFORE_EMISSIVE',
  '_RIM_WHITEBOOSTTYPE_MAINEFFECT', '_VERTEX_WHITEBOOSTTYPE_MAINEFFECT'];
// SimpleLit's render state, from the material (as PC's pass reads it).
const SIMPLE_LIT_STATE = { srcBlend: '_BlendSrcFactor', dstBlend: '_BlendDstFactor', srcBlendAlpha: '_BlendSrcFactorA', dstBlendAlpha: '_BlendDstFactorA',
  zTest: '_ZTest', zWrite: '_ZWrite', cull: '_Cull', stencilRef: '_StencilRefValue', stencilPass: '_StencilPass', stencilComp: '_StencilComp' };
// Defaults where a material lacks the property (PC SimpleLit's defaults; the render state's are an opaque draw).
const DEFAULTS = { _Color: [1, 1, 1, 1], _EmissionTexColor: [1, 1, 1, 1], _InputUvMultiplier: [1, 1, 0, 0], _DistortionAxes: [1, 1, 0, 0],
  _AmbientMultiplier: [1], _EmissionTexBloomIntensity: [1], _EmissionBrightness: [1], _EmissionGradientIntensity: [1], _DistortionStrength: [1], _SDFPointIntensity: [1], _SDFNegativeIntensity: [1], _SDFNoiseIntensity: [1], _SDFNoiseScale: [1], _DisplacementAxisMultiplier: [1, 1, 1, 1], _VertexDisplacementMaskMultiplier: [1], _VertexDisplacement3DTexScale: [1],
  _ZTest: [4], _ZWrite: [1], _Cull: [2], _BlendSrcFactor: [1], _BlendSrcFactorA: [1], _StencilComp: [8] };
const P = (type, ...names) => names.map(name => ({ name, type, default: type === 'Texture' ? 'white' : DEFAULTS[name] }));
const P3D = (...names) => P('Texture', ...names).map(p => ({ ...p, dim: 3 }));

const SHADERS = {
  'EnvironmentPorter/SimpleLit Gradient': {
    pcShader: SIMPLE_LIT,
    required: ['_EMISSIONCOLORTYPE_GRADIENT', '_EMISSIONTEXTURE_SIMPLE', 'DISTORTION_SIMPLE', '_DISTORTION_TARGET_EMISSIONTEX', 'HEIGHT_FOG', '_CUSTOM_TIME_FREEZE'],
    allowed: [...SIMPLE_LIT_ALLOWED, '_VERTEXDISPLACEMENT_MASK_SOURCE_EMISSION_TEXTURE'],
    vertex: 'simplelit', fragment: 'gradient', state: SIMPLE_LIT_STATE,
    properties: [
      ...P('Color', '_Color', '_EmissionTexColor', '_NominalDiffuseLevel'),
      ...P('Vector', '_DistortionAxes', '_DistortionPanning', '_EmissionTexSpeed', '_InputUvMultiplier'),
      ...P('Float', '_TimeOffset', '_AmbientMultiplier', '_AmbientMinimalValue', '_EmissionBrightness', '_EmissionTexBloomIntensity',
        '_EmissionGradientPanningSpeed', '_EmissionGradientAffectsAlpha', '_EmissionGradientIntensity', '_EmissionGradientPosition',
        '_DistortionStrength', '_FogHeightScale', '_FogHeightOffset'),
      ...P('Texture', '_EmissionGradientTex', '_EmissionTex', '_DistortionTex'),
      ...P('Float', ...Object.values(SIMPLE_LIT_STATE)),
    ],
  },
  // Coldplay's spheres, with their vertex displacement from the 3D texture (effects drive _DisplacementStrength).
  'EnvironmentPorter/SimpleLit SDF Gradient': {
    pcShader: SIMPLE_LIT,
    required: ['_EMISSION_TEXTURE_SOURCE_SDF', '_EMISSION_ALPHA_SOURCE_COPY_EMISSION', '_EMISSIONCOLORTYPE_GRADIENT', '_EMISSIONTEXTURE_SIMPLE', 'HEIGHT_FOG', '_CUSTOM_TIME_FREEZE'],
    allowed: [...SIMPLE_LIT_ALLOWED, 'VERTEXDISPLACEMENT_MASK', '_VERTEXDISPLACEMENT_MASK_SOURCE_3D_TEXTURE', '_VERTEXMODE_DISPLACEMENT'],
    vertex: 'simplelitdisp', fragment: 'sdfgradient', state: SIMPLE_LIT_STATE,
    properties: [
      ...P('Color', '_Color', '_EmissionTexColor', '_NominalDiffuseLevel', '_SDFNoiseOffset', '_SDFNoisePanning'),
      ...P('Vector', '_VertexDisplacement3DTexOffset', '_VertexDisplacement3DTexPanning', '_DisplacementAxisMultiplier'),
      ...P('Float', '_VertexDisplacement3DTexScale', '_DisplacementStrength', '_VertexDisplacementMaskMultiplier', '_VertexDisplacementMaskOffset'),
      ...P3D('_VertexDisplacement3DTexture'),
      ...P('Float', '_TimeOffset', '_SDFPointIntensity', '_SDFNegativeIntensity', '_AmbientMultiplier', '_AmbientMinimalValue', '_EmissionBrightness',
        '_EmissionTexBloomIntensity', '_EmissionGradientPanningSpeed', '_EmissionGradientAffectsAlpha', '_EmissionGradientIntensity',
        '_EmissionGradientPosition', '_SDFNoiseIntensity', '_SDFNoiseScale', '_FogHeightScale', '_FogHeightOffset'),
      ...P('Texture', '_EmissionGradientTex'), ...P3D('_SDFNoiseTex'),
      ...P('Float', ...Object.values(SIMPLE_LIT_STATE)),
    ],
  },
};
// Coldplay's SpheresFlat: the same without the gradient.
{
  const g = SHADERS['EnvironmentPorter/SimpleLit SDF Gradient'];
  const GRADIENT = /^_EmissionGradient/;
  SHADERS['EnvironmentPorter/SimpleLit SDF'] = { ...g, fragment: 'sdf', required: g.required.filter(k => k !== '_EMISSIONCOLORTYPE_GRADIENT'),
    properties: g.properties.filter(p => !GRADIENT.test(p.name)) };
}

// The replacement for a PC material: its shader name, or null.
function ownShaderFor(pc) {
  const kw = new Set([...pc.m_ValidKeywords]);
  for (const [name, s] of Object.entries(SHADERS)) {
    if (String(pc.m_Shader.m_PathID) !== s.pcShader) continue;
    const ok = new Set([...s.required, ...s.allowed]);
    if (s.required.every(k => kw.has(k)) && [...kw].every(k => ok.has(k))) return name;
  }
  return null;
}

module.exports = { SHADERS, ownShaderFor, SIMPLE_LIT };
