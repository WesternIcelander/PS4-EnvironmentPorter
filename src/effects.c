#include "effects.h"

#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "bridge/hook.h"
#include "bridge/il2cpp_bridge.h"
#include "envs.h"
#include "game.h"
#include "log.h"

// ---- The effects of each environment, from environment.json ----

enum { FX_SCALE = 1, FX_SWITCH, FX_SWITCH_ARRAY, FX_ROTATE, FX_SDF_SCALE, FX_SDF_ARRAY, FX_GRANULARITY };

#define DEPTH_MAX 64 // deepest place (Coldplay's is 22)

// A place in the scene: the sibling indices from the scene root down, pool[off .. off + len). Null reference: len
// PLACE_NULL.
typedef struct {
    uint32_t off;
    uint16_t len;
} Place;
#define PLACE_NULL 0xFFFF

typedef struct {
    Place place;
    float threshold; // switchArray
} Ref;

typedef struct {
    uint8_t kind;
    uint16_t ref_count;
    uint32_t refs; // first in Table.refs. scale: its transforms; switch: object 1, 2; switchArray: its objects;
                   // rotate: its transform; sdfScale: its point; sdfArray: the points
    Place at;      // the stub's GameObject
    float p[3];    // scale, sdfScale: min, max; rotate: target euler angles; granularity: the multiplier
    char property[48]; // granularity: the target's _propertyName (a GameObject can have several targets)
} Effect;

typedef struct {
    Effect *fx;
    int count, cap;
    Ref *refs;
    int ref_count, ref_cap;
    uint16_t *pool;
    uint32_t pool_used, pool_cap;
} Table;

static Table g_tables[ENVS_MAX];

static void table_free(Table *t)
{
    free(t->fx);
    free(t->refs);
    free(t->pool);
    memset(t, 0, sizeof(*t));
}

static int grow(void **p, int *cap, int need, size_t size)
{
    if (need <= *cap)
        return 1;
    int n = *cap ? *cap * 2 : 64;
    while (n < need)
        n *= 2;
    void *q = realloc(*p, (size_t)n * size);
    if (!q)
        return 0;
    *p = q;
    *cap = n;
    return 1;
}

// "28.0.12" (or "" for the root itself, or null) -> a Place. 0 if malformed.
static int read_place(Table *t, const JsonNode *n, Place *out)
{
    if (n && n->type == JSON_NULL) {
        out->off = 0;
        out->len = PLACE_NULL;
        return 1;
    }
    if (!n || n->type != JSON_STRING)
        return 0;
    uint16_t idx[DEPTH_MAX];
    int len = 0;
    for (const char *s = n->str; *s;) {
        if (len == DEPTH_MAX || *s < '0' || *s > '9')
            return 0;
        long v = strtol(s, (char **)&s, 10);
        if (v < 0 || v > 0xFFFE || (*s && *s != '.') || (*s == '.' && !s[1]))
            return 0;
        idx[len++] = (uint16_t)v;
        if (*s)
            s++;
    }
    int cap = (int)t->pool_cap;
    if (!grow((void **)&t->pool, &cap, (int)t->pool_used + len, sizeof(uint16_t)))
        return 0;
    t->pool_cap = (uint32_t)cap;
    memcpy(t->pool + t->pool_used, idx, (size_t)len * sizeof(uint16_t));
    out->off = t->pool_used;
    out->len = (uint16_t)len;
    t->pool_used += (uint32_t)len;
    return 1;
}

static int add_ref(Table *t, Effect *e, const JsonNode *place, float threshold)
{
    if (!grow((void **)&t->refs, &t->ref_cap, t->ref_count + 1, sizeof(Ref)))
        return 0;
    Ref *r = &t->refs[t->ref_count];
    if (!read_place(t, place, &r->place))
        return 0;
    r->threshold = threshold;
    t->ref_count++;
    e->ref_count++;
    return 1;
}

