; Helpers appended to every IR program (tools/shaders/build.js). The build also expands
;   %x = interp %ij, %prim, <attribute>, <channel>
; into the two interpolation steps (their attribute and channel must be constants, so a function can't take them).
attributes #0 = { "denormal-fp-math-f32"="preserve-sign" }

; column c of a column-major float4x4 at byte offset off of a constant buffer
define internal <4 x float> @col(<4 x i32> %cb, i32 %off) alwaysinline {
  %r = call <4 x float> @llvm.amdgcn.s.buffer.load.v4f32(<4 x i32> %cb, i32 %off, i32 0)
  ret <4 x float> %r
}
; m * (x, y, z, 1) for the matrix at off
define internal <4 x float> @mulPoint(<4 x i32> %cb, i32 %off, float %x, float %y, float %z) alwaysinline {
  %o1 = add i32 %off, 16
  %o2 = add i32 %off, 32
  %o3 = add i32 %off, 48
  %c0 = call <4 x float> @col(<4 x i32> %cb, i32 %off)
  %c1 = call <4 x float> @col(<4 x i32> %cb, i32 %o1)
  %c2 = call <4 x float> @col(<4 x i32> %cb, i32 %o2)
  %c3 = call <4 x float> @col(<4 x i32> %cb, i32 %o3)
  %xs = insertelement <4 x float> undef, float %x, i32 0
  %xv = shufflevector <4 x float> %xs, <4 x float> undef, <4 x i32> zeroinitializer
  %ys = insertelement <4 x float> undef, float %y, i32 0
  %yv = shufflevector <4 x float> %ys, <4 x float> undef, <4 x i32> zeroinitializer
  %zs = insertelement <4 x float> undef, float %z, i32 0
  %zv = shufflevector <4 x float> %zs, <4 x float> undef, <4 x i32> zeroinitializer
  %a = call <4 x float> @llvm.fma.v4f32(<4 x float> %c0, <4 x float> %xv, <4 x float> %c3)
  %b = call <4 x float> @llvm.fma.v4f32(<4 x float> %c1, <4 x float> %yv, <4 x float> %a)
  %r = call <4 x float> @llvm.fma.v4f32(<4 x float> %c2, <4 x float> %zv, <4 x float> %b)
  ret <4 x float> %r
}
; unity_ObjectToWorld (UnityPerDraw 0) * (x, y, z, 1)
define internal <4 x float> @objectToWorld(<4 x i32> %draw, float %x, float %y, float %z) alwaysinline {
  %r = call <4 x float> @mulPoint(<4 x i32> %draw, i32 0, float %x, float %y, float %z)
  ret <4 x float> %r
}
; unity_MatrixVP (UnityPerFrame 0x110) * world (w = 1)
define internal <4 x float> @worldToClip(<4 x i32> %frame, <4 x float> %w) alwaysinline {
  %x = extractelement <4 x float> %w, i32 0
  %y = extractelement <4 x float> %w, i32 1
  %z = extractelement <4 x float> %w, i32 2
  %r = call <4 x float> @mulPoint(<4 x i32> %frame, i32 272, float %x, float %y, float %z)
  ret <4 x float> %r
}
define internal void @exportPos(<4 x float> %c) alwaysinline {
  %x = extractelement <4 x float> %c, i32 0
  %y = extractelement <4 x float> %c, i32 1
  %z = extractelement <4 x float> %c, i32 2
  %w = extractelement <4 x float> %c, i32 3
  call void @llvm.amdgcn.exp.f32(i32 12, i32 15, float %x, float %y, float %z, float %w, i1 true, i1 false)
  ret void
}
define internal <4 x float> @sample2d(<8 x i32> %t, <4 x i32> %s, float %u, float %v) alwaysinline {
  %r = call <4 x float> @llvm.amdgcn.image.sample.2d.v4f32.f32(i32 15, float %u, float %v, <8 x i32> %t, <4 x i32> %s, i1 false, i32 0, i32 0)
  ret <4 x float> %r
}
declare <4 x float> @llvm.amdgcn.s.buffer.load.v4f32(<4 x i32>, i32, i32)
declare <4 x float> @llvm.fma.v4f32(<4 x float>, <4 x float>, <4 x float>)
declare float @llvm.fma.f32(float, float, float)
declare void @llvm.amdgcn.exp.f32(i32, i32, float, float, float, float, i1, i1)
declare float @llvm.amdgcn.interp.p1(float, i32, i32, i32)
declare float @llvm.amdgcn.interp.p2(float, float, i32, i32, i32)
declare <4 x float> @llvm.amdgcn.image.sample.2d.v4f32.f32(i32, float, float, <8 x i32>, <4 x i32>, i1, i32, i32)
declare float @llvm.amdgcn.fract.f32(float)
declare float @llvm.minnum.f32(float, float)
declare float @llvm.maxnum.f32(float, float)
