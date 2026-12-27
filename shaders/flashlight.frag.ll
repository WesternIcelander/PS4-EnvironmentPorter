; SimpleLit stand-in for Rock Mixtape 2's crowd flashlights (PC 1.47.0 Custom/SimpleLit with REFLECTION_PROBE
; REFLECTION_PROBE_BOX_PROJECTION MULTIPLY_REFLECTIONS LIGHT_FALLOFF _EMISSIONTEXTURE_SIMPLE FOG HEIGHT_FOG, ENABLE_BLOOM_FOG).
; The PS4's nearest variant has no emission texture, so the lights the crowd holds up drew black. Written from that
; variant's compiled code:
;   r = reflect(normalize(world - camera), normal); box projection: t = min over axes of ((r > 0 ? BoundsMax : BoundsMin) - world) / r,
;   dir = r t + world - _ReflectionProbePosition; lod = 6 (1 - _Smoothness) (1.7 - 0.7 (1 - _Smoothness))
;   probe = saturate(2 * sum of @probeChannel over _ReflectionProbeTexture1.rgb (ids A-C) and 2.rgb (D-F)) * _ReflectionProbeIntensity
;   probe *= (1 + _Metallic (_Color.rgb - 1)) * 2 (0.8 _Metallic + 0.2) * _Smoothness
;   rgb = probe + _Color.rgb * max(_AmbientMultiplier * _NominalDiffuseLevel, _AmbientMinimalValue)
;   e = _EmissionTex(uv).rg * _EmissionBrightness; rgb += e.r * _EmissionTexColor.rgb * _EmissionTexColor.a
;   alpha = e.g^2 * _EmissionTexColor.a * 3.5 * _EmissionTexBloomIntensity
;   then the bloom fog with suppression e.r * _EmissionTexColor.a (@probeFog, not softened).
; Same constant buffer as probelit*.frag.ll (fog soften dropped) plus the box. Vertex program: probelit.vert.ll.
; ps4: {"stage":"pixel","textures":["_EmissionTex",{"name":"_ReflectionProbeTexture1","dim":4},{"name":"_ReflectionProbeTexture2","dim":4},"_BloomPrePassTexture"],"inputs":4,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":304,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_NominalDiffuseLevel","cols":3,"offset":32},{"name":"_Smoothness","cols":1,"offset":44},{"name":"_Metallic","cols":1,"offset":48},{"name":"_AmbientMultiplier","cols":1,"offset":52},{"name":"_AmbientMinimalValue","cols":1,"offset":56},{"name":"_EmissionBrightness","cols":1,"offset":60},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":64},{"name":"_EmissionTexWhiteboostMultiplier","cols":1,"offset":68},{"name":"_EmissionMaskIntensity","cols":1,"offset":72},{"name":"_ReflectionProbeIntensity","cols":1,"offset":76},{"name":"_ReflectionProbeGrayscale","cols":1,"offset":80},{"name":"_ColoredMetalMultiplier","cols":1,"offset":84},{"name":"_WhiteOffset","cols":1,"offset":88},{"name":"_BaseColorBoost","cols":1,"offset":92},{"name":"_BaseColorBoostThreshold","cols":1,"offset":96},{"name":"_LightProbeLightBakeIdA","cols":4,"offset":112},{"name":"_LightProbeLightBakeIdB","cols":4,"offset":128},{"name":"_LightProbeLightBakeIdC","cols":4,"offset":144},{"name":"_LightProbeLightBakeIdD","cols":4,"offset":160},{"name":"_LightProbeLightBakeIdE","cols":4,"offset":176},{"name":"_LightProbeLightBakeIdF","cols":4,"offset":192},{"name":"_FogStartOffset","cols":1,"offset":208},{"name":"_FogScale","cols":1,"offset":212},{"name":"_EmissionFogSuppression","cols":1,"offset":216},{"name":"_CustomFogAttenuation","cols":1,"offset":220},{"name":"_CustomFogOffset","cols":1,"offset":224},{"name":"_FogHeightScale","cols":1,"offset":228},{"name":"_FogHeightOffset","cols":1,"offset":232},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":236},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":240},{"name":"_ReflectionProbePosition","cols":3,"offset":256},{"name":"_ReflectionProbeBoundsMin","cols":3,"offset":272},{"name":"_ReflectionProbeBoundsMax","cols":3,"offset":288}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %emT, <4 x i32> inreg %emS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %p1T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %p2T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 64)
  %p1S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 96)
  %p2S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 112)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 128)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 144)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 160)
  %eu = interp %ij, %prim, 0, 0
  %ev = interp %ij, %prim, 0, 1
  %wx = interp %ij, %prim, 1, 0
  %wy = interp %ij, %prim, 1, 1
  %wz = interp %ij, %prim, 1, 2
  %nx = interp %ij, %prim, 3, 0
  %ny = interp %ij, %prim, 3, 1
  %nz = interp %ij, %prim, 3, 2
  %fu = interp %ij, %prim, 2, 0
  %fv = interp %ij, %prim, 2, 1
  %fw = interp %ij, %prim, 2, 3
  %cp = call <4 x float> @camPos(<4 x i32> %cam)
  %cx = extractelement <4 x float> %cp, i32 0
  %cy = extractelement <4 x float> %cp, i32 1
  %cz = extractelement <4 x float> %cp, i32 2
  %dx = fsub float %wx, %cx
  %dy = fsub float %wy, %cy
  %dz = fsub float %wz, %cz
  %dd0 = fmul float %dx, %dx
  %dd1 = call float @llvm.fma.f32(float %dy, float %dy, float %dd0)
  %dd = call float @llvm.fma.f32(float %dz, float %dz, float %dd1)
  %len = call float @llvm.sqrt.f32(float %dd)
  %vx = fdiv float %dx, %len
  %vy = fdiv float %dy, %len
  %vz = fdiv float %dz, %len
  %dn0 = fmul float %vx, %nx
  %dn1 = call float @llvm.fma.f32(float %vy, float %ny, float %dn0)
  %dn2 = call float @llvm.fma.f32(float %vz, float %nz, float %dn1)
  %dn = fadd float %dn2, %dn2
  %ndn = fneg float %dn
  %rx = call float @llvm.fma.f32(float %nx, float %ndn, float %vx)
  %ry = call float @llvm.fma.f32(float %ny, float %ndn, float %vy)
  %rz = call float @llvm.fma.f32(float %nz, float %ndn, float %vz)
  %tx = call float @flBox(<4 x i32> %cb, i32 0, float %rx, float %wx)
  %ty = call float @flBox(<4 x i32> %cb, i32 4, float %ry, float %wy)
  %tz = call float @flBox(<4 x i32> %cb, i32 8, float %rz, float %wz)
  %t0 = call float @llvm.minnum.f32(float %ty, float %tx)
  %t = call float @llvm.minnum.f32(float %tz, float %t0)
  %ppx = call float @cbf(<4 x i32> %cb, i32 256)
  %ppy = call float @cbf(<4 x i32> %cb, i32 260)
  %ppz = call float @cbf(<4 x i32> %cb, i32 264)
  %ox = fsub float %wx, %ppx
  %oy = fsub float %wy, %ppy
  %oz = fsub float %wz, %ppz
  %bx = call float @llvm.fma.f32(float %rx, float %t, float %ox)
  %by = call float @llvm.fma.f32(float %ry, float %t, float %oy)
  %bz = call float @llvm.fma.f32(float %rz, float %t, float %oz)
  %sm = call float @cbf(<4 x i32> %cb, i32 44)
  %ro = fsub float 1.0, %sm
  %k7 = call float @llvm.fma.f32(float %ro, float f(-0.7), float f(1.7))
  %l0 = fmul float %ro, %k7
  %lod = fmul float %l0, 6.0
  %p1 = call <4 x float> @sampleCubeL(<8 x i32> %p1T, <4 x i32> %p1S, float %bx, float %by, float %bz, float %lod)
  %p2 = call <4 x float> @sampleCubeL(<8 x i32> %p2T, <4 x i32> %p2S, float %bx, float %by, float %bz, float %lod)
  %p1r = extractelement <4 x float> %p1, i32 0
  %p1g = extractelement <4 x float> %p1, i32 1
  %p1b = extractelement <4 x float> %p1, i32 2
  %p2r = extractelement <4 x float> %p2, i32 0
  %p2g = extractelement <4 x float> %p2, i32 1
  %p2b = extractelement <4 x float> %p2, i32 2
  %a1 = call <4 x float> @probeChannel(<4 x i32> %cb, i32 112, float %p1r, <4 x float> zeroinitializer)
  %a2 = call <4 x float> @probeChannel(<4 x i32> %cb, i32 128, float %p1g, <4 x float> %a1)
  %a3 = call <4 x float> @probeChannel(<4 x i32> %cb, i32 144, float %p1b, <4 x float> %a2)
  %a4 = call <4 x float> @probeChannel(<4 x i32> %cb, i32 160, float %p2r, <4 x float> %a3)
  %a5 = call <4 x float> @probeChannel(<4 x i32> %cb, i32 176, float %p2g, <4 x float> %a4)
  %a6 = call <4 x float> @probeChannel(<4 x i32> %cb, i32 192, float %p2b, <4 x float> %a5)
  %pi = call float @cbf(<4 x i32> %cb, i32 76)
  %met = call float @cbf(<4 x i32> %cb, i32 48)
  %mk0 = call float @llvm.fma.f32(float %met, float f(0.8), float f(0.2))
  %mk1 = fadd float %mk0, %mk0
  %mk = fmul float %mk1, %sm
  %ea = call <4 x float> @sample2d(<8 x i32> %emT, <4 x i32> %emS, float %eu, float %ev)
  %eb = call float @cbf(<4 x i32> %cb, i32 60)
  %er0 = extractelement <4 x float> %ea, i32 0
  %eg0 = extractelement <4 x float> %ea, i32 1
  %er = fmul float %er0, %eb
  %eg = fmul float %eg0, %eb
  %eca = call float @cbf(<4 x i32> %cb, i32 28)
  %ere = fmul float %er, %eca
  %r = call float @flChannel(<4 x i32> %cb, <4 x float> %a6, i32 0, float %pi, float %met, float %mk, float %ere)
  %g = call float @flChannel(<4 x i32> %cb, <4 x float> %a6, i32 1, float %pi, float %met, float %mk, float %ere)
  %b = call float @flChannel(<4 x i32> %cb, <4 x float> %a6, i32 2, float %pi, float %met, float %mk, float %ere)
  %eg2 = fmul float %eg, %eg
  %al0 = fmul float %eg2, %eca
  %al1 = fmul float %al0, f(3.5)
  %ebi = call float @cbf(<4 x i32> %cb, i32 64)
  %al = fmul float %al1, %ebi
  %c0 = insertelement <4 x float> undef, float %r, i32 0
  %c1 = insertelement <4 x float> %c0, float %g, i32 1
  %c2 = insertelement <4 x float> %c1, float %b, i32 2
  %c = insertelement <4 x float> %c2, float %al, i32 3
  %ft = call float @probeFog(i32 0, <4 x i32> %cb, <4 x float> %cp, float %ere, float %wx, float %wy, float %wz)
  %fogged = call <4 x float> @bloomFog(<4 x float> %c, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)
  call void @export(<4 x float> %fogged)
  ret void
}
; The box-projection distance along one axis (c at 0, 4, 8): ((r > 0 ? BoundsMax : BoundsMin) - world) / r
define internal float @flBox(<4 x i32> %cb, i32 %c, float %r, float %w) alwaysinline {
  %omax = add i32 %c, 288
  %omin = add i32 %c, 272
  %bmax = call float @cbf(<4 x i32> %cb, i32 %omax)
  %bmin = call float @cbf(<4 x i32> %cb, i32 %omin)
  %pos = fcmp ogt float %r, 0.0
  %bd = select i1 %pos, float %bmax, float %bmin
  %d = fsub float %bd, %w
  %t = fdiv float %d, %r
  ret float %t
}
; One colour channel: probe tinted by metal, plus ambient, plus emission (_Color at c * 4, _NominalDiffuseLevel at 32 + c * 4,
; _EmissionTexColor at 16 + c * 4).
define internal float @flChannel(<4 x i32> %cb, <4 x float> %a, i32 %c, float %pi, float %met, float %mk, float %ere) alwaysinline {
  %q = call float @probeSat(<4 x float> %a, i32 %c, float %pi)
  %o = mul i32 %c, 4
  %col = call float @cbf(<4 x i32> %cb, i32 %o)
  %cm1 = fsub float %col, 1.0
  %tint = call float @llvm.fma.f32(float %met, float %cm1, float 1.0)
  %q1 = fmul float %q, %tint
  %q2 = fmul float %q1, %mk
  %on = add i32 %o, 32
  %ndl = call float @cbf(<4 x i32> %cb, i32 %on)
  %am = call float @cbf(<4 x i32> %cb, i32 52)
  %amin = call float @cbf(<4 x i32> %cb, i32 56)
  %amb0 = fmul float %am, %ndl
  %amb = call float @llvm.maxnum.f32(float %amb0, float %amin)
  %l = call float @llvm.fma.f32(float %col, float %amb, float %q2)
  %oe = add i32 %o, 16
  %etc = call float @cbf(<4 x i32> %cb, i32 %oe)
  %r = call float @llvm.fma.f32(float %ere, float %etc, float %l)
  ret float %r
}
