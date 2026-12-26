# Cube's moving grid (PLAN.md step 17)

The Cube environment (`GridEnvironment`) has three walls of 6×6 cubes (216) that turn, move and glow in waves. On
PC (1.47.0) two things do it, and the PS4 has neither:

- **`TextureProcessor3D`** (a class the PS4 lacks). Every `LateUpdate` it dispatches one compute-shader kernel per
  channel (A–D) into a 6×6×6 float texture. The kernel and its parameters come from the active preset (11 presets ×
  4 channels).
- **The cubes' material.** The Cube2D materials (SimpleLit with `TEXTURE3D_LOOKUP`, a keyword the PS4's SimpleLit
  doesn't have) read their cube's cell of that texture in the vertex program and move the cube by it.

The plugin does both on the CPU instead (`src/grid.c`). It computes the 216 cells and gives each cube's own
transform the turn, scale and shift its vertex program would give it. It also gives the cube's glow the factor its
fragment program would apply, through the cube's `MaterialPropertyBlockController`. So there are no compute shaders
and no 3D-lookup material on the PS4. This differs from the plan's first wording ("own `ComputeShader` objects", "a
grid material with 3D lookups"): 216 cells are cheap on the CPU, and a transform is exact for this vertex program.

## What the converter writes

The classes are dropped (`TextureProcessor3D`, `GridElementController`) or stubbed (the three effect targets), like
step 13's. Their data goes into `environment.json` `effects`:

| Entry | From | Data |
|---|---|---|
| `texProcessor` | TextureProcessor3D | `size` (rows, columns, depth); `active` preset; `presets` (11 × 4 × [kernel, texture, speed, spatialScale, phase, param1, param2, outputOffset]); `textures` (the 16 input textures' red channel: `w`, `h`, `values` 0..1); `materials` (the lookup values of each Cube2D material with `TEXTURE3D_LOOKUP`, by name) |
| `gridElement` | GridElementController | `renderer` (the cube, CubeSource), `pivot`, `mpb` (places); `id` (its cell); `material` (its material's name at the start); `pivot0` (the pivot in the cube's object space, as Awake computes it, from the scene's transforms) |
| `tpParam` | FloatTextureProcessor3DParameterEffectTarget | `parameter` (0 kernel … 7 offset), `channel`, `min`, `max` |
| `tpPreset` | FloatTextureProcessor3DPresetEffectTarget | `min`, `max` |
| `tpSwitch` | FloatTextureProcessor3DMaterialSwitchEffectTarget | `materials` (names), `elements` (the cubes' places), `index` (start), `min`, `max` |

The input textures (6×6 RGB24, linear) are read from the PC bundle's `.resS`; only the red channel goes into the
file, as numbers. The 30 Cube2D materials are the same apart from their `_Lookup*` values, so a material switch
only changes which lookup values a cube follows: the renderer's material stays.

## The kernels

All 12 of PC's `ComputeKernel`s, from the compute shader's bytecode (scratch notes only, not in the repo).
uv = (cell + 0.5) / size, t = song time, and every result is saturated:

| Kernel | Value |
|---|---|
| Constant | offset/2 + 1/2 |
| Texture | the texture's red at (uv.xy + (p1, p2) − ½)·2^(−0.332·scale) + ½ (0 outside 0..1) = s; \|speed/10\|·(1 − 2s) + s + offset |
| PlanarWave, CylindricalWave, SphericalWave | cos((d + phase)·scale·4π + speed·t)/2 + offset + ½, d = distance along / from the axis / from the centre |
| PerlinNoise3D | value noise (hash: frac(p·0.1031), times its dot with (17.13, 17.31, 17.97), frac of the product): noise(1.5·uv + (sin 0.7t, cos 0.7t, sin 0.35t))·noise(scale·uv)/2 + offset + ½ |
| Ramp3D, SplitPlane | a ramp / smoothstep across a plane through the grid, its direction by p1 and p2 |
| WaveRipple, RectRipple | a ring (sphere / square) of waves between two smoothsteps |
| TextureMaskMult, TextureMaskAdd | the texture's red on three planes (xy, xz, yz), multiplied / added |

The direction of the plane kernels is (cos b·sin a, sin b, cos a·cos b), a = p1·π, b = p2·π/2.

## The cubes

With c = 2·cell − 1 (the cell's four channels), the lookup vertex program moves vertex v (object space) to

  Rz(θ)·(S·v) + (g − 1)·(0.001 − pivot) + D

- S = maxScale^(c·scaleMapping);
- θ = (c·rotationMapping)·rotationMultiplier·2π, counterclockwise about z;
- g = radialScale^(c·radialMapping), so the radial term is a shift away from the pivot, not a scale;
- D = xyzScale·(c·xMapping, c·yMapping, c·zMapping).

That is a uniform scale, a turn about z and a shift, so the plugin sets the cube's local transform to the scene's
times them: position + R₀·(S₀⊙shift), R₀·Rz(θ), S₀·S. The fragment program multiplies the emission by
(c·emissiveMapping + 1)·emissiveModulationStrength/2; the plugin sets `_EmissionBrightness` (which the PS4 variants
with an emission texture read) to that times the material's value in the cube's property block. Cubes whose material
has no lookup (Cube2DStatic, 108 of them) stay as they are.

## The targets

As PC's classes: value v → lerp(min, max, (v + 1)/2), clamped.
- Parameter targets write into the active preset at once (PC keeps an "intention" and writes it in the next
  `LateUpdate`). The kernel is RoundToInt(|x|), clamped to 0..11; the texture is (int)|x|.
- The preset target sets the active preset to RoundToInt(|x|).
- The switch target picks material RoundToInt(|x|), clamped to the list.

Both games' `FloatFxGroupEffectManager` send every non-trigger group a 0 when the level starts. That zeroes channel
A of preset 0 (the kernel becomes Constant), on PC as on the PS4. Motion starts once the map selects another preset.

## Run time

`grid_update` runs after `AudioTimeSyncController.Update`, with its `_songTime`. It finds the scene by name
(`SceneManager.GetSceneByName`, its one root). When the scene first appears, it resolves the 216 cubes (transform,
property-block controller, start transform) and resets the presets, the active preset and the switches to the
scene's values. Each frame after that it computes the cells and updates the cubes whose cell or material changed.

## Checked (2026-12-26)

Checked on the console with the PC project's test map "EP test Cube", against its 1.47.0 shots
(`../EnvironmentPorter/out/tests/cube-grid-1.47.0/`):

- **Motion.** A planar wave turns the front wall's columns one after another (preset 2 from 10 s). PC's 12 s shot
  shows the right columns turning and the left ones at rest (θ = 180°). An offline run of the same formulas gives
  that, and the console showed the wave at 10.7–11 s.
- **Accuracy.** The transform reproduces the vertex formula to 1e-15 (scratch check).
- **Health.** No crash, and the log shows 216 of 216 cubes found.

Not the same as PC:
- The cubes' own shading. Their emission-mask pattern looks like a chevron on the PS4 and a bar on PC, even with
  the grid still. That comes from the SimpleLit variant the PS4 picks for these materials, not from the grid.
- A seek (FPFC's `seek`) doesn't replay the map's FX events, so the preset after a seek can differ from a straight
  run.
