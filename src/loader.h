#pragma once
// Registers the converted environments with the game (PLAN.md step 7). The game builds its EnvironmentsListModel once
// at start, from every EnvironmentInfo asset (EnvironmentsAsyncInstaller.InstallBindings -> new
// EnvironmentsListModel(list)). The constructor hook loads our bundles (once) and adds our EnvironmentInfoSOs to that
// list before the original runs, so ordering, the name map and the override list all include them. CustomMaps looks
// names up in that model later.

// Installs the hook. Call on the game's main thread, from the bridge's ready callback, after game_lookup().
// Returns 0 on success.
int loader_install(void);
