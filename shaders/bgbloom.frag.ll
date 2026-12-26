; SimpleLit stand-in for Coldplay's BGBakedBloom background: a distorted, scrolling emission texture through a mask (PC
; 1.47.0 Custom/SimpleLit with DISTORTION_SIMPLE _DISTORTION_TARGET_EMISSIONTEX EMISSION_MASK _EMISSIONTEXTURE_SIMPLE
; HEIGHT_FOG, no _CUSTOM_TIME_FREEZE). Written from that variant's compiled code (which has no fog):
;   tx = _Time.x + _TimeHelperOffset.x + 0.05 _TimeOffset; ty = _Time.y + _TimeHelperOffset.y + _TimeOffset
;   uv0 = uv * _InputUvMultiplier
;   d = _DistortionTex(uv0 * ST.xy + ST.zw + 0.1 * ty * _DistortionPanning * ST.xy)
;   e = _EmissionTex((uv0 + 2 * 0.1 * _DistortionStrength * d.xy * _DistortionAxes - 1) * ST.xy + ST.zw + tx * _EmissionTexSpeed * ST.xy).xy
;   m = _EmissionMask(uv0 * ST.xy + ST.zw + tx * _EmissionMaskSpeed * ST.xy).xy
;   (x, y) = e * lerp(1, m, _EmissionMaskIntensity) * _EmissionBrightness
;   rgb = _Color.rgb * max(_AmbientMultiplier * _NominalDiffuseLevel, _AmbientMinimalValue) + x * _EmissionTexColor.rgb * _EmissionTexColor.a
;   alpha = 3.5 * y^2 * _EmissionTexColor.a * _EmissionTexBloomIntensity (* 0.3, as gradient.frag.ll)
; Gamma space as on PC, the result converted to linear (common.ll). The emission texture and the mask are sRGB (back to
; gamma), the distortion texture linear (raw); lib/ownshaders.js declares it and the converter checks.
; User data: _DistortionTex s[0:7], its sampler s[8:11], table pointer s[12:13]: _EmissionTex 0, _EmissionMask 32, their
; samplers 64, 80, UnityPerCamera 96, __GLOBAL_CB__ 112. Inputs: param0 uv, param1 world position (unused).
; ps4: {"stage":"pixel","textures":["_DistortionTex","_EmissionTex","_EmissionMask"],"inputs":2,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":176,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_EmissionTex_ST","cols":4,"offset":32},{"name":"_EmissionMask_ST","cols":4,"offset":48},{"name":"_DistortionTex_ST","cols":4,"offset":64},{"name":"_NominalDiffuseLevel","cols":3,"offset":80},{"name":"_TimeOffset","cols":1,"offset":92},{"name":"_DistortionAxes","cols":2,"offset":96},{"name":"_DistortionPanning","cols":2,"offset":104},{"name":"_EmissionTexSpeed","cols":2,"offset":112},{"name":"_InputUvMultiplier","cols":2,"offset":120},{"name":"_EmissionMaskSpeed","cols":2,"offset":128},{"name":"_AmbientMultiplier","cols":1,"offset":136},{"name":"_AmbientMinimalValue","cols":1,"offset":140},{"name":"_EmissionBrightness","cols":1,"offset":144},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":148},{"name":"_EmissionMaskIntensity","cols":1,"offset":152},{"name":"_DistortionStrength","cols":1,"offset":156},{"name":"_TimeHelperOffset","cols":4,"offset":160}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %disT, <4 x i32> inreg %disS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %emT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %maT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %emS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 64)
  %maS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 80)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 96)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 112)
  %u0 = interp %ij, %prim, 0, 0
  %v0 = interp %ij, %prim, 0, 1
  ; time
  %to = call float @cbf(<4 x i32> %cb, i32 92)
  %timx = call float @cbf(<4 x i32> %cam, i32 0)
  %timy = call float @cbf(<4 x i32> %cam, i32 4)
  %thx = call float @cbf(<4 x i32> %cb, i32 160)
  %thy = call float @cbf(<4 x i32> %cb, i32 164)
  %tx0 = fadd float %timx, %thx
  %tx = call float @llvm.fma.f32(float %to, float f(0.05), float %tx0)
  %ty0 = fadd float %timy, %thy
  %ty = fadd float %ty0, %to
  ; uv
  %imu = call float @cbf(<4 x i32> %cb, i32 120)
  %imv = call float @cbf(<4 x i32> %cb, i32 124)
  %u = fmul float %u0, %imu
  %v = fmul float %v0, %imv
  ; distortion
  %ty01 = fmul float %ty, f(0.1)
  %duv = call <2 x float> @stUv(<4 x i32> %cb, i32 64, i32 104, float %u, float %v, float %ty01)
  %du = extractelement <2 x float> %duv, i32 0
  %dv = extractelement <2 x float> %duv, i32 1
  %ds = call <4 x float> @sample2d(<8 x i32> %disT, <4 x i32> %disS, float %du, float %dv)
  %dstr = call float @cbf(<4 x i32> %cb, i32 156)
  %k = fmul float %dstr, f(0.1)
  %pu = call float @distortAxis(<4 x i32> %cb, <4 x float> %ds, i32 0, float %k, float %u)
  %pv = call float @distortAxis(<4 x i32> %cb, <4 x float> %ds, i32 1, float %k, float %v)
  ; emission and mask
  %euv = call <2 x float> @stUv(<4 x i32> %cb, i32 32, i32 112, float %pu, float %pv, float %tx)
  %eu = extractelement <2 x float> %euv, i32 0
  %ev = extractelement <2 x float> %euv, i32 1
  %es = call <4 x float> @sample2d(<8 x i32> %emT, <4 x i32> %emS, float %eu, float %ev)
  %muv = call <2 x float> @stUv(<4 x i32> %cb, i32 48, i32 128, float %u, float %v, float %tx)
  %mu = extractelement <2 x float> %muv, i32 0
  %mv = extractelement <2 x float> %muv, i32 1
  %ms = call <4 x float> @sample2d(<8 x i32> %maT, <4 x i32> %maS, float %mu, float %mv)
  %mi = call float @cbf(<4 x i32> %cb, i32 152)
  %bri = call float @cbf(<4 x i32> %cb, i32 144)
  %x = call float @bgChannel(<4 x float> %es, <4 x float> %ms, i32 0, float %mi, float %bri)
  %y = call float @bgChannel(<4 x float> %es, <4 x float> %ms, i32 1, float %mi, float %bri)
  ; colour
  %eta = call float @cbf(<4 x i32> %cb, i32 28)
  %xa = fmul float %x, %eta
  %emR = call float @bgEmit(<4 x i32> %cb, i32 16, float %xa)
  %emG = call float @bgEmit(<4 x i32> %cb, i32 20, float %xa)
  %emB = call float @bgEmit(<4 x i32> %cb, i32 24, float %xa)
  %am = call float @cbf(<4 x i32> %cb, i32 136)
  %amin = call float @cbf(<4 x i32> %cb, i32 140)
  %cR = call float @ambientChannel(<4 x i32> %cb, i32 0, i32 80, float %am, float %amin, float %emR)
  %cG = call float @ambientChannel(<4 x i32> %cb, i32 4, i32 84, float %am, float %amin, float %emG)
  %cB = call float @ambientChannel(<4 x i32> %cb, i32 8, i32 88, float %am, float %amin, float %emB)
  %bl = call float @cbf(<4 x i32> %cb, i32 148)
  %y2 = fmul float %y, %y
  %ya = fmul float %y2, %eta
  %a1 = fmul float %ya, f(3.5)
  %a2 = fmul float %a1, %bl
  %alpha = fmul float %a2, f(0.3)
  %c0 = insertelement <4 x float> undef, float %cR, i32 0
  %c1 = insertelement <4 x float> %c0, float %cG, i32 1
  %c2 = insertelement <4 x float> %c1, float %cB, i32 2
  %c3 = insertelement <4 x float> %c2, float %alpha, i32 3
  %out = call <4 x float> @toLinear(<4 x float> %c3)
  call void @export(<4 x float> %out)
  ret void
}
; (u, v) * ST.xy + ST.zw + t * speed * ST.xy (ST at st, speed at sp)
define internal <2 x float> @stUv(<4 x i32> %cb, i32 %st, i32 %sp, float %u, float %v, float %t) alwaysinline {
  %sx = call float @cbf(<4 x i32> %cb, i32 %st)
  %st1 = add i32 %st, 4
  %sy = call float @cbf(<4 x i32> %cb, i32 %st1)
  %st2 = add i32 %st, 8
  %ox = call float @cbf(<4 x i32> %cb, i32 %st2)
  %st3 = add i32 %st, 12
  %oy = call float @cbf(<4 x i32> %cb, i32 %st3)
  %px = call float @cbf(<4 x i32> %cb, i32 %sp)
  %sp1 = add i32 %sp, 4
  %py = call float @cbf(<4 x i32> %cb, i32 %sp1)
  %uu = call float @llvm.fma.f32(float %px, float %t, float %u)
  %vv = call float @llvm.fma.f32(float %py, float %t, float %v)
  %ru = call float @llvm.fma.f32(float %uu, float %sx, float %ox)
  %rv = call float @llvm.fma.f32(float %vv, float %sy, float %oy)
  %r0 = insertelement <2 x float> undef, float %ru, i32 0
  %r = insertelement <2 x float> %r0, float %rv, i32 1
  ret <2 x float> %r
}
; uv[c] + 2 * k * d[c] * _DistortionAxes[c] - 1
define internal float @distortAxis(<4 x i32> %cb, <4 x float> %d, i32 %c, float %k, float %uv) alwaysinline {
  %dc = extractelement <4 x float> %d, i32 %c
  %ao = mul i32 %c, 4
  %ao2 = add i32 %ao, 96
  %ax = call float @cbf(<4 x i32> %cb, i32 %ao2)
  %q0 = fmul float %k, %dc
  %q = fmul float %q0, %ax
  %r0 = call float @llvm.fma.f32(float %q, float 2.0, float %uv)
  %r = fsub float %r0, 1.0
  ret float %r
}
; gamma(e[c]) * lerp(1, gamma(m[c]), mi) * bri
define internal float @bgChannel(<4 x float> %e, <4 x float> %m, i32 %c, float %mi, float %bri) alwaysinline {
  %e0 = extractelement <4 x float> %e, i32 %c
  %m0 = extractelement <4 x float> %m, i32 %c
  %eg = call float @toGamma(float %e0)
  %mg = call float @toGamma(float %m0)
  %one = fsub float 1.0, %mi
  %l = call float @llvm.fma.f32(float %mg, float %mi, float %one)
  %r0 = fmul float %eg, %l
  %r = fmul float %r0, %bri
  ret float %r
}
define internal float @bgEmit(<4 x i32> %cb, i32 %off, float %xa) alwaysinline {
  %c0 = call float @cbf(<4 x i32> %cb, i32 %off)
  %c = call float @toGamma(float %c0)
  %r = fmul float %xa, %c
  ret float %r
}
