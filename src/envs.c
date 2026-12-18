#include "envs.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include <orbis/libkernel.h>

#include "effects.h"
#include "json.h"
#include "log.h"

#define O_RDONLY_    0x0000
#define O_DIRECTORY_ 0x20000
#define DT_DIR_      4
#define S_IFMT_      0170000
#define S_IFREG_     0100000
#define MANIFEST_FORMAT 1

EnvEntry g_envs[ENVS_MAX];
int g_env_count;

// FreeBSD dirent, as sceKernelGetdents returns it.
typedef struct {
    uint32_t d_fileno;
    uint16_t d_reclen;
    uint8_t d_type;
    uint8_t d_namlen;
    char d_name[256];
} KDirent;

static long file_size(const char *path)
{
    OrbisKernelStat st;
    if (sceKernelStat(path, &st) != 0 || (st.st_mode & S_IFMT_) != S_IFREG_)
        return -1;
    return (long)st.st_size;
}

static char *read_file(const char *path, size_t *len)
{
    long size = file_size(path);
    if (size < 0 || size > 1024 * 1024)
        return NULL;
    int fd = sceKernelOpen(path, O_RDONLY_, 0);
    if (fd < 0)
        return NULL;
    char *buf = malloc((size_t)size + 1);
    size_t got = 0;
    while (buf && got < (size_t)size) {
        int64_t n = sceKernelRead(fd, buf + got, (size_t)size - got);
        if (n <= 0)
            break;
        got += (size_t)n;
    }
    sceKernelClose(fd);
    if (!buf || got != (size_t)size) {
        free(buf);
        return NULL;
    }
    buf[got] = 0;
    *len = got;
    return buf;
}

static int copy_str(char *out, size_t cap, const char *s)
{
    if (!s || strlen(s) >= cap)
        return 0;
    strcpy(out, s);
    return 1;
}

// Fills `e` from <dir>/environment.json. Returns 0 on success, else logs why and returns -1.
static int read_manifest(const char *folder, EnvEntry *e)
{
    memset(e, 0, sizeof(*e));
    if (strlen(ENVS_DIR) + 1 + strlen(folder) >= sizeof(e->dir)) {
        LOG("%s: folder name too long", folder);
        return -1;
    }
    strcpy(e->dir, ENVS_DIR "/");
    strcat(e->dir, folder);
    char path[256];
    strcpy(path, e->dir);
    strcat(path, "/environment.json");
    size_t len = 0;
    char *text = read_file(path, &len);
    if (!text) {
        LOG("%s: no environment.json, skipped", folder);
        return -1;
    }
    Json j;
    const JsonNode *root = json_parse(&j, text, len);
    free(text);
    int ok = 0;
    const char *why = "bad environment.json";
    if (!root) {
        why = j.error;
        goto done;
    }
    const JsonNode *format = json_get(root, "format");
    if (!format || format->type != JSON_NUMBER || (int)format->num != MANIFEST_FORMAT) {
        why = "unknown environment.json format (convert again with this version)";
        goto done;
    }
    const JsonNode *scene = json_get(root, "scene"), *info = json_get(root, "environmentInfo");
    if (!copy_str(e->serialized_name, sizeof(e->serialized_name), json_get_str(root, "serializedName")) || !scene ||
        !copy_str(e->scene_name, sizeof(e->scene_name), json_get_str(scene, "name")) ||
        !copy_str(e->scene_path, sizeof(e->scene_path), json_get_str(scene, "path")) || !info ||
        !copy_str(e->info_asset, sizeof(e->info_asset), json_get_str(info, "asset")))
        goto done;
    const JsonNode *bundles = json_get(root, "bundles"), *deps = json_get(root, "ps4Bundles");
    if (!bundles || bundles->type != JSON_ARRAY || !deps || deps->type != JSON_ARRAY)
        goto done;
    for (const JsonNode *b = bundles->child; b; b = b->next) {
        if (b->type != JSON_STRING || e->bundle_count >= ENV_BUNDLES ||
            !copy_str(e->bundles[e->bundle_count], sizeof(e->bundles[0]), b->str))
            goto done;
        strcpy(path, e->dir);
        strcat(path, "/");
        strcat(path, b->str);
        if (file_size(path) <= 0) {
            why = "a bundle is missing";
            goto done;
        }
        e->bundle_count++;
    }
    for (const JsonNode *d = deps->child; d; d = d->next)
        if (d->type != JSON_STRING || e->ps4_bundle_count >= ENV_PS4_DEPS ||
            !copy_str(e->ps4_bundles[e->ps4_bundle_count++], sizeof(e->ps4_bundles[0]), d->str))
            goto done;
    e->info_bundle = -1;
    for (int i = 0; i < e->bundle_count; i++)
        if (json_get_str(info, "bundle") && strcmp(e->bundles[i], json_get_str(info, "bundle")) == 0)
            e->info_bundle = i;
    ok = e->bundle_count > 0 && e->info_bundle >= 0;
    if (ok) {
        int n = effects_read((int)(e - g_envs), json_get(root, "effects"));
        if (n < 0)
            LOG("%s: bad effects in environment.json, the environment runs without them", folder);
        else if (n > 0)
            LOG("%s: %d effects", folder, n);
    }
done:
    json_free(&j);
    if (!ok)
        LOG("%s: %s, skipped", folder, why ? why : "bad environment.json");
    return ok ? 0 : -1;
}

int envs_scan(void)
{
    g_env_count = 0;
    int fd = sceKernelOpen(ENVS_DIR, O_RDONLY_ | O_DIRECTORY_, 0);
    if (fd < 0) {
        LOG("no %s: nothing to load", ENVS_DIR);
        return 0;
    }
    char buf[4096];
    int n;
    while ((n = sceKernelGetdents(fd, buf, sizeof(buf))) > 0) {
        for (int off = 0; off < n;) {
            KDirent *d = (KDirent *)(buf + off);
            if (d->d_reclen == 0)
                break;
            off += d->d_reclen;
            if (d->d_fileno == 0 || d->d_type != DT_DIR_ || strcmp(d->d_name, ".") == 0 || strcmp(d->d_name, "..") == 0)
                continue;
            if (g_env_count >= ENVS_MAX) {
                LOG("more than %d environments: %s and later ones skipped", ENVS_MAX, d->d_name);
                break;
            }
            EnvEntry *e = &g_envs[g_env_count];
            if (read_manifest(d->d_name, e) != 0)
                continue;
            int dup = 0;
            for (int i = 0; i < g_env_count; i++)
                dup |= strcmp(g_envs[i].serialized_name, e->serialized_name) == 0;
            if (dup) {
                LOG("%s: %s already found in another folder, skipped", d->d_name, e->serialized_name);
                continue;
            }
            LOG("environment %s: scene %s, %d bundles, %d PS4 bundles used", e->serialized_name, e->scene_name,
                e->bundle_count, e->ps4_bundle_count);
            g_env_count++;
        }
    }
    sceKernelClose(fd);
    LOG("%d environments in %s", g_env_count, ENVS_DIR);
    return g_env_count;
}
