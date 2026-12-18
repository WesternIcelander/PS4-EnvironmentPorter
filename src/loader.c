#include "loader.h"

#include <stdio.h>
#include <string.h>

#include "bridge/hook.h"
#include "crashlog.h"
#include "envs.h"
#include "game.h"
#include "log.h"
#include "unitylog.h"

typedef void (*ctor1_fn)(void *self, void *arg, const MethodInfo *mi);
static ctor1_fn orig_env_ctor;

static int g_loaded;                    // the bundles have been loaded (or tried)
static void *g_infos[ENVS_MAX];         // our EnvironmentInfoSOs, by g_envs index (NULL if it failed)
static uint32_t g_handles[ENVS_MAX * (ENV_BUNDLES + 1)];
static int g_handle_count;

static void keep(void *obj)
{
    if (obj && g_handle_count < (int)(sizeof(g_handles) / sizeof(g_handles[0])))
        g_handles[g_handle_count++] = il2cpp.gchandle_new(obj, false);
}

static void *invoke(const MethodInfo *m, void *obj, void **args, const char *what, const char *env)
{
    char err[256];
    void *r = bridge_invoke(m, obj, args, err, sizeof(err));
    if (err[0])
        LOG("%s: %s threw: %s", env, what, err);
    return r;
}

static int name_is(void *info, const char *name)
{
    char buf[64];
    Il2CppString *s = info ? *(Il2CppString **)((uint8_t *)info + EIS_SERIALIZED_NAME) : NULL;
    return s && strcmp(bridge_string_utf8(s, buf, sizeof(buf)), name) == 0;
}

// Loads an environment's bundles and its EnvironmentInfoSO (blocking: the request getters wait for the load).
static void *load_env(const EnvEntry *e)
{
    void *info_bundle = NULL;
    for (int i = 0; i < e->bundle_count; i++) {
        char path[320];
        snprintf(path, sizeof(path), "%s/%s", e->dir, e->bundles[i]);
        void *args[1] = {il2cpp.string_new(path)};
        void *req = invoke(g_game.AssetBundle_LoadFromFileAsync, NULL, args, "AssetBundle.LoadFromFileAsync",
                           e->serialized_name);
        void *bundle = req ? invoke(g_game.AssetBundleCreateRequest_get_assetBundle, req, NULL,
                                    "AssetBundleCreateRequest.assetBundle", e->serialized_name)
                           : NULL;
        if (!bundle) {
            LOG("%s: %s didn't load", e->serialized_name, e->bundles[i]);
            return NULL;
        }
        keep(bundle);
        LOG("%s: loaded %s", e->serialized_name, e->bundles[i]);
        if (i == e->info_bundle)
            info_bundle = bundle;
    }
    void *args[2] = {il2cpp.string_new(e->info_asset), bridge_type_object(g_game.EnvironmentInfoSO)};
    void *req = invoke(g_game.AssetBundle_LoadAssetAsync, info_bundle, args, "AssetBundle.LoadAssetAsync",
                       e->serialized_name);
    void *info = req ? invoke(g_game.AssetBundleRequest_get_asset, req, NULL, "AssetBundleRequest.asset",
                              e->serialized_name)
                     : NULL;
    if (!info || !il2cpp.class_is_assignable_from(g_game.EnvironmentInfoSO, bridge_object_class(info))) {
        LOG("%s: no EnvironmentInfoSO at %s", e->serialized_name, e->info_asset);
        return NULL;
    }
    if (!name_is(info, e->serialized_name)) {
        LOG("%s: the EnvironmentInfoSO has another serialized name", e->serialized_name);
        return NULL;
    }
    keep(info);
    return info;
}

