#include "grid.h"

#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "bridge/il2cpp_bridge.h"
#include "envs.h"
#include "game.h"
#include "log.h"
#include "unity.h"

// ---- The data, from environment.json ----

#define CHANNELS   4
#define KERNEL_MAX 11 // PC's _kernelIndexMax: its kernel names, less one
#define TEX_MAX    32
#define PATH_MAX_  64

typedef struct {
    int kernel, texture;
    float speed, scale, phase, p1, p2, offset;
} Channel;

typedef struct {
    Channel ch[CHANNELS];
} Preset;

typedef struct {
    int w, h;
    float *v; // red, 0..1, row 0 at v = 0
} Tex;

// A grid material's lookup values (PC's TEXTURE3D_LOOKUP), by material name.
typedef struct {
    char name[48];
    float x[4], y[4], z[4], radial[4], scale[4], rotation[4], emission[4];
    float xyz_scale, radial_scale, max_scale, rotation_multiplier, emission_strength, brightness;
} Lookup;

typedef struct {
    uint16_t path[PATH_MAX_];
    int depth;
} Path;

typedef struct {
    Path at;     // the renderer's GameObject (CubeSource); its MaterialPropertyBlockController is there too
    float pivot[3]; // the pivot in its object space (what Awake gives _LookupGridObjectSpacePivot)
    int cell[3];
    int lookup0; // its material at the start: a Lookup, -1 if not a grid material
    // Run time, per scene:
    uint32_t tr, ctrl; // GC handles
    Vec3 pos0, scale0;
    Quat rot0;
    int lookup;
    bool moved; // has a transform of ours
    float last[CHANNELS + 1]; // the cell's values and the lookup last applied
} Element;

enum { T_PARAM = 1, T_PRESET, T_SWITCH };

typedef struct {
    int kind;
    Path at;
    float min, max;
    int parameter, channel; // param
    int *materials, material_count; // switch: Lookup indices (-1: not a grid material)
    int *elements, element_count;   // switch
    int index0;                     // switch: _materialIndex at the start
    int index, old_index;           // switch, run time
} Target;

typedef struct {
    bool present;
    int size[3]; // rows, columns, depth
    int active0, active;
    Preset *presets0, *presets; // as in the scene; as changed by the events (ApplyIntention keeps them)
    int preset_count;
    Tex tex[TEX_MAX];
    int tex_count;
    Lookup *lookups;
    int lookup_count;
    Element *el;
    int el_count;
    Target *tg;
    int tg_count;
    // Run time:
    int32_t scene; // the scene handle resolved for, 0: none
    uint32_t root; // GC handle on the scene root's transform
    int retry;     // frames until the next look for the scene
    float *cells;  // size[0] * size[1] * size[2] * CHANNELS
} Grid;

static Grid g_grid[ENVS_MAX];
static int32_t g_brightness_id = -1;

static float num_or(const JsonNode *n, float d) { return n && n->type == JSON_NUMBER ? (float)n->num : d; }

static int read_path(const JsonNode *n, Path *p)
{
    p->depth = 0;
    if (!n || n->type != JSON_STRING)
        return 0;
    for (const char *s = n->str; *s;) {
        if (p->depth == PATH_MAX_ || *s < '0' || *s > '9')
            return 0;
        long v = strtol(s, (char **)&s, 10);
        if (v < 0 || v > 0xFFFE || (*s && *s != '.'))
            return 0;
        p->path[p->depth++] = (uint16_t)v;
        if (*s)
            s++;
    }
    return 1;
}

static int read_floats(const JsonNode *n, float *out, int count)
{
    if (!n || n->type != JSON_ARRAY)
        return 0;
    int i = 0;
    for (const JsonNode *c = n->child; c && i < count; c = c->next)
        out[i++] = num_or(c, 0);
    return i == count;
}

static int count_of(const JsonNode *n)
{
    int k = 0;
    if (n && n->type == JSON_ARRAY)
        for (const JsonNode *c = n->child; c; c = c->next)
            k++;
    return k;
}

static int lookup_by_name(const Grid *g, const JsonNode *n)
{
    if (!n || n->type != JSON_STRING)
        return -1;
    for (int i = 0; i < g->lookup_count; i++)
        if (strcmp(g->lookups[i].name, n->str) == 0)
            return i;
    return -1;
}

