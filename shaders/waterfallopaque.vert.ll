; SimpleLit stand-in vertex program with a world tangent frame, for normal-mapped materials (PC 1.47.0 Custom/SimpleLit with
; NORMAL_MAP; Rock Mixtape 2's opaque waterfalls). Written from that variant's compiled code:
;   normal = normalize(normal . unity_WorldToObject columns); tangent = normalize(unity_ObjectToWorld * tangent.xyz)
;   bitangent = cross(normal, tangent) * tangent.w * unity_WorldTransformParams.w
; param0 = (uv, 0, 0), param1 = world position, param2 = the fog screen position (@fogParam), param3 = normal,
; param4 = tangent, param5 = bitangent. The pixel program does the uv math (it isn't affine there).
; User data: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:7] UnityPerDraw, s[8:11] UnityPerFrame, s[12:13] table:
; UnityPerCamera 0, __GLOBAL_CB__ 16. Inputs: position v[4:6], normal v[8:10], tangent v[12:15], uv v[16:17].
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":1,"vgpr":8,"size":3},{"channel":2,"vgpr":12,"size":4},{"channel":4,"vgpr":16,"size":2}],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":16,"members":[{"name":"_CustomFogTextureToScreenRatio","cols":2,"offset":0},{"name":"_StereoCameraEyeOffset","cols":1,"offset":8}]}],"exports":6}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <4 x i32> inreg %draw, <4 x i32> inreg %frame, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x, float %y, float %z, float %v7, float %nx, float %ny, float %nz, float %v11,
    float %tx, float %ty, float %tz, float %tw, float %u, float %v) #0 {
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %gcb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %w = call <4 x float> @objectToWorld(<4 x i32> %draw, float %x, float %y, float %z)
  %c = call <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w)
  call void @exportPos(<4 x float> %c)
  call void @llvm.amdgcn.exp.f32(i32 32, i32 15, float %u, float %v, float 0.0, float 0.0, i1 false, i1 false)
  %wx = extractelement <4 x float> %w, i32 0
  %wy = extractelement <4 x float> %w, i32 1
  %wz = extractelement <4 x float> %w, i32 2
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
  call void @llvm.amdgcn.exp.f32(i32 35, i32 15, float %wn0, float %wn1, float %wn2, float 0.0, i1 false, i1 false)
  ; tangent: the columns of unity_ObjectToWorld scaled by tangent.xyz
  %c0 = call <4 x float> @col(<4 x i32> %draw, i32 0)
  %c1 = call <4 x float> @col(<4 x i32> %draw, i32 16)
  %c2 = call <4 x float> @col(<4 x i32> %draw, i32 32)
  %t0 = call float @wfoAxis(<4 x float> %c0, <4 x float> %c1, <4 x float> %c2, i32 0, float %tx, float %ty, float %tz)
  %t1 = call float @wfoAxis(<4 x float> %c0, <4 x float> %c1, <4 x float> %c2, i32 1, float %tx, float %ty, float %tz)
  %t2 = call float @wfoAxis(<4 x float> %c0, <4 x float> %c1, <4 x float> %c2, i32 2, float %tx, float %ty, float %tz)
  %tl0 = fmul float %t0, %t0
  %tl1 = call float @llvm.fma.f32(float %t1, float %t1, float %tl0)
  %tl = call float @llvm.fma.f32(float %t2, float %t2, float %tl1)
  %trs = call float @llvm.amdgcn.rsq.f32(float %tl)
  %wt0 = fmul float %t0, %trs
  %wt1 = fmul float %t1, %trs
  %wt2 = fmul float %t2, %trs
  call void @llvm.amdgcn.exp.f32(i32 36, i32 15, float %wt0, float %wt1, float %wt2, float 0.0, i1 false, i1 false)
  ; bitangent = cross(n, t) * tangent.w * unity_WorldTransformParams.w (UnityPerDraw 0x9c)
  %wtp = call float @cbf(<4 x i32> %draw, i32 156)
  %sg = fmul float %tw, %wtp
  %b0 = call float @wfoCross(float %wn1, float %wn2, float %wt1, float %wt2, float %sg)
  %b1 = call float @wfoCross(float %wn2, float %wn0, float %wt2, float %wt0, float %sg)
  %b2 = call float @wfoCross(float %wn0, float %wn1, float %wt0, float %wt1, float %sg)
  call void @llvm.amdgcn.exp.f32(i32 37, i32 15, float %b0, float %b1, float %b2, float 0.0, i1 false, i1 false)
  ret void
}
define internal float @wfoAxis(<4 x float> %c0, <4 x float> %c1, <4 x float> %c2, i32 %i, float %x, float %y, float %z) alwaysinline {
  %a = extractelement <4 x float> %c0, i32 %i
  %b = extractelement <4 x float> %c1, i32 %i
  %c = extractelement <4 x float> %c2, i32 %i
  %r0 = fmul float %a, %x
  %r1 = call float @llvm.fma.f32(float %b, float %y, float %r0)
  %r = call float @llvm.fma.f32(float %c, float %z, float %r1)
  ret float %r
}
; (a1 b2 - a2 b1) s, one component of cross(a, b) * s
define internal float @wfoCross(float %a1, float %a2, float %b1, float %b2, float %s) alwaysinline {
  %p = fmul float %a2, %b1
  %np = fneg float %p
  %q = call float @llvm.fma.f32(float %a1, float %b2, float %np)
  %r = fmul float %q, %s
  ret float %r
}
