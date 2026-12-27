; SimpleLit stand-in for Hip Hop Mixtape 2's floating dice (PC 1.47.0 Custom/SimpleLit with DIFFUSE DIFFUSE_TEXTURE BOTH_SIDES_DIFFUSE
; _EMISSIONTEXTURE_SIMPLE _EMISSIONCOLORTYPE_WHITEBOOST REFLECTION_PROBE MULTIPLY_REFLECTIONS DIRECTIONAL_RIM ENABLE_RIM_DIM MESH_PACKING
; FOG HEIGHT_FOG, ENABLE_BLOOM_FOG). The PS4's nearest variant has no MESH_PACKING (every packed part drawn with this material)
; and reads occlusion from a texture the material doesn't have: white dice. Written from that variant's compiled code: as
; fence.frag.ll without occlusion (_OCCLUSION_SOURCE_MPM_B samples nothing in it) or distance darkening, with
;   diffuse = sum over the 5 directional lights of d colour, d = dot(n, dir), times -_BothSidesDiffuseMultiplier where d < 0
;   e = _EmissionTex(uv0 ST + t _EmissionTexSpeed ST.xy).xy _EmissionBrightness, t = _Time.x + _TimeHelperOffset.x + 0.05 _TimeOffset
;   rgb = lit + saturate(e.x _EmissionTexColor.rgb _EmissionTexColor.a + (e.y^2 _EmissionTexColor.a _EmissionTexWhiteboostMultiplier)^2
;         _BaseColorBoost - _BaseColorBoostThreshold); alpha = e.y^2 _EmissionTexColor.a 3.5 _EmissionTexBloomIntensity
;   fog suppression e.x _EmissionTexColor.a
; NOISE_DITHERING's +-0.5/255 blue noise is left out.
; User data: _DiffuseTexture s[0:7], its sampler s[8:11], table s[12:13]: _EmissionTex 0, the probe cubes 32, 64, _BloomPrePassTexture 96,
; their samplers 128-176, UnityPerCamera 192, __GLOBAL_CB__ 208. Inputs: param0 uv, param1 world, param2 fog screen position,
; param3 normal. Vertex program: fence.vert.ll.
; ps4: {"stage":"pixel","textures":["_DiffuseTexture","_EmissionTex",{"name":"_ReflectionProbeTexture1","dim":4},{"name":"_ReflectionProbeTexture2","dim":4},"_BloomPrePassTexture"],"inputs":4,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":480,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_NominalDiffuseLevel","cols":3,"offset":32},{"name":"_Smoothness","cols":1,"offset":44},{"name":"_Metallic","cols":1,"offset":48},{"name":"_AmbientMultiplier","cols":1,"offset":52},{"name":"_AmbientMinimalValue","cols":1,"offset":56},{"name":"_EmissionBrightness","cols":1,"offset":60},{"name":"_RimScale","cols":1,"offset":64},{"name":"_RimOffset","cols":1,"offset":68},{"name":"_RimCameraDistanceOffset","cols":1,"offset":72},{"name":"_ReflectionProbeIntensity","cols":1,"offset":76},{"name":"_RimCameraDistanceScale","cols":1,"offset":80},{"name":"_RimSmoothness","cols":1,"offset":84},{"name":"_RimDarkening","cols":1,"offset":88},{"name":"_BothSidesDiffuseMultiplier","cols":1,"offset":92},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":96},{"name":"_EmissionTexWhiteboostMultiplier","cols":1,"offset":100},{"name":"_InputUvMultiplier","cols":2,"offset":104},{"name":"_LightProbeLightBakeIdA","cols":4,"offset":112},{"name":"_LightProbeLightBakeIdB","cols":4,"offset":128},{"name":"_LightProbeLightBakeIdC","cols":4,"offset":144},{"name":"_LightProbeLightBakeIdD","cols":4,"offset":160},{"name":"_LightProbeLightBakeIdE","cols":4,"offset":176},{"name":"_LightProbeLightBakeIdF","cols":4,"offset":192},{"name":"_FogStartOffset","cols":1,"offset":208},{"name":"_FogScale","cols":1,"offset":212},{"name":"_EmissionFogSuppression","cols":1,"offset":216},{"name":"_CustomFogAttenuation","cols":1,"offset":220},{"name":"_CustomFogOffset","cols":1,"offset":224},{"name":"_FogHeightScale","cols":1,"offset":228},{"name":"_FogHeightOffset","cols":1,"offset":232},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":236},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":240},{"name":"_BaseColorBoost","cols":1,"offset":244},{"name":"_BaseColorBoostThreshold","cols":1,"offset":248},{"name":"_EmissionTexSpeed","cols":2,"offset":256},{"name":"_TimeOffset","cols":1,"offset":264},{"name":"_TimeHelperOffset","cols":4,"offset":272},{"name":"_DiffuseTexture_ST","cols":4,"offset":288},{"name":"_EmissionTex_ST","cols":4,"offset":304},{"name":"_DirectionalLightDirections","cols":4,"array":5,"offset":320},{"name":"_DirectionalLightColors","cols":4,"array":5,"offset":400}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %diT, <4 x i32> inreg %diS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %t0T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %p1T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %p2T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 64)
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 96)
  %t0S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 128)
  %p1S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 144)
  %p2S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 160)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 176)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 192)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 208)
  %u = interp %ij, %prim, 0, 0
  %v = interp %ij, %prim, 0, 1
  %wx = interp %ij, %prim, 1, 0
  %wy = interp %ij, %prim, 1, 1
  %wz = interp %ij, %prim, 1, 2
  %fu = interp %ij, %prim, 2, 0
  %fv = interp %ij, %prim, 2, 1
  %fw = interp %ij, %prim, 2, 3
  %nx = interp %ij, %prim, 3, 0
  %ny = interp %ij, %prim, 3, 1
  %nz = interp %ij, %prim, 3, 2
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
  %vx = fdiv afn float %dx, %len
  %vy = fdiv afn float %dy, %len
  %vz = fdiv afn float %dz, %len
  %dn0 = fmul float %vx, %nx
  %dn1 = call float @llvm.fma.f32(float %vy, float %ny, float %dn0)
  %dn2 = call float @llvm.fma.f32(float %vz, float %nz, float %dn1)
  ; rim = saturate(1 + _RimOffset + dot(view, n)) (view from the camera), scaled by distance
  %ro = call float @cbf(<4 x i32> %cb, i32 68)
  %rim0 = fadd float %ro, 1.0
  %rim1 = fadd float %rim0, %dn2
  %rim = call float @saturate(float %rim1)
  %rco = call float @cbf(<4 x i32> %cb, i32 72)
  %rcs = call float @cbf(<4 x i32> %cb, i32 80)
  %rsc = call float @cbf(<4 x i32> %cb, i32 64)
  %rd0 = fsub float %len, %rco
  %rd1 = call float @llvm.maxnum.f32(float %rd0, float 0.0)
  %rd = call float @llvm.fma.f32(float %rd1, float %rcs, float %rsc)
  %rk = fmul float %rd, %rim
  %dn = fadd float %dn2, %dn2
  %ndn = fneg float %dn
  %rx = call float @llvm.fma.f32(float %nx, float %ndn, float %vx)
  %ry = call float @llvm.fma.f32(float %ny, float %ndn, float %vy)
  %rz = call float @llvm.fma.f32(float %nz, float %ndn, float %vz)
  %sm = call float @cbf(<4 x i32> %cb, i32 44)
  %rsm = call float @cbf(<4 x i32> %cb, i32 84)
  %nrk = fneg float %rk
  %sm1 = call float @llvm.fma.f32(float %nrk, float %rsm, float %sm)
  %smr = call float @saturate(float %sm1)
  %rdk = call float @cbf(<4 x i32> %cb, i32 88)
  %dark = call float @llvm.fma.f32(float %nrk, float %rdk, float 1.0)
  %ro1 = fsub float 1.0, %smr
  %k7 = call float @llvm.fma.f32(float %ro1, float f(-0.7), float f(1.7))
  %l0 = fmul float %ro1, %k7
  %lod = fmul float %l0, 6.0
  %p1 = call <4 x float> @sampleCubeL(<8 x i32> %p1T, <4 x i32> %p1S, float %rx, float %ry, float %rz, float %lod)
  %p2 = call <4 x float> @sampleCubeL(<8 x i32> %p2T, <4 x i32> %p2S, float %rx, float %ry, float %rz, float %lod)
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
  ; textures
  %imu = call float @cbf(<4 x i32> %cb, i32 104)
  %imv = call float @cbf(<4 x i32> %cb, i32 108)
  %u0 = fmul float %u, %imu
  %v0 = fmul float %v, %imv
  %duv = call <2 x float> @fenST(<4 x i32> %cb, i32 288, float %u0, float %v0)
  %du = extractelement <2 x float> %duv, i32 0
  %dv = extractelement <2 x float> %duv, i32 1
  %dif = call <4 x float> @sample2d(<8 x i32> %diT, <4 x i32> %diS, float %du, float %dv)
  ; emission: _EmissionTex(uv0 ST + t _EmissionTexSpeed ST.xy).xy _EmissionBrightness, t = _Time.x + _TimeHelperOffset.x + 0.05 _TimeOffset
  %tmx = call float @cbf(<4 x i32> %cam, i32 0)
  %thx = call float @cbf(<4 x i32> %cb, i32 272)
  %to = call float @cbf(<4 x i32> %cb, i32 264)
  %tx0 = fadd float %tmx, %thx
  %tt = call float @llvm.fma.f32(float %to, float f(0.05), float %tx0)
  %esu = call float @cbf(<4 x i32> %cb, i32 256)
  %esv = call float @cbf(<4 x i32> %cb, i32 260)
  %eu1 = call float @llvm.fma.f32(float %tt, float %esu, float %u0)
  %ev1 = call float @llvm.fma.f32(float %tt, float %esv, float %v0)
  %euv = call <2 x float> @fenST(<4 x i32> %cb, i32 304, float %eu1, float %ev1)
  %eu = extractelement <2 x float> %euv, i32 0
  %ev = extractelement <2 x float> %euv, i32 1
  %es = call <4 x float> @sample2d(<8 x i32> %t0T, <4 x i32> %t0S, float %eu, float %ev)
  %eb = call float @cbf(<4 x i32> %cb, i32 60)
  %esx = extractelement <4 x float> %es, i32 0
  %esy = extractelement <4 x float> %es, i32 1
  %ex = fmul float %esx, %eb
  %ey = fmul float %esy, %eb
  %eca = call float @cbf(<4 x i32> %cb, i32 28)
  %exa = fmul float %ex, %eca
  %ey2 = fmul float %ey, %ey
  %ey2a = fmul float %ey2, %eca
  %wbm = call float @cbf(<4 x i32> %cb, i32 100)
  %wb0 = fmul float %ey2a, %wbm
  %wb1 = fmul float %wb0, %wb0
  %bcb = call float @cbf(<4 x i32> %cb, i32 244)
  %bct = call float @cbf(<4 x i32> %cb, i32 248)
  %nbct = fneg float %bct
  %boost = call float @llvm.fma.f32(float %wb1, float %bcb, float %nbct)
  %al0 = fmul float %ey2a, f(3.5)
  %ebi = call float @cbf(<4 x i32> %cb, i32 96)
  %al = fmul float %al0, %ebi
  ; diffuse from the directional lights
  %l1 = call <4 x float> @fenLight(i32 1, <4 x i32> %cb, i32 0, float %nx, float %ny, float %nz, <4 x float> zeroinitializer)
  %l2 = call <4 x float> @fenLight(i32 1, <4 x i32> %cb, i32 16, float %nx, float %ny, float %nz, <4 x float> %l1)
  %l3 = call <4 x float> @fenLight(i32 1, <4 x i32> %cb, i32 32, float %nx, float %ny, float %nz, <4 x float> %l2)
  %l4 = call <4 x float> @fenLight(i32 1, <4 x i32> %cb, i32 48, float %nx, float %ny, float %nz, <4 x float> %l3)
  %l5 = call <4 x float> @fenLight(i32 1, <4 x i32> %cb, i32 64, float %nx, float %ny, float %nz, <4 x float> %l4)
  %ft = call float @probeFog(i32 0, <4 x i32> %cb, <4 x float> %cp, float %exa, float %wx, float %wy, float %wz)
  %pi = call float @cbf(<4 x i32> %cb, i32 76)
  %met = call float @cbf(<4 x i32> %cb, i32 48)
  %mk0 = call float @llvm.fma.f32(float %met, float f(0.8), float f(0.2))
  %mk1 = fadd float %mk0, %mk0
  %mk = fmul float %mk1, %dark
  %r = call float @fenChan(<4 x i32> %cb, i32 0, <4 x float> %dif, <4 x float> %l5, <4 x float> %a6, float %pi, float %met, float %mk, float %smr, float 1.0, float 1.0, float %exa, float %boost)
  %g = call float @fenChan(<4 x i32> %cb, i32 1, <4 x float> %dif, <4 x float> %l5, <4 x float> %a6, float %pi, float %met, float %mk, float %smr, float 1.0, float 1.0, float %exa, float %boost)
  %b = call float @fenChan(<4 x i32> %cb, i32 2, <4 x float> %dif, <4 x float> %l5, <4 x float> %a6, float %pi, float %met, float %mk, float %smr, float 1.0, float 1.0, float %exa, float %boost)
  %c0 = insertelement <4 x float> undef, float %r, i32 0
  %c1 = insertelement <4 x float> %c0, float %g, i32 1
  %c2 = insertelement <4 x float> %c1, float %b, i32 2
  %c = insertelement <4 x float> %c2, float %al, i32 3
  %fogged = call <4 x float> @bloomFog(<4 x float> %c, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)
  call void @export(<4 x float> %fogged)
  ret void
}
define internal <2 x float> @fenST(<4 x i32> %cb, i32 %off, float %u, float %v) alwaysinline {
  %o1 = add i32 %off, 4
  %o2 = add i32 %off, 8
  %o3 = add i32 %off, 12
  %sx = call float @cbf(<4 x i32> %cb, i32 %off)
  %sy = call float @cbf(<4 x i32> %cb, i32 %o1)
  %sz = call float @cbf(<4 x i32> %cb, i32 %o2)
  %sw = call float @cbf(<4 x i32> %cb, i32 %o3)
  %a = call float @llvm.fma.f32(float %u, float %sx, float %sz)
  %b = call float @llvm.fma.f32(float %v, float %sy, float %sw)
  %r0 = insertelement <2 x float> undef, float %a, i32 0
  %r = insertelement <2 x float> %r0, float %b, i32 1
  ret <2 x float> %r
}
; max(dot(n, direction), 0) * colour, added to acc (entry i = 16 * index)
define internal <4 x float> @fenLight(i32 %both, <4 x i32> %cb, i32 %i, float %nx, float %ny, float %nz, <4 x float> %acc) alwaysinline {
  %od = add i32 %i, 320
  %oc = add i32 %i, 400
  %dir = call <4 x float> @col(<4 x i32> %cb, i32 %od)
  %colr = call <4 x float> @col(<4 x i32> %cb, i32 %oc)
  %d = call float @dot3(<4 x float> %dir, float %nx, float %ny, float %nz)
  %dm0 = call float @llvm.maxnum.f32(float %d, float 0.0)
  %bsm = call float @cbf(<4 x i32> %cb, i32 92)
  %nbsm = fneg float %bsm
  %neg = fcmp olt float %d, 0.0
  %bk = select i1 %neg, float %nbsm, float 1.0
  %dm1 = fmul float %d, %bk
  %isb = icmp ne i32 %both, 0
  %dm = select i1 %isb, float %dm1, float %dm0
  %fv = insertelement <4 x float> undef, float %dm, i32 0
  %fs = shufflevector <4 x float> %fv, <4 x float> undef, <4 x i32> zeroinitializer
  %r = call <4 x float> @llvm.fma.v4f32(<4 x float> %colr, <4 x float> %fs, <4 x float> %acc)
  ret <4 x float> %r
}
; (_DarkeningCenter[c] - w)^2 * 0.0001 * _DarkeningDirection[c + 1]
define internal float @fenDark(<4 x i32> %cb, i32 %c, float %w) alwaysinline {
  %oc = add i32 %c, 256
  %od = add i32 %c, 276
  %ce = call float @cbf(<4 x i32> %cb, i32 %oc)
  %di = call float @cbf(<4 x i32> %cb, i32 %od)
  %d = fsub float %ce, %w
  %d2 = fmul float %d, %d
  %k = fmul float %di, f(0.0001)
  %r = fmul float %d2, %k
  ret float %r
}
; One colour channel: (probe * smoothness + D ambient + D (1 - metallic) diffuse) * darkening * occlusion + saturate(emission + boost)
define internal float @fenChan(<4 x i32> %cb, i32 %c, <4 x float> %dif, <4 x float> %lt, <4 x float> %a, float %pi, float %met, float %mk, float %smr, float %ddk, float %occ, float %exa, float %boost) alwaysinline {
  %o = mul i32 %c, 4
  %col = call float @cbf(<4 x i32> %cb, i32 %o)
  %dt = extractelement <4 x float> %dif, i32 %c
  %d = fmul float %col, %dt
  %q = call float @probeSat(<4 x float> %a, i32 %c, float %pi)
  %dm1 = fsub float %d, 1.0
  %tint = call float @llvm.fma.f32(float %met, float %dm1, float 1.0)
  %q1 = fmul float %q, %tint
  %q2 = fmul float %q1, %mk
  %l = extractelement <4 x float> %lt, i32 %c
  %om = fsub float 1.0, %met
  %dd = fmul float %d, %om
  %df = fmul float %l, %dd
  %on = add i32 %o, 32
  %ndl = call float @cbf(<4 x i32> %cb, i32 %on)
  %am = call float @cbf(<4 x i32> %cb, i32 52)
  %amin = call float @cbf(<4 x i32> %cb, i32 56)
  %amb0 = fmul float %am, %ndl
  %amb = call float @llvm.maxnum.f32(float %amb0, float %amin)
  %base = call float @llvm.fma.f32(float %d, float %amb, float %df)
  %lit = call float @llvm.fma.f32(float %q2, float %smr, float %base)
  %ld = fmul float %lit, %ddk
  %lo = fmul float %ld, %occ
  %oe = add i32 %o, 16
  %etc = call float @cbf(<4 x i32> %cb, i32 %oe)
  %e0 = call float @llvm.fma.f32(float %exa, float %etc, float %boost)
  %e = call float @saturate(float %e0)
  %r = fadd float %lo, %e
  ret float %r
}
