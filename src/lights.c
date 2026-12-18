#include "lights.h"

#include <stdint.h>
#include <string.h>

#include <orbis/libkernel.h>

#include "game.h"
#include "log.h"

// LightWithIdManager's constructor is the only code that holds the size: it creates _lights and _colors with
// kMaxLightId + 1 = 501 elements ("mov esi, 501" before each il2cpp array allocation). Every other method goes by the
// arrays' lengths. So the two constants are rewritten in place; managers created afterwards get the larger arrays.
static const struct {
    uint32_t offset; // from the start of the constructor, at the "mov esi, imm32" opcode
} SITES[] = { {0x71}, {0x7f} };

#define OLD_SIZE 501u
#define PROT_RWX 7

int lights_install(void)
{
    uint8_t *ctor = (uint8_t *)g_game.LightWithIdManager_ctor->methodPointer;
    const unsigned count = sizeof(SITES) / sizeof(SITES[0]);
    for (unsigned i = 0; i < count; i++) {
        const uint8_t *p = ctor + SITES[i].offset;
        uint32_t size;
        memcpy(&size, p + 1, 4);
        if (p[0] != 0xBE || size != OLD_SIZE) {
            LOG("light ids: constructor differs at +0x%x (%02x %u): limit left at %u", SITES[i].offset, p[0], size,
                OLD_SIZE - 1);
            return 1;
        }
    }
    uintptr_t page = (uintptr_t)ctor & ~0x3FFFULL;
    if (sceKernelMprotect((void *)page, 0x8000, PROT_RWX) != 0) {
        LOG("light ids: mprotect failed: limit left at %u", OLD_SIZE - 1);
        return 1;
    }
    const uint32_t size = LIGHTS_MAX_ID + 1;
    for (unsigned i = 0; i < count; i++)
        memcpy(ctor + SITES[i].offset + 1, &size, 4);
    LOG("light ids: highest id raised from %u to %u", OLD_SIZE - 1, LIGHTS_MAX_ID);
    return 0;
}
