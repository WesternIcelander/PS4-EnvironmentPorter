# Our own PS4 shaders (PLAN.md step 16)

The converter can write Unity 2022.3 `Shader` objects for the PS4 player around GPU programs built from our own
sources (`shaders/`). No program or data of either game goes in. The formats below were worked out from the PS4
game's shaders (`docs/recon/custom-shaders.md` has the recon); the tools in `tools/shaders/` read the dump at run time
and print only names and numbers.

## Building programs

`node tools/shaders/build.js` builds `shaders/` with LLVM 18 in the `ps4-goldhen-build` image (GFX7, `bonaire`) into
`converter/data/ps4-shaders.json`, which the converter ships. `--check` fails when the JSON is older than a source; the
converter tests check the same.

- `*.vert.ll`, LLVM IR vertex programs. The function's VGPR arguments are what the fetch shader loads (position in
  v[4:6] and so on); the build puts the call to the fetch shader, `s_swappc_b64 s[0:1], s[0:1]`, in front.
- `*.frag.ll`, LLVM IR pixel programs. Each is built twice, `.frag16` (colour exported as 16-bit pairs) and `.frag32`
  (32-bit); the game picks one by the render target's format.
- `*.s`, GCN assembly (the first, solid-colour programs).
- `common.ll` is appended to every IR program: matrix helpers, sampling, exports. The build expands
  `%x = interp %ij, %prim, <attr>, <channel>` (LLVM wants those two as constants, so a function can't take them).
- A `; ps4: {json}` line in each source describes what it binds: vertex inputs (Unity channel, VGPR, size), builtin
  constant buffers, exports; pixel textures, constant buffers with their members, interpolants.

## User data (where a program finds its resources)

As the game's compiler lays it out (`userData()` in `converter/lib/ps4shader.js`):

- **Vertex:** fetch shader s[0:1], vertex buffer table s[2:3], constant buffers at s4 and s8. More constant buffers
  go in a table that an extended user data pointer at s[12:13] points to.
- **Pixel, no textures:** constant buffers at s0, s4, ...
- **Pixel with textures:** first texture s[0:7], its sampler s[8:11]; then either one constant buffer at s12, or the
  pointer at s[12:13] with the other textures, their samplers and the constant buffers in its table. The primitive
  mask (m0 for interpolation) comes in the SGPR after the user data.

## The Shader object

One pass, one subprogram per stage in tier 3 (`m_ShaderRequirements` 33, platform 11), `m_ShaderIsBaked`. The
compressed blob has four entries: vertex parameters, pixel parameters, vertex program, pixel program.

- **Parameter entry:** constant buffers (name, size, members: name, type, rows, columns, matrix flag, array size,
  offset; then structs), then bindings: `name, 1, slot, 0` for a constant buffer, `name, 0, texture, sampler, 4` for
  a texture.
- **Program entry:** magic `0x0c0a75ba`, type (26 vertex, 27 pixel), keywords, then records: vertex tag 0 (plus empty
  1 and 2) and a tail of the channel mask and (channel, vertex component) pairs; pixel tags 3 and 4 (fp16 and 32-bit
  export) and 8 zero bytes.
- **Sony program** (each record): prefix, `Shdr` header, stage registers (resource counts, export and input
  semantics, the user data slots), the code, a footer, and the **reflection data**.

## Reflection data: required

Without it our vertex program drew garbage on the console (2026-12-26): Unity matches the mesh's channels to the
inputs through it. Layout (`reflection()`): header (buffer count, 0, element count, sampler count, inputs | outputs
<< 8, 0, string table size); buffers, textures first (`<name>.t`, kind `0x00030102`), then constant buffers (kind
`0x006a0416`); elements; samplers (`0, 0, index, <name>.s`: the index is the third word, as in the game's records); attributes (components - 1 | class << 8 | semantic index << 16 |
position << 24; class 0x24 generic, 0x2e position, 0x38 render target), with their semantic names; then the strings.
Names are self-relative offsets.

## Console checks (Paradise in Coldplay, 2026-12-26)

- Solid colour, our vertex and pixel programs, everything written by `ps4shader.js`: correct shapes and colour.
  UnityPerDraw works in the per-variant blob or in the pass's common parameters.
- Without reflection: garbage geometry.
- Textured (LLVM IR): the dome showed its noise texture with its tiling; a constant-buffer colour in the same shader
  was right. Alpha is bloom in this game: alpha 1 over a large area washes it out white.

Not yet: stereo instancing variants for the headset (only FPFC tested), keywords, the replacement shaders themselves.

## Pitfalls found with the first real replacement (Coldplay's dome, 2026-12-26)

- **Records must be 4-byte aligned.** Every one of the game's 87,870 program records is; the reflection's string table is
  zero-padded. An odd-length record (the strings happened to make one) makes the game drop the shader, and something
  else draws the object white with full bloom. `reflection()` pads.
- **Pixel input semantics are 16-bit, two to a dword** (two interpolants: `0x0010000f`), like the vertex exports. One
  dword per input only happened to work for a single input.
- **Linear colour space, on both.** The game and PC 1.47.0 both render in linear space (PC: `QualitySettings.
  activeColorSpace` is Linear). So a port computes exactly what PC's shader does: Unity linearizes colour properties on
  both, the GPU decodes each sRGB texture by its own flag when sampling, and the result goes out linear. (A fog colour of
  0.1 showing as about 25/255 on PC and 92/255 from our first program was PC linearizing the property, not gamma
  rendering; the ports computed in gamma space until the fix below.)
- **Bloom.** Alpha is the bloom amount, written as PC's shader computes it. (A 0.3 scale the gamma-space ports needed,
  because their brighter values washed the dome out white, went with the fix below.)
