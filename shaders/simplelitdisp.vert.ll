; SimpleLit stand-ins with vertex displacement from a 3D texture (PC 1.47.0 Custom/SimpleLit with _VERTEXMODE_DISPLACEMENT
; VERTEXDISPLACEMENT_MASK _VERTEXDISPLACEMENT_MASK_SOURCE_3D_TEXTURE; Coldplay's spheres). Written from that variant's
; compiled code:
;   uvw = _VertexDisplacement3DTexScale * world + 0.1 * _TimeOffset * _VertexDisplacement3DTexPanning + _VertexDisplacement3DTexOffset
;   m = _VertexDisplacement3DTexture(uvw, lod _VertexDisplacement3DTexScale).xyz * _VertexDisplacementMaskMultiplier + _VertexDisplacementMaskOffset
;   position += m * colour.b * _DisplacementStrength * _DisplacementAxisMultiplier.xyz * normal
; The spheres' mesh has no vertex colours (PC then reads white), so colour.b is 1 here and the program takes no colour.
; then as simplelit.vert: param0 = (texcoord0, 0, 0), param1 = world position. The texture is sRGB (linearized by the
; game when sampled), so the sample goes back to gamma as on PC.
; User data: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:11] the texture, s[12:13] table: its sampler 0,
; UnityPerDraw 16, UnityPerFrame 32, UnityPerCamera 48, __GLOBAL_CB__ 64. param2: the bloom fog screen position. Inputs: position v[4:6], normal v[8:10], uv v[12:13].
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3},{"channel":1,"vgpr":8,"size":3},{"channel":4,"vgpr":12,"size":2}],"textures":[{"name":"_VertexDisplacement3DTexture","dim":3}],"cbs":["UnityPerDraw","UnityPerFrame","UnityPerCamera",{"name":"__GLOBAL_CB__","size":80,"members":[{"name":"_VertexDisplacement3DTexOffset","cols":3,"offset":0},{"name":"_VertexDisplacement3DTexScale","cols":1,"offset":12},{"name":"_VertexDisplacement3DTexPanning","cols":3,"offset":16},{"name":"_TimeOffset","cols":1,"offset":28},{"name":"_DisplacementAxisMultiplier","cols":3,"offset":32},{"name":"_DisplacementStrength","cols":1,"offset":44},{"name":"_VertexDisplacementMaskMultiplier","cols":1,"offset":48},{"name":"_VertexDisplacementMaskOffset","cols":1,"offset":52},{"name":"_CustomFogTextureToScreenRatio","cols":2,"offset":56},{"name":"_StereoCameraEyeOffset","cols":1,"offset":64}]}],"exports":3}
define amdgpu_vs void @main(<2 x i32> inreg %fetch, <2 x i32> inreg %vb, <8 x i32> inreg %tex, ptr addrspace(4) inreg %tab,
    i32 %v0, i32 %v1, i32 %v2, i32 %v3, float %x, float %y, float %z, float %v7, float %nx, float %ny, float %nz, float %v11,
    float %u, float %v) #0 {
  %samp = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 0)
  %draw = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 16)
  %frame = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 32)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 48)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 64)
  %frx = call float @cbf(<4 x i32> %cb, i32 56)
  %fry = call float @cbf(<4 x i32> %cb, i32 60)
  %w0 = call <4 x float> @objectToWorld(<4 x i32> %draw, float %x, float %y, float %z)
  %t = call float @cbf(<4 x i32> %cb, i32 28)
  %t01 = fmul float %t, f(0.1)
  %sc = call float @cbf(<4 x i32> %cb, i32 12)
  %w0x = extractelement <4 x float> %w0, i32 0
  %w0y = extractelement <4 x float> %w0, i32 1
  %w0z = extractelement <4 x float> %w0, i32 2
  %tu = call float @dispCoord(<4 x i32> %cb, i32 0, float %t01, float %sc, float %w0x)
  %tv = call float @dispCoord(<4 x i32> %cb, i32 4, float %t01, float %sc, float %w0y)
  %tw = call float @dispCoord(<4 x i32> %cb, i32 8, float %t01, float %sc, float %w0z)
  %s = call <4 x float> @llvm.amdgcn.image.sample.l.3d.v4f32.f32(i32 15, float %tu, float %tv, float %tw, float %sc, <8 x i32> %tex, <4 x i32> %samp, i1 false, i32 0, i32 0)
  %mm = call float @cbf(<4 x i32> %cb, i32 48)
  %mo = call float @cbf(<4 x i32> %cb, i32 52)
  %str = call float @cbf(<4 x i32> %cb, i32 44)
  %px = call float @dispAxis(<4 x i32> %cb, <4 x float> %s, i32 0, float %mm, float %mo, float %str, float %nx, float %x)
  %py = call float @dispAxis(<4 x i32> %cb, <4 x float> %s, i32 1, float %mm, float %mo, float %str, float %ny, float %y)
  %pz = call float @dispAxis(<4 x i32> %cb, <4 x float> %s, i32 2, float %mm, float %mo, float %str, float %nz, float %z)
  %w = call <4 x float> @objectToWorld(<4 x i32> %draw, float %px, float %py, float %pz)
  %c = call <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w)
  call void @exportPos(<4 x float> %c)
  %wx = extractelement <4 x float> %w, i32 0
  %wy = extractelement <4 x float> %w, i32 1
  %wz = extractelement <4 x float> %w, i32 2
  call void @llvm.amdgcn.exp.f32(i32 32, i32 15, float %u, float %v, float 0.0, float 0.0, i1 false, i1 false)
  call void @llvm.amdgcn.exp.f32(i32 33, i32 15, float %wx, float %wy, float %wz, float 1.0, i1 false, i1 false)
  %eo = call float @cbf(<4 x i32> %cb, i32 64)
  %eye = call float @eyeIndex(<4 x i32> %frame, i32 %v3)
  %fp = call <4 x float> @fogParam(<4 x float> %c, <4 x i32> %cam, float %frx, float %fry, float %eye, float %eo)
  %fp0 = extractelement <4 x float> %fp, i32 0
  %fp1 = extractelement <4 x float> %fp, i32 1
  %fp3 = extractelement <4 x float> %fp, i32 3
  call void @llvm.amdgcn.exp.f32(i32 34, i32 15, float %fp0, float %fp1, float 0.0, float %fp3, i1 false, i1 false)
  ret void
}
; scale * world[c] + 0.1 t * _VertexDisplacement3DTexPanning[c] + _VertexDisplacement3DTexOffset[c]
define internal float @dispCoord(<4 x i32> %cb, i32 %c, float %t01, float %sc, float %w) alwaysinline {
  %po = add i32 %c, 16
  %pan = call float @cbf(<4 x i32> %cb, i32 %po)
  %off = call float @cbf(<4 x i32> %cb, i32 %c)
  %a = call float @llvm.fma.f32(float %pan, float %t01, float %off)
  %r = call float @llvm.fma.f32(float %sc, float %w, float %a)
  ret float %r
}
; p[c] + (gamma(s[c]) * mm + mo) * _DisplacementStrength * _DisplacementAxisMultiplier[c] * n[c]
define internal float @dispAxis(<4 x i32> %cb, <4 x float> %s, i32 %c, float %mm, float %mo, float %str, float %n, float %p) alwaysinline {
  %s0 = extractelement <4 x float> %s, i32 %c
  %sg = call float @toGamma(float %s0)
  %m = call float @llvm.fma.f32(float %sg, float %mm, float %mo)
  %ao = mul i32 %c, 4
  %ao2 = add i32 %ao, 32
  %ax = call float @cbf(<4 x i32> %cb, i32 %ao2)
  %d0 = fmul float %m, %str
  %d = fmul float %d0, %ax
  %r = call float @llvm.fma.f32(float %d, float %n, float %p)
  ret float %r
}
declare <4 x float> @llvm.amdgcn.image.sample.l.3d.v4f32.f32(i32, float, float, float, float, <8 x i32>, <4 x i32>, i1, i32, i32)
