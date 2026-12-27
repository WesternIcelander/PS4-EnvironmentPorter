'use strict';
// PLAN.md step 16: materials drawn with a shader of our own (lib/ps4shader.js, shaders/) instead of the PS4's, where the
// PS4's has no variant that draws them right. Each replacement computes what one PC 1.47.0 variant computes (written
// from its compiled code; docs/ps4-shaders.md) and reads the material's own properties, so a material keeps all of
// them. A material matches when it uses the PC shader, has every required keyword and no keyword outside required +
// allowed (allowed: keywords the replacement's output doesn't depend on, or globals). Anything else keeps the step 14
// rules (lib/remap.js).

const SIMPLE_LIT = '-8174873418960511343';
const CUSTOM_PARTICLES = '3606750565062988113';
// CustomParticles' render state.
const CUSTOM_PARTICLES_STATE = { srcBlend: '_BlendSrcFactor', dstBlend: '_BlendDstFactor', srcBlendAlpha: '_BlendSrcFactorA', dstBlendAlpha: '_BlendDstFactorA',
  blendOp: '_BlendOp', blendOpAlpha: '_BlendOp', zTest: '_ZTest', zWrite: '_CustomZWrite', cull: '_CullMode', offsetFactor: '_OffsetFactor',
  offsetUnits: '_OffsetUnits', stencilRef: '_StencilRefValue', stencilPass: '_StencilPass', stencilComp: '_StencilComp' };
// Keywords every Coldplay SimpleLit material has that change nothing the replacements compute (global features the
// PS4 build handles elsewhere, or reflections and white boost the variants we replace don't use).
const SIMPLE_LIT_ALLOWED = ['FOG', 'MULTIPLY_REFLECTIONS', 'REFLECTION_PROBE_BOX_PROJECTION', '_ACES_APPROACH_BEFORE_EMISSIVE',
  '_RIM_WHITEBOOSTTYPE_MAINEFFECT', '_VERTEX_WHITEBOOSTTYPE_MAINEFFECT'];
// SimpleLit's render state, from the material (as PC's pass reads it).
const SIMPLE_LIT_STATE = { srcBlend: '_BlendSrcFactor', dstBlend: '_BlendDstFactor', srcBlendAlpha: '_BlendSrcFactorA', dstBlendAlpha: '_BlendDstFactorA',
  zTest: '_ZTest', zWrite: '_ZWrite', cull: '_Cull', stencilRef: '_StencilRefValue', stencilPass: '_StencilPass', stencilComp: '_StencilComp' };
// Defaults where a material lacks the property (PC SimpleLit's defaults; the render state's are an opaque draw).
const DEFAULTS = { _Color: [1, 1, 1, 1], _EmissionTexColor: [1, 1, 1, 1], _InputUvMultiplier: [1, 1, 0, 0], _DistortionAxes: [1, 1, 0, 0],
  _AmbientMultiplier: [1], _EmissionTexBloomIntensity: [1], _EmissionBrightness: [1], _EmissionGradientIntensity: [1], _DistortionStrength: [1], _SDFPointIntensity: [1], _SDFNegativeIntensity: [1], _SDFNoiseIntensity: [1], _SDFNoiseScale: [1], _DisplacementAxisMultiplier: [1, 1, 1, 1], _VertexDisplacementMaskMultiplier: [1], _VertexDisplacement3DTexScale: [1], _EmissionMaskIntensity: [1], _SecondaryEmissionMaskIntensity: [1], _EmissionMask_ST: [1, 1, 0, 0],
  _ZTest: [4], _ZWrite: [1], _Cull: [2], _CustomZWrite: [1], _CullMode: [2], _Intensity: [1], _AlphaMultiplier: [1], _MaskStrength: [1], _Mask2Strength: [1], _QuestWhiteboostMultiplier: [1], _BloomMultiplier: [1], _FogScale: [1], _BlendSrcFactor: [1], _BlendSrcFactorA: [1], _StencilComp: [8] };
