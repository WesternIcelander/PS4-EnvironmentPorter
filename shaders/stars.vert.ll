; CustomParticles stand-in vertex program for Coldplay's stars (PC 1.47.0 Custom/CustomParticles with MAIN_TEXTURE MASK
; MASK2 SECONDARY_UVS_MASK SECONDARY_UVS_MASK2 _SECONDARY_UVS_IMPORT; the PS4's build has no variant with secondary-UV
; masks). Written from that variant's compiled code:
;   t = _Time.y + _TimeHelperOffset.y + _TimeOffset
;   main = (uv0 + t * _UvPanning) * _MainTex_ST.xy + .zw
;   mask = (uv1 + t * _MaskPanning) * _MaskTex_ST.xy + .zw; mask2 = (uv1 + t * _Mask2Panning) * _Mask2Tex_ST.xy + .zw
; uv1 is a value per star (its .y), so each star reads its own row of the scrolling masks: the twinkle.
; param0 = (main, mask), param1 = (mask2, 0, 0).
; User data: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:7] UnityPerDraw, s[8:11] UnityPerFrame, s[12:13] table:
; UnityPerCamera 0, __GLOBAL_CB__ 16. Inputs: position v[4:6], uv0 v[8:9], uv1 v[12:13].
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":4,"vgpr":8,"size":2},{"channel":5,"vgpr":12,"size":2}],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":112,"members":[{"name":"_MainTex_ST","cols":4,"offset":0},{"name":"_MaskTex_ST","cols":4,"offset":16},{"name":"_Mask2Tex_ST","cols":4,"offset":32},{"name":"_UvPanning","cols":2,"offset":48},{"name":"_MaskPanning","cols":2,"offset":56},{"name":"_Mask2Panning","cols":2,"offset":64},{"name":"_TimeHelperOffset","cols":4,"offset":80},{"name":"_TimeOffset","cols":1,"offset":96}]}],"exports":2}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <4 x i32> inreg %draw, <4 x i32> inreg %frame, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x, float %y, float %z, float %v7, float %u, float %v, float %v10, float %v11,
    float %u1, float %w1) #0 {
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %w = call <4 x float> @objectToWorld(<4 x i32> %draw, float %x, float %y, float %z)
  %c = call <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w)
  call void @exportPos(<4 x float> %c)
  %ty = call float @cbf(<4 x i32> %cam, i32 4)
  %th = call float @cbf(<4 x i32> %cb, i32 84)
  %to = call float @cbf(<4 x i32> %cb, i32 96)
  %t0 = fadd float %ty, %th
  %t = fadd float %t0, %to
  %m = call <2 x float> @panUv(<4 x i32> %cb, i32 0, i32 48, float %u, float %v, float %t)
  %k = call <2 x float> @panUv(<4 x i32> %cb, i32 16, i32 56, float %u1, float %w1, float %t)
  %k2 = call <2 x float> @panUv(<4 x i32> %cb, i32 32, i32 64, float %u1, float %w1, float %t)
  %m0 = extractelement <2 x float> %m, i32 0
  %m1 = extractelement <2 x float> %m, i32 1
  %k0 = extractelement <2 x float> %k, i32 0
  %k1 = extractelement <2 x float> %k, i32 1
  %q0 = extractelement <2 x float> %k2, i32 0
  %q1 = extractelement <2 x float> %k2, i32 1
  call void @llvm.amdgcn.exp.f32(i32 32, i32 15, float %m0, float %m1, float %k0, float %k1, i1 false, i1 false)
  call void @llvm.amdgcn.exp.f32(i32 33, i32 15, float %q0, float %q1, float 0.0, float 0.0, i1 false, i1 false)
  ret void
}
