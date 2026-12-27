; SimpleLit stand-ins lit by the baked reflection probe (probelit.frag.ll), vertex program. As PC 1.47.0's variant
; (Halloween2's trees, pumpkins and house: REFLECTION_PROBE _PROBE_CALCULATION_PRECISE EMISSION_MASK ...), plus the
; emission and mask coordinates, which PC computes per pixel: they are affine in uv and time, so per vertex is the same.
;   t = _Time.x + _TimeHelperOffset.x + 0.05 _TimeOffset; uv0 = uv * _InputUvMultiplier
;   param0 = ((uv0 + t * _EmissionTexSpeed) * _EmissionTex_ST.xy + .zw, (uv0 + t * _EmissionMaskSpeed) * _EmissionMask_ST.xy + .zw)
;   param1 = world position, param2 = the bloom fog screen position (@fogParam), param3 = normalize(normal * unity_WorldToObject)
; User data: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:7] UnityPerDraw, s[8:11] UnityPerFrame, s[12:13] table:
; UnityPerCamera 0, __GLOBAL_CB__ 16. Inputs: position v[4:6], normal v[8:10], uv v[12:13].
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":1,"vgpr":8,"size":3},{"channel":4,"vgpr":12,"size":2}],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":96,"members":[{"name":"_CustomFogTextureToScreenRatio","cols":2,"offset":0},{"name":"_StereoCameraEyeOffset","cols":1,"offset":8},{"name":"_TimeOffset","cols":1,"offset":12},{"name":"_EmissionTex_ST","cols":4,"offset":16},{"name":"_EmissionMask_ST","cols":4,"offset":32},{"name":"_InputUvMultiplier","cols":2,"offset":48},{"name":"_EmissionTexSpeed","cols":2,"offset":56},{"name":"_EmissionMaskSpeed","cols":2,"offset":64},{"name":"_TimeHelperOffset","cols":4,"offset":80}]}],"exports":4}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <4 x i32> inreg %draw, <4 x i32> inreg %frame, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x, float %y, float %z, float %v7, float %nx, float %ny, float %nz, float %v11, float %u, float %v) #0 {
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %gcb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %w = call <4 x float> @objectToWorld(<4 x i32> %draw, float %x, float %y, float %z)
  %c = call <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w)
  call void @exportPos(<4 x float> %c)
  call void @probeLitParams(<4 x i32> %draw, <4 x i32> %cam, <4 x i32> %gcb, <4 x float> %w, float %nx, float %ny, float %nz, float %u, float %v)
  %frx = call float @cbf(<4 x i32> %gcb, i32 0)
  %fry = call float @cbf(<4 x i32> %gcb, i32 4)
  %eo = call float @cbf(<4 x i32> %gcb, i32 8)
  %eye = call float @eyeIndex(<4 x i32> %frame, i32 %v3)
  %fp = call <4 x float> @fogParam(<4 x float> %c, <4 x i32> %cam, float %frx, float %fry, float %eye, float %eo)
  %fp0 = extractelement <4 x float> %fp, i32 0
  %fp1 = extractelement <4 x float> %fp, i32 1
  %fp3 = extractelement <4 x float> %fp, i32 3
  call void @llvm.amdgcn.exp.f32(i32 34, i32 15, float %fp0, float %fp1, float 0.0, float %fp3, i1 false, i1 false)
  ret void
}
