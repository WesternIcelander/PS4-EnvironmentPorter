'use strict';
// Class-specific conversion rules (PLAN.md step 3), for what converting field by field can't do. Each was found with
// the oracle (tools/oracle.js: the PC copies of the 44 environments the PS4 also has, against the PS4's own files).
// A rule gets { pc (the PC value), value (the converted value, changed in place), addObject, externalIndex, ... }.
const crypto = require('crypto');
const { gradientToParticles, redAsAlphaCopies, CUSTOM_PARTICLES } = require('./remap');
const { pickMasked } = require('./variants');
const { ownShaderFor, SHADERS } = require('./ownshaders');
const { readObject } = require('./unityfs');

// m_ColorSpace (1 sRGB, 0 linear) of the PC texture a material's slot names, or null (no texture, or not found).
function pcColorSpace({ pc, cab, pcSf, converter }, slot) {
  const t = pc.m_SavedProperties.m_TexEnvs.find(p => p.first === slot)?.second.m_Texture;
  if (!t || t.m_PathID === 0n || !converter) return null;
  const target = t.m_FileID === 0 ? cab : pcSf.externals[t.m_FileID - 1]?.cab;
  if (!target || !converter.pc.cabIndex.has(target)) return null;
  const sf = converter.pc.file(target).sf; const o = sf.objects.find(x => x.pathID === t.m_PathID);
  if (!o || (o.classID !== 28 && o.classID !== 117)) return null;
  return readObject(o, sf.le, sf.refTypes).value.m_ColorSpace;
}

// Unity's default fallback format (RGBA32); every texture and cubemap of the PS4's environments has it.
function textureFallback({ value }) { value.m_ForcedFallbackFormat = 4; value.m_DownscaleFallback = false; }

// A shared object of the PS4 game (layouts file "objects"): the reference must exist there.
function ps4Object(ctx, cab, pathID) {
  const ids = Object.values(ctx.layouts.objects[cab] || {}).flat();
  if (!ids.includes(pathID)) throw new Error(`PS4 object ${cab}:${pathID} not in the layouts file`);
  return { m_FileID: ctx.externalIndex(cab), m_PathID: BigInt(pathID) };
}

// Path id for an object the converter adds: from its name, so it is the same on every run.
function newPathID(name) {
  const id = crypto.createHash('md5').update('EnvironmentPorter/' + name).digest().readBigInt64LE(0);
  return id === 0n ? 1n : id;
}