static void grid_free(Grid *g)
{
    free(g->presets0);
    free(g->presets);
    for (int i = 0; i < g->tex_count; i++)
        free(g->tex[i].v);
    free(g->lookups);
    free(g->el);
    for (int i = 0; i < g->tg_count; i++) {
        free(g->tg[i].materials);
        free(g->tg[i].elements);
    }
    free(g->tg);
    free(g->cells);
    memset(g, 0, sizeof(*g));
}

static const char *const KINDS[] = {"texProcessor", "gridElement", "tpParam", "tpPreset", "tpSwitch"};

int grid_kind(const JsonNode *entry)
{
    for (unsigned i = 0; i < sizeof(KINDS) / sizeof(KINDS[0]); i++)
        if (json_get(entry, KINDS[i]))
            return 1;
    return 0;
}

static int read_texprocessor(Grid *g, const JsonNode *x)
{
    float size[3];
    if (!read_floats(json_get(x, "size"), size, 3))
        return 0;
    for (int i = 0; i < 3; i++) {
        g->size[i] = (int)size[i];
        if (g->size[i] < 1 || g->size[i] > 32)
            return 0;
    }
    g->active0 = (int)num_or(json_get(x, "active"), 0);
    const JsonNode *ps = json_get(x, "presets");
    g->preset_count = count_of(ps);
    if (!g->preset_count)
        return 0;
    g->presets0 = calloc((size_t)g->preset_count, sizeof(Preset));
    g->presets = calloc((size_t)g->preset_count, sizeof(Preset));
    if (!g->presets0 || !g->presets)
        return 0;
    int i = 0;
    for (const JsonNode *p = ps->child; p; p = p->next, i++) {
        if (count_of(p) != CHANNELS)
            return 0;
        int c = 0;
        for (const JsonNode *ch = p->child; ch; ch = ch->next, c++) {
            float v[8];
            if (!read_floats(ch, v, 8))
                return 0;
            g->presets0[i].ch[c] = (Channel){(int)v[0], (int)v[1], v[2], v[3], v[4], v[5], v[6], v[7]};
        }
    }
    const JsonNode *ts = json_get(x, "textures");
    for (const JsonNode *t = ts ? ts->child : NULL; t && g->tex_count < TEX_MAX; t = t->next) {
        Tex *tx = &g->tex[g->tex_count++];
        if (t->type != JSON_OBJECT) // a texture the converter couldn't read: samples 0
            continue;
        tx->w = (int)num_or(json_get(t, "w"), 0);
        tx->h = (int)num_or(json_get(t, "h"), 0);
        const JsonNode *vs = json_get(t, "values");
        if (tx->w < 1 || tx->h < 1 || tx->w > 4096 || tx->h > 4096 || count_of(vs) != tx->w * tx->h ||
            !(tx->v = malloc(sizeof(float) * (size_t)(tx->w * tx->h))))
            return 0;
        if (!read_floats(vs, tx->v, tx->w * tx->h))
            return 0;
    }
    const JsonNode *ms = json_get(x, "materials");
    g->lookup_count = count_of(ms);
    g->lookups = calloc((size_t)(g->lookup_count ? g->lookup_count : 1), sizeof(Lookup));
    if (!g->lookups)
        return 0;
    i = 0;
    for (const JsonNode *m = ms ? ms->child : NULL; m; m = m->next, i++) {
        Lookup *l = &g->lookups[i];
        const char *name = json_get_str(m, "name");
        if (!name || strlen(name) >= sizeof(l->name))
            return 0;
        strcpy(l->name, name);
        if (!read_floats(json_get(m, "x"), l->x, 4) || !read_floats(json_get(m, "y"), l->y, 4) ||
            !read_floats(json_get(m, "z"), l->z, 4) || !read_floats(json_get(m, "radial"), l->radial, 4) ||
            !read_floats(json_get(m, "scale"), l->scale, 4) || !read_floats(json_get(m, "rotation"), l->rotation, 4) ||
            !read_floats(json_get(m, "emission"), l->emission, 4))
            return 0;
        l->xyz_scale = num_or(json_get(m, "xyzScale"), 0);
        l->radial_scale = num_or(json_get(m, "radialScale"), 1);
        l->max_scale = num_or(json_get(m, "maxScale"), 1);
        l->rotation_multiplier = num_or(json_get(m, "rotationMultiplier"), 0);
        l->emission_strength = num_or(json_get(m, "emissionStrength"), 1);
        l->brightness = num_or(json_get(m, "brightness"), 1);
    }
    return 1;
}

