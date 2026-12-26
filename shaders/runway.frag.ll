; CustomParticles stand-in for Coldplay's runway (PC 1.47.0 Custom/CustomParticles with MAIN_TEXTURE MASK MASK2
; _ALPHACHANNEL_RED MASK_RED_IS_ALPHA MASK2_RED_IS_ALPHA DISTORTION_SIMPLE SQUARE_ALPHA HEIGHT_FOG _FOGTYPE_ALPHA
; _WHITEBOOSTTYPE_MAINEFFECT). Written from that variant's compiled code:
;   a = lerp(1, _MaskTex(mask).r, _MaskStrength) * lerp(1, _Mask2Tex(mask2).r, _Mask2Strength) * _Color.a * _AlphaMultiplier
;   d = _DistortionTex(distortion).xy; a *= _MainTex(main + 2 * 0.1 * _DistortionStrength * d * _DistortionAxes - 1).r
;   a = saturate(a) * a                                                        (SQUARE_ALPHA)
;   a *= 1 - t, t the bloom fog amount (@fogAmount, common.ll: height and distance; ENABLE_BLOOM_FOG, which the game sets)
;   rgb = saturate(_Intensity * _Color.rgb * a + (a * _QuestWhiteboostMultiplier)^2 * _BaseColorBoost - _BaseColorBoostThreshold)
;   alpha = a (* 0.3, as gradient.frag.ll, for the game's stronger bloom). _BaseColorBoost and _BaseColorBoostThreshold are globals the game sets (not properties: a material value
;   would hide them). Textures read as red: <name>_SRGB says whether to take the sample back to gamma (lib/rules.js).
; User data: _MainTex s[0:7], its sampler s[8:11], table pointer s[12:13]: _MaskTex 0, _Mask2Tex 32, _DistortionTex 64,
; their samplers 96, 112, 128, UnityPerCamera 144, __GLOBAL_CB__ 160. Inputs: param0 (main, distortion), param1 (mask, mask2), param2 world.
; ps4: {"stage":"pixel","textures":["_MainTex","_MaskTex","_Mask2Tex","_DistortionTex"],"inputs":3,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":112,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_MaskStrength","cols":1,"offset":16},{"name":"_Mask2Strength","cols":1,"offset":20},{"name":"_DistortionStrength","cols":1,"offset":24},{"name":"_Intensity","cols":1,"offset":28},{"name":"_DistortionAxes","cols":2,"offset":32},{"name":"_FogHeightScale","cols":1,"offset":40},{"name":"_FogHeightOffset","cols":1,"offset":44},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":48},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":52},{"name":"_QuestWhiteboostMultiplier","cols":1,"offset":56},{"name":"_AlphaMultiplier","cols":1,"offset":60},{"name":"_BaseColorBoost","cols":1,"offset":64},{"name":"_BaseColorBoostThreshold","cols":1,"offset":68},{"name":"_MainTex_SRGB","cols":1,"offset":72},{"name":"_MaskTex_SRGB","cols":1,"offset":76},{"name":"_Mask2Tex_SRGB","cols":1,"offset":80},{"name":"_FogStartOffset","cols":1,"offset":84},{"name":"_FogScale","cols":1,"offset":88},{"name":"_EmissionFogSuppression","cols":1,"offset":92},{"name":"_CustomFogAttenuation","cols":1,"offset":96},{"name":"_CustomFogOffset","cols":1,"offset":100}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %mainT, <4 x i32> inreg %mainS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %m1T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %m2T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %dT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 64)
  %m1S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 96)
  %m2S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 112)
  %dS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 128)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 144)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 160)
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
  ; masks
  %k = call float @redAt(<8 x i32> %m1T, <4 x i32> %m1S, float %ku, float %kv, <4 x i32> %cb, i32 76)
  %q = call float @redAt(<8 x i32> %m2T, <4 x i32> %m2S, float %qu, float %qv, <4 x i32> %cb, i32 80)
  %ks = call float @cbf(<4 x i32> %cb, i32 16)
  %qs = call float @cbf(<4 x i32> %cb, i32 20)
  %k1 = fsub float %k, 1.0
  %kl = call float @llvm.fma.f32(float %ks, float %k1, float 1.0)
  %q1 = fsub float %q, 1.0
  %ql = call float @llvm.fma.f32(float %qs, float %q1, float 1.0)
  %a0 = fmul float %kl, %ql
  %ca = call float @cbf(<4 x i32> %cb, i32 12)
  %a1 = fmul float %a0, %ca
  %am = call float @cbf(<4 x i32> %cb, i32 60)
  %a2 = fmul float %a1, %am
  ; distorted main texture
  %ds = call <4 x float> @sample2d(<8 x i32> %dT, <4 x i32> %dS, float %du, float %dv)
  %dstr = call float @cbf(<4 x i32> %cb, i32 24)
  %kk = fmul float %dstr, f(0.1)
  %pu = call float @runwayDistort(<4 x i32> %cb, <4 x float> %ds, i32 0, float %kk, float %mu)
  %pv = call float @runwayDistort(<4 x i32> %cb, <4 x float> %ds, i32 1, float %kk, float %mv)
  %mr = call float @redAt(<8 x i32> %mainT, <4 x i32> %mainS, float %pu, float %pv, <4 x i32> %cb, i32 72)
  %a3 = fmul float %a2, %mr
  %as = call float @saturate(float %a3)
  %a4 = fmul float %as, %a3
  ; bloom fog on alpha (with ENABLE_BLOOM_FOG, which the game sets): a *= 1 - t (@fogAmount, no emission suppression)
  %ft = call float @fogAmount(<4 x i32> %cb, <4 x i32> %cam, i32 84, i32 40, float 0.0, float %wx, float %wy, float %wz)
  %fk = fsub float 1.0, %ft
  %a = fmul float %a4, %fk
  ; colour and white boost
  %qw = call float @cbf(<4 x i32> %cb, i32 56)
  %aq = fmul float %a, %qw
  %aq2 = fmul float %aq, %aq
  %bcb = call float @cbf(<4 x i32> %cb, i32 64)
  %bct = call float @cbf(<4 x i32> %cb, i32 68)
  %wb0 = fmul float %aq2, %bcb
  %wb = fsub float %wb0, %bct
  %in = call float @cbf(<4 x i32> %cb, i32 28)
  %ia = fmul float %in, %a
  %cR = call float @runwayChannel(<4 x i32> %cb, i32 0, float %ia, float %wb)
  %cG = call float @runwayChannel(<4 x i32> %cb, i32 4, float %ia, float %wb)
  %cB = call float @runwayChannel(<4 x i32> %cb, i32 8, float %ia, float %wb)
  %c0 = insertelement <4 x float> undef, float %cR, i32 0
  %c1 = insertelement <4 x float> %c0, float %cG, i32 1
  %c2 = insertelement <4 x float> %c1, float %cB, i32 2
  %abl = fmul float %a, f(0.3)
  %c3 = insertelement <4 x float> %c2, float %abl, i32 3
  %out = call <4 x float> @toLinear(<4 x float> %c3)
  call void @export(<4 x float> %out)
  ret void
}
; tex(u, v).r, back to gamma when the float at flagOff is 1 (an sRGB texture)
define internal float @redAt(<8 x i32> %T, <4 x i32> %S, float %u, float %v, <4 x i32> %cb, i32 %flagOff) alwaysinline {
  %s = call <4 x float> @sample2d(<8 x i32> %T, <4 x i32> %S, float %u, float %v)
  %flag = call float @cbf(<4 x i32> %cb, i32 %flagOff)
  %g = call <4 x float> @gammaIf(<4 x float> %s, float %flag)
  %r = extractelement <4 x float> %g, i32 0
  ret float %r
}
; uv[c] + 2 * k * d[c] * _DistortionAxes[c] - 1
define internal float @runwayDistort(<4 x i32> %cb, <4 x float> %d, i32 %c, float %k, float %uv) alwaysinline {
  %dc = extractelement <4 x float> %d, i32 %c
  %ao = mul i32 %c, 4
  %ao2 = add i32 %ao, 32
  %ax = call float @cbf(<4 x i32> %cb, i32 %ao2)
  %q0 = fmul float %k, %dc
  %q = fmul float %q0, %ax
  %r0 = call float @llvm.fma.f32(float %q, float 2.0, float %uv)
  %r = fsub float %r0, 1.0
  ret float %r
}
; saturate(gamma(_Color[c]) * ia + wb)
define internal float @runwayChannel(<4 x i32> %cb, i32 %off, float %ia, float %wb) alwaysinline {
  %c0 = call float @cbf(<4 x i32> %cb, i32 %off)
  %c = call float @toGamma(float %c0)
  %r0 = call float @llvm.fma.f32(float %c, float %ia, float %wb)
  %r = call float @saturate(float %r0)
  ret float %r
}
