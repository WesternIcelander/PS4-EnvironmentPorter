# Recon: custom PS4 shaders (PLAN.md step 15)

The question: can the converter ship new shader programs that behave like 1.47.0's, without Sony's SDK, for the
materials the PS4's stripped `SimpleLit` and `CustomParticles` draw wrong (Coldplay's background, Cube's moving grid,
the dropped red-as-alpha and gradient features of step 14)?

**Answer: yes.** On 2026-12-26 a pixel shader of our own ran on the console, in a converted environment. Building the
real thing is a project of its own, estimated at the end and planned as PLAN.md steps 16 and 17. Nothing of either game's shader code is in the repo. The
tools in `tools/shaders/` read the PS4 dump when they run, and print sizes and counts only.

## The console test

`tools/shaders/solid-test.js`:
- copies `Custom/Glowing` from the PS4's sharedassets into Coldplay's converted scene bundle, as a new Shader
  object in the scene's `.sharedAssets` file (path id 7700000000000000001);
- replaces the code of all 64 of its pixel programs with ours: 4 `v_mov_b32` of constants, 2
  `v_cvt_pkrtz_f16_f32` for the 16-bit record, the program's own `exp`, and `s_endpgm`;
- sets the pass state to opaque (blend One Zero, ZWrite on, ZTest LEqual);
- points the three sphere materials at it.

Results on the console (Paradise, 0:36):
- **(0, 0, 1, 1):** flat discs with a strong blue glow. Beat Saber reads alpha as bloom.
- **(0, 0.5, 1, 0):** flat sky-blue discs, no glow: exactly the colour the code writes.

The game didn't crash, and nothing else in the scene changed. The footer's hashes and CRC were left as they were, so
neither Unity nor the PS4's graphics library checks them.

The vertex programs were the game's own, so this proves the pixel side only. A release can't ship them either: see
"What a release needs".

Environment bundles may carry their own shaders, as the PS4's own environments do: Billie's scene has `Custom/Rain`
and `Custom/CloudsLitTransparent`, BTS's has `Custom/CloudsOpaque`. Unity loads them like any other object.

## How Unity 2022.3's PS4 player stores a program

The `Shader` object: `m_ParsedForm` (passes, state, keywords, sub-programs), plus `compressedBlob`, LZ4 segments
with their offsets and lengths. This is the same as on PC (platform 11 = PS4).
- Segment 0 starts with an index (count, then 12 bytes per entry: offset, length, segment).
- Each sub-program's `m_BlobIndex` picks an entry. `m_GpuProgramType` is 26 for vertex programs, 27 for pixel
  programs.

An entry (`tools/shaders/ps4program.js`):
- **Unity header:** magic `0x0c0a75ba`, the program type, 16 zero bytes, then the keywords (count; per keyword its
  length and the name, aligned to 4).
- **Records:** a u32 with the size of the rest, then five records (tag, size, data):
  - tag 0: the vertex program; 1 and 2 are empty in every entry seen;
  - tags 3 and 4: the pixel program, compiled twice, once exporting colour as 16-bit pairs (`exp … compr`) and once
    as 32-bit values. The game picks one by the render target's format.
- **A Sony program:**
  - a 36-byte prefix: magic `0xa5fe0400`, two hashes, flags (`0x03000101` pixel, `0x03000100` vertex), a size;
  - Sony's shader binary: header `Shdr` v7.2, the stage's register values (GPR counts, pixel input enables, export
    formats), and the code;
  - the `OrbShdr` footer: code length, input-usage slots, hashes and CRC. This is the layout the open PS4 emulators
    (shadPS4, GPCS4) read;
  - PSSL reflection: constant buffers (`__GLOBAL_CB__`, `Props`) and their members with offsets, textures, samplers,
    and the output semantics, all by name.
  - The code starts with `s_mov_b32 vcc_hi, <literal>` and is plain GCN of the PS4's generation (GFX7, like AMD's
    Bonaire).
- **Code sizes** appear in the prefix, the `Shdr` header (pixel: the low half of its 4th word) and the footer. A
  longer program must update them, and the record and entry sizes. Seen by comparing programs that differ by 8
  bytes; not yet tried on the console (the test fitted into the old code's space).

## The toolchain

**LLVM 18 is already in this repo's build image** (`ps4-goldhen-build`).
- **Assembly:** `llvm-mc -arch=amdgcn -mcpu=bonaire` assembles GFX7 code. Its encodings match the hand-encoded test
  instructions.
- **Compiling:** `llc -march=amdgcn -mcpu=bonaire` compiles a pixel shader written in LLVM IR (`amdgpu_ps`, constant
  buffer descriptor in user SGPRs, `s.buffer.load`, `cvt.pkrtz`, `exp.compr`) into code shaped like the PS4's own:
  the same buffer loads, packing and export.
- There is no open compiler from HLSL or PSSL to the PS4's conventions, so the shaders would be written in LLVM IR,
  or generated as IR by a small Node script. That suits the handful needed.
- No Sony SDK is involved: the output is our own code, wrapped in a format worked out from the game's programs and
  the emulators' notes.

## The narrower fallbacks

- **Patching an existing compiled program** (a texture channel, a mask multiply): proven to work in place.
  - It can't ship: the PS4's programs are game content, and the user's PC has only the PC's DXBC.
  - It could only happen on the user's side: the plugin patching shaders at run time (Unity keeps the blob in native
    memory, out of IL2CPP's reach), or the app reading the PS4's bundle from the console (inside the game's encrypted
    package; reachable only while it is mounted).
  - Both are harder than writing our own programs.
- **Pairing existing vertex and fragment programs into a new variant:** this only helps where the missing keyword
  combination is split across existing programs. The features step 14 lacks (masks read from red with two masks,
  gradient emission in `SimpleLit`, 3D-texture lookups) aren't in any PS4 program, so pairing gains nothing.

## What a release needs, and an estimate

Every byte of a shipped shader must come from our code. The converter (or a data file of ours) would write:
1. **The Shader object:** our own `m_ParsedForm`, with properties, one pass, state from material properties as
   `CustomParticles` does, and keywords for the few variants needed. **2–3 days**, including a writer for the entry
   and the Sony wrapper (prefix, `Shdr` register values, footer, reflection).
2. **Our own vertex program:** position from the object-to-world and view-projection matrices in Unity's
   constant buffers, plus UVs, vertex colour, world position and the fog values as parameters.
   - The vertex inputs come through buffer descriptors named by the input-usage slots. This is the least known part.
   - The game's 64-instruction `Custom/Glowing` vertex program and its 7 input slots are the model.
   - **3–5 days.**
3. **Each replacement pixel program,** compared with 1.47.0 at the same song times:
   - a gradient-emission `SimpleLit` stand-in (Coldplay's dome, spheres and ribbons, without step 14's move to
     `CustomParticles`);
   - a `CustomParticles` stand-in that reads masks from red with two masks (the runway, keeping its scrolling noise);
   - Coldplay's background, once its material is identified;
   - **2–4 days each.**
4. **Cube's moving grid** also needs compute shaders (TextureProcessor3D draws a 6×6×6 texture), a `ComputeShader`
   object format not looked at here, dispatching from the plugin, and a grid material with 3D-texture lookups.
   **2–3 weeks**, apart from the rest.

Total for items 1–3: about **2–4 weeks**. The risk is mostly in item 2 (vertex input conventions, instancing and the
stereo variants the game may ask for) and in finding Unity's binding rules for textures and samplers from the
reflection data. One failed program costs a game crash, not a broken console: the crash rule covers it.
