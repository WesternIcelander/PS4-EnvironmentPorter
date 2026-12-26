// EnvironmentPorter: loads environments converted from the user's PC install (converter/convert.js) and makes the
// game use them (GoldHEN plugin). Works without CustomMaps (built-in levels never use these environments, so it then
// does nothing visible) and never depends on FPFCMode.

#include <stdint.h>
#include <string.h>

#include <GoldHEN.h>
#include <orbis/libkernel.h>

#include "bridge/il2cpp_bridge.h"
#include "crashlog.h"
#include "custommaps.h"
#include "effects.h"
#include "envs.h"
#include "game.h"
#include "lights.h"
#include "setters.h"
#include "loader.h"
#include "unitylog.h"
#include "log.h"

#define attr_public __attribute__((visibility("default")))
// GoldHEN calls the plugin entry points with a misaligned stack; realign so -O2 SSE stores do not fault.
#define attr_entry __attribute__((force_align_arg_pointer))
#define attr_module_hidden __attribute__((weak)) __attribute__((visibility("hidden")))

attr_public const char *g_pluginName = "environmentporter";
attr_public const char *g_pluginDesc = "Environments from the PC version for Beat Saber (CUSA12878)";
attr_public const char *g_pluginAuth = "Siggi";
attr_public uint32_t g_pluginVersion = EP_VERSION;

#define GAME_TITLE_ID "CUSA12878"

static volatile int g_lookups_failed = -1;

// Runs on the game's main thread right after il2cpp_init returns, before any managed code.
static void on_runtime_ready(void)
{
    crashlog_install();
    g_lookups_failed = game_lookup();
    if (g_lookups_failed == 0 && unitylog_install() != 0)
        LOG("Unity log hook failed (Unity's messages won't be in this log)");
    if (g_lookups_failed == 0)
        lights_install(); // without it, environments with light ids above 500 crash the game
    if (g_lookups_failed == 0 && effects_install() != 0)
        LOG("effects: hooks failed (the environments run without their effects)");
    if (g_lookups_failed == 0 && setters_install() != 0)
        LOG("colour setters: hook failed (lights don't set the brightness of Coldplay's spheres and ribbons)");
    if (g_lookups_failed == 0 && loader_install() != 0) {
        LOG("hooking EnvironmentsListModel failed");
        g_lookups_failed = 1;
    }
}

static void *attr_entry main_thread(void *arg)
{
    // The environments first (file reads only): with none, the plugin doesn't touch the game at all.
    // Then the bridge, before il2cpp_init runs.
    int have_bridge = envs_scan() > 0 && bridge_start(120 * 1000, on_runtime_ready);
    if (g_env_count == 0)
        LOG("no environments: staying idle");
    else if (!have_bridge)
        LOG("IL2CPP bridge unavailable: staying idle");
    else if (!bridge_wait_ready(120 * 1000))
        LOG("IL2CPP not ready: staying idle");
    else if (g_lookups_failed != 0)
        LOG("%d game lookups or hooks failed: staying idle", g_lookups_failed);
    else
        LOG("ready: %d environments, loaded when the game builds its environment list", g_env_count);

    // Only reported: the plugin doesn't need CustomMaps (custom levels are what use these environments).
    custommaps_api_version_fn cm = (custommaps_api_version_fn)custommaps_find("custommaps_api_version");
    if (cm)
        LOG("CustomMaps: API version %d", cm());
    else
        LOG("CustomMaps: not loaded (custom levels won't use the environments)");
    LOG("main thread done");
    scePthreadExit(NULL);
    return NULL;
}

int32_t attr_public attr_entry plugin_load(int32_t argc, const char *argv[])
{
    struct proc_info info;
    memset(&info, 0, sizeof(info));
    int have_info = sys_sdk_proc_info(&info) == 0;
    // Only touch the log file inside the game, so other titles never truncate it.
    if (!have_info || strcmp(info.titleid, GAME_TITLE_ID) == 0)
        log_open();
    if (have_info) {
        LOG("loaded v%x (%s) into %s %s pid=%d", EP_VERSION, EP_GIT_REV, info.titleid, info.version, info.pid);
        if (strcmp(info.titleid, GAME_TITLE_ID) != 0) {
            LOG("not %s, staying idle", GAME_TITLE_ID);
            return 0;
        }
    } else {
        LOG("loaded v%x (%s), sys_sdk_proc_info failed", EP_VERSION, EP_GIT_REV);
    }

    OrbisPthread thread;
    int rc = scePthreadCreate(&thread, NULL, main_thread, NULL, "ep_main");
    if (rc != 0)
        LOG("scePthreadCreate failed: 0x%x", rc);
    return 0;
}

int32_t attr_public attr_entry plugin_unload(int32_t argc, const char *argv[])
{
    LOG("unloaded");
    return 0;
}

int32_t attr_module_hidden module_start(int64_t argc, const void *args) { return 0; }
int32_t attr_module_hidden module_stop(int64_t argc, const void *args) { return 0; }
