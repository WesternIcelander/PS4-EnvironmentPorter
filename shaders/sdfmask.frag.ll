; SimpleLit stand-in for Coldplay's ribbons: sdfgradient.frag.ll's emission through two scrolling masks (PC 1.47.0
; Custom/SimpleLit with EMISSION_MASK SECONDARY_EMISSION_MASK _MASKBLEND_ADD _EMISSION_TEXTURE_SOURCE_SDF
; _EMISSION_ALPHA_SOURCE_COPY_EMISSION _EMISSIONCOLORTYPE_GRADIENT _EMISSIONTEXTURE_SIMPLE HEIGHT_FOG _CUSTOM_TIME_FREEZE).
; Written from that variant's compiled code: as sdfgradient.frag.ll, but with
;   (x, y) = @emissionMasks(SDF points and noise before _EmissionBrightness) (common.ll)
;   g = _EmissionGradientTex((y, frac(...)) * ST.xy); a = _EmissionGradientAffectsAlpha > 0.5 ? g.a : x (back to gamma if sRGB: _EmissionGradientTex_SRGB)
; User data: _EmissionGradientTex s[0:7], its sampler s[8:11], table pointer s[12:13]: _SDFNoiseTex 0, _EmissionMask 32,
; _SecondaryEmissionMask 64, their samplers 96, 112, 128, __GLOBAL_CB__ 144. Inputs: param0 uv, param1 world position.
; ps4: {"stage":"pixel","textures":["_EmissionGradientTex",{"name":"_SDFNoiseTex","dim":3},"_EmissionMask","_SecondaryEmissionMask","_BloomPrePassTexture"],"inputs":3,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":304,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_EmissionGradientTex_ST","cols":4,"offset":32},{"name":"_NominalDiffuseLevel","cols":3,"offset":48},{"name":"_TimeOffset","cols":1,"offset":60},{"name":"_SDFNoiseOffset","cols":3,"offset":64},{"name":"_SDFPointIntensity","cols":1,"offset":76},{"name":"_SDFNoisePanning","cols":3,"offset":80},{"name":"_SDFNegativeIntensity","cols":1,"offset":92},{"name":"_AmbientMultiplier","cols":1,"offset":96},{"name":"_AmbientMinimalValue","cols":1,"offset":100},{"name":"_EmissionBrightness","cols":1,"offset":104},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":108},{"name":"_EmissionGradientPanningSpeed","cols":1,"offset":112},{"name":"_EmissionGradientAffectsAlpha","cols":1,"offset":116},{"name":"_EmissionGradientIntensity","cols":1,"offset":120},{"name":"_EmissionGradientPosition","cols":1,"offset":124},{"name":"_SDFNoiseIntensity","cols":1,"offset":128},{"name":"_SDFNoiseScale","cols":1,"offset":132},{"name":"_FogHeightScale","cols":1,"offset":136},{"name":"_FogHeightOffset","cols":1,"offset":140},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":144},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":148},{"name":"_SDFPointArray","cols":4,"array":3,"offset":160},{"name":"_EmissionMask_ST","cols":4,"offset":208},{"name":"_SecondaryEmissionMask_ST","cols":4,"offset":224},{"name":"_EmissionMaskSpeed","cols":2,"offset":240},{"name":"_SecondaryEmissionMaskSpeed","cols":2,"offset":248},{"name":"_EmissionMaskIntensity","cols":1,"offset":256},{"name":"_SecondaryEmissionMaskIntensity","cols":1,"offset":260},{"name":"_InputUvMultiplier","cols":2,"offset":264},{"name":"_EmissionGradientTex_SRGB","cols":1,"offset":152},{"name":"_FogStartOffset","cols":1,"offset":272},{"name":"_FogScale","cols":1,"offset":276},{"name":"_EmissionFogSuppression","cols":1,"offset":280},{"name":"_CustomFogAttenuation","cols":1,"offset":284},{"name":"_CustomFogOffset","cols":1,"offset":288}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %gradT, <4 x i32> inreg %gradS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %noT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %m1T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %m2T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 64)
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 96)
  %noS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 128)
  %m1S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 144)
  %m2S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 160)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 176)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 192)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 208)
  %u = interp %ij, %prim, 0, 0
  %v = interp %ij, %prim, 0, 1
  %wx = interp %ij, %prim, 1, 0
  %wy = interp %ij, %prim, 1, 1
  %wz = interp %ij, %prim, 1, 2
  %t = call float @cbf(<4 x i32> %cb, i32 60)
  %t05 = fmul float %t, f(0.05)
  %e0 = call float @sdfRaw(<4 x i32> %cb, <8 x i32> %noT, <4 x i32> %noS, float %wx, float %wy, float %wz)
  %exy = call <2 x float> @emissionMasks(<4 x i32> %cb, <8 x i32> %m1T, <4 x i32> %m1S, <8 x i32> %m2T, <4 x i32> %m2S, float %u, float %v, float %e0)
  %e = extractelement <2 x float> %exy, i32 0
  %ey = extractelement <2 x float> %exy, i32 1
  ; gradient
  %gps = call float @cbf(<4 x i32> %cb, i32 112)
  %gpo = call float @cbf(<4 x i32> %cb, i32 124)
  %gv0 = call float @llvm.fma.f32(float %gps, float %t05, float %gpo)
  %gv = call float @frac(float %gv0)
  %gsx = call float @cbf(<4 x i32> %cb, i32 32)
  %gsy = call float @cbf(<4 x i32> %cb, i32 36)
  %gu = fmul float %ey, %gsx
  %gvv = fmul float %gv, %gsy
  %g0 = call <4 x float> @sample2d(<8 x i32> %gradT, <4 x i32> %gradS, float %gu, float %gvv)
  %gsrgb = call float @cbf(<4 x i32> %cb, i32 152)
  %g = call <4 x float> @gammaIf(<4 x float> %g0, float %gsrgb)
  %aff = call float @cbf(<4 x i32> %cb, i32 116)
  %useA = fcmp olt float 0.5, %aff
  %gA = extractelement <4 x float> %g, i32 3
  %a = select i1 %useA, float %gA, float %e
  %gi = call float @cbf(<4 x i32> %cb, i32 120)
  %etr0 = call float @cbf(<4 x i32> %cb, i32 16)
  %etr = call float @toGamma(float %etr0)
  %etg0 = call float @cbf(<4 x i32> %cb, i32 20)
  %etg = call float @toGamma(float %etg0)
  %etb0 = call float @cbf(<4 x i32> %cb, i32 24)
  %etb = call float @toGamma(float %etb0)
  %eta = call float @cbf(<4 x i32> %cb, i32 28)
  %emR = call float @emitChannel(<4 x float> %g, i32 0, float %a, float %gi, float %etr, float %eta)
  %emG = call float @emitChannel(<4 x float> %g, i32 1, float %a, float %gi, float %etg, float %eta)
  %emB = call float @emitChannel(<4 x float> %g, i32 2, float %a, float %gi, float %etb, float %eta)
  ; ambient
  %am = call float @cbf(<4 x i32> %cb, i32 96)
  %amin = call float @cbf(<4 x i32> %cb, i32 100)
  %cR = call float @ambientChannel(<4 x i32> %cb, i32 0, i32 48, float %am, float %amin, float %emR)
  %cG = call float @ambientChannel(<4 x i32> %cb, i32 4, i32 52, float %am, float %amin, float %emG)
  %cB = call float @ambientChannel(<4 x i32> %cb, i32 8, i32 56, float %am, float %amin, float %emB)
  %bl = call float @cbf(<4 x i32> %cb, i32 108)
  %alpha0 = fmul float %bl, %gi
  %alpha = fmul float %alpha0, f(0.3)
  %c0 = insertelement <4 x float> undef, float %cR, i32 0
  %c1 = insertelement <4 x float> %c0, float %cG, i32 1
  %c2 = insertelement <4 x float> %c1, float %cB, i32 2
  %c3 = insertelement <4 x float> %c2, float %alpha, i32 3
  %sfog = fmul float %a, %eta
  %ft = call float @fogAmount(<4 x i32> %cb, <4 x i32> %cam, i32 272, i32 136, float %sfog, float %wx, float %wy, float %wz)
  %fu = interp %ij, %prim, 2, 0
  %fv = interp %ij, %prim, 2, 1
  %fw = interp %ij, %prim, 2, 3
  %fogged = call <4 x float> @bloomFog(<4 x float> %c3, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)
  %out = call <4 x float> @toLinear(<4 x float> %fogged)
  call void @export(<4 x float> %out)
  ret void
}
