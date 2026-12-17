# PS4 layouts (PLAN.md step 1)

`converter/data/ps4-layouts.json` is the converter's target: the serialized layouts of Beat Saber for PS4 (CUSA12878
2.04, Unity 2022.3.33f1, platform 31). It ships with the tool, so users never read anything from their console.

**Structure only** (Siggi's decision 2, PLAN.md): type trees (type and field names, sizes, flags), Unity's common
type-tree strings, script class names with their MonoScript CAB and path id, CAB → bundle file names, and the
object ids (class id, path id) of the PS4's asset bundles. No values, assets or code.
`converter/test/layouts.test.js` (`npm test` in `converter/`) fails on anything else.

- `extract.js` (dev only) writes it from `../GameDump/CUSA12878-patch0`:
  `node tools/layouts/extract.js --unity-dump <2022.3.33f1.json>`.
  - CapsuleCollider (136), Texture3D (117) and ComputeShader (72) have no type tree in any PS4 bundle (nor in
    `Media/`, which has no type trees at all). They come from Unity's own dump,
    [AssetRipper/TypeTreeDumps](https://github.com/AssetRipper/TypeTreeDumps) `InfoJson/2022.3.33f1.json`, after the
    script checks that the dump matches all 56 classes the PS4 bundles have, and its common strings match the PS4
    player's. Their type hash is `null`: the hash depends only on the tree (identical trees have identical hashes in
    Unity 6 and 2022.3), but the algorithm isn't known. The writer will write zeros; whether the PS4 then still reads
    them correctly is checked with Prodigy/RockMixtape2 (CapsuleCollider) and Coldplay (Texture3D).
- `coverage.js [<PC Beat Saber folder>]` checks the file against a PC install: per missing environment, the classes
  and script classes without a PS4 layout. Run it when PC updates.

Findings (2026-12-17):
- 138 non-empty PS4 bundles, 207 serialized files: 56 Unity classes, 1,044 MonoScripts (1,043 with a layout), no
  managed reference types, 24k objects in the 89 asset CABs. 2.2 MB.
- Unity class layouts don't depend on the platform: PC 1.40.8 (also 2022.3.33f1) has the same 56 trees as the PS4.
- PC 1.44.2: every Unity class the 8 environments use has a layout. The only scripts without one are the 14 classes
  the PS4 build lacks (`docs/recon/environments.md`, "Scripts"). HipHopMixtape2, Halloween2026 and Halloween2 are
  fully covered.
