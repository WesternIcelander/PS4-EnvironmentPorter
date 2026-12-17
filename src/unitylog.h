#pragma once
// Copies Unity's log messages (Debug.Log, and the engine's own errors and warnings: missing scripts, shaders, failed
// loads) into the plugin's log, so problems with converted environments show up on a retail console, where Unity's
// output goes nowhere. Hooks Application.CallLogCallback, which the engine calls for every message once a handler is
// registered; registers an empty one.

// Hook: call from the bridge's ready callback, after game_lookup(). Returns 0 on success.
int unitylog_install(void);
// Registers the handler (managed code must be running: call on the main thread, e.g. from a game hook).
void unitylog_start(void);