const P = (type, ...names) => names.map(name => ({ name, type, default: type === 'Texture' ? 'white' : DEFAULTS[name] }));
const P3D = (...names) => P('Texture', ...names).map(p => ({ ...p, dim: 3 }));
// Bloom fog properties (the shaders' fog; its attenuation and offset are globals, not properties).
const FOG = ['_FogStartOffset', '_FogScale', '_EmissionFogSuppression'];
const GRADIENT_TEX = P('Texture', '_EmissionGradientTex');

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
        '_DistortionStrength', '_FogHeightScale', '_FogHeightOffset', ...FOG),
      ...GRADIENT_TEX, ...P('Texture', '_EmissionTex', '_DistortionTex'),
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
        '_EmissionGradientPosition', '_SDFNoiseIntensity', '_SDFNoiseScale', '_FogHeightScale', '_FogHeightOffset', ...FOG),
      ...GRADIENT_TEX, ...P3D('_SDFNoiseTex'),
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
// Coldplay's ribbons: the SDF emission through two scrolling masks, displaced along their vertex colours by a 2D mask
// (effects drive _DisplacementStrength and _SecondaryEmissionMaskIntensity). With and without the gradient.
{
  const g = SHADERS['EnvironmentPorter/SimpleLit SDF Gradient'];
  const RIBBON = ['EMISSION_MASK', 'SECONDARY_EMISSION_MASK', '_MASKBLEND_ADD', 'VERTEXDISPLACEMENT_MASK', '_VERTEXMODE_DISPLACEMENT',
    'DISPLACEMENT_BIDIRECTIONAL', 'DISPLACEMENT_SPATIAL'];
  const DISP3D = /^_VertexDisplacement3D|^_VertexDisplacementMask(Multiplier|Offset)$|^_DisplacementAxisMultiplier$|^_DisplacementStrength$/;
  const masks = [
    ...P('Vector', '_EmissionMaskSpeed', '_SecondaryEmissionMaskSpeed', '_VertexDisplacementMaskSpeed', '_InputUvMultiplier', '_DisplacementAxisMultiplier'),
    ...P('Float', '_EmissionMaskIntensity', '_SecondaryEmissionMaskIntensity', '_VertexDisplacementMaskMultiplier', '_VertexDisplacementMaskOffset', '_DisplacementStrength'),
    ...P('Texture', '_EmissionMask', '_SecondaryEmissionMask', '_VertexDisplacementMask'),
  ];
  const props = g.properties.filter(p => !DISP3D.test(p.name));
  SHADERS['EnvironmentPorter/SimpleLit SDF Gradient Masked'] = { ...g, vertex: 'ribbondisp', fragment: 'sdfmask',
    required: [...g.required, ...RIBBON], allowed: SIMPLE_LIT_ALLOWED, properties: [...props, ...masks] };
  SHADERS['EnvironmentPorter/SimpleLit SDF Masked'] = { ...g, vertex: 'ribbondisp', fragment: 'sdfmaskflat',
    required: [...g.required.filter(k => k !== '_EMISSIONCOLORTYPE_GRADIENT'), ...RIBBON], allowed: SIMPLE_LIT_ALLOWED,
    properties: [...props.filter(p => !/^_EmissionGradient/.test(p.name)), ...masks] };
}
// Coldplay's LasersSpheresFlat: the flat SDF with DIFFUSE, which adds _Color * (1 - _Metallic) * the directional lights;
// its _Color is black, so it draws exactly as without (accepts: only then). No _VERTEXMODE_DISPLACEMENT: not displaced.
{
  const f = SHADERS['EnvironmentPorter/SimpleLit SDF'];
  const DISP = /^_VertexDisplacement|^_DisplacementAxisMultiplier$|^_DisplacementStrength$/;
  SHADERS['EnvironmentPorter/SimpleLit SDF Static'] = { ...f, vertex: 'simplelit', required: [...f.required, 'DIFFUSE'],
    allowed: [...SIMPLE_LIT_ALLOWED, '_VERTEXDISPLACEMENT_MASK_SOURCE_EMISSION_TEXTURE'],
    accepts: pc => { const c = colorOf(pc, '_Color'); return !!c && c.r === 0 && c.g === 0 && c.b === 0; },
    properties: f.properties.filter(p => !DISP.test(p.name)) };
}
// Coldplay's BGBakedBloom background: a distorted, scrolling emission texture through a mask, animated by _Time.
SHADERS['EnvironmentPorter/SimpleLit Masked Distortion'] = {
  pcShader: SIMPLE_LIT,
  required: ['DISTORTION_SIMPLE', '_DISTORTION_TARGET_EMISSIONTEX', 'EMISSION_MASK', '_EMISSIONTEXTURE_SIMPLE'],
  allowed: [...SIMPLE_LIT_ALLOWED, 'HEIGHT_FOG'],
  vertex: 'simplelit', fragment: 'bgbloom', state: SIMPLE_LIT_STATE,
  properties: [
    ...P('Color', '_Color', '_EmissionTexColor', '_NominalDiffuseLevel'),
    ...P('Vector', '_DistortionAxes', '_DistortionPanning', '_EmissionTexSpeed', '_InputUvMultiplier', '_EmissionMaskSpeed', '_TimeHelperOffset'),
    ...P('Float', '_TimeOffset', '_AmbientMultiplier', '_AmbientMinimalValue', '_EmissionBrightness', '_EmissionTexBloomIntensity',
      '_EmissionMaskIntensity', '_DistortionStrength'),
    ...P('Texture', '_EmissionTex', '_EmissionMask'), ...P('Texture', '_DistortionTex'),
    ...P('Float', ...Object.values(SIMPLE_LIT_STATE)),
  ],
};
// Coldplay's runway: CustomParticles reading its main texture and two masks as red, the main texture distorted, all
// scrolling (step 14 gave it a PS4 variant with red-as-alpha copies, without the scrolling distortion).
SHADERS['EnvironmentPorter/CustomParticles Masked Distortion'] = {
  pcShader: CUSTOM_PARTICLES,
  required: ['MAIN_TEXTURE', 'MASK', 'MASK2', '_ALPHACHANNEL_RED', 'MASK_RED_IS_ALPHA', 'MASK2_RED_IS_ALPHA', 'DISTORTION_SIMPLE', 'SQUARE_ALPHA',
    'HEIGHT_FOG', '_FOGTYPE_ALPHA'],
  allowed: ['_WHITEBOOSTTYPE_MAINEFFECT'],
  vertex: 'particles', fragment: 'runway', state: CUSTOM_PARTICLES_STATE,
  properties: [
    ...P('Color', '_Color'),
    ...P('Vector', '_UvPanning', '_MaskPanning', '_Mask2Panning', '_DistortionPanning', '_DistortionAxes', '_TimeHelperOffset'),
    ...P('Float', '_TimeOffset', '_MaskStrength', '_Mask2Strength', '_DistortionStrength', '_Intensity', '_FogHeightScale', '_FogHeightOffset',
      '_QuestWhiteboostMultiplier', '_AlphaMultiplier', '_FogStartOffset', '_FogScale'),
    ...P('Texture', '_MainTex', '_MaskTex', '_Mask2Tex'), ...P('Texture', '_DistortionTex'),
    ...P('Float', ...new Set(Object.values(CUSTOM_PARTICLES_STATE))),
  ],
};

