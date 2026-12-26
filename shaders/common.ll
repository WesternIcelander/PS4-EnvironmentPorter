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
; Stereo instancing (STEREO_INSTANCING_ON, the variants the game draws both eyes with): the eye is the instance id's
; low bit; it picks unity_StereoMatrixVP[eye] (UnityStereoGlobals 384, read per vertex as the game's programs do: 16-byte
; elements 24 + 4 eye + column) and goes out as the render target layer (pos1 z). The build makes each program's stereo
; variant by renaming the calls (tools/shaders/build.js).
define internal <4 x float> @worldToClipStereo(<4 x i32> %sg, i32 %iid, <4 x float> %w) alwaysinline {
  %eye = and i32 %iid, 1
  %e4 = shl i32 %eye, 2
  %i0 = add i32 %e4, 24
  %i1 = add i32 %e4, 25
  %i2 = add i32 %e4, 26
  %i3 = add i32 %e4, 27
  %c0 = call <4 x float> @llvm.amdgcn.struct.buffer.load.v4f32(<4 x i32> %sg, i32 %i0, i32 0, i32 0, i32 0)
  %c1 = call <4 x float> @llvm.amdgcn.struct.buffer.load.v4f32(<4 x i32> %sg, i32 %i1, i32 0, i32 0, i32 0)
  %c2 = call <4 x float> @llvm.amdgcn.struct.buffer.load.v4f32(<4 x i32> %sg, i32 %i2, i32 0, i32 0, i32 0)
  %c3 = call <4 x float> @llvm.amdgcn.struct.buffer.load.v4f32(<4 x i32> %sg, i32 %i3, i32 0, i32 0, i32 0)
  %x = extractelement <4 x float> %w, i32 0
  %y = extractelement <4 x float> %w, i32 1
  %z = extractelement <4 x float> %w, i32 2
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
declare <4 x float> @llvm.amdgcn.struct.buffer.load.v4f32(<4 x i32>, i32, i32, i32, i32)
define internal void @exportPosStereo(<4 x float> %c, i32 %iid) alwaysinline {
  %eye = and i32 %iid, 1
  %ef = bitcast i32 %eye to float
  call void @llvm.amdgcn.exp.f32(i32 13, i32 4, float undef, float undef, float %ef, float undef, i1 false, i1 false)
  %x = extractelement <4 x float> %c, i32 0
  %y = extractelement <4 x float> %c, i32 1
  %z = extractelement <4 x float> %c, i32 2
  %w = extractelement <4 x float> %c, i32 3
  call void @llvm.amdgcn.exp.f32(i32 12, i32 15, float %x, float %y, float %z, float %w, i1 true, i1 false)
  ret void
}
; the eye as a float: unity_StereoEyeIndex (UnityPerFrame 0x150, an int) in the mono programs, the instance id's low bit
; in the stereo ones
define internal float @eyeIndex(<4 x i32> %frame, i32 %iid) alwaysinline {
  %e = call float @cbf(<4 x i32> %frame, i32 336)
  %ei = bitcast float %e to i32
  %r = sitofp i32 %ei to float
  ret float %r
}
define internal float @eyeIndexStereo(<4 x i32> %sg, i32 %iid) alwaysinline {
  %eye = and i32 %iid, 1
  %r = uitofp i32 %eye to float
  ret float %r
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
; A texture sample's rgb back to gamma when flag > 0.5 (an sRGB texture, which the game decodes when sampling; flag =
; the converter's <texture>_SRGB float, lib/rules.js Material).
define internal <4 x float> @gammaIf(<4 x float> %s, float %flag) alwaysinline {
  %on = fcmp ogt float %flag, 0.5
  %r0 = extractelement <4 x float> %s, i32 0
  %g0 = extractelement <4 x float> %s, i32 1
  %b0 = extractelement <4 x float> %s, i32 2
  %r1 = call float @toGamma(float %r0)
  %g1 = call float @toGamma(float %g0)
  %b1 = call float @toGamma(float %b0)
  %r = select i1 %on, float %r1, float %r0
  %g = select i1 %on, float %g1, float %g0
  %b = select i1 %on, float %b1, float %b0
  %v0 = insertelement <4 x float> %s, float %r, i32 0
  %v1 = insertelement <4 x float> %v0, float %g, i32 1
  %v2 = insertelement <4 x float> %v1, float %b, i32 2
  ret <4 x float> %v2
}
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
  %s = call float @sdfRaw(<4 x i32> %cb, <8 x i32> %noT, <4 x i32> %noS, float %wx, float %wy, float %wz)
  %bri = call float @cbf(<4 x i32> %cb, i32 104)
  %e = fmul float %s, %bri
  ret float %e
}
; The same before _EmissionBrightness (the ribbons apply it after their masks).
define internal float @sdfRaw(<4 x i32> %cb, <8 x i32> %noT, <4 x i32> %noS, float %wx, float %wy, float %wz) alwaysinline {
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
  ret float %s
}

; SimpleLit's EMISSION_MASK SECONDARY_EMISSION_MASK _MASKBLEND_ADD on an emission value e (Coldplay's ribbons; the SDF
; layout followed by the mask members from offset 208, sdfmask.frag.ll):
;   uv = uv0 * _InputUvMultiplier; m(tex) = tex((uv + 0.05 t * speed) * ST.xy + ST.zw).xy, both masks sRGB
;   r.xy = (e + _EmissionMaskIntensity * m1) * lerp(1, m2, _SecondaryEmissionMaskIntensity) * _EmissionBrightness
define internal <2 x float> @emissionMasks(<4 x i32> %cb, <8 x i32> %m1T, <4 x i32> %m1S, <8 x i32> %m2T, <4 x i32> %m2S, float %u0, float %v0, float %e) alwaysinline {
  %im = call float @cbf(<4 x i32> %cb, i32 264)
  %imv = call float @cbf(<4 x i32> %cb, i32 268)
  %u = fmul float %u0, %im
  %v = fmul float %v0, %imv
  %t = call float @cbf(<4 x i32> %cb, i32 60)
  %t05 = fmul float %t, f(0.05)
  %a = call <2 x float> @maskSample(<4 x i32> %cb, i32 208, i32 240, <8 x i32> %m1T, <4 x i32> %m1S, float %u, float %v, float %t05)
  %b = call <2 x float> @maskSample(<4 x i32> %cb, i32 224, i32 248, <8 x i32> %m2T, <4 x i32> %m2S, float %u, float %v, float %t05)
  %i1 = call float @cbf(<4 x i32> %cb, i32 256)
  %i2 = call float @cbf(<4 x i32> %cb, i32 260)
  %bri = call float @cbf(<4 x i32> %cb, i32 104)
  %x = call float @maskChannel(<2 x float> %a, <2 x float> %b, i32 0, float %e, float %i1, float %i2, float %bri)
  %y = call float @maskChannel(<2 x float> %a, <2 x float> %b, i32 1, float %e, float %i1, float %i2, float %bri)
  %r0 = insertelement <2 x float> undef, float %x, i32 0
  %r = insertelement <2 x float> %r0, float %y, i32 1
  ret <2 x float> %r
}
define internal <2 x float> @maskSample(<4 x i32> %cb, i32 %st, i32 %sp, <8 x i32> %T, <4 x i32> %S, float %u, float %v, float %t05) alwaysinline {
  %sx = call float @cbf(<4 x i32> %cb, i32 %st)
  %st1 = add i32 %st, 4
  %sy = call float @cbf(<4 x i32> %cb, i32 %st1)
  %st2 = add i32 %st, 8
  %ox = call float @cbf(<4 x i32> %cb, i32 %st2)
  %st3 = add i32 %st, 12
  %oy = call float @cbf(<4 x i32> %cb, i32 %st3)
  %px = call float @cbf(<4 x i32> %cb, i32 %sp)
  %sp1 = add i32 %sp, 4
  %py = call float @cbf(<4 x i32> %cb, i32 %sp1)
  %uu = call float @llvm.fma.f32(float %px, float %t05, float %u)
  %vv = call float @llvm.fma.f32(float %py, float %t05, float %v)
  %mu = call float @llvm.fma.f32(float %uu, float %sx, float %ox)
  %mv = call float @llvm.fma.f32(float %vv, float %sy, float %oy)
  %s = call <4 x float> @sample2d(<8 x i32> %T, <4 x i32> %S, float %mu, float %mv)
  %s0 = extractelement <4 x float> %s, i32 0
  %s1 = extractelement <4 x float> %s, i32 1
  %g0 = call float @toGamma(float %s0)
  %g1 = call float @toGamma(float %s1)
  %r0 = insertelement <2 x float> undef, float %g0, i32 0
  %r = insertelement <2 x float> %r0, float %g1, i32 1
  ret <2 x float> %r
}
define internal float @maskChannel(<2 x float> %a, <2 x float> %b, i32 %c, float %e, float %i1, float %i2, float %bri) alwaysinline {
  %ac = extractelement <2 x float> %a, i32 %c
  %bc = extractelement <2 x float> %b, i32 %c
  %p = call float @llvm.fma.f32(float %i1, float %ac, float %e)
  %one = fsub float 1.0, %i2
  %q = call float @llvm.fma.f32(float %bc, float %i2, float %one)
  %pq = fmul float %p, %q
  %r = fmul float %pq, %bri
  ret float %r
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

; Beat Saber's bloom fog (PC 1.47.0 SimpleLit and CustomParticles with ENABLE_BLOOM_FOG, which the game sets; the PS4's
; own shaders have the same variants). The fog amount at a world position:
;   d2 = |world - _WorldSpaceCameraPos|^2 (UnityPerCamera at 0x40)
;   inv = 1 / (1 + max(max(d2 - _FogStartOffset, 0) * (1 - s * _EmissionFogSuppression) * _FogScale - _CustomFogOffset, 0) * _CustomFogAttenuation)
;   h = saturate((y * _FogHeightScale + _FogHeightOffset - (fog start + fog height)) / fog height); t = 1 - h^2 (3 - 2h) * inv
; s: the variant's emission alpha times _EmissionTexColor.a (0 where it has none). Members at fog: _FogStartOffset,
; _FogScale, _EmissionFogSuppression, _CustomFogAttenuation, _CustomFogOffset; at hf: _FogHeightScale, _FogHeightOffset,
; _CustomFogHeightFogStartY, _CustomFogHeightFogHeight (the last two and the attenuation and offset are globals).
; cam: UnityPerCamera (_WorldSpaceCameraPos at 64); @fogAmountStereo: UnityStereoGlobals (unity_StereoWorldSpaceCameraPos[0]
; at 1024, as the game's stereo programs read it).
define internal float @fogAmount(<4 x i32> %cb, <4 x i32> %cam, i32 %fog, i32 %hf, float %s, float %wx, float %wy, float %wz) alwaysinline {
  %r = call float @fogAmountAt(<4 x i32> %cb, <4 x i32> %cam, i32 64, i32 %fog, i32 %hf, float %s, float %wx, float %wy, float %wz)
  ret float %r
}
define internal float @fogAmountStereo(<4 x i32> %cb, <4 x i32> %sg, i32 %fog, i32 %hf, float %s, float %wx, float %wy, float %wz) alwaysinline {
  %r = call float @fogAmountAt(<4 x i32> %cb, <4 x i32> %sg, i32 1024, i32 %fog, i32 %hf, float %s, float %wx, float %wy, float %wz)
  ret float %r
}
define internal float @fogAmountAt(<4 x i32> %cb, <4 x i32> %cam, i32 %co, i32 %fog, i32 %hf, float %s, float %wx, float %wy, float %wz) alwaysinline {
  %co1 = add i32 %co, 4
  %co2 = add i32 %co, 8
  %cx = call float @cbf(<4 x i32> %cam, i32 %co)
  %cy = call float @cbf(<4 x i32> %cam, i32 %co1)
  %cz = call float @cbf(<4 x i32> %cam, i32 %co2)
  %dx = fsub float %wx, %cx
  %dy = fsub float %wy, %cy
  %dz = fsub float %wz, %cz
  %dx2 = fmul float %dx, %dx
  %dxy = call float @llvm.fma.f32(float %dy, float %dy, float %dx2)
  %d2 = call float @llvm.fma.f32(float %dz, float %dz, float %dxy)
  %fso = call float @cbf(<4 x i32> %cb, i32 %fog)
  %o1 = add i32 %fog, 4
  %fsc = call float @cbf(<4 x i32> %cb, i32 %o1)
  %o2 = add i32 %fog, 8
  %efs = call float @cbf(<4 x i32> %cb, i32 %o2)
  %o3 = add i32 %fog, 12
  %att = call float @cbf(<4 x i32> %cb, i32 %o3)
  %o4 = add i32 %fog, 16
  %off = call float @cbf(<4 x i32> %cb, i32 %o4)
  %se = fmul float %s, %efs
  %sup = fsub float 1.0, %se
  %k = fmul float %sup, %fsc
  %d0 = fsub float %d2, %fso
  %d1 = call float @llvm.maxnum.f32(float %d0, float 0.0)
  %x0 = fmul float %d1, %k
  %x1 = fsub float %x0, %off
  %x = call float @llvm.maxnum.f32(float %x1, float 0.0)
  %den = call float @llvm.fma.f32(float %x, float %att, float 1.0)
  %inv = fdiv float 1.0, %den
  %hs = call float @cbf(<4 x i32> %cb, i32 %hf)
  %h1 = add i32 %hf, 4
  %ho = call float @cbf(<4 x i32> %cb, i32 %h1)
  %h2 = add i32 %hf, 8
  %st = call float @cbf(<4 x i32> %cb, i32 %h2)
  %h3 = add i32 %hf, 12
  %ht = call float @cbf(<4 x i32> %cb, i32 %h3)
  %y0 = call float @llvm.fma.f32(float %wy, float %hs, float %ho)
  %sh = fadd float %st, %ht
  %y1 = fsub float %y0, %sh
  %y2 = fdiv float %y1, %ht
  %h = call float @saturate(float %y2)
  %hh = fmul float %h, %h
  %h3m = call float @llvm.fma.f32(float %h, float -2.0, float 3.0)
  %hv = fmul float %hh, %h3m
  %t = call float @llvm.fma.f32(float %hv, float %inv, float 0.0)
  %r = fsub float 1.0, %t
  ret float %r
}
; c lerped to (_BloomPrePassTexture(screen).rgb, 0) by t; screen = (fu, fv) / fw from the vertex program's fog param.
; The texture holds linear colours (the game renders in linear space): back to gamma, as on PC.
define internal <4 x float> @bloomFog(<4 x float> %c, float %t, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw) alwaysinline {
  %u = fdiv float %fu, %fw
  %v = fdiv float %fv, %fw
  %f = call <4 x float> @sample2d(<8 x i32> %bT, <4 x i32> %bS, float %u, float %v)
  %f0 = call <4 x float> @gammaIf(<4 x float> %f, float 1.0)
  %f1 = insertelement <4 x float> %f0, float 0.0, i32 3
  %d = fsub <4 x float> %f1, %c
  %ts = insertelement <4 x float> undef, float %t, i32 0
  %tv = shufflevector <4 x float> %ts, <4 x float> undef, <4 x i32> zeroinitializer
  %r = call <4 x float> @llvm.fma.v4f32(<4 x float> %tv, <4 x float> %d, <4 x float> %c)
  ret <4 x float> %r
}
; The fog param of the SimpleLit vertex programs, as PC's and the game's (the caller exports it):
;   ((clip.x * 0.5 + (eye * 2 - 1) * _StereoCameraEyeOffset * clip.w) * ratio.x + 0.5 clip.w,
;    clip.y * 0.5 * _ProjectionParams.x * ratio.y + 0.5 clip.w, 0, clip.w), ratio = _CustomFogTextureToScreenRatio.
; The bloom pre-pass is rendered from between the eyes; eo shifts it per eye (eye: @eyeIndex). _ProjectionParams is at 80
; in UnityPerCamera, at 64 in the stereo programs' UnityPerCamera (which has no _WorldSpaceCameraPos): @fogParamStereo.
define internal <4 x float> @fogParam(<4 x float> %clip, <4 x i32> %cam, float %rx, float %ry, float %eye, float %eo) alwaysinline {
  %r = call <4 x float> @fogParamAt(<4 x float> %clip, <4 x i32> %cam, i32 80, float %rx, float %ry, float %eye, float %eo)
  ret <4 x float> %r
}
define internal <4 x float> @fogParamStereo(<4 x float> %clip, <4 x i32> %cam, float %rx, float %ry, float %eye, float %eo) alwaysinline {
  %r = call <4 x float> @fogParamAt(<4 x float> %clip, <4 x i32> %cam, i32 64, float %rx, float %ry, float %eye, float %eo)
  ret <4 x float> %r
}
define internal <4 x float> @fogParamAt(<4 x float> %clip, <4 x i32> %cam, i32 %ppo, float %rx, float %ry, float %eye, float %eo) alwaysinline {
  %x = extractelement <4 x float> %clip, i32 0
  %y = extractelement <4 x float> %clip, i32 1
  %w = extractelement <4 x float> %clip, i32 3
  %pp = call float @cbf(<4 x i32> %cam, i32 %ppo)
  %hw = fmul float %w, 0.5
  %es = call float @llvm.fma.f32(float %eye, float 2.0, float -1.0)
  %ew = fmul float %es, %eo
  %x0 = fmul float %x, 0.5
  %x1 = call float @llvm.fma.f32(float %ew, float %w, float %x0)
  %x2 = fmul float %x1, %rx
  %fx = fadd float %x2, %hw
  %y1 = fmul float %y, 0.5
  %y2 = fmul float %y1, %pp
  %y3 = fmul float %y2, %ry
  %fy = fadd float %y3, %hw
  %r0 = insertelement <4 x float> undef, float %fx, i32 0
  %r1 = insertelement <4 x float> %r0, float %fy, i32 1
  %r2 = insertelement <4 x float> %r1, float 0.0, i32 2
  %r3 = insertelement <4 x float> %r2, float %w, i32 3
  ret <4 x float> %r3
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
