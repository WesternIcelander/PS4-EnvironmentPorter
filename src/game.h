#pragma once
// The game's classes and methods the plugin uses (CUSA12878 2.04), looked up by name once IL2CPP is up. Each method's
// address is checked against the IL2CPP dump (../Analysis/CUSA12878-2.04/il2cpp/redux/cs/il2cpp.cs), so a different
// game version shows up in the log instead of as a crash.

#include "bridge/il2cpp_bridge.h"

typedef struct {
    Il2CppClass *EnvironmentsListModel, *EnvironmentInfoSO, *SceneInfo, *AssetBundle, *AssetBundleCreateRequest;
    Il2CppClass *AssetBundleRequest;
    Il2CppClass *Application;
    Il2CppClass *Vector4;
    Il2CppClass *MaterialPropertyBlockController;
    Il2CppClass *Addressables, *ResourceLocationMap, *ResourceLocationBase, *SceneInstance, *IResourceLocation;
    const MethodInfo *EnvironmentsListModel_ctor;                   // (IEnumerable<EnvironmentInfoSO>)
    const MethodInfo *EnvironmentsListModel_CreateFromAddressables; // ()
    const MethodInfo *EnvironmentsListModel_GetEnvironmentInfoBySerializedName;
    const MethodInfo *AssetBundle_LoadFromFileAsync;                // (string path)
    const MethodInfo *AssetBundle_LoadAssetAsync;                   // (string name, System.Type type)
    const MethodInfo *AssetBundle_GetAllLoadedAssetBundles_Native; // () -> AssetBundle[]
    const MethodInfo *Object_get_name;
    const MethodInfo *LightWithIdManager_ctor; // ()
    const MethodInfo *AssetBundle_Unload;                           // (bool unloadAllLoadedObjects)
    const MethodInfo *AssetBundleCreateRequest_get_assetBundle;     // blocks until loaded
    const MethodInfo *AssetBundleRequest_get_asset;                 // blocks until loaded
    const MethodInfo *ResourceLocationMap_ctor;                     // (string id, int capacity)
    const MethodInfo *ResourceLocationMap_Add;                      // (object key, IResourceLocation location)
    const MethodInfo *ResourceLocationBase_ctor; // (name, id, providerId, Type, params IResourceLocation[] dependencies)
    const MethodInfo *Application_CallLogCallback;        // (string, string stackTrace, LogType, bool onMainThread)
    const MethodInfo *Application_add_logMessageReceived; // (LogCallback)
    const MethodInfo *AddressablesImpl_GetResourceLocations; // (object key, Type type, out IList<IResourceLocation>)
    // Effects (effects.c): the stub class and the Unity calls the effects use, called through their code pointers.
    const MethodInfo *FloatFxGroupEffectCollectionTarget_SetValue;     // (int groupId, int elementId, float value)
    const MethodInfo *FloatFxGroupEffectCollectionTarget_TriggerValue; // (int groupId, int elementId, float value)
    const MethodInfo *Object_GetInstanceID;                 // () -> int
    const MethodInfo *Component_get_transform;              // () -> Transform
    const MethodInfo *Component_get_gameObject;             // () -> GameObject
    const MethodInfo *GameObject_get_scene;                 // () -> Scene (struct { int handle })
    const MethodInfo *GameObject_SetActive;                 // (bool)
    const MethodInfo *Scene_GetNameInternal;                // static (int handle) -> string
    const MethodInfo *Transform_get_parent;                 // () -> Transform
    const MethodInfo *Transform_GetSiblingIndex;            // () -> int
    const MethodInfo *Transform_get_childCount;             // () -> int
    const MethodInfo *Transform_GetChild;                   // (int) -> Transform; throws when out of range
    const MethodInfo *Transform_get_localScale_Injected;    // (out Vector3)
    const MethodInfo *Transform_set_localScale_Injected;    // (ref Vector3)
    const MethodInfo *Transform_get_localRotation_Injected; // (out Quaternion)
    const MethodInfo *Transform_set_localRotation_Injected; // (ref Quaternion)
    const MethodInfo *Transform_get_position_Injected;      // (out Vector3)
    // Coldplay's SDF points (effects.c): what PC's SDFArrayManager does every frame.
    const MethodInfo *Shader_PropertyToID;                  // static (string) -> int
    const MethodInfo *Shader_SetGlobalVectorArray;          // static (int nameID, Vector4[] values)
    const MethodInfo *AudioTimeSyncController_Update;       // () every frame of a level
    // PC's _granularityMultiplier, which the PS4's class lacks (effects.c).
    const MethodInfo *FloatArrayMaterialPropertyEffectTarget_SetValue;     // (int groupId, int elementId, float value)
    const MethodInfo *FloatArrayMaterialPropertyEffectTarget_TriggerValue; // (int groupId, int elementId, float value)
    // Cube's moving grid (grid.c).
    const MethodInfo *Transform_get_localPosition_Injected; // (out Vector3)
    const MethodInfo *Transform_set_localPosition_Injected; // (ref Vector3)
    const MethodInfo *GameObject_get_transform;             // () -> Transform
    const MethodInfo *Component_GetComponent;               // (System.Type) -> Component
    const MethodInfo *SceneManager_GetSceneByName;          // static (string) -> Scene (struct { int handle })
    const MethodInfo *Scene_GetRootGameObjects;             // (Scene* this) -> GameObject[]
    const MethodInfo *Scene_GetIsLoadedInternal;            // static (int handle) -> bool
    const MethodInfo *MaterialPropertyBlock_SetFloat;       // (int nameID, float value)
    const MethodInfo *MaterialPropertyBlockController_get_materialPropertyBlock; // () -> MaterialPropertyBlock
    const MethodInfo *MaterialPropertyBlockController_ApplyChanges;             // () sets the block on its renderers
    const MethodInfo *MaterialPropertyBlockColorSetter_SetColor;                // (Color)
} Game;

extern Game g_game;

// Field offsets (dump).
#define ELM_ENV_INFOS    0x10 // EnvironmentsListModel._envInfos: EnvironmentInfoSO[]
#define ELM_ENV_INFO_MAP 0x28 // EnvironmentsListModel._envInfoMap: Dictionary<string, EnvironmentInfoSO>
#define EIS_SERIALIZED_NAME 0x30 // EnvironmentInfoSO._serializedName: string
#define ADDRESSABLES_IMPL_LOCATORS 0x30 // AddressablesImpl.m_ResourceLocators: List<ResourceLocatorInfo>
#define LOCATOR_INFO_LOCATOR 0x10       // ResourceLocatorInfo.Locator: IResourceLocator
#define LIST_ITEMS 0x10 // List<T>._items: T[]
#define LIST_SIZE  0x18 // List<T>._size: int
#define OBJECT_CACHED_PTR 0x10 // UnityEngine.Object.m_CachedPtr: the native object, 0 once destroyed
#define FFX_COLLECTION_TARGETS 0x20 // FloatFxGroupEffectCollectionTarget._floatFxGroupEffectTargets
#define FAMPET_PROPERTY_NAME 0x28  // FloatArrayMaterialPropertyEffectTarget._propertyName: string
#define ATSC_SONG_TIME 0x84         // AudioTimeSyncController._songTime: float

// Looks everything up. Returns the number of lookups that failed or didn't match the dump (0 = all good).
int game_lookup(void);
