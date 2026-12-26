; SimpleLit stand-in, emission from SDF points and 3D noise, no gradient (PC 1.47.0 Custom/SimpleLit with
; _EMISSION_TEXTURE_SOURCE_SDF _EMISSION_ALPHA_SOURCE_COPY_EMISSION _EMISSIONTEXTURE_SIMPLE HEIGHT_FOG _CUSTOM_TIME_FREEZE;
; Coldplay's SpheresFlat). Written from that variant's compiled code:
;   e = @sdfEmission (common.ll: SDF points and noise, times _EmissionBrightness)
;   rgb = _Color.rgb * max(_AmbientMultiplier * _NominalDiffuseLevel, _AmbientMinimalValue) + e * _EmissionTexColor.rgb * _EmissionTexColor.a
;   alpha = 3.5 * e * e * _EmissionTexColor.a * _EmissionTexBloomIntensity (* 0.3, as gradient.frag.ll)
;   then the height fog; gamma space, converted to linear. Same constant buffer as sdfgradient.frag.ll (whose gradient
;   members this one doesn't read).
; User data: _SDFNoiseTex s[0:7], its sampler s[8:11], __GLOBAL_CB__ s[12:15]. s16 primitive mask. Inputs: param1 world position.
; ps4: {"stage":"pixel","textures":[{"name":"_SDFNoiseTex","dim":3},"_BloomPrePassTexture"],"inputs":3,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":304,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_EmissionGradientTex_ST","cols":4,"offset":32},{"name":"_NominalDiffuseLevel","cols":3,"offset":48},{"name":"_TimeOffset","cols":1,"offset":60},{"name":"_SDFNoiseOffset","cols":3,"offset":64},{"name":"_SDFPointIntensity","cols":1,"offset":76},{"name":"_SDFNoisePanning","cols":3,"offset":80},{"name":"_SDFNegativeIntensity","cols":1,"offset":92},{"name":"_AmbientMultiplier","cols":1,"offset":96},{"name":"_AmbientMinimalValue","cols":1,"offset":100},{"name":"_EmissionBrightness","cols":1,"offset":104},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":108},{"name":"_EmissionGradientPanningSpeed","cols":1,"offset":112},{"name":"_EmissionGradientAffectsAlpha","cols":1,"offset":116},{"name":"_EmissionGradientIntensity","cols":1,"offset":120},{"name":"_EmissionGradientPosition","cols":1,"offset":124},{"name":"_SDFNoiseIntensity","cols":1,"offset":128},{"name":"_SDFNoiseScale","cols":1,"offset":132},{"name":"_FogHeightScale","cols":1,"offset":136},{"name":"_FogHeightOffset","cols":1,"offset":140},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":144},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":148},{"name":"_SDFPointArray","cols":4,"array":3,"offset":160},{"name":"_FogStartOffset","cols":1,"offset":272},{"name":"_FogScale","cols":1,"offset":276},{"name":"_EmissionFogSuppression","cols":1,"offset":280},{"name":"_CustomFogAttenuation","cols":1,"offset":284},{"name":"_CustomFogOffset","cols":1,"offset":288}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %noT, <4 x i32> inreg %noS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 32)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 48)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 64)
  %wx = interp %ij, %prim, 1, 0
  %wy = interp %ij, %prim, 1, 1
  %wz = interp %ij, %prim, 1, 2
  %e = call float @sdfEmission(<4 x i32> %cb, <8 x i32> %noT, <4 x i32> %noS, float %wx, float %wy, float %wz)
  %eta = call float @cbf(<4 x i32> %cb, i32 28)
  %ea = fmul float %e, %eta
  %am = call float @cbf(<4 x i32> %cb, i32 96)
  %amin = call float @cbf(<4 x i32> %cb, i32 100)
  %emR = call float @flatChannel(<4 x i32> %cb, i32 16, float %ea)
  %emG = call float @flatChannel(<4 x i32> %cb, i32 20, float %ea)
  %emB = call float @flatChannel(<4 x i32> %cb, i32 24, float %ea)
  %cR = call float @ambientChannel(<4 x i32> %cb, i32 0, i32 48, float %am, float %amin, float %emR)
  %cG = call float @ambientChannel(<4 x i32> %cb, i32 4, i32 52, float %am, float %amin, float %emG)
  %cB = call float @ambientChannel(<4 x i32> %cb, i32 8, i32 56, float %am, float %amin, float %emB)
  %bl = call float @cbf(<4 x i32> %cb, i32 108)
  %e2 = fmul float %e, %ea
  %a1 = fmul float %e2, f(3.5)
  %alpha0 = fmul float %a1, %bl
  %alpha = fmul float %alpha0, f(0.3)
  %c0 = insertelement <4 x float> undef, float %cR, i32 0
  %c1 = insertelement <4 x float> %c0, float %cG, i32 1
  %c2 = insertelement <4 x float> %c1, float %cB, i32 2
  %c3 = insertelement <4 x float> %c2, float %alpha, i32 3
  %sfog = fadd float %ea, 0.0
  %ft = call float @fogAmount(<4 x i32> %cb, <4 x i32> %cam, i32 272, i32 136, float %sfog, float %wx, float %wy, float %wz)
  %fu = interp %ij, %prim, 2, 0
  %fv = interp %ij, %prim, 2, 1
  %fw = interp %ij, %prim, 2, 3
  %fogged = call <4 x float> @bloomFog(<4 x float> %c3, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)
  %out = call <4 x float> @toLinear(<4 x float> %fogged)
  call void @export(<4 x float> %out)
  ret void
}
; e * _EmissionTexColor.a * gamma(_EmissionTexColor[ch])
define internal float @flatChannel(<4 x i32> %cb, i32 %off, float %ea) alwaysinline {
  %c0 = call float @cbf(<4 x i32> %cb, i32 %off)
  %c = call float @toGamma(float %c0)
  %r = fmul float %ea, %c
  ret float %r
}
