'use strict';
// Class-specific conversion rules (PLAN.md step 3), for what converting field by field can't do. Each was found with
// the oracle (tools/oracle.js: the PC copies of the 44 environments the PS4 also has, against the PS4's own files).
// A rule gets { pc (the PC value), value (the converted value, changed in place), addObject, externalIndex, ... }.
const crypto = require('crypto');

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
  Material({ value }) {
    value.m_ValidKeywords = [...new Set([...value.m_ValidKeywords, ...value.m_InvalidKeywords])].sort();
    value.m_InvalidKeywords = [];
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
