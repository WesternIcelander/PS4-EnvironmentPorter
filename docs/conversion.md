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

## Shared assets that differ under the same id (PLAN.md step 14)

A reference into the PS4's shared bundles keeps its file and path id: the converter takes the PS4's asset with that id
for the same asset. A texture the PS4 lacks there is copied from the PC file into the file that uses it (`borrow()` in
`converter/lib/convert.js`; Coldplay's LutAzure and LaserGlowSprite2Wider). `tools/analysis/shared-assets.js`
compares every shared asset the converted environments in `out/` use, PS4 dump against PC 1.47.0 (808 references).

- **`LutFire2D`** (sharedassets, -6328736594426680809) is the one that matters. It is the colour gradient of Coldplay's spheres,
  laser spheres, ribbons and background, and of Prodigy's disc.
  - **PS4 (2.04, like PC 1.40.x):** 128x128, wrap mode clamp.
  - **PC 1.47.0:** 64x64, wrap mode repeat.

  The shader reads far past its edge, so with the PS4's it gets single colours instead of bands (found by the PC port,
  `../../EnvironmentPorter`, in the headset). It is now copied from the PC like a missing texture (`REPLACED` in
  `convert.js`).
- **No other texture or mesh differs** in size or settings. Pixel data isn't compared, because the PS4's is tiled.
- **The rest that differs keeps the PS4's copy:**
  - materials, which belong to the PS4's shaders;
  - UI animator controllers;
  - the Teko font asset;
  - the mirror quality presets (the PS4's own);
  - a particle system's `autoRandomSeed`.

**Coldplay's SDF emission.** On the console the copy alone changed nothing: Coldplay's spheres and ribbons were black
with either LutFire2D. Their 11 materials take their emission from the SDF (`_EMISSION_TEXTURE_SOURCE_SDF`), which
the PS4's `SimpleLit` lacks. It has the TEXTURE, NONE, FILL and MPM_G sources. So they drew no emission.

The Material rule (`converter/lib/rules.js`) now switches them to `_EMISSION_TEXTURE_SOURCE_TEXTURE`, and
`_Emission_Texture_Source` from 3 to 0. Their emission then comes from their `_EmissionTex` (GaussianNoiseFlowmap or
MistNoise), through the same gradient (LutFire2D or LutRBW). On the console (Paradise, 1:24) the ribbons glow pink
where they were black. No other environment uses the SDF source.

**Gradient emission.** The dome, the spheres and most ribbons stayed black: their materials colour their emission
through a gradient texture (`_EMISSIONCOLORTYPE_GRADIENT`), and the PS4's `SimpleLit` was built with none of those
variants (it keeps only the 340 keyword sets the PS4's own environments use; 0 of Coldplay's 13 SimpleLit materials have
an exact one). Unity then draws the nearest variant, which has no such emission. `Custom/CustomParticles` does have
gradient variants (Pyro's fire uses them), and the two shaders' compiled code (PC 1.47.0, disassembled) computes the
same thing: u from an emission texture channel times a scale, v = frac(position + panning * time), colour = gradient(u,
v) * intensity * colour. `converter/lib/remap.js` moves such materials to CustomParticles with the keywords of Pyro's
FireBloom:
- `_MainTex` = `_EmissionTex`, `_ColorGradient` = `_EmissionGradientTex`, `_GradientPosition` and panning as they
  were, `_Color` = `_EmissionTexColor` with the u scale (brightness * gradient tiling) in alpha.
- CustomParticles reads its pass state from properties SimpleLit materials don't have (`_ZTest`, `_CustomZWrite`,
  `_CullMode`, `_StencilComp`, blend factors). Missing, they are 0 and the shapes vanish; they are set opaque.
- The components that set the old properties through a MaterialPropertyBlockController are renamed with them
  (`_EmissionGradientPosition` -> `_GradientPosition` for 37 effect targets, `_EmissionTexColor` -> `_Color` for the
  dome's light), other properties only where every renderer of the controller moved.
- The SDF materials (spheres, ribbons): with no SDF points set, 1.47.0 computes u = (1 + noise * `_SDFNoiseIntensity`)
  * brightness from a 3D noise at world position * 0.01, nearly constant over an object. They get their noise texture
  tiled 20 times coarser and the noise intensity in the u scale: smooth single-colour spheres, as on PC.

Lost: vertex displacement and height fog (CustomParticles' gradient variants have neither). On the console
(Paradise, 0:39 and 1:24) the dome glows green and yellow, the ribbons teal and pink, the spheres pink and purple. In
1.47.0 they glow too, the dome teal.

**Masks read from red.** Coldplay's runway (RunwayNoise, CustomParticles, additive) drew as a hard white strip: switched
off, the strip went, so it is the runway, drawn without its masks. Its keywords (two masks, both read from the red
channel, and the main texture's alpha from red) have no PS4 variant, and the one Unity drew instead applies no masks.
Two changes (`converter/lib/remap.js`, `converter/lib/variants.js`):
- A CustomParticles slot that reads red as alpha (`_ALPHACHANNEL_RED` for `_MainTex`, `MASK_RED_IS_ALPHA` and
  `MASK2_RED_IS_ALPHA` for the masks) gets a copy of its texture with alpha = red (RGB24 and RGBA32; `copyTexture()`
  in `convert.js`, like the borrowed textures). The original shader never reads alpha there, so the copy changes
  nothing for it, and a variant that reads alpha now reads the same values. 12 copies over 4 environments, all small.
- A CustomParticles material with masks but no PS4 variant, once all its red-as-alpha slots have copies, gets the
  PS4 variant that keeps its masks, gradient, squared alpha, vertex colour, white-boost and billboard settings, and
  differs least otherwise. It may drop distortion and the time mode, and red-as-alpha flags the copies cover, but
  never add such a flag (the texture's alpha would be read as red). Only RunwayNoise gets one. Every PS4 variant with
  two masks freezes time, so its noise no longer scrolls.

The PS4's variant sets come from `converter/data/ps4-shader-variants.json` (keyword names and sets only, written by
`tools/layouts/variants.js` from the PS4 dump). On the console the runway is now a soft glow around the notes, as in
1.47.0.

**Not done here.** The blue background of 1.47.0 at 0:39 was dark on the PS4 (fixed by our own shaders, step 16).
Cube's moving grid needs compute shaders and `TEXTURE3D_LOOKUP` variants the PS4 lacks; the plugin computes it on the
CPU instead (step 17, `docs/grid.md`).

A general rule tried for all SimpleLit materials without an exact variant (the PS4 variant that keeps the emission
settings) was dropped. It made no visible difference to Coldplay and took the glow off HipHopMixtape2's spectrogram
fence: Unity's own choice kept `MESH_PACKING` and the vertex white-boost, which matter more there.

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
- **MaterialPropertyBlockColorSetter alpha:** PC's setter can also send the colour's alpha to a float property
  (`_sendAlphaToProperty`, `_alphaProperty`). Only Coldplay uses it (72 setters, all `_EmissionGradientIntensity`: the
  spheres' and ribbons' brightness, which the light events pulse). The converter appends the property to `_property`
  (`"_EmissionColor|_EmissionGradientIntensity"`); the plugin's `SetColor` hook (`src/setters.c`) splits it again.
- New fields dropped without a rule: mesh LOD, ray tracing, `Mirror._reflectionPlaneTransform`,
  `TubeBloomPrePassLightCollisionEffect._useScale/_scaleTransform`,
  `InstancedMaterialLightWithId._multiplyColorByAlpha`, `Animator.m_AnimatePhysics`, `Sprite.m_ScriptableObjects`.

## The 7 bundled environments (PC 1.44.2)

| Environment | Objects | Stubbed (FloatFxGroup targets) | Dropped | Unresolved |
|---|---|---|---|---|
| HipHopMixtape2 | 8,958 | – | – | – |
| Halloween2026 | 12,371 | – | – | – |
| Prism | 16,670 | 161 FloatLocalScaleEffect | 38 FloatLocalScaleEffect | – |
| Prodigy | 8,468 | – | 33 TubeBloomPrePassLightCollisionEffectUpdater | – |
| RockMixtape2 | 14,023 | 3 RotateToTargetEffect | 39 MaterialPropertyBlockPanStutter | – |
| Grid | 34,478 | 163 (FloatLocalScaleEffect, TextureProcessor3D targets, SwitchGameObjectEffectTarget) | 216 GridElementController, TextureProcessor3D (run by the plugin, `docs/grid.md`) | – |
| Coldplay | 9,371 | 137 (SwitchGameObjectArrayEffectTarget, FloatLocalScaleEffect, FloatSDFPointScaleEffect, SwitchGameObjectEffectTarget) | SDFArrayManager, 3 SDFPoint | 2 textures (LutAzure, LaserGlowSprite2Wider: step 11) |

Tools: `tools/layouts/diff.js` (field differences PC vs PS4), `tools/oracle.js` (above).
