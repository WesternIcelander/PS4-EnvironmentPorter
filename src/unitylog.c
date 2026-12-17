#include "unitylog.h"

#include <string.h>

#include "bridge/hook.h"
#include "game.h"
#include "log.h"

// Unity can repeat one message thousands of times (a missing script per component). Each distinct message (with the
// game object's name taken out) is logged the first REPEATS times, then counted; the counts are logged every
// SUMMARY_EVERY repeats. Errors and exceptions are always logged in full while there is room.
#define KINDS 64
#define REPEATS 3
#define SUMMARY_EVERY 500
#define MAX_LINES 4000 // per game start; the log file is truncated at each start

typedef void (*call_log_fn)(Il2CppString *msg, Il2CppString *stack, int32_t type, bool main_thread,
                            const MethodInfo *mi);
static call_log_fn orig_call_log;
static int g_lines;
static int g_started;
static struct {
    char key[96];
    int count;
} g_kinds[KINDS];
static int g_kind_count;

// The message without what is quoted in it ('…') and without digits, so messages naming different objects or
// carrying different numbers (times, ids) count as one kind.
static void kind_key(const char *text, char *key, size_t size)
{
    size_t k = 0;
    int quoted = 0;
    for (const char *p = text; *p && k + 1 < size; p++) {
        if (*p == '\'') {
            quoted = !quoted;
            continue;
        }
        if (!quoted && (*p < '0' || *p > '9'))
            key[k++] = *p;
    }
    key[k] = 0;
}

static void hook_call_log(Il2CppString *msg, Il2CppString *stack, int32_t type, bool main_thread, const MethodInfo *mi)
{
    static const char *types[] = {"error", "assert", "warning", "log", "exception"};
    if (g_lines < MAX_LINES) {
        char text[400], where[160], key[96];
        bridge_string_utf8(msg, text, sizeof(text));
        char *nl = strchr(text, '\n');
        if (nl)
            *nl = 0;
        kind_key(text, key, sizeof(key));
        int k = 0;
        while (k < g_kind_count && strcmp(g_kinds[k].key, key) != 0)
            k++;
        if (k == g_kind_count && k < KINDS) {
            strcpy(g_kinds[k].key, key);
            g_kind_count++;
        }
        int count = k < KINDS ? ++g_kinds[k].count : 1;
        if (count <= REPEATS) {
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
            if (count == REPEATS)
                LOG("[unity] (more of this message are counted, not logged)");
        } else if (count % SUMMARY_EVERY == 0) {
            g_lines++;
            LOG("[unity] %dx so far: %s", count, key);
        }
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