// Adds our EnvironmentInfoSOs to the constructor's argument, if it's a List<EnvironmentInfoSO> (as the installer's).
static void add_to_list(void *list)
{
    Il2CppClass *k = bridge_object_class(list);
    const char *kname = k ? il2cpp.class_get_name(k) : "null";
    const MethodInfo *add = k && strcmp(kname, "List`1") == 0 ? il2cpp.class_get_method_from_name(k, "Add", 1) : NULL;
    if (!add) {
        LOG("EnvironmentsListModel built from a %s, not a List: environments not added", kname);
        return;
    }
    int added = 0;
    for (int i = 0; i < g_env_count; i++) {
        if (!g_infos[i])
            continue;
        // The game's own environment of the same name wins (and a duplicate key would throw in the constructor).
        Il2CppArray *items = *(Il2CppArray **)((uint8_t *)list + LIST_ITEMS);
        int size = *(int32_t *)((uint8_t *)list + LIST_SIZE), dup = 0;
        for (int j = 0; j < size && !dup; j++)
            dup = name_is(bridge_array_data(items)[j], g_envs[i].serialized_name);
        if (dup) {
            LOG("%s: the game has it already, not added", g_envs[i].serialized_name);
            continue;
        }
        void *args[1] = {g_infos[i]};
        char err[256];
        bridge_invoke(add, list, args, err, sizeof(err));
        if (err[0])
            LOG("%s: List.Add threw: %s", g_envs[i].serialized_name, err);
        else
            added++;
    }
    LOG("EnvironmentsListModel: %d environments added", added);
}

// The location of a bundle of the game, from the game's Addressables catalogs (its key is the bundle file name).
static void *game_bundle_location(void *impl, const char *bundle, int verbose)
{
    void *locators = *(void **)((uint8_t *)impl + ADDRESSABLES_IMPL_LOCATORS);
    if (!locators)
        return NULL;
    Il2CppArray *items = *(Il2CppArray **)((uint8_t *)locators + LIST_ITEMS);
    int n = *(int32_t *)((uint8_t *)locators + LIST_SIZE);
    for (int i = 0; i < n; i++) {
        void *locator = *(void **)((uint8_t *)bridge_array_data(items)[i] + LOCATOR_INFO_LOCATOR);
        Il2CppClass *k = bridge_object_class(locator);
        const MethodInfo *locate = k ? il2cpp.class_get_method_from_name(k, "Locate", 3) : NULL;
        if (!locate)
            continue;
        void *found = NULL;
        void *args[3] = {il2cpp.string_new(bundle), NULL, &found};
        char err[256];
        Il2CppObject *ok = bridge_invoke(locate, locator, args, err, sizeof(err));
        if (verbose)
            LOG("locator %d/%d (%s): Locate(%s) %s, %s", i, n, il2cpp.class_get_name(k), bundle,
                err[0] ? err : ok && *(uint8_t *)il2cpp.object_unbox(ok) ? "true" : "false",
                found ? il2cpp.class_get_name(bridge_object_class(found)) : "no list");
        if (err[0] || !ok || !*(uint8_t *)il2cpp.object_unbox(ok) || !found)
            continue;
        // IList<IResourceLocation>, an array or a List: the first one (a bundle has one location).
        const char *lname = il2cpp.class_get_name(bridge_object_class(found));
        size_t ln = strlen(lname);
        if (ln > 2 && strcmp(lname + ln - 2, "[]") == 0) {
            if (il2cpp.array_length((Il2CppArray *)found) > 0)
                return bridge_array_data((Il2CppArray *)found)[0];
        } else if (strcmp(lname, "List`1") == 0 && *(int32_t *)((uint8_t *)found + LIST_SIZE) > 0) {
            return bridge_array_data(*(Il2CppArray **)((uint8_t *)found + LIST_ITEMS))[0];
        }
    }
    return NULL;
}

static void *g_scene_map; // our ResourceLocationMap: scene name -> location (not added to Addressables)