static int num(const JsonNode *n, float *out)
{
    if (!n || n->type != JSON_NUMBER)
        return 0;
    *out = (float)n->num;
    return 1;
}

// One element of "effects". 1: added; 0: an unknown kind (from a newer converter), skipped; -1: malformed.
static int read_effect(Table *t, const JsonNode *n)
{
    if (!n || n->type != JSON_OBJECT || !grow((void **)&t->fx, &t->cap, t->count + 1, sizeof(Effect)))
        return -1;
    Effect *e = &t->fx[t->count];
    memset(e, 0, sizeof(*e));
    e->refs = (uint32_t)t->ref_count;
    if (!read_place(t, json_get(n, "at"), &e->at) || e->at.len == PLACE_NULL)
        return -1;
    const JsonNode *x;
    if ((x = json_get(n, "scale"))) {
        e->kind = FX_SCALE;
        const JsonNode *ts = json_get(x, "transforms");
        if (!ts || ts->type != JSON_ARRAY || !num(json_get(x, "min"), &e->p[0]) || !num(json_get(x, "max"), &e->p[1]))
            return -1;
        for (const JsonNode *c = ts->child; c; c = c->next)
            if (!add_ref(t, e, c, 0))
                return -1;
    } else if ((x = json_get(n, "switch"))) {
        e->kind = FX_SWITCH;
        if (x->type != JSON_ARRAY || !x->child || !x->child->next || x->child->next->next ||
            !add_ref(t, e, x->child, 0) || !add_ref(t, e, x->child->next, 0))
            return -1;
    } else if ((x = json_get(n, "switchArray"))) {
        e->kind = FX_SWITCH_ARRAY;
        if (x->type != JSON_ARRAY)
            return -1;
        for (const JsonNode *c = x->child; c; c = c->next) {
            float th;
            if (!num(json_get(c, "threshold"), &th) || !add_ref(t, e, json_get(c, "gameObject"), th))
                return -1;
        }
    } else if ((x = json_get(n, "rotate"))) {
        e->kind = FX_ROTATE;
        const JsonNode *eu = json_get(x, "euler");
        if (!eu || eu->type != JSON_ARRAY || !eu->child || !eu->child->next || !eu->child->next->next ||
            !num(eu->child, &e->p[0]) || !num(eu->child->next, &e->p[1]) || !num(eu->child->next->next, &e->p[2]) ||
            !add_ref(t, e, json_get(x, "transform"), 0))
            return -1;
    } else if ((x = json_get(n, "sdfScale"))) {
        e->kind = FX_SDF_SCALE;
        if (!num(json_get(x, "min"), &e->p[0]) || !num(json_get(x, "max"), &e->p[1]) ||
            !add_ref(t, e, json_get(x, "point"), 0))
            return -1;
    } else if ((x = json_get(n, "granularity"))) {
        e->kind = FX_GRANULARITY;
        const JsonNode *pn = json_get(x, "property");
        if (!num(json_get(x, "multiplier"), &e->p[0]) || !pn || pn->type != JSON_STRING ||
            strlen(pn->str) >= sizeof(e->property))
            return -1;
        strcpy(e->property, pn->str);
    } else if ((x = json_get(n, "sdfArray"))) {
        e->kind = FX_SDF_ARRAY;
        const JsonNode *ps = json_get(x, "points");
        if (!ps || ps->type != JSON_ARRAY)
            return -1;
        for (const JsonNode *c = ps->child; c; c = c->next)
            if (!add_ref(t, e, c, 0))
                return -1;
    } else {
        return 0;
    }
    t->count++;
    return 1;
}

int effects_read(int env, const JsonNode *effects)
{
    Table *t = &g_tables[env];
    table_free(t);
    if (!effects)
        return 0;
    int unknown = 0;
    if (effects->type == JSON_ARRAY)
        for (const JsonNode *n = effects->child; n; n = n->next) {
            int r = read_effect(t, n);
            if (r < 0) {
                table_free(t);
                return -1;
            }
            unknown += r == 0;
        }
    else {
        table_free(t);
        return -1;
    }
    if (unknown)
        LOG("%s: %d effects of kinds this version doesn't know, left out", g_envs[env].serialized_name, unknown);
    return t->count;
}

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

