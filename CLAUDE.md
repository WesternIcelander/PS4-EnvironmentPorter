# CLAUDE.md

EnvironmentPorter brings the environments the PS4 version of Beat Saber (CUSA12878, patch 2.04) lacks to the PS4, from a
PC install the user owns. Two parts, both in this repo:

- **PC side** (Node, no Python): converts the environment bundles of the user's PC install (Unity 6) into bundles the
  PS4 game (Unity 2022.3.33f1) can load, and puts them on the console under `/data/beatsaber/environments/`.
- **PS4 side**: a GoldHEN plugin, `environmentporter.prx`, that loads the converted bundles, adds their
  `EnvironmentInfoSO`s to the game's `EnvironmentsListModel` and makes the game load their scenes.

This was step 14 of CustomMaps (`../CustomMaps/PLAN.md`); Siggi gave it its own repo on 2026-12-17.

## Start here

- **The feasibility check is done:** `docs/recon/environments.md`. It covers:
  - the 8 missing environments;
  - the Unity versions;
  - the bundle format;
  - dependencies on the PS4's shared bundles;
  - layout differences;
  - PS4 texture tiling;
  - the script classes the PS4 lacks.

  The scripts that produced it are in `tools/analysis/`. `unityfs.js` reads bundles and type trees, and is the
  basis for the converter. Run `tools/analysis/commonstrings.js` first.
- **Suggested first goal:** a proof of concept with HipHopMixtape2Environment. It needs no script class the PS4
  lacks, and a map in Siggi's library uses it (`5580e (No One Knows - FeudBoy_YT, …)`).
  1. Convert it.
  2. Load it from the plugin.
  3. Play that map in it on the console.
- **`PLAN.md` is the roadmap** (agreed with Siggi 2026-12-17), with his decisions: public release, PS4 layouts shipped
  as a structure-only layouts file (no copyrighted game content), missing classes dropped first and implemented later.

## Where things are

- PC game (latest, 1.47.0 build 38915, Unity 6000.3.19f1): `D:\Software\SteamLibrary\steamapps\common\Beat Saber`.
  Its `BeatSaberVersion.txt` says 1.44.2: a mod manager wrote it in July and it is stale. The real version is
  PlayerSettings.bundleVersion in `Beat Saber_Data/globalgamemanagers` (what `app/lib/pcinstall.js` reads).
  - Bundles: `Beat Saber_Data/StreamingAssets/aa/StandaloneWindows64/`.
  - Catalog: `aa/catalog.json`.
- Older PC versions (BSManager): `D:\Software\BSManager\BSInstances\`.
  - 1.40.x is Unity 2022.3.33f1, the same as the PS4, but has none of the missing environments.
  - 1.44.1 is Unity 6000.0.40.
- PS4 game files:
  - Use only `../GameDump/CUSA12878-patch0/` (`Media/StreamingAssets/aa/PS4/` has the bundles; many are 0-byte
    placeholders). The `app0` files are the v1.00 base game.
  - IL2CPP dump: `../Analysis/CUSA12878-2.04/il2cpp/redux/cs/il2cpp.cs`. File offset = VA + 0x4000 in
    `Il2cppUserAssemblies.prx`.
- Decompiled PC sources: `../Analysis/PC-1.40.6/` (vanilla), `../Analysis/PC-1.40.8-mods/`, `../Analysis/Heck/`.
- Custom maps for testing: Siggi's PC library, `D:\Software\BSManager\SharedContent\SharedMaps\CustomLevels`. The
  console has the same library in `/data/beatsaber/CustomLevels/`.

## CustomMaps

CustomMaps (`../CustomMaps`, submodule `external/CustomMaps`) loads custom levels.
- **Name lookup:** it resolves each level's environment names with
  `EnvironmentsListModel.GetEnvironmentInfoBySerializedName` when it builds the Custom Levels pack, about 15 s into
  the game start. An unknown name falls back to `DefaultEnvironment`, as on PC.
- **Timing:** ported environments must be in `EnvironmentsListModel` before then. Otherwise their maps get the
  default environment.
- **The plugin must not depend on CustomMaps for loading.** Built-in levels never use these environments, so without
  CustomMaps it should load and stay harmless.
- **Its API:** it may use CustomMaps' API through `external/CustomMaps/src/custommaps.h`: prx exports found with
  `custommaps_find`, and a mod menu button with `custommaps_add_menu_button`.
- **API changes:** CustomMaps is unreleased, so its API can change without fallbacks. If you need a new
  interface, ask the CustomMaps session (it owns that repo, its plan and rules) or Siggi. Then move the
  submodule here.

## Rules

- **No game files in git, and none shared.** Each user converts their own PC install. Converted bundles, extracted
  assets and anything copied from either game stay out of the repo (`.gitignore` has `out/` and `*.bundle`).
  Analysis notes (names, counts, layouts) are fine.
- Python is not installed on this machine. Write the PC side and helper scripts in Node (or PowerShell).
- In Git Bash, prefix `docker` commands with `MSYS_NO_PATHCONV=1`, or bind-mount paths get mangled.
- **The shared bridge:** the IL2CPP bridge, the detour and the Dockerfile live in the shared repo
  `goldhen-il2cpp-bridge`.
  - Submodule `external/goldhen-il2cpp-bridge`; working copy `../Shared`, also used by CustomMaps, FPFCMode,
    BeatSaverDownloader and Chroma. See its README.md.
  - For the build setup, copy `../BeatSaverDownloader`'s `Makefile` and `docker/build.sh`, and build with
    `docker/build.sh SHARED=../Shared`.
  - Edit and commit in `../Shared`, then move the submodule (`git submodule update --remote`) and commit that here.
  - Keep it free of project-specific code, and run its host test (`tests/host/run.sh`) after changing `hook.c`.
- **The plugin must not depend on FPFCMode** (`../FPFCMode`, a first-person testing aid).
- **Commits** (Siggi, 2026-12-26):
  - Each step of the plan gets at least one commit, and may get more: commit whenever a piece of it works and
    makes sense on its own.
  - Name the step in the message, then push (Siggi, 2026-12-17: push after commits).
  - Push `../Shared` first if the submodule moved.
- **Keep going** (Siggi, 2026-12-26): continue with the plan's next piece of work without waiting for Siggi to say
  "continue". Stop only for decisions that are his to make.
  - **Never start the release step** (step 18 now, or whichever step releases) or any part of it without Siggi's
    okay. That includes tags, GitHub releases, packages and anything published.
- **Testing on the console** (PS4 MCP tools; the shared rules in `../CLAUDE.md` cover the PS4 lock and crashes):
  quit test levels once checked; don't play them to the end.
- Custom scores must never be uploaded to PSN.