int grid_read(int env, const JsonNode *effects)
{
    Grid *g = &g_grid[env];
    grid_free(g);
    if (!effects || effects->type != JSON_ARRAY)
        return 0;
    const JsonNode *tp = NULL;
    int els = 0, tgs = 0;
    for (const JsonNode *n = effects->child; n; n = n->next) {
        const JsonNode *x;
        if ((x = json_get(n, "texProcessor")))
            tp = tp ? tp : x;
        els += json_get(n, "gridElement") != NULL;
        tgs += json_get(n, "tpParam") || json_get(n, "tpPreset") || json_get(n, "tpSwitch");
    }
    if (!tp)
        return 0;
    if (!read_texprocessor(g, tp))
        goto bad;
    g->el = calloc((size_t)(els ? els : 1), sizeof(Element));
    g->tg = calloc((size_t)(tgs ? tgs : 1), sizeof(Target));
    if (!g->el || !g->tg)
        goto bad;
    // The elements first: the switches name theirs by place.
    for (const JsonNode *n = effects->child; n; n = n->next) {
        const JsonNode *x = json_get(n, "gridElement");
        if (!x)
            continue;
        Element *e = &g->el[g->el_count];
        float cell[3];
        if (!read_path(json_get(x, "renderer"), &e->at) || !read_floats(json_get(x, "id"), cell, 3))
            goto bad;
        if (!read_floats(json_get(x, "pivot0"), e->pivot, 3))
            e->pivot[0] = e->pivot[1] = e->pivot[2] = 0;
        for (int i = 0; i < 3; i++) {
            int c = (int)lrintf(cell[i]);
            e->cell[i] = c < 0 ? 0 : c >= g->size[i] ? g->size[i] - 1 : c;
        }
        e->lookup0 = lookup_by_name(g, json_get(x, "material"));
        g->el_count++;
    }
    for (const JsonNode *n = effects->child; n; n = n->next) {
        const JsonNode *x;
        Target *t = &g->tg[g->tg_count];
        if ((x = json_get(n, "tpParam"))) {
            t->kind = T_PARAM;
            t->parameter = (int)num_or(json_get(x, "parameter"), -1);
            t->channel = (int)num_or(json_get(x, "channel"), -1);
        } else if ((x = json_get(n, "tpPreset"))) {
            t->kind = T_PRESET;
        } else if ((x = json_get(n, "tpSwitch"))) {
            t->kind = T_SWITCH;
            const JsonNode *ms = json_get(x, "materials"), *es = json_get(x, "elements");
            t->material_count = count_of(ms);
            t->materials = calloc((size_t)(t->material_count ? t->material_count : 1), sizeof(int));
            t->elements = calloc((size_t)(count_of(es) ? count_of(es) : 1), sizeof(int));
            if (!t->materials || !t->elements)
                goto bad;
            int i = 0;
            for (const JsonNode *m = ms ? ms->child : NULL; m; m = m->next)
                t->materials[i++] = lookup_by_name(g, m);
            for (const JsonNode *c = es ? es->child : NULL; c; c = c->next) {
                Path p;
                if (!read_path(c, &p))
                    continue; // null: a controller outside the scene
                for (int k = 0; k < g->el_count; k++)
                    if (g->el[k].at.depth == p.depth && memcmp(g->el[k].at.path, p.path, (size_t)p.depth * 2) == 0) {
                        t->elements[t->element_count++] = k;
                        break;
                    }
            }
            t->index0 = (int)num_or(json_get(x, "index"), 0);
        } else {
            continue;
        }
        t->min = num_or(json_get(x, "min"), -1);
        t->max = num_or(json_get(x, "max"), 1);
        if (!read_path(json_get(n, "at"), &t->at)) {
            free(t->materials);
            free(t->elements);
            memset(t, 0, sizeof(*t));
            goto bad;
        }
        g->tg_count++;
    }
    g->cells = calloc((size_t)(g->size[0] * g->size[1] * g->size[2] * CHANNELS), sizeof(float));
    if (!g->cells)
        goto bad;
    g->present = true;
    LOG("%s: moving grid: %d cubes, %d presets, %d textures, %d grid materials, %d targets", g_envs[env].serialized_name,
        g->el_count, g->preset_count, g->tex_count, g->lookup_count, g->tg_count);
    return 1;
bad:
    LOG("%s: moving grid: malformed entries, left out", g_envs[env].serialized_name);
    grid_free(g);
    return -1;
}

int grid_any(void)
{
    for (int i = 0; i < g_env_count; i++)
        if (g_grid[i].present)
            return 1;
    return 0;
}