static void *child_at(void *t, const uint16_t *idx, int len)
{
    for (int i = 0; i < len && t; i++)
        t = idx[i] < CALL(int_fn, Transform_get_childCount, t) ? CALL(child_fn, Transform_GetChild, t, idx[i]) : NULL;
    return t;
}

// ---- Quaternions, as Unity computes them ----

static Quat qmul(Quat l, Quat r)
{
    Quat q = {l.w * r.x + l.x * r.w + l.y * r.z - l.z * r.y, l.w * r.y + l.y * r.w + l.z * r.x - l.x * r.z,
              l.w * r.z + l.z * r.w + l.x * r.y - l.y * r.x, l.w * r.w - l.x * r.x - l.y * r.y - l.z * r.z};
    return q;
}

// Quaternion.Euler: z, then x, then y (degrees).
static Quat qeuler(const float *deg)
{
    const float h = 3.14159265358979f / 360.0f; // half angle, in radians
    Quat qx = {sinf(deg[0] * h), 0, 0, cosf(deg[0] * h)}, qy = {0, sinf(deg[1] * h), 0, cosf(deg[1] * h)},
         qz = {0, 0, sinf(deg[2] * h), cosf(deg[2] * h)};
    return qmul(qmul(qy, qx), qz);
}

// Quaternion.SlerpUnclamped.
static Quat qslerp(Quat a, Quat b, float t)
{
    float d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
    if (d < 0) {
        d = -d;
        b.x = -b.x, b.y = -b.y, b.z = -b.z, b.w = -b.w;
    }
    float wa, wb;
    if (d < 0.95f) {
        float angle = acosf(d), s = 1.0f / sinf(angle);
        wa = sinf(angle * (1 - t)) * s;
        wb = sinf(angle * t) * s;
    } else {
        wa = 1 - t;
        wb = t;
    }
    Quat q = {a.x * wa + b.x * wb, a.y * wa + b.y * wb, a.z * wa + b.z * wb, a.w * wa + b.w * wb};
    float n = sqrtf(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
    if (n > 0)
        q.x /= n, q.y /= n, q.z /= n, q.w /= n;
    return q;
}

// ---- The stubs seen so far, by instance id ----

typedef struct {
    int32_t id;       // the stub's instance id (never reused by Unity); 0: free slot
    uint32_t stub;    // GC handle on the stub: tells dead ones apart when the table fills up
    const Effect *fx; // NULL: no data (the original method runs)
    const Table *t;
    uint32_t *objs; // GC handles on fx's references (Transform or GameObject; 0: none), fx->ref_count of them
    Quat start;     // scale: x, y, z; rotate: the start rotation
    Quat target;    // rotate
    int sdf_index;  // sdfScale: its point in g_sdf, -1 if not there
} Slot;

#define SLOTS 2048 // a power of two; an environment has a few hundred stubs
static Slot g_slots[SLOTS];
static int g_slot_used;
static int g_misses; // logged, up to a limit
static int32_t g_scene = -1; // the scene of the last stub found, and how many were found in it
static int g_scene_found;

static inline void *target(uint32_t h) { return h ? il2cpp.gchandle_get_target(h) : NULL; }

static void slot_clear(Slot *s)
{
    if (s->objs) {
        for (int i = 0; i < s->fx->ref_count; i++)
            if (s->objs[i])
                il2cpp.gchandle_free(s->objs[i]);
        free(s->objs);
    }
    if (s->stub)
        il2cpp.gchandle_free(s->stub);
    memset(s, 0, sizeof(*s));
}

static Slot *slot_find(int32_t id, bool *found)
{
    uint32_t i = ((uint32_t)id * 2654435761u) & (SLOTS - 1);
    while (g_slots[i].id && g_slots[i].id != id)
        i = (i + 1) & (SLOTS - 1);
    *found = g_slots[i].id == id;
    return &g_slots[i];
}

// Drops the stubs whose objects were destroyed (a scene that was unloaded).
static void sweep(void)
{
    static Slot keep[SLOTS];
    int n = 0;
    for (int i = 0; i < SLOTS; i++) {
        if (!g_slots[i].id)
            continue;
        if (alive(target(g_slots[i].stub)))
            keep[n++] = g_slots[i];
        else
            slot_clear(&g_slots[i]);
    }
    memset(g_slots, 0, sizeof(g_slots));
    for (int i = 0; i < n; i++) {
        bool found;
        *slot_find(keep[i].id, &found) = keep[i];
    }
    LOGD("effects: %d stubs dropped, %d kept", g_slot_used - n, n);
    g_slot_used = n;
}

static void log_miss(const char *scene, const char *what, const uint16_t *idx, int len)
{
    if (g_misses++ >= 32)
        return;
    char path[DEPTH_MAX * 6 + 1] = "";
    for (int i = 0, o = 0; i < len; i++)
        o += snprintf(path + o, sizeof(path) - (size_t)o, i ? ".%u" : "%u", idx[i]);
    LOG("%s: %s at %s not found", scene, what, path);
}

// ---- Coldplay's SDF points: what PC's SDFArrayManager does ----
// The points (SDFPoint components, dropped) go to the shaders every frame as the global _SDFPointArray: (world
// position, sqrtRadius). FloatSDFPointScaleEffect sets a point's sqrtRadius to clamp(value, min, max); it starts at 1
// (SDFPoint's default). Resolved on the first scale event (with radius 1 the points light nothing, as on PC before
// it), cleared when the scene goes.

#define SDF_COUNT 3 // the shaders' array

typedef struct {
    int count;                     // 0: none resolved
    uint32_t points[SDF_COUNT];    // GC handles on their transforms
    float sqrt_radius[SDF_COUNT];
    const Effect *fx;              // the table's sdfArray
    uint32_t values;               // GC handle on the Vector4[] passed to the shaders
    int32_t name_id;
} Sdf;
static Sdf g_sdf;

static void sdf_clear(void)
{
    for (int i = 0; i < g_sdf.count; i++)
        if (g_sdf.points[i])
            il2cpp.gchandle_free(g_sdf.points[i]);
    uint32_t values = g_sdf.values;
    int32_t name_id = g_sdf.name_id;
    memset(&g_sdf, 0, sizeof(g_sdf));
    g_sdf.values = values;
    g_sdf.name_id = name_id;
}

// Resolves the table's sdfArray from the scene root, if not done. Returns the index of the point of fx (a sdfScale).
static int sdf_resolve(const Table *t, void *root, const Effect *fx)
{
    const Effect *arr = NULL;
    for (int i = 0; i < t->count && !arr; i++)
        if (t->fx[i].kind == FX_SDF_ARRAY)
            arr = &t->fx[i];
    if (!arr)
        return -1;
    if (g_sdf.fx != arr || !g_sdf.count || !alive(target(g_sdf.points[0]))) { // none yet, or a previous scene's
        sdf_clear();
        if (!g_sdf.values) {
            Il2CppArray *a = il2cpp.array_new(g_game.Vector4, SDF_COUNT);
            Il2CppString *name = il2cpp.string_new("_SDFPointArray");
            if (!a || !name)
                return -1;
            g_sdf.values = il2cpp.gchandle_new((Il2CppObject *)a, false);
            g_sdf.name_id = ((int32_t(*)(Il2CppString *, const MethodInfo *))g_game.Shader_PropertyToID->methodPointer)(
                name, g_game.Shader_PropertyToID);
        }
        g_sdf.fx = arr;
        g_sdf.count = arr->ref_count < SDF_COUNT ? arr->ref_count : SDF_COUNT;
        for (int i = 0; i < g_sdf.count; i++) {
            const Ref *r = &t->refs[arr->refs + i];
            void *o = r->place.len == PLACE_NULL ? NULL : child_at(root, t->pool + r->place.off, r->place.len);
            g_sdf.points[i] = o ? il2cpp.gchandle_new(o, false) : 0;
            g_sdf.sqrt_radius[i] = 1.0f;
        }
        LOG("SDF points: %d", g_sdf.count);
    }
    const Ref *mine = &t->refs[fx->refs];
    for (int i = 0; i < g_sdf.count; i++) {
        const Ref *r = &t->refs[arr->refs + i];
        if (r->place.len == mine->place.len &&
            memcmp(t->pool + r->place.off, t->pool + mine->place.off, (size_t)r->place.len * 2) == 0)
            return i;
    }
    return -1;
}

// Every frame of a level (AudioTimeSyncController.Update).
static void sdf_update(void)
{
    if (!g_sdf.count)
        return;
    Il2CppArray *a = (Il2CppArray *)target(g_sdf.values);
    if (!a)
        return;
    Quat *v = (Quat *)bridge_array_data(a); // Vector4: x, y, z, w
    bool gone = false;
    for (int i = 0; i < SDF_COUNT; i++) {
        void *tr = i < g_sdf.count ? target(g_sdf.points[i]) : NULL;
        if (i < g_sdf.count && g_sdf.points[i] && !alive(tr))
            gone = true;
        if (!alive(tr)) {
            v[i] = (Quat){0, 0, 0, 0};
            continue;
        }
        Vec3 p;
        CALL(ptr_fn, Transform_get_position_Injected, tr, &p);
        v[i] = (Quat){p.x, p.y, p.z, g_sdf.sqrt_radius[i]};
    }
    if (gone) { // the scene went: no points (radius 0) until a scale event resolves them again
        sdf_clear();
        for (int i = 0; i < SDF_COUNT; i++)
            v[i] = (Quat){0, 0, 0, 0};
    }
    ((void (*)(int32_t, Il2CppArray *, const MethodInfo *))g_game.Shader_SetGlobalVectorArray->methodPointer)(
        g_sdf.name_id, a, g_game.Shader_SetGlobalVectorArray);
}

// The table of the environment whose scene the component is in (NULL if none), its place (path, depth) and the scene
// root's transform. scene: its name, for logging.
static const Table *place_of(void *self, uint16_t *path, int *depth_out, void **root_out, char *scene, size_t cap,
                             int32_t *scene_handle)
{
    void *go = CALL(obj_fn, Component_get_gameObject, self);
    if (!alive(go))
        return NULL;
    *scene_handle = CALL(int_fn, GameObject_get_scene, go);
    bridge_string_ascii(CALL(scene_name_fn, Scene_GetNameInternal, *scene_handle), scene, cap);
    const Table *t = NULL;
    for (int i = 0; i < g_env_count && !t; i++)
        if (strcmp(g_envs[i].scene_name, scene) == 0)
            t = &g_tables[i];
    if (!t || !t->count)
        return NULL;
    int depth = 0;
    void *root = CALL(obj_fn, Component_get_transform, self);
    for (void *p; (p = CALL(obj_fn, Transform_get_parent, root)); root = p) {
        if (depth == DEPTH_MAX)
            return NULL;
        path[depth++] = (uint16_t)CALL(int_fn, Transform_GetSiblingIndex, root);
    }
    for (int i = 0; i < depth / 2; i++) {
        uint16_t x = path[i];
        path[i] = path[depth - 1 - i];
        path[depth - 1 - i] = x;
    }
    *depth_out = depth;
    *root_out = root;
    return t;
}

// ---- PC's _granularityMultiplier ----
// PC's FloatArrayMaterialPropertyEffectTarget sets clamp(value * _granularityMultiplier, bounds); the PS4's class has
// no multiplier (clamp(value, bounds)). Coldplay's spheres: _SDFNoiseScale x0.25 (without it the noise is 4 times too
// fine), _TimeOffset x10. The hook multiplies the value, then the PS4's class runs. Multipliers by instance id.

#define GRAN_SLOTS 4096 // a power of two
static struct {
    int32_t id;
    float multiplier;
} g_gran[GRAN_SLOTS];
static int g_gran_used;

static float granularity(void *self)
{
    int32_t id = CALL(int_fn, Object_GetInstanceID, self);
    if (!id)
        return 1.0f;
    uint32_t i = ((uint32_t)id * 2654435761u) & (GRAN_SLOTS - 1);
    while (g_gran[i].id && g_gran[i].id != id)
        i = (i + 1) & (GRAN_SLOTS - 1);
    if (g_gran[i].id == id)
        return g_gran[i].multiplier;
    float m = 1.0f;
    uint16_t path[DEPTH_MAX];
    int depth;
    void *root;
    char scene[64], prop[48];
    int32_t sh;
    const Table *t = place_of(self, path, &depth, &root, scene, sizeof(scene), &sh);
    if (t) {
        Il2CppString *name = *(Il2CppString **)((uint8_t *)self + FAMPET_PROPERTY_NAME);
        bridge_string_ascii(name, prop, sizeof(prop));
        for (int j = 0; j < t->count; j++) {
            const Effect *e = &t->fx[j];
            if (e->kind == FX_GRANULARITY && e->at.len == depth &&
                memcmp(t->pool + e->at.off, path, (size_t)depth * 2) == 0 && strcmp(e->property, prop) == 0) {
                m = e->p[0];
                break;
            }
        }
    }
    if (g_gran_used >= GRAN_SLOTS * 3 / 4) { // ids aren't reused, but a long session sees many: start over
        memset(g_gran, 0, sizeof(g_gran));
        g_gran_used = 0;
        i = ((uint32_t)id * 2654435761u) & (GRAN_SLOTS - 1);
    }
    g_gran[i].id = id;
    g_gran[i].multiplier = m;
    g_gran_used++;
    return m;
}

// Finds the stub's data and its references. Runs on the stub's first event, before any effect has changed anything,
// so the start scale and rotation are the scene's (what the PC classes keep in Awake).
static void resolve(void *self, Slot *s)
{
    char scene[64];
    uint16_t path[DEPTH_MAX];
    int depth;
    void *root;
    int32_t scene_handle;
    const Table *t = place_of(self, path, &depth, &root, scene, sizeof(scene), &scene_handle);
    if (!t)
        return; // not ours, or an environment without effects
    const Effect *fx = NULL;
    for (int i = 0; i < t->count && !fx; i++)
        if (t->fx[i].kind != FX_GRANULARITY && t->fx[i].kind != FX_SDF_ARRAY && t->fx[i].at.len == depth &&
            memcmp(t->pool + t->fx[i].at.off, path, (size_t)depth * 2) == 0)
            fx = &t->fx[i];
    if (!fx) // a class the PS4 can't run (Coldplay's SDF points, Cube's 3D texture targets): stays a no-op
        return;
    uint32_t *objs = calloc(fx->ref_count ? fx->ref_count : 1, sizeof(uint32_t));
    if (!objs)
        return;
    void *last = NULL;
    for (int i = 0; i < fx->ref_count; i++) {
        const Ref *r = &t->refs[fx->refs + i];
        if (r->place.len == PLACE_NULL)
            continue;
        void *o = child_at(root, t->pool + r->place.off, r->place.len);
        if (!o) {
            log_miss(scene, "an effect's object", t->pool + r->place.off, r->place.len);
            continue;
        }
        last = o;
        if (fx->kind == FX_SWITCH || fx->kind == FX_SWITCH_ARRAY)
            o = CALL(obj_fn, Component_get_gameObject, o);
        objs[i] = il2cpp.gchandle_new(o, false);
    }
    if (fx->kind == FX_SCALE && last) { // the PC class keeps its last transform's scale, for all of them
        Vec3 v;
        CALL(ptr_fn, Transform_get_localScale_Injected, last, &v);
        s->start = (Quat){v.x, v.y, v.z, 0};
    } else if (fx->kind == FX_ROTATE && last) {
        CALL(ptr_fn, Transform_get_localRotation_Injected, last, &s->start);
        s->target = qmul(s->start, qeuler(fx->p));
    } else if (fx->kind == FX_SDF_SCALE) {
        s->sdf_index = sdf_resolve(t, root, fx);
    }
    s->fx = fx;
    s->t = t;
    s->objs = objs;
    if (scene_handle != g_scene) {
        g_scene = scene_handle;
        g_scene_found = 0;
    }
    if (++g_scene_found == 1 || g_scene_found == t->count)
        LOG("%s: %d of its %d effects found", scene, g_scene_found, t->count);
}

// The stub's slot, resolved on first sight. NULL if the table is full.
static Slot *slot_for(void *self)
{
    int32_t id = CALL(int_fn, Object_GetInstanceID, self);
    if (!id)
        return NULL;
    bool found;
    Slot *s = slot_find(id, &found);
    if (found)
        return s;
    if (g_slot_used >= SLOTS * 3 / 4) {
        sweep();
        if (g_slot_used >= SLOTS * 3 / 4) {
            if (g_misses++ < 32)
                LOG("effects: more than %d stubs alive, the rest stay still", SLOTS * 3 / 4);
            return NULL;
        }
        s = slot_find(id, &found);
    }
    s->id = id;
    s->stub = il2cpp.gchandle_new(self, false);
    g_slot_used++;
    resolve(self, s);
    return s;
}

static void set_active(uint32_t h, bool on)
{
    void *go = target(h);
    if (alive(go))
        CALL(bool_fn, GameObject_SetActive, go, on);
}

// What the PC class's SetValue / TriggerValue do (both do the same).
static void apply(const Slot *s, float value)
{
    const Effect *fx = s->fx;
    switch (fx->kind) {
    case FX_SCALE: {
        float c = value < fx->p[0] ? fx->p[0] : value > fx->p[1] ? fx->p[1] : value;
        Vec3 v = {s->start.x * c, s->start.y * c, s->start.z * c};
        for (int i = 0; i < fx->ref_count; i++) {
            void *t = target(s->objs[i]);
            if (alive(t))
                CALL(ptr_fn, Transform_set_localScale_Injected, t, &v);
        }
        break;
    }
    case FX_SWITCH: {
        bool zero = fabsf(value) < 1.1210388e-44f; // Mathf.Approximately(value, 0)
        set_active(s->objs[0], zero);
        set_active(s->objs[1], !zero);
        break;
    }
    case FX_SWITCH_ARRAY: { // the last one whose threshold the value reaches is shown, the others hidden
        bool shown = false;
        for (int i = fx->ref_count - 1; i >= 0; i--) {
            bool on = !shown && value >= s->t->refs[fx->refs + i].threshold;
            shown |= on;
            set_active(s->objs[i], on);
        }
        break;
    }
    case FX_SDF_SCALE: // sdf_resolve ran first, in resolve()
        if (s->sdf_index >= 0 && s->sdf_index < g_sdf.count)
            g_sdf.sqrt_radius[s->sdf_index] = value < fx->p[0] ? fx->p[0] : value > fx->p[1] ? fx->p[1] : value;
        break;
    case FX_SDF_ARRAY:
    case FX_GRANULARITY:
        break;
    case FX_ROTATE: {
        void *t = target(s->objs[0]);
        if (alive(t)) {
            Quat q = qslerp(s->start, s->target, value);
            CALL(ptr_fn, Transform_set_localRotation_Injected, t, &q);
        }
        break;
    }
    }
}

// ---- The hooks ----

typedef void (*value_fn)(void *self, int32_t group_id, int32_t element_id, float value, const MethodInfo *mi);
static value_fn orig_set_value, orig_trigger_value;
typedef void (*update_fn)(void *self, const MethodInfo *mi);
static update_fn orig_atsc_update;

static value_fn orig_fampet_set_value, orig_fampet_trigger_value;

static void hook_fampet_set_value(void *self, int32_t group_id, int32_t element_id, float value, const MethodInfo *mi)
{
    orig_fampet_set_value(self, group_id, element_id, value * granularity(self), mi);
}

static void hook_fampet_trigger_value(void *self, int32_t group_id, int32_t element_id, float value,
                                      const MethodInfo *mi)
{
    orig_fampet_trigger_value(self, group_id, element_id, value * granularity(self), mi);
}

static void hook_atsc_update(void *self, const MethodInfo *mi)
{
    orig_atsc_update(self, mi);
    sdf_update();
}

// True if `self` is a stub this file runs. A real collection target (non-empty list) goes to the original.
static bool run(void *self, float value)
{
    Il2CppArray *targets = *(Il2CppArray **)((uint8_t *)self + FFX_COLLECTION_TARGETS);
    if (targets && il2cpp.array_length(targets) > 0)
        return false;
    const Slot *s = slot_for(self);
    if (!s || !s->fx)
        return false;
    apply(s, value);
    return true;
}

static void hook_set_value(void *self, int32_t group_id, int32_t element_id, float value, const MethodInfo *mi)
{
    if (!run(self, value))
        orig_set_value(self, group_id, element_id, value, mi);
}

static void hook_trigger_value(void *self, int32_t group_id, int32_t element_id, float value, const MethodInfo *mi)
{
    if (!run(self, value))
        orig_trigger_value(self, group_id, element_id, value, mi);
}

int effects_install(void)
{
    int n = 0;
    for (int i = 0; i < g_env_count; i++)
        n += g_tables[i].count;
    if (n == 0) {
        LOG("effects: none in these environments, not hooked");
        return 0;
    }
    if (!hook_install("FloatFxGroupEffectCollectionTarget::SetValue",
                      (uintptr_t)g_game.FloatFxGroupEffectCollectionTarget_SetValue->methodPointer,
                      (void *)hook_set_value, (void **)&orig_set_value) ||
        !hook_install("FloatFxGroupEffectCollectionTarget::TriggerValue",
                      (uintptr_t)g_game.FloatFxGroupEffectCollectionTarget_TriggerValue->methodPointer,
                      (void *)hook_trigger_value, (void **)&orig_trigger_value))
        return 1;
    bool sdf = false, gran = false;
    for (int i = 0; i < g_env_count; i++)
        for (int j = 0; j < g_tables[i].count; j++) {
            sdf |= g_tables[i].fx[j].kind == FX_SDF_ARRAY;
            gran |= g_tables[i].fx[j].kind == FX_GRANULARITY;
        }
    if (gran && (!hook_install("FloatArrayMaterialPropertyEffectTarget::SetValue",
                               (uintptr_t)g_game.FloatArrayMaterialPropertyEffectTarget_SetValue->methodPointer,
                               (void *)hook_fampet_set_value, (void **)&orig_fampet_set_value) ||
                 !hook_install("FloatArrayMaterialPropertyEffectTarget::TriggerValue",
                               (uintptr_t)g_game.FloatArrayMaterialPropertyEffectTarget_TriggerValue->methodPointer,
                               (void *)hook_fampet_trigger_value, (void **)&orig_fampet_trigger_value)))
        return 1;
    if (sdf && !hook_install("AudioTimeSyncController::Update",
                             (uintptr_t)g_game.AudioTimeSyncController_Update->methodPointer, (void *)hook_atsc_update,
                             (void **)&orig_atsc_update))
        return 1;
    LOG("effects: %d, hooked%s%s", n, sdf ? " (with SDF points)" : "", gran ? " (with multipliers)" : "");
    return 0;
}