- **Values that read 0 may be the environment's own.** Coldplay drives the dome's `_EmissionBrightness` and
  `_EmissionGradientPosition` with `FloatArrayMaterialPropertyEffectTarget`s (a PS4 class, run by the game). Early in a
  song they are 0, so the dome is dark there on PC too. Material floats do reach the constant buffer (checked with a
  made-up property).
- Debugging: copy a fragment program, export the value to look at as the colour (alpha 0), and point the material at
  a shader built from it. Bisect the program interface the same way (one change per run).

## 3D textures and Coldplay's spheres (2026-12-26)

- A texture in a program's interface can be `{ "name", "dim": 3 }`. The game's bindings give dimensions as 4 (2D),
  6 (3D), 8 (cube); the reflection kinds are `0x00030102`, `0x00030103`, `0x00030104`; the resource slots' flags are 3
  for every kind. `Texture3D` has no `m_IsPreProcessed` on the PS4: the player lays the PC data out itself. Coldplay's
  32×32×256 RGB24 noise loads that way and samples right (checked with a program that exports the sample).
- `sdfgradient.frag.ll` (the spheres): the SDF points from the global `_SDFPointArray`, 3D noise in world space, the
  same gradient as the dome.
  PC's `SDFArrayManager`, which sets the points every frame, isn't on the PS4 yet, so only the noise lights them.
- Their vertex displacement (`simplelitdisp.vert.ll`; effects drive `_DisplacementStrength` on all 32 spheres) samples
  the 3D texture in the vertex stage. Vertex user data with a texture, as the game's (`Custom/NoteLW`): texture s[4:11],
  table pointer s[12:13], the table holding the other textures, every sampler, then the constant buffers. Vertex
  inputs go at v4, v8, v12, v16 (a 4-register block each, as in the game). Unity's vertex channels: 0 position,
  1 normal, 2 tangent, 3 colour, 4+ uvs. The sphere mesh has no colours (PC reads white), so the program takes none.
- On the console at 0:39 and 1:24: geometry right, the colours follow PC's (yellow/red, then magenta/teal), harder
  banded than PC's, and every sphere lit where PC dims some (the SDF points, still unset on the PS4).

## SDF points and granularity multipliers (Coldplay, 2026-12-26)

