; SimpleLit stand-ins, vertex program: object position to clip space; param0 = (texcoord0, 0, 0), param1 = world position,
; param2 = the bloom fog screen position (@fogParam, common.ll).
; User data: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:7] UnityPerDraw, s[8:11] UnityPerFrame, s[12:13] table:
; UnityPerCamera 0, __GLOBAL_CB__ 16.
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":4,"vgpr":8,"size":2}],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":16,"members":[{"name":"_CustomFogTextureToScreenRatio","cols":2,"offset":0},{"name":"_StereoCameraEyeOffset","cols":1,"offset":8}]}],"exports":3}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <4 x i32> inreg %draw, <4 x i32> inreg %frame, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x, float %y, float %z, float %v7, float %u, float %v) #0 {
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %gcb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %frx = call float @cbf(<4 x i32> %gcb, i32 0)
  %fry = call float @cbf(<4 x i32> %gcb, i32 4)
  %w = call <4 x float> @objectToWorld(<4 x i32> %draw, float %x, float %y, float %z)
  %c = call <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w)
  call void @exportPos(<4 x float> %c)
  %wx = extractelement <4 x float> %w, i32 0
  %wy = extractelement <4 x float> %w, i32 1
  %wz = extractelement <4 x float> %w, i32 2
  call void @llvm.amdgcn.exp.f32(i32 32, i32 15, float %u, float %v, float 0.0, float 0.0, i1 false, i1 false)
  call void @llvm.amdgcn.exp.f32(i32 33, i32 15, float %wx, float %wy, float %wz, float 1.0, i1 false, i1 false)
  %eo = call float @cbf(<4 x i32> %gcb, i32 8)
  %eye = call float @eyeIndex(<4 x i32> %frame, i32 %v3)
  %fp = call <4 x float> @fogParam(<4 x float> %c, <4 x i32> %cam, float %frx, float %fry, float %eye, float %eo)
  %fp0 = extractelement <4 x float> %fp, i32 0
  %fp1 = extractelement <4 x float> %fp, i32 1
  %fp3 = extractelement <4 x float> %fp, i32 3
  call void @llvm.amdgcn.exp.f32(i32 34, i32 15, float %fp0, float %fp1, float 0.0, float %fp3, i1 false, i1 false)
  ret void
}