int grid_target(int env, const uint16_t *path, int depth)
{
    const Grid *g = &g_grid[env];
    if (!g->present)
        return 0;
    for (int i = 0; i < g->tg_count; i++)
        if (g->tg[i].at.depth == depth && memcmp(g->tg[i].at.path, path, (size_t)depth * 2) == 0)
            return env << 16 | (i + 1);
    return 0;
}

// ---- The targets (PC's FloatTextureProcessor3D*EffectTarget) ----

static float lerp01(float a, float b, float t) // Mathf.Lerp: t clamped
{
    t = t > 0 ? (t < 1 ? t : 1) : 0;
    return a + (b - a) * t;
}

static int round_to_int(float x) { return (int)rintf(x); } // Mathf.RoundToInt: halves to even

void grid_value(int handle, float value)
{
    int env = handle >> 16, i = (handle & 0xFFFF) - 1;
    if (env < 0 || env >= ENVS_MAX || !g_grid[env].present || i < 0 || i >= g_grid[env].tg_count)
        return;
    Grid *g = &g_grid[env];
    Target *t = &g->tg[i];
    float v = lerp01(t->min, t->max, 0.5f * (value + 1));
    if (t->kind == T_PRESET) {
        g->active = round_to_int(fabsf(v));
    } else if (t->kind == T_SWITCH) {
        t->index = round_to_int(fabsf(v));
    } else if (t->kind == T_PARAM && t->channel >= 0 && t->channel < CHANNELS) {
        // The setters keep an intention that ApplyIntention writes into the active preset: the same, done now.
        if (g->active < 0 || g->active >= g->preset_count || !g->presets)
            return;
        Channel *c = &g->presets[g->active].ch[t->channel];
        switch (t->parameter) {
        case 0: {
            int k = round_to_int(fabsf(v));
            c->kernel = k < 0 ? 0 : k > KERNEL_MAX ? KERNEL_MAX : k;
            break;
        }
        case 1: c->texture = (int)fabsf(v); break;
        case 2: c->speed = v; break;
        case 3: c->scale = v; break;
        case 4: c->phase = v; break;
        case 5: c->p1 = v; break;
        case 6: c->p2 = v; break;
        case 7: c->offset = v; break;
        }
    }
}

// ---- The kernels (PC's TextureProcessor3DGenerator compute shader, one per ComputeKernel) ----

static inline float sat(float x) { return x > 0 ? (x < 1 ? x : 1) : 0; } // NaN -> 0, as on the GPU
static inline float fract(float x) { return x - floorf(x); }
static inline float smooth(float s) { return s * s * (3 - 2 * s); }

static float sample(const Tex *t, float u, float v) // bilinear, clamped
{
    if (!t->v)
        return 0;
    float x = u * (float)t->w - 0.5f, y = v * (float)t->h - 0.5f;
    float x0f = floorf(x), y0f = floorf(y), fx = x - x0f, fy = y - y0f;
    int x0 = (int)x0f, y0 = (int)y0f, x1 = x0 + 1, y1 = y0 + 1;
#define CL(a, n) ((a) < 0 ? 0 : (a) >= (n) ? (n) - 1 : (a))
    x0 = CL(x0, t->w), x1 = CL(x1, t->w), y0 = CL(y0, t->h), y1 = CL(y1, t->h);
#undef CL
    float a = t->v[y0 * t->w + x0] + (t->v[y0 * t->w + x1] - t->v[y0 * t->w + x0]) * fx;
    float b = t->v[y1 * t->w + x0] + (t->v[y1 * t->w + x1] - t->v[y1 * t->w + x0]) * fx;
    return a + (b - a) * fy;
}

static float hash3(float x, float y, float z)
{
    float a = fract(x * 0.1031f), b = fract(y * 0.1031f), c = fract(z * 0.1031f);
    float d = a * 17.13f + b * 17.31f + c * 17.97f;
    return fract((a * d) * (b * d) * (c * d));
}

static float noise3(float x, float y, float z)
{
    float ix = floorf(x), iy = floorf(y), iz = floorf(z);
    float u = smooth(x - ix), v = smooth(y - iy), w = smooth(z - iz);
#define H(a, b, c) hash3(ix + (a), iy + (b), iz + (c))
#define L(a, b, t) ((a) + ((b) - (a)) * (t))
    float x00 = L(H(0, 0, 0), H(1, 0, 0), u), x10 = L(H(0, 1, 0), H(1, 1, 0), u);
    float x01 = L(H(0, 0, 1), H(1, 0, 1), u), x11 = L(H(0, 1, 1), H(1, 1, 1), u);
    return L(L(x00, x10, v), L(x01, x11, v), w);
#undef H
#undef L
}

