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
define internal <4 x float> @sample3d(<8 x i32> %t, <4 x i32> %s, float %u, float %v, float %w) alwaysinline {
  %r = call <4 x float> @llvm.amdgcn.image.sample.3d.v4f32.f32(i32 15, float %u, float %v, float %w, <8 x i32> %t, <4 x i32> %s, i1 false, i32 0, i32 0)
  ret <4 x float> %r
}
declare <4 x float> @llvm.amdgcn.image.sample.3d.v4f32.f32(i32, float, float, float, <8 x i32>, <4 x i32>, i1, i32, i32)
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

; Descriptors in the extended user data table (s[12:13]) at a byte offset.
define internal <8 x i32> @tableTex(ptr addrspace(4) %t, i32 %off) alwaysinline {
  %p = getelementptr i8, ptr addrspace(4) %t, i32 %off
  %r = load <8 x i32>, ptr addrspace(4) %p, align 16, !invariant.load !0
  ret <8 x i32> %r
}
define internal <4 x i32> @table4(ptr addrspace(4) %t, i32 %off) alwaysinline {
  %p = getelementptr i8, ptr addrspace(4) %t, i32 %off
  %r = load <4 x i32>, ptr addrspace(4) %p, align 16, !invariant.load !0
  ret <4 x i32> %r
}
!0 = !{}
; one float / a float4 of a constant buffer at a byte offset
define internal float @cbf(<4 x i32> %cb, i32 %off) alwaysinline {
  %r = call float @llvm.amdgcn.s.buffer.load.f32(<4 x i32> %cb, i32 %off, i32 0)
  ret float %r
}
declare float @llvm.amdgcn.s.buffer.load.f32(<4 x i32>, i32, i32)
define internal float @saturate(float %x) alwaysinline {
  %a = call float @llvm.maxnum.f32(float %x, float 0.0)
  %b = call float @llvm.minnum.f32(float %a, float 1.0)
  ret float %b
}
define internal float @frac(float %x) alwaysinline {
  %f = call float @llvm.floor.f32(float %x)
  %r = fsub float %x, %f
  ret float %r
}
declare float @llvm.floor.f32(float)
; Beat Saber's height fog: lerp(c, (0.1, 0.1, 0.1, 0), 1 - smoothstep(0, 1, (y * scale + offset - (startY + height)) / height))
define internal <4 x float> @heightFog(<4 x float> %c, float %y, float %scale, float %offset, float %startY, float %height) alwaysinline {
  %h = call float @llvm.fma.f32(float %y, float %scale, float %offset)
  %s = fadd float %height, %startY
  %d = fsub float %h, %s
  %q = fdiv float %d, %height
  %x = call float @saturate(float %q)
  %x2 = fmul float %x, %x
  %m = call float @llvm.fma.f32(float %x, float -2.0, float 3.0)
  %nm = fneg float %x2
  %f = call float @llvm.fma.f32(float %nm, float %m, float 1.0)
  %fi = insertelement <4 x float> undef, float %f, i32 0
  %fv = shufflevector <4 x float> %fi, <4 x float> undef, <4 x i32> zeroinitializer
  %g = fsub <4 x float> <float f(0.1), float f(0.1), float f(0.1), float 0.0>, %c
  %r = call <4 x float> @llvm.fma.v4f32(<4 x float> %fv, <4 x float> %g, <4 x float> %c)
  ret <4 x float> %r
}

