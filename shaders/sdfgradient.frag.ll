; SimpleLit stand-in, emission from SDF points and 3D noise through a gradient (PC 1.47.0 Custom/SimpleLit with
; _EMISSION_TEXTURE_SOURCE_SDF _EMISSION_ALPHA_SOURCE_COPY_EMISSION _EMISSIONCOLORTYPE_GRADIENT _EMISSIONTEXTURE_SIMPLE
; HEIGHT_FOG _CUSTOM_TIME_FREEZE; Coldplay's spheres). Computes what that variant computes, written from its compiled code:
;   t = _TimeOffset
;   for each of the 3 _SDFPointArray points p (xyz position, w signed radius), d = |world - p.xyz| ^ 0.5:
;     v = max(|p.w| - d, 0); p.w >= 0: pos += v * _SDFPointIntensity; p.w < 0: neg *= saturate(1 - v * _SDFNegativeIntensity)
;   n = _SDFNoiseTex(_SDFNoisePanning * t + _SDFNoiseOffset + _SDFNoiseScale * world).x
;   e = (n * _SDFNoiseIntensity + pos * neg) * _EmissionBrightness
;   g = _EmissionGradientTex((e, frac(_EmissionGradientPanningSpeed * 0.05 t + _EmissionGradientPosition)) * ST.xy) (back to gamma if sRGB: _EmissionGradientTex_SRGB)
;   a = _EmissionGradientAffectsAlpha > 0.5 ? g.a : e
;   rgb = _Color.rgb * max(_AmbientMultiplier * _NominalDiffuseLevel, _AmbientMinimalValue)
;       + saturate(a * g.rgb) * _EmissionGradientIntensity * _EmissionTexColor.rgb * _EmissionTexColor.a
;   alpha = _EmissionTexBloomIntensity * _EmissionGradientIntensity (* 0.3, as gradient.frag.ll);
;   then the bloom fog (@fogAmount, @bloomFog in common.ll; param2 the screen position). Gamma space as on PC, the result converted to linear (common.ll). The noise texture
;   is flagged sRGB, so the game linearizes it when sampling: @toGamma takes it back to the value PC reads.
; The SDF and noise part is @sdfEmission (common.ll), shared with sdf.frag.ll; its constant buffer layout is theirs.
; _SDFPointArray is a global that PC's SDFArrayManager sets every frame; where nothing sets it, it is 0 (no points).
; User data: _EmissionGradientTex s[0:7], its sampler s[8:11], table pointer s[12:13]: _SDFNoiseTex 0, its sampler 32,
; __GLOBAL_CB__ 48. s14 primitive mask. Inputs: param0 uv (unused), param1 world position.
; ps4: {"stage":"pixel","textures":["_EmissionGradientTex",{"name":"_SDFNoiseTex","dim":3},"_BloomPrePassTexture"],"inputs":3,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":304,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_EmissionGradientTex_ST","cols":4,"offset":32},{"name":"_NominalDiffuseLevel","cols":3,"offset":48},{"name":"_TimeOffset","cols":1,"offset":60},{"name":"_SDFNoiseOffset","cols":3,"offset":64},{"name":"_SDFPointIntensity","cols":1,"offset":76},{"name":"_SDFNoisePanning","cols":3,"offset":80},{"name":"_SDFNegativeIntensity","cols":1,"offset":92},{"name":"_AmbientMultiplier","cols":1,"offset":96},{"name":"_AmbientMinimalValue","cols":1,"offset":100},{"name":"_EmissionBrightness","cols":1,"offset":104},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":108},{"name":"_EmissionGradientPanningSpeed","cols":1,"offset":112},{"name":"_EmissionGradientAffectsAlpha","cols":1,"offset":116},{"name":"_EmissionGradientIntensity","cols":1,"offset":120},{"name":"_EmissionGradientPosition","cols":1,"offset":124},{"name":"_SDFNoiseIntensity","cols":1,"offset":128},{"name":"_SDFNoiseScale","cols":1,"offset":132},{"name":"_FogHeightScale","cols":1,"offset":136},{"name":"_FogHeightOffset","cols":1,"offset":140},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":144},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":148},{"name":"_SDFPointArray","cols":4,"array":3,"offset":160},{"name":"_EmissionGradientTex_SRGB","cols":1,"offset":152},{"name":"_FogStartOffset","cols":1,"offset":272},{"name":"_FogScale","cols":1,"offset":276},{"name":"_EmissionFogSuppression","cols":1,"offset":280},{"name":"_CustomFogAttenuation","cols":1,"offset":284},{"name":"_CustomFogOffset","cols":1,"offset":288}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %gradT, <4 x i32> inreg %gradS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %noT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %noS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 64)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 80)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 96)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 112)
  %wx = interp %ij, %prim, 1, 0
  %wy = interp %ij, %prim, 1, 1
  %wz = interp %ij, %prim, 1, 2
  %t = call float @cbf(<4 x i32> %cb, i32 60)
  %t05 = fmul float %t, f(0.05)
  %e = call float @sdfEmission(<4 x i32> %cb, <8 x i32> %noT, <4 x i32> %noS, float %wx, float %wy, float %wz)
  ; gradient
  %gps = call float @cbf(<4 x i32> %cb, i32 112)
  %gpo = call float @cbf(<4 x i32> %cb, i32 124)
  %gv0 = call float @llvm.fma.f32(float %gps, float %t05, float %gpo)
  %gv = call float @frac(float %gv0)
  %gsx = call float @cbf(<4 x i32> %cb, i32 32)
  %gsy = call float @cbf(<4 x i32> %cb, i32 36)
  %gu = fmul float %e, %gsx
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