module.exports = {
  Texture2D: textureFallback,
  Cubemap: textureFallback,
  Texture3D: textureFallback,

  // 1 on every PS4 environment (Unity 6 dropped the field).
  LightingSettings({ value }) { value.m_GIWorkflowMode = 1; },

  // Unity 6's shaders on PC mark most keywords invalid; the PS4's own shaders know them (the PS4's valid keywords are
  // among PC's valid + invalid ones in 607 of 618 materials). All of them go to the valid list: the PS4 shader keeps
  // the ones it has. To check on the console (step 8).
  // The PS4's SimpleLit has no SDF emission (Coldplay's spheres and ribbons: docs/recon/missing-classes.md); without
  // it they draw no emission and show black. They take their emission from their _EmissionTex instead (noise
  // textures, through the same gradient), the nearest source the PS4 has (PLAN.md step 14).
  // Gradient emission, which the PS4's SimpleLit lacks too, moves to another shader, and CustomParticles slots that
  // read red as alpha get a copy with alpha = red (lib/remap.js). A CustomParticles material with masks but no PS4
  // variant then gets one that keeps its masks (lib/variants.js; Coldplay's runway).
  // Materials a shader of our own draws (lib/ownshaders.js, PLAN.md step 16) get it and keep all their properties; the
  // step 14 rules below are the fallback for the rest.
  Material({ value, pc, pcSf, derive, converter, ownShader }) {
    const own = ownShader && ownShaderFor(pc);
    if (own) {
      value.m_Shader = ownShader(own); value.m_ValidKeywords = []; value.m_InvalidKeywords = [];
      if (converter) (converter.report.ownShaders ||= {})[value.m_Name] = own;
      // Colour spaces: the PS4 renders in linear space and decodes sRGB textures when sampling; PC (gamma space) reads
      // them raw, as our shaders compute. A slot declared srgb: 'flag' gets a float <slot>_SRGB (the shader takes an
      // sRGB sample back to gamma when it is 1); one declared true or false is fixed in the shader: report a mismatch.
      const ctx = arguments[0];
      for (const p of SHADERS[own].properties.filter(p => p.type === 'Texture' && p.srgb !== undefined)) {
        const cs = pcColorSpace(ctx, p.name); if (cs === null || cs === undefined) continue;
        if (p.srgb === 'flag') {
          const floats = value.m_SavedProperties.m_Floats; const name = p.name + '_SRGB';
          const e = floats.find(x => x.first === name); if (e) e.second = cs ? 1 : 0; else floats.push({ first: name, second: cs ? 1 : 0 });
        } else if (!!cs !== p.srgb && converter) {
          const k = `${value.m_Name} ${p.name} is ${cs ? 'sRGB' : 'linear'}, ${own} reads it as ${p.srgb ? 'sRGB' : 'linear'}`;
          (converter.report.colorSpaceMismatch ||= {})[k] = 1;
        }
      }
      return;
    }
    const kw = new Set([...value.m_ValidKeywords, ...value.m_InvalidKeywords]);
    const sdf = kw.delete('_EMISSION_TEXTURE_SOURCE_SDF');
    if (sdf) {
      kw.add('_EMISSION_TEXTURE_SOURCE_TEXTURE');
      for (const p of value.m_SavedProperties.m_Floats) if (p.first === '_Emission_Texture_Source') p.second = 0; // SDF 3 -> Texture 0
    }
    value.m_ValidKeywords = [...kw].sort();
    value.m_InvalidKeywords = [];
    gradientToParticles(value, { sdf });
    const copied = redAsAlphaCopies(value, pc, derive);
    if (String(value.m_Shader.m_PathID) !== String(CUSTOM_PARTICLES) || !value.m_Shader.m_FileID) return;
    const flags = { _ALPHACHANNEL_RED: '_MainTex', MASK_RED_IS_ALPHA: '_MaskTex', MASK2_RED_IS_ALPHA: '_Mask2Tex' };
    if (Object.entries(flags).some(([kw, slot]) => value.m_ValidKeywords.includes(kw) && !copied.includes(slot))) return;
    const shaderCab = pcSf.externals[pc.m_Shader.m_FileID - 1]?.cab; if (!shaderCab) return;
    const picked = pickMasked(shaderCab + ':' + CUSTOM_PARTICLES, value.m_ValidKeywords);
    if (!picked) return;
    if (converter) (converter.report.variants ||= {})[value.m_Name] = picked.join(' ');
    value.m_ValidKeywords = picked;
  },

  // PC replaced TextMeshPro's word wrapping flag by a mode: Normal (1) and PreserveWhitespace (2) wrap.
  'HMUI.CurvedTextMeshPro'({ pc, value }) { value.m_enableWordWrapping = pc.m_TextWrappingMode === 1 || pc.m_TextWrappingMode === 2 ? 1 : 0; },

  // The PS4 draws burn marks with a LineRenderer prefab from sharedassets (the same one and the same values in all
  // 45 PS4 environments); PC 1.44 has no prefab.
  SaberBurnMarkArea(ctx) {
    ctx.value._saberBurnMarkLinePrefab = ps4Object(ctx, 'CAB-cb38b3e2985c65d4cf8a63437da74a89', '-2383947143794448613');
    ctx.value._blackMarkLineRandomOffset = Math.fround(0.01);
    ctx.value._burnMarksFadeOutStrength = 0.5;
  },

  // The PS4 finds an environment's scene through a SceneInfo next to its EnvironmentInfoSO (in all 45 PS4
  // environments: "<Env>SceneInfo", scene "<Env>", root objects disabled). PC 1.44 has none: add it.
  EnvironmentInfoSO(ctx) {
    const sceneName = ctx.pc._serializedName;
    const name = sceneName + 'SceneInfo';
    const pathID = newPathID(ctx.cab + '/' + name);
    ctx.addObject('SceneInfo', {
      m_GameObject: { m_FileID: 0, m_PathID: 0n }, m_Enabled: 1, m_Script: null /* set by the converter */,
      m_Name: name, _sceneName: sceneName, _disabledRootObjects: 1,
    }, pathID);
    ctx.value._sceneInfo = { m_FileID: 0, m_PathID: pathID };
  },
};
