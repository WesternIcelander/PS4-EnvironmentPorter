; SimpleLit stand-in vertex program for Coldplay's ribbons: displacement from a 2D mask along the vertex colour (PC 1.47.0
; Custom/SimpleLit with _VERTEXMODE_DISPLACEMENT VERTEXDISPLACEMENT_MASK DISPLACEMENT_BIDIRECTIONAL DISPLACEMENT_SPATIAL).
; Written from that variant's compiled code:
;   uv = (texcoord1 + 0.05 * _TimeOffset * _VertexDisplacementMaskSpeed) * ST.xy + ST.zw
;   m = _VertexDisplacementMask(uv, lod 0).xyz * _VertexDisplacementMaskMultiplier + _VertexDisplacementMaskOffset
;   position += m * _DisplacementStrength * (colour.rgb * 2 - 1) * _DisplacementAxisMultiplier.xyz
; The ribbons' meshes have no texcoord1 (PC then reads 0): this program uses 0, so the whole ribbon moves as one.
; then as simplelit.vert: param0 = (texcoord0, 0, 0), param1 = world position. The mask is sRGB (linearized by the game
; when sampled), so the sample goes back to gamma as on PC.
; User data: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:11] the mask, s[12:13] table: its sampler 0,
; UnityPerDraw 16, UnityPerFrame 32, UnityPerCamera 48, __GLOBAL_CB__ 64. param2: the bloom fog screen position. Inputs: position v[4:6], colour v[8:10], uv v[12:13].
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":3,"vgpr":8,"size":3},{"channel":4,"vgpr":12,"size":2}],"textures":["_VertexDisplacementMask"],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":64,"members":[{"name":"_VertexDisplacementMask_ST","cols":4,"offset":0},{"name":"_VertexDisplacementMaskSpeed","cols":2,"offset":16},{"name":"_VertexDisplacementMaskMultiplier","cols":1,"offset":24},{"name":"_VertexDisplacementMaskOffset","cols":1,"offset":28},{"name":"_DisplacementAxisMultiplier","cols":3,"offset":32},{"name":"_DisplacementStrength","cols":1,"offset":44},{"name":"_TimeOffset","cols":1,"offset":48},{"name":"_CustomFogTextureToScreenRatio","cols":2,"offset":56},{"name":"_StereoCameraEyeOffset","cols":1,"offset":52}]}],"exports":3}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <8 x i32> inreg %tex, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x, float %y, float %z, float %v7, float %cr, float %cg, float %cbl, float %v11,
    float %u, float %v) #0 {
  %samp = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %draw = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %frame = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 32)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 48)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 64)
  %frx = call float @cbf(<4 x i32> %cb, i32 56)
  %fry = call float @cbf(<4 x i32> %cb, i32 60)
  %t = call float @cbf(<4 x i32> %cb, i32 48)
  %t05 = fmul float %t, f(0.05)
  %sx = call float @cbf(<4 x i32> %cb, i32 0)
  %sy = call float @cbf(<4 x i32> %cb, i32 4)
  %ox = call float @cbf(<4 x i32> %cb, i32 8)
  %oy = call float @cbf(<4 x i32> %cb, i32 12)
  %px = call float @cbf(<4 x i32> %cb, i32 16)
  %py = call float @cbf(<4 x i32> %cb, i32 20)
  %pu = fmul float %px, %t05
  %pv = fmul float %py, %t05
  %mu = call float @llvm.fma.f32(float %pu, float %sx, float %ox)
  %mv = call float @llvm.fma.f32(float %pv, float %sy, float %oy)
  %s = call <4 x float> @llvm.amdgcn.image.sample.l.2d.v4f32.f32(i32 15, float %mu, float %mv, float 0.0, <8 x i32> %tex, <4 x i32> %samp, i1 false, i32 0, i32 0)
  %mm = call float @cbf(<4 x i32> %cb, i32 24)
  %mo = call float @cbf(<4 x i32> %cb, i32 28)
  %str = call float @cbf(<4 x i32> %cb, i32 44)
  %qx = call float @ribbonAxis(<4 x i32> %cb, <4 x float> %s, i32 0, float %mm, float %mo, float %str, float %cr, float %x)
  %qy = call float @ribbonAxis(<4 x i32> %cb, <4 x float> %s, i32 1, float %mm, float %mo, float %str, float %cg, float %y)
  %qz = call float @ribbonAxis(<4 x i32> %cb, <4 x float> %s, i32 2, float %mm, float %mo, float %str, float %cbl, float %z)
  %w = call <4 x float> @objectToWorld(<4 x i32> %draw, float %qx, float %qy, float %qz)
  %c = call <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w)
  call void @exportPos(<4 x float> %c)
  %wx = extractelement <4 x float> %w, i32 0
  %wy = extractelement <4 x float> %w, i32 1
  %wz = extractelement <4 x float> %w, i32 2
  call void @llvm.amdgcn.exp.f32(i32 32, i32 15, float %u, float %v, float 0.0, float 0.0, i1 false, i1 false)
  call void @llvm.amdgcn.exp.f32(i32 33, i32 15, float %wx, float %wy, float %wz, float 1.0, i1 false, i1 false)
  %eo = call float @cbf(<4 x i32> %cb, i32 52)
  %eye = call float @eyeIndex(<4 x i32> %frame, i32 %v3)
  %fp = call <4 x float> @fogParam(<4 x float> %c, <4 x i32> %cam, float %frx, float %fry, float %eye, float %eo)
  %fp0 = extractelement <4 x float> %fp, i32 0
  %fp1 = extractelement <4 x float> %fp, i32 1
  %fp3 = extractelement <4 x float> %fp, i32 3
  call void @llvm.amdgcn.exp.f32(i32 34, i32 15, float %fp0, float %fp1, float 0.0, float %fp3, i1 false, i1 false)
  ret void
}
; p[c] + (gamma(s[c]) * mm + mo) * _DisplacementStrength * (2 colour[c] - 1) * _DisplacementAxisMultiplier[c]
define internal float @ribbonAxis(<4 x i32> %cb, <4 x float> %s, i32 %c, float %mm, float %mo, float %str, float %col, float %p) alwaysinline {
  %s0 = extractelement <4 x float> %s, i32 %c
  %sg = call float @toGamma(float %s0)
  %m = call float @llvm.fma.f32(float %sg, float %mm, float %mo)
  %ao = mul i32 %c, 4
  %ao2 = add i32 %ao, 32
  %ax = call float @cbf(<4 x i32> %cb, i32 %ao2)
  %dir = call float @llvm.fma.f32(float %col, float 2.0, float -1.0)
  %d0 = fmul float %m, %str
  %d1 = fmul float %d0, %ax
  %r = call float @llvm.fma.f32(float %d1, float %dir, float %p)
  ret float %r
}
declare <4 x float> @llvm.amdgcn.image.sample.l.2d.v4f32.f32(i32, float, float, float, <8 x i32>, <4 x i32>, i1, i32, i32)
