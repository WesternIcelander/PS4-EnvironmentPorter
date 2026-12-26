; SimpleLit stand-in, emission through a gradient, emission texture source (PC 1.47.0 Custom/SimpleLit with
; _EMISSIONCOLORTYPE_GRADIENT _EMISSIONTEXTURE_SIMPLE DISTORTION_SIMPLE _DISTORTION_TARGET_EMISSIONTEX HEIGHT_FOG
; _CUSTOM_TIME_FREEZE; Coldplay's dome). Computes what that variant computes, written from its compiled code:
;   t = _TimeOffset
;   uv0 = uv * _InputUvMultiplier
;   d = _DistortionTex(uv0 * ST.xy + ST.zw + 0.1 * t * _DistortionPanning * ST.xy)
;   uvE = (uv0 + 2 * 0.1 * _DistortionStrength * d.xy * _DistortionAxes - 1) * ST.xy + ST.zw + 0.05 t * _EmissionTexSpeed * ST.xy
;   e = _EmissionTex(uvE) * _EmissionBrightness
;   g = _EmissionGradientTex((e.y, frac(_EmissionGradientPanningSpeed * 0.05 t + _EmissionGradientPosition)) * ST.xy) (back to gamma if sRGB: _EmissionGradientTex_SRGB)
;   a = _EmissionGradientAffectsAlpha > 0.5 ? g.a : e.x
;   rgb = _Color.rgb * max(_AmbientMultiplier * _NominalDiffuseLevel, _AmbientMinimalValue)
;       + saturate(a * g.rgb) * _EmissionGradientIntensity * _EmissionTexColor.rgb * _EmissionTexColor.a
;   alpha = _EmissionTexBloomIntensity * _EmissionGradientIntensity (* 0.3 here, for the game's stronger bloom);
;   then the bloom fog (@fogAmount, @bloomFog in common.ll; param2 the screen position). Computed in gamma space as on PC, the result converted to linear (common.ll).
; User data: _EmissionGradientTex s[0:7], its sampler s[8:11], table pointer s[12:13]: _EmissionTex 0, _DistortionTex 32,
; their samplers 64 and 80, __GLOBAL_CB__ 96. s14 primitive mask. Inputs: param0 uv, param1 world position.
; ps4: {"stage":"pixel","textures":["_EmissionGradientTex","_EmissionTex","_DistortionTex","_BloomPrePassTexture"],"inputs":3,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":208,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_EmissionTex_ST","cols":4,"offset":32},{"name":"_EmissionGradientTex_ST","cols":4,"offset":48},{"name":"_DistortionTex_ST","cols":4,"offset":64},{"name":"_NominalDiffuseLevel","cols":3,"offset":80},{"name":"_TimeOffset","cols":1,"offset":92},{"name":"_DistortionAxes","cols":2,"offset":96},{"name":"_DistortionPanning","cols":2,"offset":104},{"name":"_EmissionTexSpeed","cols":2,"offset":112},{"name":"_InputUvMultiplier","cols":2,"offset":120},{"name":"_AmbientMultiplier","cols":1,"offset":128},{"name":"_AmbientMinimalValue","cols":1,"offset":132},{"name":"_EmissionBrightness","cols":1,"offset":136},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":140},{"name":"_EmissionGradientPanningSpeed","cols":1,"offset":144},{"name":"_EmissionGradientAffectsAlpha","cols":1,"offset":148},{"name":"_EmissionGradientIntensity","cols":1,"offset":152},{"name":"_EmissionGradientPosition","cols":1,"offset":156},{"name":"_DistortionStrength","cols":1,"offset":160},{"name":"_FogHeightScale","cols":1,"offset":164},{"name":"_FogHeightOffset","cols":1,"offset":168},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":172},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":176},{"name":"_EmissionGradientTex_SRGB","cols":1,"offset":180},{"name":"_FogStartOffset","cols":1,"offset":184},{"name":"_FogScale","cols":1,"offset":188},{"name":"_EmissionFogSuppression","cols":1,"offset":192},{"name":"_CustomFogAttenuation","cols":1,"offset":196},{"name":"_CustomFogOffset","cols":1,"offset":200}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %gradT, <4 x i32> inreg %gradS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %emT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %disT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 64)
  %emS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 96)
  %disS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 112)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 128)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 144)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 160)
  %u = interp %ij, %prim, 0, 0
  %v = interp %ij, %prim, 0, 1
  %wx = interp %ij, %prim, 1, 0
  %wy = interp %ij, %prim, 1, 1
  %wz = interp %ij, %prim, 1, 2
  %t = call float @cbf(<4 x i32> %cb, i32 92)
  %t05 = fmul float %t, f(0.05)
  %imx = call float @cbf(<4 x i32> %cb, i32 120)
  %imy = call float @cbf(<4 x i32> %cb, i32 124)
  %u0 = fmul float %u, %imx
  %v0 = fmul float %v, %imy
  ; distortion
  %dsx = call float @cbf(<4 x i32> %cb, i32 64)
  %dsy = call float @cbf(<4 x i32> %cb, i32 68)
  %dsz = call float @cbf(<4 x i32> %cb, i32 72)
  %dsw = call float @cbf(<4 x i32> %cb, i32 76)
  %d1x = call float @llvm.fma.f32(float %u0, float %dsx, float %dsz)
  %d1y = call float @llvm.fma.f32(float %v0, float %dsy, float %dsw)
  %pnx = call float @cbf(<4 x i32> %cb, i32 104)
  %pny = call float @cbf(<4 x i32> %cb, i32 108)
  %px0 = fmul float %t, %pnx
  %py0 = fmul float %t, %pny
  %px = fmul float %px0, %dsx
  %py = fmul float %py0, %dsy
  %dx = call float @llvm.fma.f32(float %px, float f(0.1), float %d1x)
  %dy = call float @llvm.fma.f32(float %py, float f(0.1), float %d1y)
  %dt = call <4 x float> @sample2d(<8 x i32> %disT, <4 x i32> %disS, float %dx, float %dy)
  %dtx = extractelement <4 x float> %dt, i32 0
  %dty = extractelement <4 x float> %dt, i32 1
  %str = call float @cbf(<4 x i32> %cb, i32 160)
  %k = fmul float %str, f(0.1)
  %axx = call float @cbf(<4 x i32> %cb, i32 96)
  %axy = call float @cbf(<4 x i32> %cb, i32 100)
  %kx = fmul float %k, %dtx
  %ky = fmul float %k, %dty
  %ax = fmul float %kx, %axx
  %ay = fmul float %ky, %axy
  %ex0a = call float @llvm.fma.f32(float %ax, float 2.0, float %u0)
  %ey0a = call float @llvm.fma.f32(float %ay, float 2.0, float %v0)
  %ex0 = fadd float %ex0a, -1.0
  %ey0 = fadd float %ey0a, -1.0
  ; emission texture
  %esx = call float @cbf(<4 x i32> %cb, i32 32)
  %esy = call float @cbf(<4 x i32> %cb, i32 36)
  %esz = call float @cbf(<4 x i32> %cb, i32 40)
  %esw = call float @cbf(<4 x i32> %cb, i32 44)
  %ex1 = call float @llvm.fma.f32(float %ex0, float %esx, float %esz)
  %ey1 = call float @llvm.fma.f32(float %ey0, float %esy, float %esw)
  %spx = call float @cbf(<4 x i32> %cb, i32 112)
  %spy = call float @cbf(<4 x i32> %cb, i32 116)
  %sx = fmul float %t05, %spx
  %sy = fmul float %t05, %spy
  %ex = call float @llvm.fma.f32(float %sx, float %esx, float %ex1)
  %ey = call float @llvm.fma.f32(float %sy, float %esy, float %ey1)
  %e = call <4 x float> @sample2d(<8 x i32> %emT, <4 x i32> %emS, float %ex, float %ey)
  %bri = call float @cbf(<4 x i32> %cb, i32 136)
  %eX = extractelement <4 x float> %e, i32 0
  %eY = extractelement <4 x float> %e, i32 1
  %r1x = fmul float %eX, %bri
  %r1y = fmul float %eY, %bri
  ; gradient
  %gps = call float @cbf(<4 x i32> %cb, i32 144)
  %gpo = call float @cbf(<4 x i32> %cb, i32 156)
  %gv0 = call float @llvm.fma.f32(float %gps, float %t05, float %gpo)
  %gv = call float @frac(float %gv0)
  %gsx = call float @cbf(<4 x i32> %cb, i32 48)
  %gsy = call float @cbf(<4 x i32> %cb, i32 52)
  %gu = fmul float %r1y, %gsx
  %gvv = fmul float %gv, %gsy
  %g0 = call <4 x float> @sample2d(<8 x i32> %gradT, <4 x i32> %gradS, float %gu, float %gvv)
  %gsrgb = call float @cbf(<4 x i32> %cb, i32 180)
  %g = call <4 x float> @gammaIf(<4 x float> %g0, float %gsrgb)
  %aff = call float @cbf(<4 x i32> %cb, i32 148)
  %useA = fcmp olt float 0.5, %aff
  %gA = extractelement <4 x float> %g, i32 3
  %a = select i1 %useA, float %gA, float %r1x
  %gi = call float @cbf(<4 x i32> %cb, i32 152)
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
  %am = call float @cbf(<4 x i32> %cb, i32 128)
  %amin = call float @cbf(<4 x i32> %cb, i32 132)
  %cR = call float @ambientChannel(<4 x i32> %cb, i32 0, i32 80, float %am, float %amin, float %emR)
  %cG = call float @ambientChannel(<4 x i32> %cb, i32 4, i32 84, float %am, float %amin, float %emG)
  %cB = call float @ambientChannel(<4 x i32> %cb, i32 8, i32 88, float %am, float %amin, float %emB)
  %bl = call float @cbf(<4 x i32> %cb, i32 140)
  ; Alpha is the bloom amount. The game's main effect blooms it about three times as strongly as PC's does (an alpha
  ; of 1 across the dome washes it out white), so it is scaled to match PC 1.47.0 on the console.
  %alpha0 = fmul float %bl, %gi
  %alpha = fmul float %alpha0, f(0.3)
  %c0 = insertelement <4 x float> undef, float %cR, i32 0
  %c1 = insertelement <4 x float> %c0, float %cG, i32 1
  %c2 = insertelement <4 x float> %c1, float %cB, i32 2
  %c3 = insertelement <4 x float> %c2, float %alpha, i32 3
  %sfog = fmul float %a, %eta
  %ft = call float @fogAmount(<4 x i32> %cb, <4 x i32> %cam, i32 184, i32 164, float %sfog, float %wx, float %wy, float %wz)
  %fu = interp %ij, %prim, 2, 0
  %fv = interp %ij, %prim, 2, 1
  %fw = interp %ij, %prim, 2, 3
  %fogged = call <4 x float> @bloomFog(<4 x float> %c3, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)
  %out = call <4 x float> @toLinear(<4 x float> %fogged)
  call void @export(<4 x float> %out)
  ret void
}