; The game renders in linear colour space; PC Beat Saber in gamma space, which the PC shaders we port compute in. So a
; port computes in gamma space: colour properties (which Unity linearizes here) go back with @toGamma, and the result
; goes to linear with @toLinear (Unity's LinearToGammaSpace and GammaToLinearSpace). Textures the ports read are
; flagged linear, so they already come raw, as on PC.
define internal float @toGamma(float %c) alwaysinline {
  %p0 = call float @llvm.maxnum.f32(float %c, float 0.0)
  %p = call float @llvm.pow.f32(float %p0, float f(0.416666667))
  %g = call float @llvm.fma.f32(float %p, float f(1.055), float f(-0.055))
  %r = call float @llvm.maxnum.f32(float %g, float 0.0)
  ret float %r
}
define internal <4 x float> @toLinear(<4 x float> %c) alwaysinline {
  %a = call <4 x float> @llvm.fma.v4f32(<4 x float> %c, <4 x float> <float f(0.305306011), float f(0.305306011), float f(0.305306011), float 0.0>, <4 x float> <float f(0.682171111), float f(0.682171111), float f(0.682171111), float 0.0>)
  %b = call <4 x float> @llvm.fma.v4f32(<4 x float> %c, <4 x float> %a, <4 x float> <float f(0.012522878), float f(0.012522878), float f(0.012522878), float 1.0>)
  %r = fmul <4 x float> %c, %b
  %al = extractelement <4 x float> %c, i32 3
  %o = insertelement <4 x float> %r, float %al, i32 3
  ret <4 x float> %o
}
declare float @llvm.pow.f32(float, float)

; SimpleLit's gradient emission and ambient terms, per channel (gamma space).
; saturate(a * g[ch]) * intensity * colour[ch] * colour.a
define internal float @emitChannel(<4 x float> %g, i32 %ch, float %a, float %gi, float %c, float %ca) alwaysinline {
  %x = extractelement <4 x float> %g, i32 %ch
  %m = fmul float %a, %x
  %s = call float @saturate(float %m)
  %r1 = fmul float %s, %gi
  %r2 = fmul float %r1, %c
  %r3 = fmul float %r2, %ca
  ret float %r3
}
; _Color[ch] * max(_AmbientMultiplier * _NominalDiffuseLevel[ch], _AmbientMinimalValue) + emission
define internal float @ambientChannel(<4 x i32> %cb, i32 %colOff, i32 %ndOff, float %am, float %amin, float %em) alwaysinline {
  %col0 = call float @cbf(<4 x i32> %cb, i32 %colOff)
  %col = call float @toGamma(float %col0)
  %nd0 = call float @cbf(<4 x i32> %cb, i32 %ndOff)
  %nd = call float @toGamma(float %nd0)
  %l = fmul float %am, %nd
  %amb = call float @llvm.maxnum.f32(float %l, float %amin)
  %r = call float @llvm.fma.f32(float %col, float %amb, float %em)
  ret float %r
}

; SimpleLit's SDF emission (sdfgradient.frag.ll, sdf.frag.ll; their constant buffer layout):
; (_SDFNoiseTex(noise coordinates).x * _SDFNoiseIntensity + SDF points) * _EmissionBrightness
define internal float @sdfEmission(<4 x i32> %cb, <8 x i32> %noT, <4 x i32> %noS, float %wx, float %wy, float %wz) alwaysinline {
  %t = call float @cbf(<4 x i32> %cb, i32 60)
  %pi = call float @cbf(<4 x i32> %cb, i32 76)
  %ni = call float @cbf(<4 x i32> %cb, i32 92)
  %acc1 = call <2 x float> @sdfPoint(<4 x i32> %cb, i32 160, float %wx, float %wy, float %wz, float %pi, float %ni, <2 x float> <float 0.0, float 1.0>)
  %acc2 = call <2 x float> @sdfPoint(<4 x i32> %cb, i32 176, float %wx, float %wy, float %wz, float %pi, float %ni, <2 x float> %acc1)
  %acc3 = call <2 x float> @sdfPoint(<4 x i32> %cb, i32 192, float %wx, float %wy, float %wz, float %pi, float %ni, <2 x float> %acc2)
  %pos = extractelement <2 x float> %acc3, i32 0
  %neg = extractelement <2 x float> %acc3, i32 1
  %sc = call float @cbf(<4 x i32> %cb, i32 132)
  %nu = call float @noiseCoord(<4 x i32> %cb, i32 0, float %t, float %sc, float %wx)
  %nv = call float @noiseCoord(<4 x i32> %cb, i32 4, float %t, float %sc, float %wy)
  %nw = call float @noiseCoord(<4 x i32> %cb, i32 8, float %t, float %sc, float %wz)
  %ns = call <4 x float> @sample3d(<8 x i32> %noT, <4 x i32> %noS, float %nu, float %nv, float %nw)
  %n0 = extractelement <4 x float> %ns, i32 0
  %n = call float @toGamma(float %n0)
  %nint = call float @cbf(<4 x i32> %cb, i32 128)
  %pn = fmul float %pos, %neg
  %s = call float @llvm.fma.f32(float %n, float %nint, float %pn)
  %bri = call float @cbf(<4 x i32> %cb, i32 104)
  %e = fmul float %s, %bri
  ret float %e
}
; One SDF point (a float4 at off): acc (pos, neg) -> acc.
define internal <2 x float> @sdfPoint(<4 x i32> %cb, i32 %off, float %wx, float %wy, float %wz, float %pi, float %ni, <2 x float> %acc) alwaysinline {
  %ox = add i32 %off, 0
  %oy = add i32 %off, 4
  %oz = add i32 %off, 8
  %ow = add i32 %off, 12
  %px = call float @cbf(<4 x i32> %cb, i32 %ox)
  %py = call float @cbf(<4 x i32> %cb, i32 %oy)
  %pz = call float @cbf(<4 x i32> %cb, i32 %oz)
  %pw = call float @cbf(<4 x i32> %cb, i32 %ow)
  %dx = fsub float %wx, %px
  %dy = fsub float %wy, %py
  %dz = fsub float %wz, %pz
  %d2a = fmul float %dx, %dx
  %d2b = call float @llvm.fma.f32(float %dy, float %dy, float %d2a)
  %d2 = call float @llvm.fma.f32(float %dz, float %dz, float %d2b)
  %d = call float @llvm.pow.f32(float %d2, float 0.25)
  %r = call float @llvm.fabs.f32(float %pw)
  %v0 = fsub float %r, %d
  %v = call float @llvm.maxnum.f32(float %v0, float 0.0)
  %pos = extractelement <2 x float> %acc, i32 0
  %neg = extractelement <2 x float> %acc, i32 1
  %isNeg = fcmp olt float %pw, 0.0
  %pos1 = call float @llvm.fma.f32(float %v, float %pi, float %pos)
  %m0 = fmul float %v, %ni
  %m1 = fsub float 1.0, %m0
  %m = call float @saturate(float %m1)
  %neg1 = fmul float %neg, %m
  %posR = select i1 %isNeg, float %pos, float %pos1
  %negR = select i1 %isNeg, float %neg1, float %neg
  %a0 = insertelement <2 x float> undef, float %posR, i32 0
  %a1 = insertelement <2 x float> %a0, float %negR, i32 1
  ret <2 x float> %a1
}
; One noise coordinate: _SDFNoisePanning[c] * t + _SDFNoiseOffset[c] + scale * world[c]
define internal float @noiseCoord(<4 x i32> %cb, i32 %c, float %t, float %sc, float %w) alwaysinline {
  %po = add i32 %c, 80
  %oo = add i32 %c, 64
  %pan = call float @cbf(<4 x i32> %cb, i32 %po)
  %off = call float @cbf(<4 x i32> %cb, i32 %oo)
  %a = call float @llvm.fma.f32(float %pan, float %t, float %off)
  %r = call float @llvm.fma.f32(float %sc, float %w, float %a)
  ret float %r
}
declare float @llvm.fabs.f32(float)
