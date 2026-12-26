; CustomParticles stand-in for Coldplay's stars (PC 1.47.0 Custom/CustomParticles with MAIN_TEXTURE MASK MASK2
; MASK_RED_IS_ALPHA MASK2_RED_IS_ALPHA SECONDARY_UVS_MASK SECONDARY_UVS_MASK2 _SECONDARY_UVS_IMPORT SQUARE_ALPHA VERTEX_COLOR
; _WHITEBOOSTTYPE_ALWAYS). Written from that variant's compiled code:
;   a = lerp(1, _MaskTex(mask).r, _MaskStrength) * lerp(1, _Mask2Tex(mask2).r, _Mask2Strength) * _Color.a * _AlphaMultiplier
;       * _MainTex(main).a
;   a = saturate(a) * a                                                        (SQUARE_ALPHA)
;   rgb = saturate(_Intensity * _Color.rgb * a + (a * _QuestWhiteboostMultiplier)^2 * _BaseColorBoost - _BaseColorBoostThreshold)
;   alpha = a * _BloomMultiplier (* 0.3, as runway.frag.ll, for the game's stronger bloom).
; VERTEX_COLOR multiplies colour and alpha by the vertex colour: left out, as the stars' mesh has no colours (Unity reads
; them as white). No fog: the variant has none. _BaseColorBoost and _BaseColorBoostThreshold are globals the game sets.
; Masks read as red: <name>_SRGB says whether to take the sample back to gamma (lib/rules.js).
; User data: _MainTex s[0:7], its sampler s[8:11], table pointer s[12:13]: _MaskTex 0, _Mask2Tex 32, their samplers 64, 80,
; __GLOBAL_CB__ 96. Inputs: param0 (main, mask), param1 (mask2).
; ps4: {"stage":"pixel","textures":["_MainTex","_MaskTex","_Mask2Tex"],"inputs":2,"cbs":[{"name":"__GLOBAL_CB__","size":64,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_MaskStrength","cols":1,"offset":16},{"name":"_Mask2Strength","cols":1,"offset":20},{"name":"_Intensity","cols":1,"offset":24},{"name":"_AlphaMultiplier","cols":1,"offset":28},{"name":"_QuestWhiteboostMultiplier","cols":1,"offset":32},{"name":"_BaseColorBoost","cols":1,"offset":36},{"name":"_BaseColorBoostThreshold","cols":1,"offset":40},{"name":"_BloomMultiplier","cols":1,"offset":44},{"name":"_MaskTex_SRGB","cols":1,"offset":48},{"name":"_Mask2Tex_SRGB","cols":1,"offset":52}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %mainT, <4 x i32> inreg %mainS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %m1T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %m2T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %m1S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 64)
  %m2S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 80)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 96)
  %mu = interp %ij, %prim, 0, 0
  %mv = interp %ij, %prim, 0, 1
  %ku = interp %ij, %prim, 0, 2
  %kv = interp %ij, %prim, 0, 3
  %qu = interp %ij, %prim, 1, 0
  %qv = interp %ij, %prim, 1, 1
  ; masks
  %k = call float @starRed(<8 x i32> %m1T, <4 x i32> %m1S, float %ku, float %kv, <4 x i32> %cb, i32 48)
  %q = call float @starRed(<8 x i32> %m2T, <4 x i32> %m2S, float %qu, float %qv, <4 x i32> %cb, i32 52)
  %ks = call float @cbf(<4 x i32> %cb, i32 16)
  %qs = call float @cbf(<4 x i32> %cb, i32 20)
  %k1 = fsub float %k, 1.0
  %kl = call float @llvm.fma.f32(float %ks, float %k1, float 1.0)
  %q1 = fsub float %q, 1.0
  %ql = call float @llvm.fma.f32(float %qs, float %q1, float 1.0)
  %a0 = fmul float %kl, %ql
  %ca = call float @cbf(<4 x i32> %cb, i32 12)
  %a1 = fmul float %a0, %ca
  %am = call float @cbf(<4 x i32> %cb, i32 28)
  %a2 = fmul float %a1, %am
  ; the sprite: the main texture's alpha
  %ms = call <4 x float> @sample2d(<8 x i32> %mainT, <4 x i32> %mainS, float %mu, float %mv)
  %ma = extractelement <4 x float> %ms, i32 3
  %a3 = fmul float %a2, %ma
  %as = call float @saturate(float %a3)
  %a = fmul float %as, %a3
  ; colour and white boost
  %qw = call float @cbf(<4 x i32> %cb, i32 32)
  %aq = fmul float %a, %qw
  %aq2 = fmul float %aq, %aq
  %bcb = call float @cbf(<4 x i32> %cb, i32 36)
  %bct = call float @cbf(<4 x i32> %cb, i32 40)
  %wb0 = fmul float %aq2, %bcb
  %wb = fsub float %wb0, %bct
  %in = call float @cbf(<4 x i32> %cb, i32 24)
  %ia = fmul float %in, %a
  %cR = call float @starChannel(<4 x i32> %cb, i32 0, float %ia, float %wb)
  %cG = call float @starChannel(<4 x i32> %cb, i32 4, float %ia, float %wb)
  %cB = call float @starChannel(<4 x i32> %cb, i32 8, float %ia, float %wb)
  %c0 = insertelement <4 x float> undef, float %cR, i32 0
  %c1 = insertelement <4 x float> %c0, float %cG, i32 1
  %c2 = insertelement <4 x float> %c1, float %cB, i32 2
  %bm = call float @cbf(<4 x i32> %cb, i32 44)
  %ab0 = fmul float %a, %bm
  %abl = fmul float %ab0, f(0.3)
  %c3 = insertelement <4 x float> %c2, float %abl, i32 3
  %out = call <4 x float> @toLinear(<4 x float> %c3)
  call void @export(<4 x float> %out)
  ret void
}
; tex(u, v).r, back to gamma when the float at flagOff is 1 (an sRGB texture)
define internal float @starRed(<8 x i32> %T, <4 x i32> %S, float %u, float %v, <4 x i32> %cb, i32 %flagOff) alwaysinline {
  %s = call <4 x float> @sample2d(<8 x i32> %T, <4 x i32> %S, float %u, float %v)
  %flag = call float @cbf(<4 x i32> %cb, i32 %flagOff)
  %g = call <4 x float> @gammaIf(<4 x float> %s, float %flag)
  %r = extractelement <4 x float> %g, i32 0
  ret float %r
}
; saturate(gamma(_Color[c]) * ia + wb)
define internal float @starChannel(<4 x i32> %cb, i32 %off, float %ia, float %wb) alwaysinline {
  %c0 = call float @cbf(<4 x i32> %cb, i32 %off)
  %c = call float @toGamma(float %c0)
  %r0 = call float @llvm.fma.f32(float %c, float %ia, float %wb)
  %r = call float @saturate(float %r0)
  ret float %r
}
