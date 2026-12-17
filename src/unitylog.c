#include "unitylog.h"

#include <string.h>

#include "bridge/hook.h"
#include "game.h"
#include "log.h"

#define MAX_LINES 3000 // per game start; the log file is truncated at each start

typedef void (*call_log_fn)(Il2CppString *msg, Il2CppString *stack, int32_t type, bool main_thread,
                            const MethodInfo *mi);
static call_log_fn orig_call_log;
static volatile int g_lines;
static int g_started;

static void hook_call_log(Il2CppString *msg, Il2CppString *stack, int32_t type, bool main_thread, const MethodInfo *mi)
{
    static const char *types[] = {"error", "assert", "warning", "log", "exception"};
    if (g_lines < MAX_LINES) {
        char text[400], where[160];
        bridge_string_utf8(msg, text, sizeof(text));
        char *nl = strchr(text, '\n');
        if (nl)
            *nl = 0;
        where[0] = 0;
        if (type != 3 && stack) { // first frame of the stack trace for problems
            bridge_string_utf8(stack, where, sizeof(where));
            nl = strchr(where, '\n');
            if (nl)
                *nl = 0;
        }
        g_lines++;
        LOG("[unity %s%s] %s%s%s", type >= 0 && type <= 4 ? types[type] : "?", main_thread ? "" : ", thread", text,
            where[0] ? " @ " : "", where);
        if (g_lines == MAX_LINES)
            LOG("[unity] %d lines: no more Unity messages in this log", MAX_LINES);
    }
    orig_call_log(msg, stack, type, main_thread, mi);
}

static void on_log(void *context, Il2CppString *msg, Il2CppString *stack, int32_t type, const MethodInfo *mi) {}

int unitylog_install(void)
{
    uintptr_t addr = (uintptr_t)g_game.Application_CallLogCallback->methodPointer;
    return hook_install("Application::CallLogCallback", addr, (void *)hook_call_log, (void **)&orig_call_log) ? 0 : 1;
}

void unitylog_start(void)
{
    if (g_started)
        return;
    g_started = 1;
    // LogCallback is nested in Application: its class comes from the field that stores handlers.
    FieldInfo *f = il2cpp.class_get_field_from_name(g_game.Application, "s_LogCallbackHandler");
    Il2CppClass *cb = f ? il2cpp.class_from_type(il2cpp.field_get_type(f)) : NULL;
    Il2CppObject *d = cb ? bridge_new_delegate(cb, (void *)on_log, NULL) : NULL;
    char err[256] = "no LogCallback class";
    if (d) {
        void *args[1] = {d};
        bridge_invoke(g_game.Application_add_logMessageReceived, NULL, args, err, sizeof(err));
    }
    if (err[0])
        LOG("Unity log: handler not registered: %s", err);
    else
        LOG("Unity log: copying Unity's messages here");
}