// Builds the scene locations. Returns the number registered.
static int register_scenes(void)
{
    void *impl = NULL;
    if (!bridge_static_field(g_game.Addressables, "m_AddressablesInstance", &impl) || !impl) {
        LOG("Addressables not initialized: scenes not registered");
        return 0;
    }
    char err[256];
    void *map = il2cpp.object_new(g_game.ResourceLocationMap);
    keep(map);
    int32_t capacity = ENVS_MAX;
    void *ctor_args[2] = {il2cpp.string_new("EnvironmentPorter"), &capacity};
    bridge_invoke(g_game.ResourceLocationMap_ctor, map, ctor_args, err, sizeof(err));
    if (err[0]) {
        LOG("ResourceLocationMap: %s", err);
        return 0;
    }
    int registered = 0;
    for (int i = 0; i < g_env_count; i++) {
        const EnvEntry *e = &g_envs[i];
        if (!g_infos[i])
            continue;
        Il2CppArray *deps = il2cpp.array_new(g_game.IResourceLocation, (uintptr_t)e->ps4_bundle_count);
        int missing = 0;
        for (int d = 0; d < e->ps4_bundle_count; d++) {
            void *loc = game_bundle_location(impl, e->ps4_bundles[d], d == 0);
            if (!loc) {
                LOG("%s: the game's catalog has no %s", e->serialized_name, e->ps4_bundles[d]);
                missing++;
                continue;
            }
            bridge_array_set_ref(deps, (uintptr_t)(d - missing), loc);
        }
        if (missing) // a shorter array without the gaps
        {
            Il2CppArray *all = deps;
            deps = il2cpp.array_new(g_game.IResourceLocation, (uintptr_t)(e->ps4_bundle_count - missing));
            for (int d = 0; d < e->ps4_bundle_count - missing; d++)
                bridge_array_set_ref(deps, (uintptr_t)d, bridge_array_data(all)[d]);
        }
        void *loc = il2cpp.object_new(g_game.ResourceLocationBase);
        void *args[5] = {il2cpp.string_new(e->scene_name), il2cpp.string_new(e->scene_path),
                         il2cpp.string_new("UnityEngine.ResourceManagement.ResourceProviders.SceneProvider"),
                         bridge_type_object(g_game.SceneInstance), deps};
        bridge_invoke(g_game.ResourceLocationBase_ctor, loc, args, err, sizeof(err));
        if (!err[0]) {
            void *add_args[2] = {il2cpp.string_new(e->scene_name), loc};
            bridge_invoke(g_game.ResourceLocationMap_Add, map, add_args, err, sizeof(err));
        }
        if (err[0]) {
            LOG("%s: scene location: %s", e->serialized_name, err);
            continue;
        }
        LOG("%s: scene %s registered, %d of %d game bundles as dependencies", e->serialized_name, e->scene_name,
            e->ps4_bundle_count - missing, e->ps4_bundle_count);
        registered++;
    }
    g_scene_map = map;
    return registered;
}

// AddressablesImpl.GetResourceLocations(object key, Type type, out IList<IResourceLocation> locations): our scene
// names come from our map, everything else from the game's catalogs.
typedef bool (*get_locations_fn)(void *self, void *key, void *type, void **locations, const MethodInfo *mi);
static get_locations_fn orig_get_locations;
static const MethodInfo *g_map_locate;
static Il2CppClass *g_string_class;

// Diagnostics: the names of all loaded asset bundles, one line.
static void log_loaded_bundles(void)
{
    char err[256];
    Il2CppArray *all = (Il2CppArray *)bridge_invoke(g_game.AssetBundle_GetAllLoadedAssetBundles_Native, NULL, NULL, err,
                                                    sizeof(err));
    if (err[0] || !all) {
        LOG("loaded bundles: %s", err[0] ? err : "null");
        return;
    }
    int n = (int)il2cpp.array_length(all);
    char line[3000];
    int len = snprintf(line, sizeof(line), "%d loaded bundles:", n);
    for (int i = 0; i < n && len < (int)sizeof(line) - 80; i++) {
        Il2CppObject *b = (Il2CppObject *)bridge_array_data(all)[i];
        Il2CppString *s = b ? (Il2CppString *)bridge_invoke(g_game.Object_get_name, b, NULL, err, sizeof(err)) : NULL;
        char name[64] = "?";
        if (s)
            bridge_string_utf8(s, name, sizeof(name));
        len += snprintf(line + len, sizeof(line) - len, " %s", name);
    }
    LOG("%s", line);
}