// Coldplay's stars: CustomParticles with its two masks on the mesh's second UVs (a value per star, so each twinkles on
// its own row of the scrolling masks). The PS4's build has no secondary-UV variant: the nearest one drops the masks and
// draws every star as its whole sparkle sprite.
SHADERS['EnvironmentPorter/CustomParticles Stars'] = {
  pcShader: CUSTOM_PARTICLES,
  required: ['MAIN_TEXTURE', 'MASK', 'MASK2', 'MASK_RED_IS_ALPHA', 'MASK2_RED_IS_ALPHA', 'SECONDARY_UVS_MASK', 'SECONDARY_UVS_MASK2',
    '_SECONDARY_UVS_IMPORT', 'SQUARE_ALPHA'],
  allowed: ['VERTEX_COLOR', '_WHITEBOOSTTYPE_ALWAYS'],
  vertex: 'stars', fragment: 'stars', state: CUSTOM_PARTICLES_STATE,
  properties: [
    ...P('Color', '_Color'),
    ...P('Vector', '_UvPanning', '_MaskPanning', '_Mask2Panning', '_TimeHelperOffset'),
    ...P('Float', '_TimeOffset', '_MaskStrength', '_Mask2Strength', '_Intensity', '_AlphaMultiplier', '_QuestWhiteboostMultiplier',
      '_BloomMultiplier'),
    ...P('Texture', '_MainTex'), ...P('Texture', '_MaskTex', '_Mask2Tex'),
    ...P('Float', ...new Set(Object.values(CUSTOM_PARTICLES_STATE))),
  ],
};

