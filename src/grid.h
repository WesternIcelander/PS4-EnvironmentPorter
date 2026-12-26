#pragma once
// Cube's moving grid (PLAN.md step 17, docs/grid.md). On PC, TextureProcessor3D runs compute shaders that fill a
// 6x6x6 texture every frame, and the grid's cubes (GridElementController) move, turn, scale and glow by that texture
// in their vertex shader (TEXTURE3D_LOOKUP). The PS4 has neither, so this file does the same on the CPU: it computes
// the texture's 216 cells, and gives each cube the transform and glow its vertex shader would give it.
// The converter writes the data into environment.json "effects": texProcessor, gridElement, and the three targets
// the map's events drive (tpParam, tpPreset, tpSwitch, as stubs that effects.c passes on).

#include <stdint.h>

#include "json.h"

// Reads the grid entries of environment.json's "effects" array for g_envs[env]. Returns 1 if the environment has a
// grid, 0 if not, -1 (logged) if its entries are malformed: the grid then stands still.
int grid_read(int env, const JsonNode *effects);

// Is `key` (an entry of "effects") one of the grid's kinds?
int grid_kind(const JsonNode *entry);

// Does any environment have a grid?
int grid_any(void);

// The grid target at that place of g_envs[env]'s scene: a handle > 0, or 0 if none.
int grid_target(int env, const uint16_t *path, int depth);

// A target's SetValue / TriggerValue (both do the same).
void grid_value(int handle, float value);

// Every frame of a level (AudioTimeSyncController.Update), with the song time.
void grid_update(float song_time);
