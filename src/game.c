#include "game.h"

#include "log.h"

Game g_game;

typedef struct {
    Il2CppClass **klass;
    const char *ns, *name;
} ClassLookup;

typedef struct {
    const MethodInfo **out;
    const char *ns, *klass, *method;
    int argc;     // -1: find by rva (overloads with the same argument count)
    uint32_t rva; // dump address
} MethodLookup;

#define RL "UnityEngine.ResourceManagement.ResourceLocations"

static const ClassLookup CLASSES[] = {
    {&g_game.EnvironmentsListModel, "", "EnvironmentsListModel"},
    {&g_game.EnvironmentInfoSO, "", "EnvironmentInfoSO"},
    {&g_game.SceneInfo, "", "SceneInfo"},
    {&g_game.AssetBundle, "UnityEngine", "AssetBundle"},
    {&g_game.AssetBundleCreateRequest, "UnityEngine", "AssetBundleCreateRequest"},
    {&g_game.AssetBundleRequest, "UnityEngine", "AssetBundleRequest"},
    {&g_game.Application, "UnityEngine", "Application"},
    {&g_game.Vector4, "UnityEngine", "Vector4"},
    {&g_game.MaterialPropertyBlockController, "", "MaterialPropertyBlockController"},
    {&g_game.Addressables, "UnityEngine.AddressableAssets", "Addressables"},
    {&g_game.ResourceLocationMap, "UnityEngine.AddressableAssets.ResourceLocators", "ResourceLocationMap"},
    {&g_game.ResourceLocationBase, RL, "ResourceLocationBase"},
    {&g_game.IResourceLocation, RL, "IResourceLocation"},
    {&g_game.SceneInstance, "UnityEngine.ResourceManagement.ResourceProviders", "SceneInstance"},
};

