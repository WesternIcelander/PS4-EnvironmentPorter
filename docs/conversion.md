# Object conversion (PLAN.md step 3)

`converter/lib/convert.js` turns the serialized files of a PC environment (Unity 6000.3, PC 1.44.2) into PS4 ones
(Unity 2022.3.33f1, platform 31) with the layouts of `converter/data/ps4-layouts.json`. `converter/lib/rules.js` holds
the class-specific rules.

## How

- **Field by field, by name**, on the PS4 layout: same name → value (cast if only the number type changed); PS4-only
  field → default (zero, empty) unless a rule sets it; PC-only field → left out. Pointer types match by name only
  (`PPtr<PhysicsMaterial>` → `PPtr<PhysicMaterial>`). The report counts every default, drop and retype.
- **MonoScripts:** every reference to a PC MonoScript points to the PS4's MonoScript of the same class (they live
  in the PS4's monoscripts bundle). The PC files' own MonoScript copies are dropped.
- **Classes the PS4 lacks:** components are dropped, references to them become null and GameObjects lose them.
  Except effect targets that a `FloatFxGroup` lists: those become a no-op `FloatFxGroupEffectCollectionTarget` (empty
  list) with the same path id and GameObject. The group passes each target its list position as element id, so
  removing entries would shift the others, and a null entry would throw when its event comes.
- **References out of the converted files** are checked against the PS4 (object ids in the layouts file, also for
  Unity's built-in resources). Anything missing is reported as unresolved.

## The oracle

`tools/oracle.js` converts the PC 1.44.2 copies of the 44 environments the PS4 also has and compares them with the
PS4's own files. CAB names are the same, but **path ids inside scene files are not** (they're local, sequential), so
objects are matched by identity (`tools/oracle-keys.js`): GameObjects by hierarchy path, components by GameObject,
class and position, other objects by class and name; references compare through those keys.

Result (2026-12-17): 211k objects compared, 96.6% identical. The rest:
- **Version drift** (PS4 2.04 is about PC 1.40; the environments changed since): shadow and probe flags on ~2,000
  renderers, layers, enabled flags, colors, track definitions, some meshes moved to shared bundles, components added
  (`SetParticleSystemSeed`), Avatar string table order. Not conversion errors; the converted values are PC 1.44's.
- **Textures and their data** (`m_IsPreProcessed`, sizes, `.resS` offsets): step 4.
- **Material keywords:** by design, see rules.
- **AssetBundle preload tables and dependencies:** the PS4's builds list a few more; ours are PC's.

## Rules (from the oracle)

| Class | Rule | Evidence |
|---|---|---|
| Texture2D, Cubemap, Texture3D | `m_ForcedFallbackFormat` 4, `m_DownscaleFallback` false | every PS4 texture |
| LightingSettings | `m_GIWorkflowMode` 1 | every PS4 environment |
| Material | all keywords valid, none invalid | Unity 6 shaders mark most keywords invalid; the PS4's valid keywords are among PC's valid + invalid in 607 of 618 materials, in PC's valid list in only 161. The PS4 shader keeps the ones it knows: **to check on the console** |
| HMUI.CurvedTextMeshPro | `m_enableWordWrapping` from `m_TextWrappingMode` (Normal, PreserveWhitespace) | 420 differences gone |
| SaberBurnMarkArea | line prefab `sharedassets:-2383947143794448613`, offset 0.01, fade 0.5 | same in all 45 PS4 environments |
| EnvironmentInfoSO | adds `<Env>SceneInfo` (`_sceneName` = `_serializedName`, root objects disabled), `_sceneInfo` points to it | all 45 PS4 environments; the scene names match the 8 PC scene bundles |

## Checked and needing no rule

- **Light ids:** PC 1.44 added `_groupId`/`_elementId`/`_usesCompositeId` to the lights. In the new environments
  they're `-1`/off everywhere; `_lightId` is the id, as on the PS4.
- **LightGroupSO:** PC's managed-reference count provider (`LightGroupCountProviderDefault`) always equals
  `_numberOfElements`, or there is none. The PS4 has no managed references at all.
- **Built-in resources:** the environments use 4 objects of `unity default resources` (Soft, Cube, Quad, Plane):
  same ids and classes on the PS4.
- New fields dropped without a rule: mesh LOD, ray tracing, `Mirror._reflectionPlaneTransform`,
  `TubeBloomPrePassLightCollisionEffect._useScale/_scaleTransform`, `MaterialPropertyBlockColorSetter` alpha,
  `InstancedMaterialLightWithId._multiplyColorByAlpha`, `Animator.m_AnimatePhysics`, `Sprite.m_ScriptableObjects`.

## The 7 bundled environments (PC 1.44.2)

| Environment | Objects | Stubbed (FloatFxGroup targets) | Dropped | Unresolved |
|---|---|---|---|---|
| HipHopMixtape2 | 8,958 | – | – | – |
| Halloween2026 | 12,371 | – | – | – |
| Prism | 16,670 | 161 FloatLocalScaleEffect | 38 FloatLocalScaleEffect | – |
| Prodigy | 8,468 | – | 33 TubeBloomPrePassLightCollisionEffectUpdater | – |
| RockMixtape2 | 14,023 | 3 RotateToTargetEffect | 39 MaterialPropertyBlockPanStutter | – |
| Grid | 34,478 | 163 (FloatLocalScaleEffect, TextureProcessor3D targets, SwitchGameObjectEffectTarget) | 216 GridElementController, TextureProcessor3D | – |
| Coldplay | 9,371 | 137 (SwitchGameObjectArrayEffectTarget, FloatLocalScaleEffect, FloatSDFPointScaleEffect, SwitchGameObjectEffectTarget) | SDFArrayManager, 3 SDFPoint | 2 textures (LutAzure, LaserGlowSprite2Wider: step 11) |

Tools: `tools/layouts/diff.js` (field differences PC vs PS4), `tools/oracle.js` (above).
