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

## Output (`converter/convert.js`)

`node converter/convert.js [--pc <Beat Saber folder>] [--out <folder>] [environment …]` (environments as bundle
prefixes, default `hiphopmixtape2environment`; `--out` defaults to `out/`, which git ignores). Per environment,
`<out>/<SerializedName>/` holds:

- **The converted bundles**, one per PC bundle, named without the hash (`hiphopmixtape2environment_assets_all.bundle`,
  `…_scenes_all.bundle`). Same CAB names, file order and file flags as PC (and as the PS4's own environments, which
  are split the same way); engine 2022.3.33f1; LZ4 blocks of 128 KiB.
- **`environment.json`**: `serializedName`, `environmentInfo` (the EnvironmentInfoSO: bundle, container path to load it by, path id),
  `scene` (name, path, bundle), `bundles` (ours, in load order) and `ps4Bundles`: the PS4 game's bundles ours
  reference, which have to be loaded before ours are used (Unity resolves them by CAB name among loaded bundles).
  - `effects` (only when there are some): the stubbed effect targets the plugin runs (`src/effects.c`, step 13), each
    `{ at, <kind> }`. `at` and every reference are places: sibling indices from the scene's single root, e.g.
    `"28.0.12"` (null for a null reference). Kinds: `scale` `{ transforms, min, max }`, `switch` `[object 1, object 2]`,
    `switchArray` `[{ threshold, gameObject }]`, `rotate` `{ transform, euler }`. A plugin that doesn't know a kind
    skips it; older plugins ignore the key.

The `AssetBundle` objects are written after everything else, since conversion adds externals:
- `m_Dependencies`: like the PS4's, the union of the archive externals of the bundle's files minus its own files,
  lowercased and sorted. That now includes the PS4's MonoScripts bundle (`cab-cf9ac86c…`, as in every PS4 environment).
- Objects a rule adds go at the end of their owner's preload range: the PS4's SceneInfos are in their
  EnvironmentInfoSO's range, not in the container.

A scene's `PreloadData` (in its sharedAssets file) is also written last. On PC the scene's MonoScripts are local
copies in the sharedAssets file and load with it; the converter drops them. On the PS4, `PreloadData.m_Assets` lists
every MonoScript the scene bundle's files use (sorted by path id, grouped by file like the other entries), so Unity
loads them before the scene's objects; without them every script in the scene is missing. Its `m_Dependencies` are
the bundle's (as above).

Before writing, the tool re-reads what it built and fails on: an object that doesn't read back to its size, an
external that is neither ours, a PS4 bundle (layouts file) nor built-in, stream data outside its `.resS`, an unknown
dependency, not exactly one scene, or a scene not named after `_serializedName`. All 7 bundled environments pass.

## The oracle

`tools/oracle.js` converts the PC 1.44.2 copies of the 44 environments the PS4 also has and compares them with the
PS4's own files. CAB names are the same, but **path ids inside scene files are not** (they're local, sequential), so
objects are matched by identity (`tools/oracle-keys.js`): GameObjects by hierarchy path, components by GameObject,
class and position, other objects by class and name; references compare through those keys.

Result (2026-12-17): 211k objects compared, 96.6% identical. The rest:
- **Version drift** (PS4 2.04 is about PC 1.40; the environments changed since): shadow and probe flags on ~2,000
  renderers, layers, enabled flags, colors, track definitions, some meshes moved to shared bundles, components added
  (`SetParticleSystemSeed`), Avatar string table order. Not conversion errors; the converted values are PC 1.44's.
- **Textures:** format choices of the PS4 build (e.g. DXT5 → Alpha8 in Britney, 59 textures; ours keep PC's
  format), and `.resS` offsets (ours are in object order). Texture data: see Textures.
- **Material keywords:** by design, see rules.
- **AssetBundle preload tables and dependencies:** the PS4's builds list a few more; ours are PC's.

## Textures

The PS4 stores most textures **tiled** (`m_IsPreProcessed` true): blocks (pixels, or 4×4 blocks for BC formats) in
8×8 tiles, Morton order inside a tile, tiles in rows, each mip padded to whole tiles. `converter/lib/textures.js`
does the same. Worked out against the textures both platforms have (`tools/texoracle.js`, by format):

| Case | PS4 | Checked |
|---|---|---|
| BC7, DXT1, DXT5, RGBA32 | tiled | 192 + 19 + 34 + 31 identical (2 BC7 differ by content) |
| Alpha8, R8 (8-bit) | tiled; the tile pitch is rounded up to 2 tiles (16 pixels) | 4 + 2 (1 differs by content) |
| RGB24 | tiled, 4 bytes a pixel (RGBX, X = 0xFF); format stays RGB24 | 119 |
| Small mips | each mip at least 256 bytes (matters for 8-bit formats) | in the above |
| Non-power-of-two sizes | PC layout (`m_IsPreProcessed` false) | 4 RGB24 + 8 RGBA32 (1 differs by content) |
| Cubemaps | PC layout | 84 RGB24 + 2 DXT1 |
| Crunched (DXT5Crunched) | PC layout | 2 |
| Readable textures | PC layout (TextMeshPro atlases) | survey only |

Tile padding isn't compared: the PS4's holds leftover bytes, ours zeros; it's never sampled. Texture3D, BC4/5/6H and
half/float formats have no PS4 example, so they stay in PC layout, which the PS4 loads (it lays out textures with
`m_IsPreProcessed` false itself). The 7 bundled environments use only checked cases, plus one Texture3D in Coldplay.

Streamed data (textures, meshes) goes into a new `.resS` of the same name, 16-byte aligned (the PS4's are 16, 256 or
4096; tiled textures at 16 exist), with `m_StreamData`, `m_CompleteImageSize` and `m_IsPreProcessed` updated. End to
end through the rebuilt `.resS` (`tools/oracle.js`), 497 of 501 textures are identical to the PS4's; the 4 others are
content edits between versions (95, 4 and 6 texels; LightDotsGlow re-encoded).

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