static const MethodLookup METHODS[] = {
    {&g_game.EnvironmentsListModel_ctor, "", "EnvironmentsListModel", ".ctor", 1, 0x00963010},
    {&g_game.EnvironmentsListModel_CreateFromAddressables, "", "EnvironmentsListModel", "CreateFromAddressables", 0,
     0x00963690},
    {&g_game.EnvironmentsListModel_GetEnvironmentInfoBySerializedName, "", "EnvironmentsListModel",
     "GetEnvironmentInfoBySerializedName", 1, 0x00963990},
    {&g_game.AssetBundle_LoadFromFileAsync, "UnityEngine", "AssetBundle", "LoadFromFileAsync", 1, 0x02DE1890},
    {&g_game.AssetBundle_LoadAssetAsync, "UnityEngine", "AssetBundle", "LoadAssetAsync", 2, 0x02DE1950},
    {&g_game.AssetBundle_GetAllLoadedAssetBundles_Native, "UnityEngine", "AssetBundle", "GetAllLoadedAssetBundles_Native",
     0, 0x02DE17C0},
    {&g_game.Object_get_name, "UnityEngine", "Object", "get_name", 0, 0},
    {&g_game.LightWithIdManager_ctor, "", "LightWithIdManager", ".ctor", 0, 0x019A7430},
    {&g_game.AssetBundle_Unload, "UnityEngine", "AssetBundle", "Unload", 1, 0x02DE1EA0},
    {&g_game.AssetBundleCreateRequest_get_assetBundle, "UnityEngine", "AssetBundleCreateRequest", "get_assetBundle", 0,
     0x02DE1F60},
    {&g_game.AssetBundleRequest_get_asset, "UnityEngine", "AssetBundleRequest", "get_asset", 0, 0x01A76870},
    {&g_game.ResourceLocationMap_ctor, "UnityEngine.AddressableAssets.ResourceLocators", "ResourceLocationMap", ".ctor", -1,
     0x02842C70},
    {&g_game.ResourceLocationMap_Add, "UnityEngine.AddressableAssets.ResourceLocators", "ResourceLocationMap", "Add", -1,
     0x02845E60},
    {&g_game.ResourceLocationBase_ctor, RL, "ResourceLocationBase", ".ctor", 5, 0x02CC9E90},
    {&g_game.Application_CallLogCallback, "UnityEngine", "Application", "CallLogCallback", 4, 0x02DF15F0},
    {&g_game.Application_add_logMessageReceived, "UnityEngine", "Application", "add_logMessageReceived", 1, 0},
    {&g_game.AddressablesImpl_GetResourceLocations, "UnityEngine.AddressableAssets", "AddressablesImpl",
     "GetResourceLocations", 3, 0x0282ACA0},
    {&g_game.FloatFxGroupEffectCollectionTarget_SetValue, "", "FloatFxGroupEffectCollectionTarget", "SetValue", 3,
     0x01C7DC60},
    {&g_game.FloatFxGroupEffectCollectionTarget_TriggerValue, "", "FloatFxGroupEffectCollectionTarget", "TriggerValue", 3,
     0x01C7DCD0},
    {&g_game.Object_GetInstanceID, "UnityEngine", "Object", "GetInstanceID", 0, 0x02E69090},
    {&g_game.Component_get_transform, "UnityEngine", "Component", "get_transform", 0, 0x02E5D490},
    {&g_game.Component_get_gameObject, "UnityEngine", "Component", "get_gameObject", 0, 0x02E5D4E0},
    {&g_game.GameObject_get_scene, "UnityEngine", "GameObject", "get_scene", 0, 0x02E64B30},
    {&g_game.GameObject_SetActive, "UnityEngine", "GameObject", "SetActive", 1, 0x02E63C60},
    {&g_game.Scene_GetNameInternal, "UnityEngine.SceneManagement", "Scene", "GetNameInternal", 1, 0x02E82760},
    {&g_game.Transform_get_parent, "UnityEngine", "Transform", "get_parent", 0, 0x02E75E30},
    {&g_game.Transform_GetSiblingIndex, "UnityEngine", "Transform", "GetSiblingIndex", 0, 0x02E79EF0},
    {&g_game.Transform_get_childCount, "UnityEngine", "Transform", "get_childCount", 0, 0x02E79CE0},
    {&g_game.Transform_GetChild, "UnityEngine", "Transform", "GetChild", 1, 0x02E7A550},
    {&g_game.Transform_get_localScale_Injected, "UnityEngine", "Transform", "get_localScale_Injected", 1, 0x02E75CE0},
    {&g_game.Transform_set_localScale_Injected, "UnityEngine", "Transform", "set_localScale_Injected", 1, 0x02E75DD0},
    {&g_game.Transform_get_localRotation_Injected, "UnityEngine", "Transform", "get_localRotation_Injected", 1,
     0x02E75A20},
    {&g_game.Transform_set_localRotation_Injected, "UnityEngine", "Transform", "set_localRotation_Injected", 1,
     0x02E75A80},
    {&g_game.Transform_get_position_Injected, "UnityEngine", "Transform", "get_position_Injected", 1, 0x02E74420},
    {&g_game.Shader_PropertyToID, "UnityEngine", "Shader", "PropertyToID", 1, 0x02E11C80},
    {&g_game.Shader_SetGlobalVectorArray, "UnityEngine", "Shader", "SetGlobalVectorArray", -1, 0x02E189B0},
    {&g_game.AudioTimeSyncController_Update, "", "AudioTimeSyncController", "Update", 0, 0x01B3E500},
    {&g_game.FloatArrayMaterialPropertyEffectTarget_SetValue, "", "FloatArrayMaterialPropertyEffectTarget", "SetValue", 3,
     0x01C7D5D0},
    {&g_game.FloatArrayMaterialPropertyEffectTarget_TriggerValue, "", "FloatArrayMaterialPropertyEffectTarget",
     "TriggerValue", 3, 0x01C7D990},
    {&g_game.Transform_get_localPosition_Injected, "UnityEngine", "Transform", "get_localPosition_Injected", 1,
     0x02E74610},
    {&g_game.Transform_set_localPosition_Injected, "UnityEngine", "Transform", "set_localPosition_Injected", 1,
     0x02E74700},
    {&g_game.GameObject_get_transform, "UnityEngine", "GameObject", "get_transform", 0, 0x02E63AB0},
    {&g_game.Component_GetComponent, "UnityEngine", "Component", "GetComponent", -1, 0x02E5D530},
    {&g_game.SceneManager_GetSceneByName, "UnityEngine.SceneManagement", "SceneManager", "GetSceneByName", 1, 0x02E83480},
    {&g_game.Scene_GetRootGameObjects, "UnityEngine.SceneManagement", "Scene", "GetRootGameObjects", 0, 0x02E82A00},
    {&g_game.Scene_GetIsLoadedInternal, "UnityEngine.SceneManagement", "Scene", "GetIsLoadedInternal", 1, 0x02E827B0},
    {&g_game.MaterialPropertyBlock_SetFloat, "UnityEngine", "MaterialPropertyBlock", "SetFloat", -1, 0x02E11AA0},
    {&g_game.MaterialPropertyBlockController_get_materialPropertyBlock, "", "MaterialPropertyBlockController",
     "get_materialPropertyBlock", 0, 0x019AC240},
    {&g_game.MaterialPropertyBlockController_ApplyChanges, "", "MaterialPropertyBlockController", "ApplyChanges", 0,
     0x019AC010},
    {&g_game.MaterialPropertyBlockColorSetter_SetColor, "", "MaterialPropertyBlockColorSetter", "SetColor", 1, 0x019A90C0},
};

int game_lookup(void)
{
    int failed = 0;
    for (unsigned i = 0; i < sizeof(CLASSES) / sizeof(CLASSES[0]); i++) {
        const ClassLookup *c = &CLASSES[i];
        *c->klass = bridge_find_class(NULL, c->ns, c->name);
        if (!*c->klass) {
            LOG("class %s%s%s not found", c->ns, *c->ns ? "." : "", c->name);
            failed++;
        }
    }
    for (unsigned i = 0; i < sizeof(METHODS) / sizeof(METHODS[0]); i++) {
        const MethodLookup *m = &METHODS[i];
        const MethodInfo *mi = m->argc < 0 ? bridge_find_method_rva(NULL, m->ns, m->klass, m->rva)
                                           : bridge_find_method(NULL, m->ns, m->klass, m->method, m->argc);
        uintptr_t rva = mi ? bridge_rva((uintptr_t)mi->methodPointer) : 0;
        if (!mi || (m->rva && rva != m->rva)) { // rva 0: not checked (not in the dump)
            if (!mi)
                LOG("method %s.%s/%d not found", m->klass, m->method, m->argc);
            else
                LOG("method %s.%s/%d at 0x%lx, expected 0x%x: not game version 2.04?", m->klass, m->method, m->argc,
                    (unsigned long)rva, m->rva);
            *m->out = NULL;
            failed++;
            continue;
        }
        *m->out = mi;
    }
    LOG("game lookups: %d classes, %d methods, %d failed", (int)(sizeof(CLASSES) / sizeof(CLASSES[0])),
        (int)(sizeof(METHODS) / sizeof(METHODS[0])), failed);
    return failed;
}
