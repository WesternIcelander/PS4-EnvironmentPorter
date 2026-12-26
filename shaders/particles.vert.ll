; CustomParticles stand-in vertex program (PC 1.47.0 Custom/CustomParticles with MAIN_TEXTURE MASK MASK2 DISTORTION_SIMPLE;
; Coldplay's runway). Written from that variant's compiled code:
;   t = _Time.y + _TimeHelperOffset.y + _TimeOffset
;   main = (uv + t * _UvPanning) * _MainTex_ST.xy + .zw; mask = (uv + t * _MaskPanning) * _MaskTex_ST.xy + .zw
;   mask2 = (uv + t * _Mask2Panning) * _Mask2Tex_ST.xy + .zw
;   distortion = uv * _DistortionTex_ST.xy + .zw + 0.1 t * _DistortionPanning * _DistortionTex_ST.xy
; param0 = (main, distortion), param1 = (mask, mask2), param2 = world position.
; User data: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:7] UnityPerDraw, s[8:11] UnityPerFrame, s[12:13] table:
; UnityPerCamera 0, __GLOBAL_CB__ 16. Inputs: position v[4:6], uv v[8:9].
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":4,"vgpr":8,"size":2}],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":128,"members":[{"name":"_MainTex_ST","cols":4,"offset":0},{"name":"_MaskTex_ST","cols":4,"offset":16},{"name":"_Mask2Tex_ST","cols":4,"offset":32},{"name":"_DistortionTex_ST","cols":4,"offset":48},{"name":"_UvPanning","cols":2,"offset":64},{"name":"_MaskPanning","cols":2,"offset":72},{"name":"_Mask2Panning","cols":2,"offset":80},{"name":"_DistortionPanning","cols":2,"offset":88},{"name":"_TimeHelperOffset","cols":4,"offset":96},{"name":"_TimeOffset","cols":1,"offset":112}]}],"exports":3}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <4 x i32> inreg %draw, <4 x i32> inreg %frame, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x, float %y, float %z, float %v7, float %u, float %v) #0 {
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %w = call <4 x float> @objectToWorld(<4 x i32> %draw, float %x, float %y, float %z)
  %c = call <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w)
  call void @exportPos(<4 x float> %c)
  %ty = call float @cbf(<4 x i32> %cam, i32 4)
  %th = call float @cbf(<4 x i32> %cb, i32 100)
  %to = call float @cbf(<4 x i32> %cb, i32 112)
  %t0 = fadd float %ty, %th
  %t = fadd float %t0, %to
  %t01 = fmul float %t, f(0.1)
  %m = call <2 x float> @panUv(<4 x i32> %cb, i32 0, i32 64, float %u, float %v, float %t)
  %k = call <2 x float> @panUv(<4 x i32> %cb, i32 16, i32 72, float %u, float %v, float %t)
  %k2 = call <2 x float> @panUv(<4 x i32> %cb, i32 32, i32 80, float %u, float %v, float %t)
  %d = call <2 x float> @panUv(<4 x i32> %cb, i32 48, i32 88, float %u, float %v, float %t01)
  %m0 = extractelement <2 x float> %m, i32 0
  %m1 = extractelement <2 x float> %m, i32 1
  %d0 = extractelement <2 x float> %d, i32 0
  %d1 = extractelement <2 x float> %d, i32 1
  %k0 = extractelement <2 x float> %k, i32 0
  %k1 = extractelement <2 x float> %k, i32 1
  %q0 = extractelement <2 x float> %k2, i32 0
  %q1 = extractelement <2 x float> %k2, i32 1
  %wx = extractelement <4 x float> %w, i32 0
  %wy = extractelement <4 x float> %w, i32 1
  %wz = extractelement <4 x float> %w, i32 2
  call void @llvm.amdgcn.exp.f32(i32 32, i32 15, float %m0, float %m1, float %d0, float %d1, i1 false, i1 false)
  call void @llvm.amdgcn.exp.f32(i32 33, i32 15, float %k0, float %k1, float %q0, float %q1, i1 false, i1 false)
  call void @llvm.amdgcn.exp.f32(i32 34, i32 15, float %wx, float %wy, float %wz, float 1.0, i1 false, i1 false)
  ret void
}
; (u, v) * ST.xy + ST.zw + t * panning * ST.xy (ST at st, panning at pan)
define internal <2 x float> @panUv(<4 x i32> %cb, i32 %st, i32 %pan, float %u, float %v, float %t) alwaysinline {
  %sx = call float @cbf(<4 x i32> %cb, i32 %st)
  %st1 = add i32 %st, 4
  %sy = call float @cbf(<4 x i32> %cb, i32 %st1)
  %st2 = add i32 %st, 8
  %ox = call float @cbf(<4 x i32> %cb, i32 %st2)
  %st3 = add i32 %st, 12
  %oy = call float @cbf(<4 x i32> %cb, i32 %st3)
  %px = call float @cbf(<4 x i32> %cb, i32 %pan)
  %pan1 = add i32 %pan, 4
  %py = call float @cbf(<4 x i32> %cb, i32 %pan1)
  %uu = call float @llvm.fma.f32(float %px, float %t, float %u)
  %vv = call float @llvm.fma.f32(float %py, float %t, float %v)
  %ru = call float @llvm.fma.f32(float %uu, float %sx, float %ox)
  %rv = call float @llvm.fma.f32(float %vv, float %sy, float %oy)
  %r0 = insertelement <2 x float> undef, float %ru, i32 0
  %r = insertelement <2 x float> %r0, float %rv, i32 1
  ret <2 x float> %r
}
