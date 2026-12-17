#pragma once
// Registers the converted environments with the game (PLAN.md step 7). The game builds its EnvironmentsListModel once
// at start, from every EnvironmentInfo asset (EnvironmentsAsyncInstaller.InstallBindings -> new
// EnvironmentsListModel(list)). The constructor hook loads our bundles (once) and adds our EnvironmentInfoSOs to that
// list before the original runs, so ordering, the name map and the override list all include them. CustomMaps looks
// names up in that model later.
//
// The game loads environment scenes through Addressables by scene name (GameScenesManager ->
// ZenjectSceneLoader.LoadSceneFromAddressablesAsync / Addressables.LoadSceneAsync), which only knows the game's
// catalog. So the plugin answers AddressablesImpl.GetResourceLocations (where loading by key looks the key up) for
// our scene names (PLAN.md step 8) with a location for the scene, provided by Addressables' SceneProvider, with the
// game's bundles it uses (environment.json ps4Bundles) as dependencies, located in the game's catalog. Our own bundles
// are already loaded by then. (Adding a resource locator to Addressables instead crashed the game in the menu.)

// Installs the hook. Call on the game's main thread, from the bridge's ready callback, after game_lookup().
// Returns 0 on success.
int loader_install(void);
