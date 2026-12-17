#include "loader.h"

#include <stdio.h>
#include <string.h>

#include "bridge/hook.h"
#include "envs.h"
#include "game.h"
#include "log.h"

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

static void hook_env_ctor(void *self, void *list, const MethodInfo *mi)
{
    if (!g_loaded) {
        g_loaded = 1;
        int ok = 0;
        for (int i = 0; i < g_env_count; i++)
            ok += (g_infos[i] = load_env(&g_envs[i])) != NULL;
        LOG("loaded %d of %d environments", ok, g_env_count);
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
    uintptr_t addr = (uintptr_t)g_game.EnvironmentsListModel_ctor->methodPointer;
    return hook_install("EnvironmentsListModel::.ctor", addr, (void *)hook_env_ctor, (void **)&orig_env_ctor) ? 0 : 1;
}
