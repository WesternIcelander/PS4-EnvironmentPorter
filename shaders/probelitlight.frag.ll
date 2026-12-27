; SimpleLit stand-in lit by the baked reflection probe (PC 1.47.0 Custom/SimpleLit with REFLECTION_PROBE
; _PROBE_CALCULATION_PRECISE OCCLUSION_BEFORE_EMISSION _OCCLUSION_SOURCE_MPM_B _EMISSIONTEXTURE_SIMPLE _EMISSION_ALPHA_SOURCE_COPY_EMISSION
; HEIGHT_FOG ENABLE_BLOOM_FOG), with a white-boosted emission through a multiplied mask and depth-softened height fog (EMISSION_MASK _EMISSIONCOLORTYPE_MAINEFFECT HEIGHT_FOG_DEPTH_SOFTEN; Halloween2's pumpkin faces).
; Written from that variant's compiled code: @probeLight, @probeLitColor (mask 2, white boost 1) and @probeFog (soften 1) in
; common.ll, then the bloom fog. Generated with the other probelit*.frag.ll from one template; keep them alike.
; User data: _EmissionTex s[0:7], its sampler s[8:11], table pointer s[12:13]: _EmissionMask 0, _ReflectionProbeTexture1 32, _ReflectionProbeTexture2 64, _BloomPrePassTexture 96, their samplers 128-176,
; UnityPerCamera 192, __GLOBAL_CB__ 208. Inputs: param0 emission and mask uv, param1 world position, param2 fog screen position, param3 world normal.
; ps4: {"stage":"pixel","textures":["_EmissionTex","_EmissionMask",{"name":"_ReflectionProbeTexture1","dim":4},{"name":"_ReflectionProbeTexture2","dim":4},"_BloomPrePassTexture"],"inputs":4,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":256,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_NominalDiffuseLevel","cols":3,"offset":32},{"name":"_Smoothness","cols":1,"offset":44},{"name":"_Metallic","cols":1,"offset":48},{"name":"_AmbientMultiplier","cols":1,"offset":52},{"name":"_AmbientMinimalValue","cols":1,"offset":56},{"name":"_EmissionBrightness","cols":1,"offset":60},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":64},{"name":"_EmissionTexWhiteboostMultiplier","cols":1,"offset":68},{"name":"_EmissionMaskIntensity","cols":1,"offset":72},{"name":"_ReflectionProbeIntensity","cols":1,"offset":76},{"name":"_ReflectionProbeGrayscale","cols":1,"offset":80},{"name":"_ColoredMetalMultiplier","cols":1,"offset":84},{"name":"_WhiteOffset","cols":1,"offset":88},{"name":"_BaseColorBoost","cols":1,"offset":92},{"name":"_BaseColorBoostThreshold","cols":1,"offset":96},{"name":"_LightProbeLightBakeIdA","cols":4,"offset":112},{"name":"_LightProbeLightBakeIdB","cols":4,"offset":128},{"name":"_LightProbeLightBakeIdC","cols":4,"offset":144},{"name":"_LightProbeLightBakeIdD","cols":4,"offset":160},{"name":"_LightProbeLightBakeIdE","cols":4,"offset":176},{"name":"_LightProbeLightBakeIdF","cols":4,"offset":192},{"name":"_FogStartOffset","cols":1,"offset":208},{"name":"_FogScale","cols":1,"offset":212},{"name":"_EmissionFogSuppression","cols":1,"offset":216},{"name":"_CustomFogAttenuation","cols":1,"offset":220},{"name":"_CustomFogOffset","cols":1,"offset":224},{"name":"_FogHeightScale","cols":1,"offset":228},{"name":"_FogHeightOffset","cols":1,"offset":232},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":236},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":240},{"name":"_FogSoften","cols":1,"offset":244},{"name":"_FogSoftenOffset","cols":1,"offset":248}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %emT, <4 x i32> inreg %emS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %maT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %p1T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %p2T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 64)
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 96)
  %maS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 128)
  %p1S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 144)
  %p2S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 160)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 176)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 192)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 208)
  %eu = interp %ij, %prim, 0, 0
  %ev = interp %ij, %prim, 0, 1
  %mu = interp %ij, %prim, 0, 2
  %mv = interp %ij, %prim, 0, 3
  %wx = interp %ij, %prim, 1, 0
  %wy = interp %ij, %prim, 1, 1
  %wz = interp %ij, %prim, 1, 2
  %nx = interp %ij, %prim, 3, 0
  %ny = interp %ij, %prim, 3, 1
  %nz = interp %ij, %prim, 3, 2
  %fu = interp %ij, %prim, 2, 0
  %fv = interp %ij, %prim, 2, 1
  %fw = interp %ij, %prim, 2, 3
  %cp = call <4 x float> @camPos(<4 x i32> %cam)
  %l = call <4 x float> @probeLight(<4 x i32> %cb, <4 x float> %cp, <8 x i32> %p1T, <4 x i32> %p1S, <8 x i32> %p2T, <4 x i32> %p2S, float %wx, float %wy, float %wz, float %nx, float %ny, float %nz)
  %c = call <4 x float> @probeLitColor(i32 2, i32 1, <4 x i32> %cb, <4 x float> %l, <8 x i32> %emT, <4 x i32> %emS, <8 x i32> %maT, <4 x i32> %maS, float %eu, float %ev, float %mu, float %mv)
  %xa = call float @probeXa(i32 2, <4 x i32> %cb, <8 x i32> %emT, <4 x i32> %emS, <8 x i32> %maT, <4 x i32> %maS, float %eu, float %ev, float %mu, float %mv)
  %ft = call float @probeFog(i32 1, <4 x i32> %cb, <4 x float> %cp, float %xa, float %wx, float %wy, float %wz)
  %fogged = call <4 x float> @bloomFog(<4 x float> %c, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)
  call void @export(<4 x float> %fogged)
  ret void
}
