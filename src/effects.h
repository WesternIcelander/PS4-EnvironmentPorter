#pragma once
// The effect targets the PS4 game lacks but can run: FloatLocalScaleEffect, SwitchGameObjectEffectTarget,
// SwitchGameObjectArrayEffectTarget and RotateToTargetEffect (docs/recon/missing-classes.md). The converter turns
// each into an empty FloatFxGroupEffectCollectionTarget (a PS4 class) and writes its data into environment.json
// ("effects", by the place of its GameObject in the scene). This file hooks that class's SetValue / TriggerValue and,
// for a stub it has data for, does what the PC class does.

#include "json.h"

// Reads environment.json's "effects" array (may be NULL) for g_envs[env]. Replaces what that slot had. Returns the
// number of effects, or -1 (logged) if the array is malformed: the environment then runs without them.
int effects_read(int env, const JsonNode *effects);

// Hooks the stub's methods. Call once the game lookups are done. Returns 0 on success.
int effects_install(void);
