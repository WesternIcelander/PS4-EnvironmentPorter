; probelit.vert.ll with MESH_PACKING (Halloween2's house): several materials share one mesh, and each draws only the
; vertices whose colour.g is its _MeshPackingId (PC 1.47.0: position = |colour.g - _MeshPackingId| > 0.1 ? 0 : position,
; in object space, before everything else).
; User data as probelit.vert.ll. Inputs: position v[4:6], normal v[8:10], colour v[12:15], uv v[16:17].
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":1,"vgpr":8,"size":3},{"channel":3,"vgpr":12,"size":4},{"channel":4,"vgpr":16,"size":2}],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":112,"members":[{"name":"_CustomFogTextureToScreenRatio","cols":2,"offset":0},{"name":"_StereoCameraEyeOffset","cols":1,"offset":8},{"name":"_TimeOffset","cols":1,"offset":12},{"name":"_EmissionTex_ST","cols":4,"offset":16},{"name":"_EmissionMask_ST","cols":4,"offset":32},{"name":"_InputUvMultiplier","cols":2,"offset":48},{"name":"_EmissionTexSpeed","cols":2,"offset":56},{"name":"_EmissionMaskSpeed","cols":2,"offset":64},{"name":"_TimeHelperOffset","cols":4,"offset":80},{"name":"_MeshPackingId","cols":1,"offset":96}]}],"exports":4}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <4 x i32> inreg %draw, <4 x i32> inreg %frame, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x0, float %y0, float %z0, float %v7, float %nx, float %ny, float %nz, float %v11,
    float %cr, float %cg, float %cbl, float %ca, float %u, float %v) #0 {
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %gcb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %id = call float @cbf(<4 x i32> %gcb, i32 96)
  %dg = fsub float %cg, %id
  %adg = call float @llvm.fabs.f32(float %dg)
  %off = fcmp olt float f(0.1), %adg
  %x = select i1 %off, float 0.0, float %x0
  %y = select i1 %off, float 0.0, float %y0
  %z = select i1 %off, float 0.0, float %z0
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
