#pragma once
// The converted environments on the console: /data/beatsaber/environments/<SerializedName>/, each with the bundles
// and environment.json the PC converter wrote (converter/convert.js; format in docs/conversion.md, Output).

#define ENVS_DIR     "/data/beatsaber/environments"
#define ENVS_MAX     32
#define ENV_BUNDLES  4
#define ENV_PS4_DEPS 16

typedef struct {
    char serialized_name[64];
    char scene_name[64];
    char scene_path[192];                       // the scene's path in its bundle (Packages/.../X.unity)
    char dir[160];                              // ENVS_DIR "/" folder
    char bundles[ENV_BUNDLES][96];              // ours, in load order (file names in dir)
    int bundle_count;
    char ps4_bundles[ENV_PS4_DEPS][112];        // the PS4 game's bundles ours reference
    int ps4_bundle_count;
    char info_asset[192];                       // the EnvironmentInfoSO's container path in bundles[info_bundle]
    int info_bundle;
} EnvEntry;

extern EnvEntry g_envs[ENVS_MAX];
extern int g_env_count;

// Reads every environment folder. Skips (and logs) folders with a missing or bad environment.json or missing
// bundles. Returns the number found; 0 if the folder is missing or empty.
int envs_scan(void);