// Halloween2's trees, pumpkins and house: lit by the baked reflection probe (the globals _ReflectionProbeTexture1/2 and
// _LightProbeLightBakeIdA-F that the game's BakedReflectionProbe and lights set), with a white-boosted emission through
// a mask, or (the house) a plain emission on a packed mesh. The PS4's build has no such variant: the nearest adds
// directional diffuse light and drops the mask (flat grey trees, pumpkins without faces). DIRECTIONAL_RIM and
// METAL_SMOOTHNESS_TEXTURE change nothing in PC's compiled variants.
{
  const PROBE = ['REFLECTION_PROBE', '_PROBE_CALCULATION_PRECISE', 'OCCLUSION_BEFORE_EMISSION', '_OCCLUSION_SOURCE_MPM_B', '_EMISSIONTEXTURE_SIMPLE',
    '_EMISSION_ALPHA_SOURCE_COPY_EMISSION', 'HEIGHT_FOG'];
  const allowed = [...SIMPLE_LIT_ALLOWED, 'DIRECTIONAL_RIM', 'METAL_SMOOTHNESS_TEXTURE'];
  const properties = [
    ...P('Color', '_Color', '_EmissionTexColor', '_NominalDiffuseLevel'),
    ...P('Vector', '_InputUvMultiplier', '_EmissionTexSpeed', '_EmissionMaskSpeed', '_TimeHelperOffset'),
    ...P('Float', '_TimeOffset', '_Smoothness', '_Metallic', '_AmbientMultiplier', '_AmbientMinimalValue', '_EmissionBrightness',
      '_EmissionTexBloomIntensity', '_EmissionTexWhiteboostMultiplier', '_EmissionMaskIntensity', '_ReflectionProbeIntensity',
      '_ReflectionProbeGrayscale', '_ColoredMetalMultiplier', '_WhiteOffset', '_FogHeightScale', '_FogHeightOffset', ...FOG),
    ...P('Texture', '_EmissionTex', '_EmissionMask'),
    ...P('Float', ...Object.values(SIMPLE_LIT_STATE)),
  ];
  SHADERS['EnvironmentPorter/SimpleLit Probe Masked'] = { pcShader: SIMPLE_LIT, required: [...PROBE, 'EMISSION_MASK', '_MASKBLEND_ADD', '_EMISSIONCOLORTYPE_WHITEBOOST'],
    allowed, vertex: 'probelit', fragment: 'probelit', state: SIMPLE_LIT_STATE, properties };
  SHADERS['EnvironmentPorter/SimpleLit Probe Packed'] = { pcShader: SIMPLE_LIT, required: [...PROBE, 'MESH_PACKING'],
    allowed, vertex: 'probelitpacked', fragment: 'probelitflat', state: SIMPLE_LIT_STATE,
    properties: [...properties.filter(p => !/Mask/.test(p.name)), ...P('Float', '_MeshPackingId')] };
  // The pumpkins' glowing faces (separate meshes): the mask multiplies, the emission colour type is the main effect's
  // (computed as the white boost), and the height fog softens with distance; their bloom copy has neither mask nor boost.
  const soft = [...properties, ...P('Float', '_FogSoften', '_FogSoftenOffset')];
  SHADERS['EnvironmentPorter/SimpleLit Probe Light'] = { pcShader: SIMPLE_LIT,
    required: [...PROBE, 'EMISSION_MASK', '_EMISSIONCOLORTYPE_MAINEFFECT', 'HEIGHT_FOG_DEPTH_SOFTEN'],
    allowed, vertex: 'probelit', fragment: 'probelitlight', state: SIMPLE_LIT_STATE, properties: soft };
  SHADERS['EnvironmentPorter/SimpleLit Probe Soft'] = { pcShader: SIMPLE_LIT, required: [...PROBE, 'HEIGHT_FOG_DEPTH_SOFTEN'],
    allowed, vertex: 'probelit', fragment: 'probelitflatsoft', state: SIMPLE_LIT_STATE, properties: soft.filter(p => !/^_EmissionMask$|MaskIntensity/.test(p.name)) };
  // Rock Mixtape 2's crowd flashlights: probe-lit with box projection, the simpler (not precise) probe math, and an emission
  // texture that MaterialPropertyBlockColorSetter tints through _EmissionTexColor. The PS4's nearest variant has no emission
  // texture: the lights drew black. LIGHT_FALLOFF and a distortion target without DISTORTION_SIMPLE change nothing in PC's
  // compiled variant.
  SHADERS['EnvironmentPorter/SimpleLit Probe Box Emission'] = { pcShader: SIMPLE_LIT,
    required: ['REFLECTION_PROBE', 'REFLECTION_PROBE_BOX_PROJECTION', 'MULTIPLY_REFLECTIONS', '_EMISSIONTEXTURE_SIMPLE', 'FOG', 'HEIGHT_FOG'],
    allowed: [...SIMPLE_LIT_ALLOWED, 'LIGHT_FALLOFF', '_DISTORTION_TARGET_EMISSIONTEX'],
    vertex: 'probelit', fragment: 'flashlight', state: SIMPLE_LIT_STATE,
    properties: properties.filter(p => !/Mask|Whiteboost|Grayscale|ColoredMetal|WhiteOffset/.test(p.name)) };
  // Rock Mixtape 2's opaque waterfalls: a normal-mapped diffuse texture with specular highlights from the five directional
  // lights (the LightManager's globals), the box-projected probe, and a distorted, scrolling emission with an added mask
  // and white boost. The PS4's nearest variant has none of the normal map, distortion or mask. _SECONDARY_UVS_IMPORT only
  // passes uv1 on, which this variant doesn't read.
  SHADERS['EnvironmentPorter/SimpleLit Waterfall'] = { pcShader: SIMPLE_LIT,
    required: ['DIFFUSE_TEXTURE', 'NORMAL_MAP', 'SPECULAR', 'LIGHT_FALLOFF', 'REFLECTION_PROBE', 'REFLECTION_PROBE_BOX_PROJECTION', 'MULTIPLY_REFLECTIONS',
      'EMISSION_MASK', '_MASKBLEND_ADD', '_EMISSIONTEXTURE_SIMPLE', '_EMISSIONCOLORTYPE_WHITEBOOST', 'DISTORTION_SIMPLE', '_DISTORTION_TARGET_EMISSIONTEX',
      'FOG', 'HEIGHT_FOG'],
    allowed: [...SIMPLE_LIT_ALLOWED, '_SECONDARY_UVS_IMPORT'],
    vertex: 'waterfallopaque', fragment: 'waterfallopaque', state: SIMPLE_LIT_STATE,
    properties: [
      ...P('Color', '_Color', '_EmissionTexColor', '_NominalDiffuseLevel'),
      ...P('Vector', '_InputUvMultiplier', '_EmissionTexSpeed', '_EmissionMaskSpeed', '_DistortionPanning', '_DistortionAxes', '_TimeHelperOffset'),
      ...P('Float', '_TimeOffset', '_Smoothness', '_Metallic', '_AmbientMultiplier', '_AmbientMinimalValue', '_EmissionBrightness',
        '_EmissionTexBloomIntensity', '_EmissionTexWhiteboostMultiplier', '_EmissionMaskIntensity', '_ReflectionProbeIntensity',
        '_SpecularIntensity', '_NormalScale', '_DistortionStrength', '_FogHeightScale', '_FogHeightOffset', ...FOG),
      ...P('Texture', '_EmissionTex', '_EmissionMask', '_DistortionTex', '_DiffuseTexture', '_NormalTexture'),
      ...P('Float', ...Object.values(SIMPLE_LIT_STATE)),
    ] };
  // Hip Hop Mixtape 2's fence: diffuse from the directional lights, the (not box-projected) probe dimmed by a distance-scaled
  // rim, dirt occlusion and distance darkening, no emission. The PS4's nearest variant adds _EMISSIONTEXTURE_SIMPLE, which
  // the material has no texture for (the default white): the fence glowed white. The point-light, dithering and emission
  // colour keywords change nothing in PC's compiled variant (NOISE_DITHERING's +-0.5/255 is left out).
  SHADERS['EnvironmentPorter/SimpleLit Fence'] = { pcShader: SIMPLE_LIT,
    required: ['DIFFUSE', 'DIFFUSE_TEXTURE', 'OCCLUSION', 'REFLECTION_PROBE', 'MULTIPLY_REFLECTIONS', 'DIRECTIONAL_RIM', 'ENABLE_RIM_DIM',
      'DISTANCE_DARKENING', 'MESH_PACKING', 'FOG', 'HEIGHT_FOG'],
    allowed: [...SIMPLE_LIT_ALLOWED.filter(k => k !== 'REFLECTION_PROBE_BOX_PROJECTION'), 'NOISE_DITHERING', 'INSTANCED_PRIVATE_POINT_LIGHT',
      'POINT_LIGHT_IS_LOCAL', '_EMISSIONCOLORTYPE_WHITEBOOST', '_EMISSION_ALPHA_SOURCE_COPY_EMISSION', '_MASKBLEND_ADD'],
    vertex: 'fence', fragment: 'fence', state: SIMPLE_LIT_STATE,
    properties: [
      ...P('Color', '_Color', '_NominalDiffuseLevel'),
      ...P('Vector', '_InputUvMultiplier', '_DarkeningCenter', '_DarkeningDirection'),
      ...P('Float', '_MeshPackingId', '_Smoothness', '_Metallic', '_AmbientMultiplier', '_AmbientMinimalValue', '_OcclusionIntensity', '_RimScale',
        '_RimOffset', '_RimCameraDistanceOffset', '_RimCameraDistanceScale', '_RimSmoothness', '_RimDarkening', '_DarkeningScale',
        '_DarkeningIntensity', '_ReflectionProbeIntensity', '_FogHeightScale', '_FogHeightOffset', ...FOG),
      ...P('Texture', '_DiffuseTexture', '_DirtTex'),
      ...P('Float', ...Object.values(SIMPLE_LIT_STATE)),
    ] };
  // Prodigy's floating side blocks: a normal-mapped diffuse from the directional lights, ambient and fog, nothing else
  // (no probe keyword, no emission texture). The PS4's nearest variant drops the normal map and adds specular and an
  // emission texture: flat red faces.
  SHADERS['EnvironmentPorter/SimpleLit Normal Diffuse'] = { pcShader: SIMPLE_LIT,
    required: ['DIFFUSE', 'NORMAL_MAP', 'FOG', 'HEIGHT_FOG'],
    allowed: [...SIMPLE_LIT_ALLOWED, 'METAL_SMOOTHNESS_TEXTURE', 'NOISE_DITHERING', 'SECONDARY_UVS_EMISSION_MASK', '_EMISSIONCOLORTYPE_MAINEFFECT',
      '_EMISSION_ALPHA_SOURCE_COPY_EMISSION', '_SECONDARY_UVS_IMPORT', '_SMOOTHNESS_TEXTURE_MPM_A'],
    vertex: 'waterfallopaque', fragment: 'normaldiffuse', state: SIMPLE_LIT_STATE,
    properties: [
      ...P('Color', '_Color', '_NominalDiffuseLevel'),
      ...P('Vector', '_InputUvMultiplier'),
      ...P('Float', '_Metallic', '_AmbientMultiplier', '_AmbientMinimalValue', '_NormalScale', '_FogHeightScale', '_FogHeightOffset', ...FOG),
      ...P('Texture', '_NormalTexture'),
      ...P('Float', ...Object.values(SIMPLE_LIT_STATE)),
    ] };
  // Its floating dice: as the fence without occlusion or darkening, lit on both sides, with an emission texture (the
  // symbols) and white boost. The PS4's nearest variant has no MESH_PACKING and reads occlusion from a texture the material
  // doesn't have: white dice. _OCCLUSION_SOURCE_MPM_B samples nothing in PC's compiled variant.
  SHADERS['EnvironmentPorter/SimpleLit Dice'] = { pcShader: SIMPLE_LIT,
    required: ['DIFFUSE', 'DIFFUSE_TEXTURE', 'BOTH_SIDES_DIFFUSE', '_EMISSIONTEXTURE_SIMPLE', '_EMISSIONCOLORTYPE_WHITEBOOST', 'REFLECTION_PROBE',
      'MULTIPLY_REFLECTIONS', 'DIRECTIONAL_RIM', 'ENABLE_RIM_DIM', 'MESH_PACKING', 'FOG', 'HEIGHT_FOG'],
    allowed: [...SIMPLE_LIT_ALLOWED.filter(k => k !== 'REFLECTION_PROBE_BOX_PROJECTION'), 'NOISE_DITHERING', 'INSTANCED_PRIVATE_POINT_LIGHT',
      'POINT_LIGHT_IS_LOCAL', '_MASKBLEND_ADD', '_OCCLUSION_SOURCE_MPM_B'],
    vertex: 'fence', fragment: 'dice', state: SIMPLE_LIT_STATE,
    properties: [
      ...P('Color', '_Color', '_NominalDiffuseLevel', '_EmissionTexColor'),
      ...P('Vector', '_InputUvMultiplier', '_EmissionTexSpeed', '_TimeHelperOffset'),
      ...P('Float', '_MeshPackingId', '_TimeOffset', '_Smoothness', '_Metallic', '_AmbientMultiplier', '_AmbientMinimalValue', '_RimScale',
        '_RimOffset', '_RimCameraDistanceOffset', '_RimCameraDistanceScale', '_RimSmoothness', '_RimDarkening', '_BothSidesDiffuseMultiplier',
        '_EmissionBrightness', '_EmissionTexBloomIntensity', '_EmissionTexWhiteboostMultiplier', '_ReflectionProbeIntensity',
        '_FogHeightScale', '_FogHeightOffset', ...FOG),
      ...P('Texture', '_DiffuseTexture', '_EmissionTex'),
      ...P('Float', ...Object.values(SIMPLE_LIT_STATE)),
    ] };
}

