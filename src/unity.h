#pragma once
// Small helpers for calling into the game's compiled IL2CPP methods (effects.c, grid.c).

#include <stdbool.h>
#include <stdint.h>

#include "bridge/il2cpp_bridge.h"
#include "game.h"

// ---- Calls into the game (compiled IL2CPP methods: arguments, then the MethodInfo) ----

typedef struct {
    float x, y, z;
} Vec3;
typedef struct {
    float x, y, z, w;
} Quat;

#define CALL(type, m, ...) ((type)g_game.m->methodPointer)(__VA_ARGS__, g_game.m)
typedef void *(*obj_fn)(void *, const MethodInfo *);
typedef int32_t (*int_fn)(void *, const MethodInfo *);
typedef void *(*child_fn)(void *, int32_t, const MethodInfo *);
typedef void (*ptr_fn)(void *, void *, const MethodInfo *);
typedef void (*bool_fn)(void *, bool, const MethodInfo *);
typedef Il2CppString *(*scene_name_fn)(int32_t, const MethodInfo *);

// Is the Unity object's native object alive (not destroyed)? Every call below throws on a dead one.
static inline bool alive(void *o) { return o && *(void **)((uint8_t *)o + OBJECT_CACHED_PTR); }

static inline void *child_at(void *t, const uint16_t *idx, int len)
{
    for (int i = 0; i < len && t; i++)
        t = idx[i] < CALL(int_fn, Transform_get_childCount, t) ? CALL(child_fn, Transform_GetChild, t, idx[i]) : NULL;
    return t;
}

// The object of a GC handle (NULL for 0).
static inline void *target(uint32_t h) { return h ? il2cpp.gchandle_get_target(h) : NULL; }
