# The script classes the PS4 lacks (step 13 recon, 2026-12-18)

Sources: the PC game's own assemblies (1.47.0, `Main.dll`, `HMRendering.dll`, `Rendering.dll`), decompiled with
ilspycmd into a scratch folder (not kept: game code). The PS4 side: `../Analysis/CUSA12878-2.04/il2cpp/redux/cs/il2cpp.cs`
and the PS4 `sharedassets` bundle, which holds the shaders (`Custom/SimpleLit`) every environment's materials use.

## Uses (1.47.0)

What the converter drops (D) or turns into an empty `FloatFxGroupEffectCollectionTarget` stub (S, because a
`FloatFxGroup` targets it):

| Class | Coldplay | Prism | Cube | Rock Mixtape 2 | Prodigy |
|---|---|---|---|---|---|
| FloatLocalScaleEffect | 96 S | 161 S, 38 D | 149 S | | |
| SwitchGameObjectArrayEffectTarget | 37 S | | | | |
| SwitchGameObjectEffectTarget | 1 S | | 3 S | | |
| RotateToTargetEffect | | | | 3 S | |
| FloatSDFPointScaleEffect | 3 S | | | | |
| SDFArrayManager / SDFPoint | 1 D / 3 D | | | | |
| GridElementController | | | 216 D | | |
| TextureProcessor3D | | | 1 D | | |
| FloatTextureProcessor3D…EffectTarget (3 classes) | | | 11 S | | |
| MaterialPropertyBlockPanStutter | | | | 39 D | |
| TubeBloomPrePassLightCollisionEffectUpdater | | | | | 33 D |

Prism's 38 dropped FloatLocalScaleEffects are referenced by nothing, on PC too: dropping them changes nothing.
No GameObject carries more than one of these components.

## What each does, and whether the PS4 can have it

**Possible: they move, scale or switch objects, nothing else.** Each one is a `FloatFxGroupEffectTarget`, which the PS4
has (`SetValue` / `TriggerValue(groupId, elementId, value)`, called by `FloatFxGroupEffect` from the map's float fx
events):
- `FloatLocalScaleEffect`: `localScale = startScale * clamp(value, bounds)` for each of its transforms. Its `Awake`
  keeps the *last* transform's scale as `startScale` for all of them (a PC quirk; copy it).
- `SwitchGameObjectEffectTarget`: value ≈ 0 shows object 1 and hides object 2, otherwise the reverse.
- `SwitchGameObjectArrayEffectTarget`: of `(threshold, gameObject)` pairs, shows the last one whose threshold the
  value reaches and hides the others.
- `RotateToTargetEffect`: `localRotation = slerpUnclamped(start, start * euler(target), value)`.

**Not possible: they need shader features the PS4's shaders don't have.** Environment bundles contain no shaders:
materials use the shared `Custom/SimpleLit`, and the PS4's build of it is older:
- **Cube's moving grid.** `TextureProcessor3D` animates a 3D texture with compute shaders (`_LookupTexture3D`).
  `GridElementController` gives each grid element its pivot and index in the grid
  (`_LookupGridObjectSpacePivot`, `_LookupGridElementIndex`). The `FloatTextureProcessor3D…` targets swap the grid
  materials and set the animation's parameters. The grid materials draw it with the `TEXTURE3D_LOOKUP` /
  `TEXTURE3D_EMISSION` keywords. The PC's `sharedassets` has these keywords (19 and 2 times); the PS4's has none.
  So Cube's grid can't move on the PS4 the way it does on PC. PS4 shaders can't be rebuilt (no PS4 shader
  compiler). Later (step 17, 2026-12-26) the plugin moved the cubes themselves, computing the texture on the CPU
  (`docs/grid.md`).
- **Coldplay's SDF glow.** `SDFArrayManager` sends the `SDFPoint` positions to the shaders every frame
  (`_SDFPointArray`), and `FloatSDFPointScaleEffect` sizes them. The materials draw them with
  `_EMISSION_TEXTURE_SOURCE_SDF` and `_SDF…` properties, which the PS4's `SimpleLit` lacks (0 against 2 and 5
  on PC).

**Possible, low value:**
- `MaterialPropertyBlockPanStutter` (Rock Mixtape 2) makes scrolling textures stutter and jump, at random, by
  writing texture offsets (`_EmissionTex_ST`, `_MainTex_ST`, …) into material property blocks every frame. The PS4
  shaders have the panning properties, so it could be copied. But the textures already scroll smoothly without it,
  and it needs per-frame work in the plugin.

**Nothing to do:**
- `TubeBloomPrePassLightCollisionEffectUpdater` (Prodigy) is a PC-only optimisation: one batched job does every laser's
  raycast. On the PS4, `TubeBloomPrePassLightCollisionEffect` raycasts in its own `Update`, and Prodigy's effects
  convert to it. Only `_useScale` / `_scaleTransform` are lost, the same as from 1.44.1, which had no updater.

## Approach for the possible four: plugin-driven stubs (implemented: `src/effects.c`)

The converter already turns the effects into `FloatFxGroupEffectCollectionTarget` stubs with empty arrays. These are
PS4 classes that receive the events and do nothing with them. Building on that:
1. **Converter:** writes each stub's data into `environment.json`: the class and its parameters (bounds, thresholds,
   angles), keyed by the stub's GameObject's place in the scene. Its referenced transforms and GameObjects are
   described the same way.
   - A place is the path of sibling indices from the scene root, not names, because names repeat.
   - It is computed from the `Transform`s' `m_Children` order.
2. **Plugin:** hooks `FloatFxGroupEffectCollectionTarget.SetValue` and `.TriggerValue` (rva 0x01C7DC60, 0x01C7DCD0).
   - For a stub with an empty array: on the first call it works out the stub's place, from its transform's sibling
     indices up to the root. It then looks the place up in the loaded environments' tables and resolves the
     references, the same way from the scene's root objects.
   - It caches the result per object and applies the effect with Unity calls through the IL2CPP bridge: `localScale`,
     `localRotation`, `SetActive`.
   - Anything else (a real collection target, or a stub without data) goes to the original method.
   - The start scale or rotation is read at resolve time. That is the first event, before any change.

This costs one table per environment and a hook on two small methods. It needs nothing from CustomMaps, and a game
without ported environments never reaches it: the PS4's own environments have no empty collection targets.

## Expected result

- Coldplay: its 96 scaling parts and 38 switched parts work. The SDF glow stays off.
- Prism: its 161 scaling parts work.
- Cube: its 149 scaling parts and 3 switches work. The grid stays still: Cube remains the weakest port.
- Rock Mixtape 2: its 3 rotating parts work. No texture stutter.
