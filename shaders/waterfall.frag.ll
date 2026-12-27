; CustomParticles stand-in for Rock Mixtape 2's transparent waterfalls (PC 1.47.0 Custom/CustomParticles with MAIN_TEXTURE
; MASK MASK2 MASK_RED_IS_ALPHA MASK2_RED_IS_ALPHA _MASKBLEND_ADD _MASK2BLEND_ADD DISTORTION_SIMPLE SECONDARY_UVS_MAIN
; SQUARE_ALPHA GREEN_CHANNEL_WHITEBOOST HEIGHT_FOG _FOGTYPE_LERP _WHITEBOOSTTYPE_MAINEFFECT, ENABLE_BLOOM_FOG). Written from
; that variant's compiled code:
;   f = the bloom fog amount (@fogAmount, no emission suppression); col = lerp(_Intensity * _Color.rgb, _BloomPrePassTexture(screen).rgb, f)
;   d = _DistortionTex(distortion).xy; m = _MainTex(main + 2 * 0.1 * _DistortionStrength * d * _DistortionAxes - 1)
;   a = (m.a + _MaskTex(mask).r * _MaskStrength + _Mask2Tex(mask2).r * _Mask2Strength) * _AlphaMultiplier * _Color.a
;   a = saturate(a) * a                                                        (SQUARE_ALPHA)
;   rgb = saturate(col * a + a * _QuestWhiteboostMultiplier * m.g * (1 - f) * _BaseColorBoost - _BaseColorBoostThreshold); alpha = a
; User data: _MainTex s[0:7], its sampler s[8:11], table pointer s[12:13]: _MaskTex 0, _Mask2Tex 32, _DistortionTex 64,
; _BloomPrePassTexture 96, their samplers 128-176, UnityPerCamera 192, __GLOBAL_CB__ 208. Inputs: param0 (main, distortion),
; param1 (mask, mask2), param2 world position, param3 fog screen position.
; ps4: {"stage":"pixel","textures":["_MainTex","_MaskTex","_Mask2Tex","_DistortionTex","_BloomPrePassTexture"],"inputs":4,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":96,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_MaskStrength","cols":1,"offset":16},{"name":"_Mask2Strength","cols":1,"offset":20},{"name":"_Intensity","cols":1,"offset":24},{"name":"_AlphaMultiplier","cols":1,"offset":28},{"name":"_QuestWhiteboostMultiplier","cols":1,"offset":32},{"name":"_BaseColorBoost","cols":1,"offset":36},{"name":"_BaseColorBoostThreshold","cols":1,"offset":40},{"name":"_DistortionStrength","cols":1,"offset":44},{"name":"_DistortionAxes","cols":2,"offset":48},{"name":"_FogStartOffset","cols":1,"offset":56},{"name":"_FogScale","cols":1,"offset":60},{"name":"_EmissionFogSuppression","cols":1,"offset":64},{"name":"_CustomFogAttenuation","cols":1,"offset":68},{"name":"_CustomFogOffset","cols":1,"offset":72},{"name":"_FogHeightScale","cols":1,"offset":76},{"name":"_FogHeightOffset","cols":1,"offset":80},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":84},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":88}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %mainT, <4 x i32> inreg %mainS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %m1T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %m2T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %dT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 64)
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 96)
  %m1S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 128)
  %m2S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 144)
  %dS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 160)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 176)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 192)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 208)
  %mu = interp %ij, %prim, 0, 0
  %mv = interp %ij, %prim, 0, 1
  %du = interp %ij, %prim, 0, 2
  %dv = interp %ij, %prim, 0, 3
  %ku = interp %ij, %prim, 1, 0
  %kv = interp %ij, %prim, 1, 1
  %qu = interp %ij, %prim, 1, 2
  %qv = interp %ij, %prim, 1, 3
  %wx = interp %ij, %prim, 2, 0
  %wy = interp %ij, %prim, 2, 1
  %wz = interp %ij, %prim, 2, 2
  %fu = interp %ij, %prim, 3, 0
  %fv = interp %ij, %prim, 3, 1
  %fw = interp %ij, %prim, 3, 3
  %f = call float @fogAmount(<4 x i32> %cb, <4 x i32> %cam, i32 56, i32 76, float 0.0, float %wx, float %wy, float %wz)
  %su = fdiv float %fu, %fw
  %sv = fdiv float %fv, %fw
  %bl = call <4 x float> @sample2d(<8 x i32> %bT, <4 x i32> %bS, float %su, float %sv)
  %in = call float @cbf(<4 x i32> %cb, i32 24)
  ; distortion and main texture
  %ds = call <4 x float> @sample2d(<8 x i32> %dT, <4 x i32> %dS, float %du, float %dv)
  %dstr = call float @cbf(<4 x i32> %cb, i32 44)
  %k = fmul float %dstr, f(0.1)
  %uu = call float @wfDistort(<4 x i32> %cb, <4 x float> %ds, i32 0, float %k, float %mu)
  %uv = call float @wfDistort(<4 x i32> %cb, <4 x float> %ds, i32 1, float %k, float %mv)
  %m = call <4 x float> @sample2d(<8 x i32> %mainT, <4 x i32> %mainS, float %uu, float %uv)
  %k1 = call <4 x float> @sample2d(<8 x i32> %m1T, <4 x i32> %m1S, float %ku, float %kv)
  %k2 = call <4 x float> @sample2d(<8 x i32> %m2T, <4 x i32> %m2S, float %qu, float %qv)
  %ma = extractelement <4 x float> %m, i32 3
  %mg = extractelement <4 x float> %m, i32 1
  %k1r = extractelement <4 x float> %k1, i32 0
  %k2r = extractelement <4 x float> %k2, i32 0
  %ms = call float @cbf(<4 x i32> %cb, i32 16)
  %m2s = call float @cbf(<4 x i32> %cb, i32 20)
  %a0 = call float @llvm.fma.f32(float %k1r, float %ms, float %ma)
  %a1 = call float @llvm.fma.f32(float %k2r, float %m2s, float %a0)
  %am = call float @cbf(<4 x i32> %cb, i32 28)
  %ca = call float @cbf(<4 x i32> %cb, i32 12)
  %amc = fmul float %am, %ca
  %a2 = fmul float %amc, %a1
  %a2s = call float @saturate(float %a2)
  %a = fmul float %a2s, %a2
  %qwm = call float @cbf(<4 x i32> %cb, i32 32)
  %x0 = fmul float %a, %qwm
  %x1 = fmul float %mg, %x0
  %nf = fsub float 1.0, %f
  %x = fmul float %nf, %x1
  %bcb = call float @cbf(<4 x i32> %cb, i32 36)
  %bct = call float @cbf(<4 x i32> %cb, i32 40)
  %nbct = fneg float %bct
  %boost = call float @llvm.fma.f32(float %x, float %bcb, float %nbct)
  %r = call float @wfChannel(<4 x i32> %cb, <4 x float> %bl, i32 0, float %in, float %f, float %a, float %boost)
  %g = call float @wfChannel(<4 x i32> %cb, <4 x float> %bl, i32 1, float %in, float %f, float %a, float %boost)
  %b = call float @wfChannel(<4 x i32> %cb, <4 x float> %bl, i32 2, float %in, float %f, float %a, float %boost)
  %c0 = insertelement <4 x float> undef, float %r, i32 0
  %c1 = insertelement <4 x float> %c0, float %g, i32 1
  %c2 = insertelement <4 x float> %c1, float %b, i32 2
  %c3 = insertelement <4 x float> %c2, float %a, i32 3
  call void @export(<4 x float> %c3)
  ret void
}
; uv + 2 * k * d[c] * _DistortionAxes[c] - 1
define internal float @wfDistort(<4 x i32> %cb, <4 x float> %d, i32 %c, float %k, float %uv) alwaysinline {
  %dc = extractelement <4 x float> %d, i32 %c
  %ao = mul i32 %c, 4
  %ao2 = add i32 %ao, 48
  %ax = call float @cbf(<4 x i32> %cb, i32 %ao2)
  %q0 = fmul float %k, %dc
  %q = fmul float %q0, %ax
  %r0 = call float @llvm.fma.f32(float %q, float 2.0, float %uv)
  %r = fsub float %r0, 1.0
  ret float %r
}
; saturate(lerp(_Intensity * _Color[c], bloom[c], f) * a + boost)
define internal float @wfChannel(<4 x i32> %cb, <4 x float> %bl, i32 %c, float %in, float %f, float %a, float %boost) alwaysinline {
  %o = mul i32 %c, 4
  %col = call float @cbf(<4 x i32> %cb, i32 %o)
  %base = fmul float %in, %col
  %b = extractelement <4 x float> %bl, i32 %c
  %d = fsub float %b, %base
  %l = call float @llvm.fma.f32(float %f, float %d, float %base)
  %v = call float @llvm.fma.f32(float %l, float %a, float %boost)
  %r = call float @saturate(float %v)
  ret float %r
}
