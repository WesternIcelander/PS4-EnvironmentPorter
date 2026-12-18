#pragma once
// The game's classes and methods the plugin uses (CUSA12878 2.04), looked up by name once IL2CPP is up. Each method's
// address is checked against the IL2CPP dump (../Analysis/CUSA12878-2.04/il2cpp/redux/cs/il2cpp.cs), so a different
// game version shows up in the log instead of as a crash.

#include "bridge/il2cpp_bridge.h"

typedef struct {
    Il2CppClass *EnvironmentsListModel, *EnvironmentInfoSO, *SceneInfo, *AssetBundle, *AssetBundleCreateRequest;
    Il2CppClass *AssetBundleRequest;
    Il2CppClass *Application;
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

// Looks everything up. Returns the number of lookups that failed or didn't match the dump (0 = all good).
int game_lookup(void);