// The direction of PlanarWave, CylindricalWave, Ramp3D, SplitPlane: param1 * pi around y, param2 * pi/2 up.
static void direction(const Channel *c, float d[3])
{
    float a = c->p1 * 3.14159265f, b = c->p2 * 1.57079633f;
    d[0] = cosf(b) * sinf(a);
    d[1] = sinf(b);
    d[2] = cosf(a) * cosf(b);
}

// The envelope of WaveRipple and RectRipple at distance r.
static float ripple(const Channel *c, float r, float t)
{
    float inner = sat((r - (c->phase * 0.7f - c->p2 * 0.7f)) * (1.0f / (c->p2 * 0.7f)));
    float outer = sat((r - c->phase * 0.7f) * (1.0f / (c->p1 * 0.7f)));
    float env = (1 - smooth(outer)) * smooth(inner);
    return cosf(r * c->scale * 12.56f + c->speed * t) * env * 0.5f + c->offset + 0.5f;
}

static float kernel(const Grid *g, const Channel *c, const float uv[3], float t)
{
    const Tex *tx = g->tex_count ? &g->tex[(c->texture % g->tex_count + g->tex_count) % g->tex_count] : NULL;
    float d[3], v;
    switch (c->kernel) {
    default:
    case 0: // Constant
        v = c->offset * 0.5f + 0.5f;
        break;
    case 1: { // Texture
        float z = exp2f(c->scale * -0.332193f);
        float u = (uv[0] + c->p1 - 0.5f) * z + 0.5f, w = (uv[1] + c->p2 - 0.5f) * z + 0.5f;
        float s = tx && u >= 0 && w >= 0 && u <= 1 && w <= 1 ? sample(tx, u, w) : 0;
        v = fabsf(c->speed * 0.1f) * (1 - 2 * s) + s + c->offset;
        break;
    }
    case 2: // PlanarWave
        direction(c, d);
        v = cosf((uv[0] * d[0] + uv[1] * d[1] + uv[2] * d[2] + c->phase) * c->scale * 12.56636f + c->speed * t) * 0.5f +
            c->offset + 0.5f;
        break;
    case 3: { // CylindricalWave
        direction(c, d);
        float n = sqrtf(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
        if (n > 0)
            d[0] /= n, d[1] /= n, d[2] /= n;
        float p[3] = {uv[0] - 0.5f, uv[1] - 0.5f, uv[2] - 0.5f};
        float k = p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
        float qx = p[0] - k * d[0], qy = p[1] - k * d[1], qz = p[2] - k * d[2];
        float r = sqrtf(qx * qx + qy * qy + qz * qz);
        v = cosf((r + c->phase) * c->scale * 12.56636f + c->speed * t) * 0.5f + c->offset + 0.5f;
        break;
    }
    case 4: { // SphericalWave
        float qx = uv[0] - (c->p1 * 0.5f + 0.5f), qy = uv[1] - (c->p2 * 0.5f + 0.5f), qz = uv[2] - 0.5f;
        float r = sqrtf(qx * qx + qy * qy + qz * qz);
        v = cosf((r + c->phase) * c->scale * 12.56f + c->speed * t) * 0.5f + c->offset + 0.5f;
        break;
    }
    case 5: { // PerlinNoise3D
        float n1 = noise3(uv[0] * 1.5f + sinf(0.7f * t), uv[1] * 1.5f + cosf(0.7f * t), uv[2] * 1.5f + sinf(0.35f * t));
        float n2 = noise3(uv[0] * c->scale, uv[1] * c->scale, uv[2] * c->scale);
        v = n1 * n2 * 0.5f + c->offset + 0.5f;
        break;
    }
    case 6: { // Ramp3D
        direction(c, d);
        float dc = (uv[0] * 2 - 1) * d[0] + (uv[1] * 2 - 1) * d[1] + (uv[2] * 2 - 1) * d[2];
        float s = (dc - c->phase * 1.73205f) / (c->scale + 1e-5f) * 0.5f + 0.5f;
        float k = fabsf(c->speed * 0.1f);
        v = s * (1 - k * 0.5f) + k * 0.5f + c->offset;
        break;
    }
    case 7: { // SplitPlane
        direction(c, d);
        float dc = (uv[0] * 2 - 1) * d[0] + (uv[1] * 2 - 1) * d[1] + (uv[2] * 2 - 1) * d[2];
        float s = sat((dc - c->phase * 1.73205f + 0.1f * c->scale) / (0.2f * c->scale));
        float k = fabsf(c->speed * 0.1f);
        v = smooth(s) * (1 - k * 0.5f) + k * 0.5f + c->offset;
        break;
    }
    case 8: { // WaveRipple
        float qx = uv[0] - 0.49f, qy = uv[1] - 0.49f, qz = uv[2] - 0.49f;
        v = ripple(c, sqrtf(qx * qx + qy * qy + qz * qz), t);
        break;
    }
    case 9: { // RectRipple: the distance along x or y, by which triangle of the square the cell is in
        bool a = 1 - uv[0] >= uv[1], b = uv[0] >= uv[1];
        bool along_x = a ? !b : b;
        v = ripple(c, along_x ? fabsf(uv[0] - 0.49f) : fabsf(uv[1] - 0.49f), t);
        break;
    }
    case 10: { // TextureMaskMult: three planes of the texture, multiplied
        float a = tx ? sample(tx, uv[0], uv[1]) : 0, b = tx ? sample(tx, uv[0], uv[2]) : 0,
              e = tx ? sample(tx, uv[1], uv[2]) : 0;
        float m = (fabsf(c->speed * 0.1f) * (a - 1) + 1) * (fabsf(c->scale * 0.1f) * (b - 1) + 1);
        v = sat((fabsf(c->p1) * (e - 1) + 1) * m) + c->offset;
        break;
    }
    case 11: { // TextureMaskAdd: added
        float a = tx ? sample(tx, uv[0], uv[1]) : 0, b = tx ? sample(tx, uv[0], uv[2]) : 0,
              e = tx ? sample(tx, uv[1], uv[2]) : 0;
        v = sat(fabsf(c->p1) * e + fabsf(c->speed * 0.1f) * a + b * fabsf(c->scale * 0.1f)) + c->offset;
        break;
    }
    }
    return sat(v);
}

static void compute(Grid *g, float t)
{
    if (g->active < 0 || g->active >= g->preset_count)
        return; // PC would throw (index out of range) and stop animating
    const Preset *p = &g->presets[g->active];
    int n = 0;
    for (int z = 0; z < g->size[2]; z++)
        for (int y = 0; y < g->size[1]; y++)
            for (int x = 0; x < g->size[0]; x++, n++) {
                float uv[3] = {((float)x + 0.5f) / (float)g->size[0], ((float)y + 0.5f) / (float)g->size[1],
                               ((float)z + 0.5f) / (float)g->size[2]};
                for (int c = 0; c < CHANNELS; c++)
                    g->cells[n * CHANNELS + c] = kernel(g, &p->ch[c], uv, t);
            }
}

// ---- The cubes (PC's TEXTURE3D_LOOKUP vertex program, as a transform) ----

typedef void (*float_fn)(void *, int32_t, float, const MethodInfo *);
typedef void *(*component_fn)(void *, void *, const MethodInfo *);

static float dot4(const float *a, const float *b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; }

static Vec3 qrot(Quat q, Vec3 v)
{
    float tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
    return (Vec3){v.x + q.w * tx + (q.y * tz - q.z * ty), v.y + q.w * ty + (q.z * tx - q.x * tz),
                  v.z + q.w * tz + (q.x * ty - q.y * tx)};
}

static Quat qmul(Quat l, Quat r)
{
    return (Quat){l.w * r.x + l.x * r.w + l.y * r.z - l.z * r.y, l.w * r.y + l.y * r.w + l.z * r.x - l.x * r.z,
                  l.w * r.z + l.z * r.w + l.x * r.y - l.y * r.x, l.w * r.w - l.x * r.x - l.y * r.y - l.z * r.z};
}

// The vertex program moves each vertex v (object space) to
//   Rz(theta) (S v) + (g - 1) (0.001 - pivot) + D
// with c = 2 * cell - 1, S = maxScale^(c . scaleMapping), theta = (c . rotationMapping) * rotationMultiplier * 2 pi
// (counterclockwise about z), g = radialScale^(c . radialMapping) (a shift away from the pivot) and
// D = xyzScale * (c . x, c . y, c . z): a scale, a turn and a shift, which the cube's own transform carries exactly.
static void place_cube(Element *e, const Lookup *l, const float *cell)
{
    void *tr = target(e->tr);
    if (!alive(tr))
        return;
    float c[4];
    for (int i = 0; i < 4; i++)
        c[i] = cell[i] * 2 - 1;
    float s = powf(l->max_scale > 0 ? l->max_scale : 0, dot4(c, l->scale));
    float theta = dot4(c, l->rotation) * l->rotation_multiplier * 6.28318531f;
    float g = powf(l->radial_scale > 0 ? l->radial_scale : 0, dot4(c, l->radial));
    Vec3 shift = {(g - 1) * (0.001f - e->pivot[0]) + l->xyz_scale * dot4(c, l->x),
                  (g - 1) * (0.001f - e->pivot[1]) + l->xyz_scale * dot4(c, l->y),
                  (g - 1) * (0.001f - e->pivot[2]) + l->xyz_scale * dot4(c, l->z)};
    Vec3 scaled = {shift.x * e->scale0.x, shift.y * e->scale0.y, shift.z * e->scale0.z};
    Vec3 off = qrot(e->rot0, scaled);
    Vec3 pos = {e->pos0.x + off.x, e->pos0.y + off.y, e->pos0.z + off.z};
    Quat rot = qmul(e->rot0, (Quat){0, 0, sinf(theta * 0.5f), cosf(theta * 0.5f)});
    Vec3 scale = {e->scale0.x * s, e->scale0.y * s, e->scale0.z * s};
    CALL(ptr_fn, Transform_set_localPosition_Injected, tr, &pos);
    CALL(ptr_fn, Transform_set_localRotation_Injected, tr, &rot);
    CALL(ptr_fn, Transform_set_localScale_Injected, tr, &scale);
    e->moved = true;
    // The fragment program multiplies the emission by (c . emissiveMapping + 1) * strength / 2.
    void *ctrl = target(e->ctrl);
    if (alive(ctrl) && g_brightness_id >= 0) {
        void *mpb = CALL(obj_fn, MaterialPropertyBlockController_get_materialPropertyBlock, ctrl);
        if (mpb) {
            float f = (dot4(c, l->emission) + 1) * l->emission_strength * 0.5f * l->brightness;
            CALL(float_fn, MaterialPropertyBlock_SetFloat, mpb, g_brightness_id, f);
            ((void (*)(void *, const MethodInfo *))g_game.MaterialPropertyBlockController_ApplyChanges->methodPointer)(
                ctrl, g_game.MaterialPropertyBlockController_ApplyChanges);
        }
    }
}

static void restore_cube(Element *e)
{
    void *tr = target(e->tr);
    if (!e->moved || !alive(tr))
        return;
    CALL(ptr_fn, Transform_set_localPosition_Injected, tr, &e->pos0);
    CALL(ptr_fn, Transform_set_localRotation_Injected, tr, &e->rot0);
    CALL(ptr_fn, Transform_set_localScale_Injected, tr, &e->scale0);
    e->moved = false;
    void *ctrl = target(e->ctrl);
    if (alive(ctrl) && g_brightness_id >= 0) {
        void *mpb = CALL(obj_fn, MaterialPropertyBlockController_get_materialPropertyBlock, ctrl);
        if (mpb) {
            CALL(float_fn, MaterialPropertyBlock_SetFloat, mpb, g_brightness_id, 1.0f);
            ((void (*)(void *, const MethodInfo *))g_game.MaterialPropertyBlockController_ApplyChanges->methodPointer)(
                ctrl, g_game.MaterialPropertyBlockController_ApplyChanges);
        }
    }
}

// ---- Per scene ----

static void unresolve(Grid *g)
{
    for (int i = 0; i < g->el_count; i++) {
        Element *e = &g->el[i];
        if (e->tr)
            il2cpp.gchandle_free(e->tr);
        if (e->ctrl)
            il2cpp.gchandle_free(e->ctrl);
        e->tr = e->ctrl = 0;
        e->moved = false;
    }
    if (g->root)
        il2cpp.gchandle_free(g->root);
    g->root = 0;
    g->scene = 0;
}

// Finds the scene's cubes, once it is loaded, and starts the animation from the scene's state.
static bool resolve(Grid *g, const EnvEntry *env)
{
    int32_t scene = ((int32_t(*)(Il2CppString *, const MethodInfo *))g_game.SceneManager_GetSceneByName->methodPointer)(
        il2cpp.string_new(env->scene_name), g_game.SceneManager_GetSceneByName);
    if (!scene || !((bool (*)(int32_t, const MethodInfo *))g_game.Scene_GetIsLoadedInternal->methodPointer)(
                      scene, g_game.Scene_GetIsLoadedInternal))
        return false;
    Il2CppArray *roots = ((Il2CppArray * (*)(int32_t *, const MethodInfo *)) g_game.Scene_GetRootGameObjects->methodPointer)(
        &scene, g_game.Scene_GetRootGameObjects);
    if (!roots || il2cpp.array_length(roots) != 1) // the converter only writes places for scenes with one root
        return false;
    void *root = CALL(obj_fn, GameObject_get_transform, bridge_array_data(roots)[0]);
    if (!alive(root))
        return false;
    if (g_brightness_id < 0)
        g_brightness_id = ((int32_t(*)(Il2CppString *, const MethodInfo *))g_game.Shader_PropertyToID->methodPointer)(
            il2cpp.string_new("_EmissionBrightness"), g_game.Shader_PropertyToID);
    void *ctrl_type = bridge_type_object(g_game.MaterialPropertyBlockController);
    int found = 0;
    for (int i = 0; i < g->el_count; i++) {
        Element *e = &g->el[i];
        void *tr = child_at(root, e->at.path, e->at.depth);
        if (!tr)
            continue;
        e->tr = il2cpp.gchandle_new(tr, false);
        CALL(ptr_fn, Transform_get_localPosition_Injected, tr, &e->pos0);
        CALL(ptr_fn, Transform_get_localRotation_Injected, tr, &e->rot0);
        CALL(ptr_fn, Transform_get_localScale_Injected, tr, &e->scale0);
        void *ctrl = ctrl_type ? CALL(component_fn, Component_GetComponent, tr, ctrl_type) : NULL;
        e->ctrl = alive(ctrl) ? il2cpp.gchandle_new(ctrl, false) : 0;
        e->lookup = e->lookup0;
        e->moved = false;
        for (int k = 0; k <= CHANNELS; k++)
            e->last[k] = -1;
        found++;
    }
    g->root = il2cpp.gchandle_new(root, false);
    g->scene = scene;
    g->active = g->active0;
    memcpy(g->presets, g->presets0, sizeof(Preset) * (size_t)g->preset_count);
    for (int i = 0; i < g->tg_count; i++) {
        g->tg[i].index = g->tg[i].index0;
        g->tg[i].old_index = -1; // the first LateUpdate sets the switch's material
    }
    LOG("%s: moving grid: %d of %d cubes found", env->serialized_name, found, g->el_count);
    return true;
}

// FloatTextureProcessor3DMaterialSwitchEffectTarget.SetMaterialsIfNeeded: the grid materials are the same apart from
// their lookup values, so switching one is switching which values the cube follows.
static void switch_materials(Grid *g)
{
    for (int i = 0; i < g->tg_count; i++) {
        Target *t = &g->tg[i];
        if (t->kind != T_SWITCH || !t->material_count)
            continue;
        t->index = t->index < 0 ? 0 : t->index >= t->material_count ? t->material_count - 1 : t->index;
        if (t->index == t->old_index)
            continue;
        t->old_index = t->index;
        for (int k = 0; k < t->element_count; k++)
            g->el[t->elements[k]].lookup = t->materials[t->index];
    }
}

void grid_update(float song_time)
{
    for (int env = 0; env < g_env_count; env++) {
        Grid *g = &g_grid[env];
        if (!g->present)
            continue;
        if (g->scene && !alive(target(g->root)))
            unresolve(g); // the scene went
        if (!g->scene) {
            if (g->retry-- > 0)
                continue;
            g->retry = 30;
            if (!resolve(g, &g_envs[env]))
                continue;
        }
        switch_materials(g);
        compute(g, song_time);
        for (int i = 0; i < g->el_count; i++) {
            Element *e = &g->el[i];
            if (!e->tr)
                continue;
            if (e->lookup < 0) {
                restore_cube(e);
                continue;
            }
            const float *cell =
                &g->cells[((e->cell[2] * g->size[1] + e->cell[1]) * g->size[0] + e->cell[0]) * CHANNELS];
            if (cell[0] == e->last[0] && cell[1] == e->last[1] && cell[2] == e->last[2] && cell[3] == e->last[3] &&
                (float)e->lookup == e->last[CHANNELS])
                continue;
            memcpy(e->last, cell, sizeof(float) * CHANNELS);
            e->last[CHANNELS] = (float)e->lookup;
            place_cube(e, &g->lookups[e->lookup], cell);
        }
    }
}
