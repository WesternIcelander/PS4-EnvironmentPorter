// Crash log: when the game dies with a fault, writes where to the plugin's log before the system takes over.
// The klog rarely survives a crash, and the game leaves no core dump, so this is the only trace there is.
// What is logged: the signal, the saved registers (raw, plus the ones that point into a module) and every value on
// the faulting thread's stack that points into a module's code ("module+offset"): return addresses, mostly.
// Offsets into Il2cppUserAssemblies.prx are the RVAs of the IL2CPP dump.

#include <stdint.h>
#include <string.h>

#include <orbis/libkernel.h>

#include "crashlog.h"
#include "log.h"

#define MAX_MODULES 256
#define STACK_WORDS 1536 // 12 KB of stack above the fault
#define CTX_WORDS 48     // the saved context is logged raw: its layout isn't in the SDK headers

struct module_range {
    uintptr_t start, end; // code segment
    char name[40];
};

static struct module_range g_modules[MAX_MODULES];
static int g_module_count;
static volatile int g_in_handler;

typedef void (*exception_handler)(int sig, void *context);
static int (*g_install)(int sig, exception_handler handler);
static int (*g_remove)(int sig);

static const int g_signals[] = { 4 /* SIGILL */, 8 /* SIGFPE */, 10 /* SIGBUS */, 11 /* SIGSEGV */ };
#define SIGNAL_COUNT ((int)(sizeof(g_signals) / sizeof(g_signals[0])))

static int32_t read_modules(void)
{
    OrbisKernelModule handles[MAX_MODULES];
    size_t count = 0;
    int32_t libkernel = -1;
    if (sceKernelGetModuleList(handles, MAX_MODULES, &count) != 0)
        return -1;
    int n = 0;
    for (size_t i = 0; i < count && n < MAX_MODULES; i++) {
        OrbisKernelModuleInfo info;
        memset(&info, 0, sizeof(info));
        info.size = sizeof(info);
        if (sceKernelGetModuleInfo(handles[i], &info) != 0 || info.segmentCount == 0)
            continue;
        // The code segment: the first executable one, else the first.
        uint32_t seg = 0;
        for (uint32_t s = 0; s < info.segmentCount && s < 4; s++)
            if (info.segmentInfo[s].prot & 4) { seg = s; break; }
        g_modules[n].start = (uintptr_t)info.segmentInfo[seg].address;
        g_modules[n].end = g_modules[n].start + info.segmentInfo[seg].size;
        strncpy(g_modules[n].name, info.name, sizeof(g_modules[n].name) - 1);
        g_modules[n].name[sizeof(g_modules[n].name) - 1] = 0;
        if (strcmp(info.name, "libkernel.sprx") == 0)
            libkernel = handles[i];
        n++;
    }
    g_module_count = n;
    return libkernel;
}

static const struct module_range *module_of(uintptr_t p)
{
    for (int i = 0; i < g_module_count; i++)
        if (p >= g_modules[i].start && p < g_modules[i].end)
            return &g_modules[i];
    return NULL;
}

static void on_fault(int sig, void *context)
{
    // A second fault (while walking the stack, say): let the system have it.
    if (g_in_handler++) {
        for (int i = 0; i < SIGNAL_COUNT; i++)
            if (g_remove)
                g_remove(g_signals[i]);
        return;
    }
    LOG("CRASH: signal %d, context %p", sig, context);
    uintptr_t marker = (uintptr_t)&marker;
    const uint64_t *ctx = (const uint64_t *)context;
    if (ctx) {
        for (int i = 0; i < CTX_WORDS; i += 4)
            LOG("CRASH ctx +0x%03x: %016lx %016lx %016lx %016lx", i * 8, (unsigned long)ctx[i], (unsigned long)ctx[i + 1],
                (unsigned long)ctx[i + 2], (unsigned long)ctx[i + 3]);
        for (int i = 0; i < CTX_WORDS; i++) {
            const struct module_range *m = module_of((uintptr_t)ctx[i]);
            if (m)
                LOG("CRASH ctx +0x%03x -> %s+0x%lx", i * 8, m->name, (unsigned long)(ctx[i] - m->start));
        }
    }
    // The faulting thread's stack. The handler normally runs on it, so start at the saved stack pointer when one of
    // the context's values is plausibly that (just above this frame), else at this frame.
    uintptr_t from = marker;
    if (ctx)
        for (int i = 0; i < CTX_WORDS; i++)
            if (ctx[i] > marker && ctx[i] - marker < 0x4000 && (ctx[i] & 7) == 0) {
                from = (uintptr_t)ctx[i];
                LOG("CRASH stack pointer (ctx +0x%03x) %016lx", i * 8, (unsigned long)from);
                break;
            }
    const uint64_t *sp = (const uint64_t *)from;
    int shown = 0;
    for (int i = 0; i < STACK_WORDS && shown < 96; i++) {
        const struct module_range *m = module_of((uintptr_t)sp[i]);
        if (!m)
            continue;
        LOG("CRASH stack +0x%04x %s+0x%lx", i * 8, m->name, (unsigned long)(sp[i] - m->start));
        shown++;
    }
    LOG("CRASH: end of report");
    // Hand the fault back: without our handlers the instruction faults again and the system closes the game.
    for (int i = 0; i < SIGNAL_COUNT; i++)
        if (g_remove)
            g_remove(g_signals[i]);
}

int crashlog_install(void)
{
    int32_t libkernel = read_modules();
    // The module list a game process gets leaves the system modules out; libkernel's handle is always this one.
    if (libkernel < 0)
        libkernel = 0x2001;
    sceKernelDlsym(libkernel, "sceKernelInstallExceptionHandler", (void **)&g_install);
    sceKernelDlsym(libkernel, "sceKernelRemoveExceptionHandler", (void **)&g_remove);
    if (!g_install) {
        LOG("crash log: sceKernelInstallExceptionHandler not found");
        return -1;
    }
    int failed = 0;
    for (int i = 0; i < SIGNAL_COUNT; i++) {
        int rc = g_install(g_signals[i], on_fault);
        if (rc != 0 && g_remove) { // the game's own handler is in the way: ours replaces it
            g_remove(g_signals[i]);
            rc = g_install(g_signals[i], on_fault);
        }
        if (rc != 0) {
            LOG("crash log: signal %d: 0x%x", g_signals[i], rc);
            failed++;
        }
    }
    LOG("crash log: %d of %d signals, %d modules", SIGNAL_COUNT - failed, SIGNAL_COUNT, g_module_count);
    for (int i = 0; i < g_module_count; i++)
        LOGD("crash log: module %s %lx-%lx", g_modules[i].name, (unsigned long)g_modules[i].start, (unsigned long)g_modules[i].end);
    return failed == SIGNAL_COUNT ? -1 : 0;
}
