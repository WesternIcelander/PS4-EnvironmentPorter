#include "setters.h"

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#include "bridge/hook.h"
#include "bridge/il2cpp_bridge.h"
#include "game.h"
#include "log.h"
#include "unity.h"

// MaterialPropertyBlockColorSetter fields (dump).
#define MPBCS_PROPERTY    0x38 // string _property
#define MPBCS_CONTROLLER  0x40 // MaterialPropertyBlockController _materialPropertyBlockController
#define MPBCS_INITIALIZED 0x50 // bool _isInitialized: SetColor computes _propertyId from _property while it is false
// The object ends at 0x58; the bytes after _isInitialized are padding, and hold what this hook found out:
#define MPBCS_MARK        0x51 // MARK_* below
#define MPBCS_ALPHA_ID    0x54 // int: the alpha property's id
#define MARK_ALPHA 0xA5        // sends its alpha to MPBCS_ALPHA_ID
#define MARK_PLAIN 0x5A        // a setter of the game's own: nothing to do

typedef struct { float r, g, b, a; } Color;
typedef void (*set_color_fn)(void *, Color, const MethodInfo *);
typedef int32_t (*property_to_id_fn)(Il2CppString *, const MethodInfo *);
typedef void (*float_fn)(void *, int32_t, float, const MethodInfo *);

static set_color_fn orig_set_color;
static int g_split;

// First call on a setter: "<colour>|<alpha>" becomes "<colour>", and SetColor computes its id again.
static void classify(uint8_t *self)
{
    self[MPBCS_MARK] = MARK_PLAIN;
    Il2CppString *s = *(Il2CppString **)(self + MPBCS_PROPERTY);
    char name[96];
    if (!s || !bridge_string_ascii(s, name, sizeof(name)))
        return;
    char *bar = strchr(name, '|');
    if (!bar)
        return;
    *bar = 0;
    property_to_id_fn id = (property_to_id_fn)g_game.Shader_PropertyToID->methodPointer;
    *(int32_t *)(self + MPBCS_ALPHA_ID) = id(il2cpp.string_new(bar + 1), g_game.Shader_PropertyToID);
    *(Il2CppString **)(self + MPBCS_PROPERTY) = il2cpp.string_new(name);
    self[MPBCS_INITIALIZED] = 0;
    self[MPBCS_MARK] = MARK_ALPHA;
    if (g_split++ == 0)
        LOG("colour setters: alpha sent to %s", bar + 1);
}

// The alpha goes into the block first; the original then sets the colour and applies the block to the renderers.
static void hook_set_color(void *self, Color c, const MethodInfo *mi)
{
    uint8_t *p = self;
    if (p[MPBCS_MARK] != MARK_ALPHA && p[MPBCS_MARK] != MARK_PLAIN)
        classify(p);
    if (p[MPBCS_MARK] == MARK_ALPHA) {
        void *ctrl = *(void **)(p + MPBCS_CONTROLLER);
        void *mpb = alive(ctrl) ? CALL(obj_fn, MaterialPropertyBlockController_get_materialPropertyBlock, ctrl) : NULL;
        if (mpb)
            CALL(float_fn, MaterialPropertyBlock_SetFloat, mpb, *(int32_t *)(p + MPBCS_ALPHA_ID), c.a);
    }
    orig_set_color(self, c, mi);
}

int setters_install(void)
{
    if (!hook_install("MaterialPropertyBlockColorSetter::SetColor",
                      (uintptr_t)g_game.MaterialPropertyBlockColorSetter_SetColor->methodPointer, (void *)hook_set_color,
                      (void **)&orig_set_color))
        return 1;
    return 0;
}