// Rock Mixtape 2's transparent waterfalls: the main texture on the second UVs, distorted, plus two scrolling red masks,
// added; fog lerps the colour to the bloom pre-pass. The PS4's nearest variant multiplies the masks and drops the
// distortion and second UVs (a flat pink sheet).
SHADERS['EnvironmentPorter/CustomParticles Waterfall'] = {
  pcShader: CUSTOM_PARTICLES,
  required: ['MAIN_TEXTURE', 'MASK', 'MASK2', 'MASK_RED_IS_ALPHA', 'MASK2_RED_IS_ALPHA', '_MASKBLEND_ADD', '_MASK2BLEND_ADD', 'DISTORTION_SIMPLE',
    'SECONDARY_UVS_MAIN', '_SECONDARY_UVS_IMPORT', 'SQUARE_ALPHA', 'GREEN_CHANNEL_WHITEBOOST', 'HEIGHT_FOG', '_FOGTYPE_LERP'],
  allowed: ['_WHITEBOOSTTYPE_MAINEFFECT'],
  vertex: 'particlesuv2', fragment: 'waterfall', state: CUSTOM_PARTICLES_STATE,
  properties: [
    ...P('Color', '_Color'),
    ...P('Vector', '_UvPanning', '_MaskPanning', '_Mask2Panning', '_DistortionPanning', '_DistortionAxes', '_TimeHelperOffset'),
    ...P('Float', '_TimeOffset', '_MaskStrength', '_Mask2Strength', '_DistortionStrength', '_Intensity', '_AlphaMultiplier',
      '_QuestWhiteboostMultiplier', '_FogHeightScale', '_FogHeightOffset', '_FogStartOffset', '_FogScale'),
    ...P('Texture', '_MainTex', '_MaskTex', '_Mask2Tex'), ...P('Texture', '_DistortionTex'),
    ...P('Float', ...new Set(Object.values(CUSTOM_PARTICLES_STATE))),
  ],
};

function colorOf(pc, name) {
  const e = pc.m_SavedProperties.m_Colors.find(p => p.first === name);
  return e ? e.second : null;
}

// The replacement for a PC material: its shader name, or null.
function ownShaderFor(pc) {
  const kw = new Set([...pc.m_ValidKeywords]);
  for (const [name, s] of Object.entries(SHADERS)) {
    if (String(pc.m_Shader.m_PathID) !== s.pcShader) continue;
    const ok = new Set([...s.required, ...s.allowed]);
    if (s.required.every(k => kw.has(k)) && [...kw].every(k => ok.has(k)) && (!s.accepts || s.accepts(pc))) return name;
  }
  return null;
}

module.exports = { SHADERS, ownShaderFor, SIMPLE_LIT, CUSTOM_PARTICLES };