static bool hook_get_locations(void *self, void *key, void *type, void **locations, const MethodInfo *mi)
{
    if (g_scene_map && key && bridge_object_class(key) == g_string_class) {
        char name[64];
        bridge_string_utf8((Il2CppString *)key, name, sizeof(name));
        for (int i = 0; i < g_env_count; i++) {
            if (!g_infos[i] || strcmp(name, g_envs[i].scene_name) != 0)
                continue;
            void *found = NULL;
            void *args[3] = {key, type, &found};
            char err[256];
            Il2CppObject *ok = bridge_invoke(g_map_locate, g_scene_map, args, err, sizeof(err));
            if (!err[0] && ok && *(uint8_t *)il2cpp.object_unbox(ok) && found) {
                LOG("%s: scene location given to Addressables", g_envs[i].serialized_name);
                log_loaded_bundles();
                crashlog_install(); // again: modules loaded since, and the game may have put its own handlers back
                *locations = found;
                return true;
            }
            LOG("%s: no scene location for type %s: %s", g_envs[i].serialized_name,
                type ? "given" : "null", err[0] ? err : "not found");
        }
    }
    return orig_get_locations(self, key, type, locations, mi);
}

static void hook_env_ctor(void *self, void *list, const MethodInfo *mi)
{
    if (!g_loaded) {
        g_loaded = 1;
        unitylog_start();
        int ok = 0;
        for (int i = 0; i < g_env_count; i++)
            ok += (g_infos[i] = load_env(&g_envs[i])) != NULL;
        LOG("loaded %d of %d environments", ok, g_env_count);
        if (ok)
            LOG("%d scenes registered with Addressables", register_scenes());
        log_loaded_bundles();
    }
    if (list)
        add_to_list(list);
    orig_env_ctor(self, list, mi);

    // Check: the model finds each of ours by name.
    Il2CppArray *all = *(Il2CppArray **)((uint8_t *)self + ELM_ENV_INFOS);
    LOG("EnvironmentsListModel: %d environments", all ? (int)il2cpp.array_length(all) : -1);
    for (int i = 0; i < g_env_count; i++) {
        if (!g_infos[i])
            continue;
        void *args[1] = {il2cpp.string_new(g_envs[i].serialized_name)};
        void *found = invoke(g_game.EnvironmentsListModel_GetEnvironmentInfoBySerializedName, self, args,
                             "GetEnvironmentInfoBySerializedName", g_envs[i].serialized_name);
        LOG("%s: lookup by name %s", g_envs[i].serialized_name,
            found == g_infos[i] ? "finds ours" : found ? "finds another" : "finds nothing");
    }
}

int loader_install(void)
{
    g_map_locate = il2cpp.class_get_method_from_name(g_game.ResourceLocationMap, "Locate", 3);
    g_string_class = il2cpp.class_from_name(il2cpp.get_corlib(), "System", "String");
    if (!g_map_locate || !g_string_class)
        return 1;
    uintptr_t addr = (uintptr_t)g_game.EnvironmentsListModel_ctor->methodPointer;
    if (!hook_install("EnvironmentsListModel::.ctor", addr, (void *)hook_env_ctor, (void **)&orig_env_ctor))
        return 1;
    addr = (uintptr_t)g_game.AddressablesImpl_GetResourceLocations->methodPointer;
    return hook_install("AddressablesImpl::GetResourceLocations", addr, (void *)hook_get_locations,
                        (void **)&orig_get_locations)
               ? 0
               : 1;
}
