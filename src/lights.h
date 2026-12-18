#pragma once

// Raises the game's highest light id. The PS4 game's LightWithIdManager holds ids up to 500 (kMaxLightId) and doesn't
// check them: a light with a higher id makes it write past its arrays, and the game crashes as the level starts.
// Environments made for later game versions use higher ids (Halloween2026: up to 538).
// Returns 0 if the limit was raised.
int lights_install(void);

#define LIGHTS_MAX_ID 2000
