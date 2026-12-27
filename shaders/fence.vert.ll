; SimpleLit stand-in vertex program for packed meshes (PC 1.47.0 Custom/SimpleLit with MESH_PACKING; Hip Hop Mixtape 2's fence).
; Written from that variant's compiled code:
;   a vertex is drawn only where |colour.g - _MeshPackingId| <= 0.1 (else its object position is zero)
;   normal = normalize(normal . unity_WorldToObject columns). PC's rim term (per vertex there) is in fence.frag.ll, per pixel,
;   where the build gives the stereo programs the camera position.
; param0 = (uv, 0, 0), param1 = world position, param2 = the fog screen position (@fogParam), param3 = normal.
; User data: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:7] UnityPerDraw, s[8:11] UnityPerFrame, s[12:13] table:
; UnityPerCamera 0, __GLOBAL_CB__ 16. Inputs: position v[4:6], normal v[8:10], colour v[12:15], uv v[16:17].
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":1,"vgpr":8,"size":3},{"channel":3,"vgpr":12,"size":4},{"channel":4,"vgpr":16,"size":2}],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":32,"members":[{"name":"_CustomFogTextureToScreenRatio","cols":2,"offset":0},{"name":"_StereoCameraEyeOffset","cols":1,"offset":8},{"name":"_MeshPackingId","cols":1,"offset":16}]}],"exports":4}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <4 x i32> inreg %draw, <4 x i32> inreg %frame, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x0, float %y0, float %z0, float %v7, float %nx, float %ny, float %nz, float %v11,
    float %cr, float %cg, float %cbl, float %ca, float %u, float %v) #0 {
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %gcb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %id = call float @cbf(<4 x i32> %gcb, i32 16)
  %dg = fsub float %cg, %id
  %adg = call float @llvm.fabs.f32(float %dg)
  %off = fcmp olt float f(0.1), %adg
  %x = select i1 %off, float 0.0, float %x0
  %y = select i1 %off, float 0.0, float %y0
  %z = select i1 %off, float 0.0, float %z0
  %w = call <4 x float> @objectToWorld(<4 x i32> %draw, float %x, float %y, float %z)
  %c = call <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w)
  call void @exportPos(<4 x float> %c)
  %wx = extractelement <4 x float> %w, i32 0
  %wy = extractelement <4 x float> %w, i32 1
  %wz = extractelement <4 x float> %w, i32 2
  ; normal
  %c4 = call <4 x float> @col(<4 x i32> %draw, i32 64)
  %c5 = call <4 x float> @col(<4 x i32> %draw, i32 80)
  %c6 = call <4 x float> @col(<4 x i32> %draw, i32 96)
  %n0 = call float @dot3(<4 x float> %c4, float %nx, float %ny, float %nz)
  %n1 = call float @dot3(<4 x float> %c5, float %nx, float %ny, float %nz)
  %n2 = call float @dot3(<4 x float> %c6, float %nx, float %ny, float %nz)
  %nl0 = fmul float %n0, %n0
  %nl1 = call float @llvm.fma.f32(float %n1, float %n1, float %nl0)
  %nl2 = call float @llvm.fma.f32(float %n2, float %n2, float %nl1)
  %nl = call float @llvm.maxnum.f32(float %nl2, float 0.0)
  %nrs = call float @llvm.amdgcn.rsq.f32(float %nl)
  %wn0 = fmul float %n0, %nrs
  %wn1 = fmul float %n1, %nrs
  %wn2 = fmul float %n2, %nrs
  call void @llvm.amdgcn.exp.f32(i32 32, i32 15, float %u, float %v, float 0.0, float 0.0, i1 false, i1 false)
  call void @llvm.amdgcn.exp.f32(i32 33, i32 15, float %wx, float %wy, float %wz, float 1.0, i1 false, i1 false)
  %frx = call float @cbf(<4 x i32> %gcb, i32 0)
  %fry = call float @cbf(<4 x i32> %gcb, i32 4)
  %eo = call float @cbf(<4 x i32> %gcb, i32 8)
  %eye = call float @eyeIndex(<4 x i32> %frame, i32 %v3)
  %fp = call <4 x float> @fogParam(<4 x float> %c, <4 x i32> %cam, float %frx, float %fry, float %eye, float %eo)
  %fp0 = extractelement <4 x float> %fp, i32 0
  %fp1 = extractelement <4 x float> %fp, i32 1
  %fp3 = extractelement <4 x float> %fp, i32 3
  call void @llvm.amdgcn.exp.f32(i32 34, i32 15, float %fp0, float %fp1, float 0.0, float %fp3, i1 false, i1 false)
  call void @llvm.amdgcn.exp.f32(i32 35, i32 15, float %wn0, float %wn1, float %wn2, float 0.0, i1 false, i1 false)
  ret void
}