- **SDF points.** On PC, `SDFArrayManager.Update` sets the global `_SDFPointArray` every frame to
  `(position, sqrtRadius)` of its three `SDFPoint`s, and `FloatSDFPointScaleEffect` sets a point's `sqrtRadius` to
  `clamp(value, 0, 10)` (it starts at 1; the serialized `_radius` is unused). The PS4 has neither class. The converter
  writes `sdfArray` (the points' places) and `sdfScale` (point, bounds) entries; the plugin does the manager's work after
  `AudioTimeSyncController.Update` (hooked only when an environment has an `sdfArray`) with
  `Shader.SetGlobalVectorArray`. The points sit under `LightGroupTranslation*Transform`s, so they move.
- **Granularity.** PC's `FloatArrayMaterialPropertyEffectTarget` sets `clamp(value * _granularityMultiplier, bounds)`;
  the PS4's class has no multiplier. Coldplay uses 0.25 on `_SDFNoiseScale` (32 targets), 10 on `_TimeOffset` (32) and
  0.02 on `_DisplacementStrength` (4). Without it the spheres' noise was 4 times too fine (narrow hard bands). The
  converter writes `granularity` entries (place, property, multiplier) for targets whose multiplier isn't 1; the plugin
  hooks `SetValue`/`TriggerValue`, looks the target up once by instance id and multiplies the value.
- Console (Paradise at 1:50): the spheres show PC's broad, smooth colour bands.

## The rest of Coldplay (2026-12-26)

Every SimpleLit and CustomParticles material of Coldplay now has a shader of ours (`converter/lib/ownshaders.js`):

| Materials | Shader | Programs |
|---|---|---|
| Hemisphere, HemisphereRBW (dome) | SimpleLit Gradient | simplelit, gradient |
| SpheresWithNoise(RBW) | SimpleLit SDF Gradient | simplelitdisp, sdfgradient |
| SpheresFlat | SimpleLit SDF | simplelitdisp, sdf |
| LasersSpheresFlat | SimpleLit SDF Static | simplelit, sdf |
| Ribbons*WithNoise(RBW) | SimpleLit SDF Gradient Masked | ribbondisp, sdfmask |
| Ribbons*Flat | SimpleLit SDF Masked | ribbondisp, sdfmaskflat |
| BGBakedBloom (background) | SimpleLit Masked Distortion | simplelit, bgbloom |
| RunwayNoise | CustomParticles Masked Distortion | particles, runway |
| ParticleStars | CustomParticles Stars | stars, stars |

- **Ribbons:** the SDF emission through two scrolling masks (the first added, the second `lerp(1, m, intensity)`, per
  channel: x scales the colour, y is the gradient position), displaced along their vertex colours (`* 2 - 1`) by a 2D
  mask. Their meshes have no second UV set, which PC's displacement reads: it gets 0 there, so a ribbon moves as one.
- **LasersSpheresFlat** has `DIFFUSE`, which adds `_Color * (1 - _Metallic) * lights`; its `_Color` is black, so the flat
  SDF shader draws it exactly (`accepts`: only with a black `_Color`). It has no `_VERTEXMODE_DISPLACEMENT`: the plain
  vertex program.
- **Background:** a distorted emission texture through a mask, animated by `_Time` (no `_CUSTOM_TIME_FREEZE`).
- **Runway:** main texture and two masks read as red, all scrolling, the main texture distorted.
- **Stars** (added after Siggi spotted them, 2026-12-26): each star is a quad of a sparkle sprite (the main texture's
  alpha). Its two masks are read through the mesh's second UV set, whose `y` is a value per star, so each star twinkles on
  its own row of the scrolling masks and mostly shows as a faint dot. The PS4's CustomParticles has no
  `SECONDARY_UVS_MASK` variant: the nearest one dropped the masks and drew every star as its full sprite. A light event
  (ID 350) drives `_Color`, so in bright sections (Paradise's intro) they show as sparkles, as on PC. The mesh has no
  vertex colours (read as white), so `VERTEX_COLOR` is left out.
- **Colour spaces:** see "Linear colour space" above: the shaders compute in linear space, as PC's.
- **Bloom fog:** with `ENABLE_BLOOM_FOG` (which the game sets; half the PS4's own SimpleLit variants have it) PC fades
  each object toward `_BloomPrePassTexture` at its screen position by distance and height (`@fogAmount`,
  `@bloomFog` in `common.ll`); the runway's alpha fades instead. Without it, the dome's underside and the lower ribbons
  stayed dark where PC shows the haze. The vertex programs export the screen position as PC's do (`@fogParam`).
  `_BloomPrePassTexture`, `_CustomFogAttenuation`, `_CustomFogOffset`, `_CustomFogTextureToScreenRatio` and
  `_BaseColorBoost` are globals: in the programs' reflection but not properties (a material value would hide them).
- Console (Paradise, 0:39 and 1:48 against PC): the blue and golden haze, the dome, spheres and ribbons match closely.
  Left: the runway is a harder white than PC's soft gradient. Stars (Paradise, 0:09 and 0:44 against PC): match.

## Sampler indices (2026-12-26)

Siggi found a short glow on PC's spheres at Paradise 0:36 that the PS4 lacked, and the spheres' colours differed
(lime where PC has coral and pink).

- **The pulse** is the spheres' `_TimeOffset` (light groups 34/35, x10 granularity) ramping 0 to 3 at 0:36.9-37.5
  (read on PC with a scratch copy of the reference driver). It shifts the 3D noise, and so the gradient colour. The
  PS4 received the same values (plugin log), and debug programs showed the time offset, world position and noise
  reaching the shader.
- **Cause:** every sampler of ours clamped. Our reflection wrote a sampler's index in the first word of its entry;
  the game's records have it in the third (`0, 0, index, name`). The spheres look up their gradient at
  `x = noise * 2.75`, which needs the texture's repeat; clamped, every sphere read the gradient's last colour and the
  time offset changed nothing. (Wrapping x in the program by hand showed PC's colours, which pointed at the sampler.)
- **Fix:** `reflection()` writes the index in the third word. Console (Paradise 0:35-0:48): the spheres show PC's
  coral, pink and yellow-purple, and the unmodified program needs no wrapping of its own. Every texture that repeats
  (the ribbons' scrolling masks, the runway's, the stars') is affected the same way.

## Linear colour space fix (2026-12-26)

Siggi found the ribbons much darker than on PC (videos of both). PC's ribbons have a bright cyan line along each edge;
ours were a dull teal without it.

- **Ruled out, on the console with debug programs (see Debugging above):** the textures are bound, the UVs and the mask
  constants (`_ST`, `_InputUvMultiplier`) arrive, the masks vary across the ribbon as they should. The values the
  effects drive (`_EmissionTexColor`, `_SDFNoiseIntensity`, `_SDFNoiseScale`, `_EmissionGradientPosition`) match
  what PC has at the same song time (read on PC with a scratch copy of the PC project's reference driver that dumps the
  renderers' property blocks). PC also sets `_EmissionColor` on them, which its variant doesn't read. Bloom alpha alone
  changed nothing visible.
- **Cause:** PC renders in linear space, and the ports computed in gamma space (they took colours and sRGB samples back
  to gamma and converted the result to linear). Every product and saturate then comes out darker, e.g. PC shows an
  emission of 0.5 × gradient at about 0.73 × gradient^0.45, the port at 0.5 × gradient.
- **Fix:** the conversions (`@toGamma`, `@gammaIf`, `@toLinear`) are gone, and with them the converter's `<slot>_SRGB`
  floats and colour space checks. The 0.3 bloom scale is gone too (alpha 1 no longer washes anything out).
- Console (Paradise at 0:49, 1:00 and 2:49 against PC): the spheres are PC's pink and coral (they were yellow-green),
  the dome glows magenta, green and yellow as on PC, and the ribbons show their bright edges around a see-through middle.
  The edges are less brilliant than PC's (the first-person view sits closer than PC's reference camera, too).

## Stereo instancing (VR)

On the headset the game draws both eyes in one pass with `STEREO_INSTANCING_ON`: every draw is two instances, and the
game's programs have that variant. A shader without it would draw both instances with the mono matrices into the first
eye's layer. Each shader of ours therefore has two variants per stage, written as the game's shaders are (checked
against Custom/SimpleStencil and Custom/UnlitSpectrogram):

- **Shader object:** `m_KeywordNames` the game's four (`STEREO_INSTANCING_ON`, `UNITY_SINGLE_PASS_STEREO`,
  `STEREO_MULTIVIEW_ON`, `STEREO_CUBEMAP_RENDER_ON`; state mask 0–3), each stereo program entry naming
  `STEREO_INSTANCING_ON` (without it the game drew the mono programs: our shaders showed in the left eye only); per stage the mono sub-program (no keywords,
  requirements 33) and the stereo one (keyword 0, requirements 4075); blobs: the parameters (mono vertex, mono pixel,
  stereo vertex, stereo pixel), then the programs in the same order.
- **Vertex program:** the eye is the instance id's low bit (v3, so `VGPR_COMP_CNT` 3); clip = `unity_StereoMatrixVP[eye]`
  (`UnityStereoGlobals` 384, bound where the mono program binds `UnityPerFrame`, read per vertex as 16-byte elements
  24 + 4 eye + column); the eye goes out as pos1 z, the render target layer (`SPI_SHADER_POS_FORMAT` 0x44,
  `PA_CL_VS_OUT_CNTL` 0x01240000, an `S_RENDER_TARGET_INDEX` output in the reflection).
- **Constant buffers:** in the stereo programs `UnityPerCamera` has no `_WorldSpaceCameraPos` (`_ProjectionParams` at 64,
  size 128); the camera position for the fog is `unity_StereoWorldSpaceCameraPos[0]` (`UnityStereoGlobals` 1024), as
  the game's stereo pixel programs read it.
- **Bloom fog per eye:** the pre-pass is rendered from between the eyes; the fog's screen x moves by
  `(eye * 2 - 1) * _StereoCameraEyeOffset` (the eye in mono: `unity_StereoEyeIndex`, UnityPerFrame 0x150), as PC's
  and the game's programs.
- **Build:** `tools/shaders/build.js` makes each IR program's stereo variant (`<name>/stereo`) by renaming its calls
  (`@worldToClip` → `@worldToClipStereo`, `@exportPos`, `@fogParam`, `@eyeIndex`, `@fogAmount`) and its constant
  buffers; the sources stay one per program.
- **Headset:** checked by Siggi on 2026-12-26 (Paradise in Coldplay): both eyes.

## Brightness from the lights (2026-12-26)

Coldplay's spheres flash at Paradise 0:37 and its ribbons are brighter on PC because the light events set
`_EmissionGradientIntensity` (it multiplies the gradient colour): PC's `MaterialPropertyBlockColorSetter` sends the
light colour's alpha there (spheres 1.5, 2.5 at the flash; circle ribbons 4; spiral ribbons 0). The PS4's setter has no
such field, so the material's 1 stayed. The shaders already read the property; the converter and the plugin now carry
the field over (`docs/conversion.md`, `src/setters.c`). Found on PC by holding `_TimeOffset` and `_EmissionColor`
constant, which didn't stop the flash, and then dumping the per-renderer block's other members.

## Halloween2: probe-lit materials (PLAN.md step 18, 2026-12-27)

- Its trees, pumpkins, pumpkin faces and house (7 SimpleLit materials) are lit only by the baked reflection probe: PC's
  variant reads two global cubemaps, `_ReflectionProbeTexture1`/`2` (set by the game's `BakedReflectionProbe`, a PS4 class
  too), and turns each of their six channels into a light's colour through `_LightProbeLightBakeIdA`-`F` (globals the
  lights set): `min(p, 0.5) * id.rgb + (max(p - 0.5, 0) * id.a)^2`. No directional diffuse. The PS4's nearest variant
  adds diffuse and drops the emission mask: flat grey trees, faces in the wrong colour.
- `shaders/probelit.vert.ll` (and `probelitpacked.vert.ll` for MESH_PACKING: a vertex is drawn only where
  `|colour.g - _MeshPackingId| <= 0.1`) export the world normal and compute the emission and mask coordinates per vertex
  (affine in uv and time). The four pixel programs are wrappers that `tools/shaders/probelit.js` writes from one template
  around `@probeLight`, `@probeLitColor` and `@probeFog` (common.ll): the mask added, multiplied or absent; white boost or
  plain emission; height fog softened by distance (HEIGHT_FOG_DEPTH_SOFTEN) or not.
- Cubemaps: `@sampleCubeL` turns the direction into face coordinates in [1, 2] and the face index (`llvm.amdgcn.cube*`),
  as Mesa does, for `image_sample_l` on a cube resource (binding dimension 4 in the program's interface).
- Globals (the probe textures, bake ids, `_BaseColorBoost`) are in the constant buffer but not in the Shader's properties,
  so the game's global values reach them.
- The camera position comes from `@camPos`, which the build renames to `@camPosStereo` (UnityStereoGlobals) in the
  stereo programs, like `@fogAmount`.
- Debugging found the pumpkin texture dark on purpose: the faces are separate meshes (HalloweenPumpkinsLight).

## Rock Mixtape 2: crowd flashlights and waterfalls (PLAN.md step 18, 2026-12-27)

- The red dots and rectangles floating below the stage on PC are the crowd's 300 flashlights
  (`FlashlightCrowd_RockMixtapeTwo`, light id 400): a SimpleLit material whose colour is an emission texture that
  `MaterialPropertyBlockColorSetter` tints through `_EmissionTexColor`. The PS4's nearest variant has no
  `_EMISSIONTEXTURE_SIMPLE`, so they drew black. `shaders/flashlight.frag.ll` (with `probelit.vert.ll`) computes PC's
  variant: the reflection probe with box projection (`_ReflectionProbePosition`, `_ReflectionProbeBoundsMin`/`Max`, set
  by the PS4's `BakedReflectionProbe` too) and the plain probe math (no precise saturation steps), ambient, the emission,
  and the bloom fog. It reuses `@probeChannel`, `@probeSat`, `@probeFog` and the probe-lit constant buffer.
- The waterfalls' transparent layer (CustomParticles): the main texture on the mesh's second UVs, distorted, with two
  scrolling red masks added to its alpha, and fog that lerps the colour to the bloom pre-pass (`_FOGTYPE_LERP`).
  `shaders/particlesuv2.vert.ll` and `waterfall.frag.ll`. The PS4's nearest variant multiplied the masks and dropped
  the distortion and second UVs (a flat pink sheet).
- Their opaque layer (SimpleLit): `shaders/waterfallopaque.vert.ll` exports a world tangent frame (bitangent from
  `unity_WorldTransformParams.w` at UnityPerDraw 0x9c); `waterfallopaque.frag.ll` does the normal map, specular from the
  five directional lights, the box-projected probe and the distorted emission with mask and white boost. The lights are
  the globals the game's `LightManager` sets: `_DirectionalLightDirections`/`Positions`/`Colors` (float4[5]) and
  `_DirectionalLightRadii` (float[5], padded to 16 bytes); the PS4's constructor allocates 5 of each, as PC does.
- llc spilled SGPRs to scratch (which our programs can't have) at 102 SGPRs; full-precision divisions take an SGPR pair
  each, so `waterfallopaque.frag.ll` divides with `fdiv afn` (reciprocal and multiply). `tools/shaders/asm.js` now
  keeps llc's listing when a program needs scratch.

## Hip Hop Mixtape 2: fence and dice (PLAN.md step 18, 2026-12-27)

- The fence (`SpectogramFence`) glowed white: the PS4's nearest SimpleLit variant adds `_EMISSIONTEXTURE_SIMPLE`, and the
  material has no `_EmissionTex`, so the default white texture lit it. PC's variant has no emission at all: directional
  diffuse, the probe (not box-projected) dimmed by a rim term scaled with camera distance (DIRECTIONAL_RIM ENABLE_RIM_DIM),
  dirt occlusion and distance darkening, on a packed mesh.
- The floating dice (`Cube`) drew white: no MESH_PACKING on the PS4 (every packed part drawn with this material) and
  occlusion from a texture the material doesn't have. PC's variant: as the fence without occlusion or darkening, lit on
  both sides (`_BothSidesDiffuseMultiplier` where the light is behind), plus the emission texture with white boost.
- `tools/shaders/fence.js` writes `fence.frag.ll` and `dice.frag.ll` from one template; both use `fence.vert.ll`.
  PC computes the rim per vertex; ours does it per pixel, where the build gives stereo programs the camera position
  (`@camPos` is only renamed in pixel programs). NOISE_DITHERING's +-0.5/255 blue noise is left out.
