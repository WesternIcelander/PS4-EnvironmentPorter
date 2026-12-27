; SimpleLit stand-in for Rock Mixtape 2's opaque waterfalls (PC 1.47.0 Custom/SimpleLit with DIFFUSE_TEXTURE NORMAL_MAP SPECULAR
; LIGHT_FALLOFF REFLECTION_PROBE REFLECTION_PROBE_BOX_PROJECTION MULTIPLY_REFLECTIONS EMISSION_MASK _MASKBLEND_ADD
; _EMISSIONTEXTURE_SIMPLE _EMISSIONCOLORTYPE_WHITEBOOST DISTORTION_SIMPLE _DISTORTION_TARGET_EMISSIONTEX FOG HEIGHT_FOG, ENABLE_BLOOM_FOG).
; The PS4's nearest variant has none of the normal map, distortion or mask. Written from that variant's compiled code:
;   uv0 = uv * _InputUvMultiplier; D = _DiffuseTexture(uv0 ST) * _Color
;   n = _NormalTexture(uv0 ST): xy = (r a, g) 2 - 1, z = sqrt(1 - min(|xy|^2, 1)), xy *= _NormalScale; N = normalize(x T + y B + z N)
;   r = reflect(normalize(world - camera), N); sm4 = _Smoothness^4
;   spec = sum over the 5 directional lights of saturate(1 - 250 sm4 |dir - r|^2)^8 colour sm4 500 / (1 + 25 |world - pos|^2 / radius^2)
;   lit = D max(_AmbientMultiplier _NominalDiffuseLevel, _AmbientMinimalValue) + spec (0.04 + _Metallic (D - 0.04)) _SpecularIntensity
;   lit += saturate(2 * probe sum (box projected, as flashlight.frag.ll)) _ReflectionProbeIntensity (1 + _Metallic (D - 1)) 2 (0.8 _Metallic + 0.2) _Smoothness
;   tx = _Time.x + _TimeHelperOffset.x + 0.05 _TimeOffset, ty = _Time.y + _TimeHelperOffset.y + _TimeOffset
;   d = _DistortionTex(uv0 ST + 0.1 ty _DistortionPanning.zw ST.xy).xy
;   e.xy = (_EmissionTex((uv0 + 0.2 _DistortionStrength d _DistortionAxes - 1) ST + tx speed ST.xy).xy
;          + _EmissionMaskIntensity _EmissionMask(uv0 ST + tx speed ST.xy).xy) _EmissionBrightness
;   rgb = saturate(e.x _EmissionTexColor.rgb _EmissionTexColor.a + (e.y^2 _EmissionTexColor.a _EmissionTexWhiteboostMultiplier)^2 _BaseColorBoost
;         - _BaseColorBoostThreshold) + lit; alpha = e.y^2 _EmissionTexColor.a 3.5 _EmissionTexBloomIntensity
;   then the bloom fog with suppression e.x _EmissionTexColor.a (@probeFog, not softened).
; The directional lights are the globals the game's LightManager sets (5 each, as on PC; float radii padded to 16 bytes).
; User data: _EmissionTex s[0:7], its sampler s[8:11], table s[12:13]: _EmissionMask 0, _DistortionTex 32, _DiffuseTexture 64,
; _NormalTexture 96, the probe cubes 128, 160, _BloomPrePassTexture 192, their samplers 224-320, UnityPerCamera 336,
; __GLOBAL_CB__ 352. Inputs: param0 uv, param1 world, param2 fog screen position, param3 normal, param4 tangent, param5 bitangent.
; Vertex program: waterfallopaque.vert.ll.
; ps4: {"stage":"pixel","textures":["_EmissionTex","_EmissionMask","_DistortionTex","_DiffuseTexture","_NormalTexture",{"name":"_ReflectionProbeTexture1","dim":4},{"name":"_ReflectionProbeTexture2","dim":4},"_BloomPrePassTexture"],"inputs":6,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":768,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_EmissionTexColor","cols":4,"offset":16},{"name":"_NominalDiffuseLevel","cols":3,"offset":32},{"name":"_Smoothness","cols":1,"offset":44},{"name":"_Metallic","cols":1,"offset":48},{"name":"_AmbientMultiplier","cols":1,"offset":52},{"name":"_AmbientMinimalValue","cols":1,"offset":56},{"name":"_EmissionBrightness","cols":1,"offset":60},{"name":"_EmissionTexBloomIntensity","cols":1,"offset":64},{"name":"_EmissionTexWhiteboostMultiplier","cols":1,"offset":68},{"name":"_EmissionMaskIntensity","cols":1,"offset":72},{"name":"_ReflectionProbeIntensity","cols":1,"offset":76},{"name":"_SpecularIntensity","cols":1,"offset":80},{"name":"_NormalScale","cols":1,"offset":84},{"name":"_DistortionStrength","cols":1,"offset":88},{"name":"_BaseColorBoost","cols":1,"offset":92},{"name":"_BaseColorBoostThreshold","cols":1,"offset":96},{"name":"_TimeOffset","cols":1,"offset":100},{"name":"_InputUvMultiplier","cols":2,"offset":104},{"name":"_LightProbeLightBakeIdA","cols":4,"offset":112},{"name":"_LightProbeLightBakeIdB","cols":4,"offset":128},{"name":"_LightProbeLightBakeIdC","cols":4,"offset":144},{"name":"_LightProbeLightBakeIdD","cols":4,"offset":160},{"name":"_LightProbeLightBakeIdE","cols":4,"offset":176},{"name":"_LightProbeLightBakeIdF","cols":4,"offset":192},{"name":"_FogStartOffset","cols":1,"offset":208},{"name":"_FogScale","cols":1,"offset":212},{"name":"_EmissionFogSuppression","cols":1,"offset":216},{"name":"_CustomFogAttenuation","cols":1,"offset":220},{"name":"_CustomFogOffset","cols":1,"offset":224},{"name":"_FogHeightScale","cols":1,"offset":228},{"name":"_FogHeightOffset","cols":1,"offset":232},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":236},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":240},{"name":"_ReflectionProbePosition","cols":3,"offset":256},{"name":"_ReflectionProbeBoundsMin","cols":3,"offset":272},{"name":"_ReflectionProbeBoundsMax","cols":3,"offset":288},{"name":"_DiffuseTexture_ST","cols":4,"offset":304},{"name":"_NormalTexture_ST","cols":4,"offset":320},{"name":"_DistortionTex_ST","cols":4,"offset":336},{"name":"_EmissionTex_ST","cols":4,"offset":352},{"name":"_EmissionMask_ST","cols":4,"offset":368},{"name":"_EmissionTexSpeed","cols":2,"offset":384},{"name":"_EmissionMaskSpeed","cols":2,"offset":392},{"name":"_DistortionPanning","cols":4,"offset":400},{"name":"_DistortionAxes","cols":2,"offset":416},{"name":"_TimeHelperOffset","cols":4,"offset":432},{"name":"_DirectionalLightDirections","cols":4,"array":5,"offset":448},{"name":"_DirectionalLightPositions","cols":4,"array":5,"offset":528},{"name":"_DirectionalLightColors","cols":4,"array":5,"offset":608},{"name":"_DirectionalLightRadii","cols":1,"array":5,"offset":688}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %emT, <4 x i32> inreg %emS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %maT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %dT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 32)
  %diT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 64)
  %nT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 96)
  %p1T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 128)
  %p2T = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 160)
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 192)
  %maS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 224)
  %dS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 240)
  %diS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 256)
  %nS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 272)
  %p1S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 288)
  %p2S = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 304)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 320)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 336)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 352)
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
  %tx = interp %ij, %prim, 4, 0
  %ty = interp %ij, %prim, 4, 1
  %tz = interp %ij, %prim, 4, 2
  %bx = interp %ij, %prim, 5, 0
  %by = interp %ij, %prim, 5, 1
  %bz = interp %ij, %prim, 5, 2
  %imu = call float @cbf(<4 x i32> %cb, i32 104)
  %imv = call float @cbf(<4 x i32> %cb, i32 108)
  %u0 = fmul float %u, %imu
  %v0 = fmul float %v, %imv
  ; normal map
  %nuv = call <2 x float> @wfoST(<4 x i32> %cb, i32 320, float %u0, float %v0)
  %nu = extractelement <2 x float> %nuv, i32 0
  %nv = extractelement <2 x float> %nuv, i32 1
  %ns = call <4 x float> @sample2d(<8 x i32> %nT, <4 x i32> %nS, float %nu, float %nv)
  %nsr = extractelement <4 x float> %ns, i32 0
  %nsg = extractelement <4 x float> %ns, i32 1
  %nsa = extractelement <4 x float> %ns, i32 3
  %nra = fmul float %nsr, %nsa
  %px = call float @llvm.fma.f32(float %nra, float 2.0, float -1.0)
  %py = call float @llvm.fma.f32(float %nsg, float 2.0, float -1.0)
  %pp0 = fmul float %px, %px
  %pp = call float @llvm.fma.f32(float %py, float %py, float %pp0)
  %ppm = call float @llvm.minnum.f32(float %pp, float 1.0)
  %pz2 = fsub float 1.0, %ppm
  %pz = call float @llvm.sqrt.f32(float %pz2)
  %nsc = call float @cbf(<4 x i32> %cb, i32 84)
  %sx = fmul float %px, %nsc
  %sy = fmul float %py, %nsc
  %m0 = call float @wfoTbn(float %sx, float %sy, float %pz, float %tx, float %bx, float %nx)
  %m1 = call float @wfoTbn(float %sx, float %sy, float %pz, float %ty, float %by, float %ny)
  %m2 = call float @wfoTbn(float %sx, float %sy, float %pz, float %tz, float %bz, float %nz)
  %ml0 = fmul float %m0, %m0
  %ml1 = call float @llvm.fma.f32(float %m1, float %m1, float %ml0)
  %ml = call float @llvm.fma.f32(float %m2, float %m2, float %ml1)
  %mrs = call float @llvm.amdgcn.rsq.f32(float %ml)
  %Nx = fmul float %m0, %mrs
  %Ny = fmul float %m1, %mrs
  %Nz = fmul float %m2, %mrs
  ; reflection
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
  %dn0 = fmul float %vx, %Nx
  %dn1 = call float @llvm.fma.f32(float %vy, float %Ny, float %dn0)
  %dn2 = call float @llvm.fma.f32(float %vz, float %Nz, float %dn1)
  %dn = fadd float %dn2, %dn2
  %ndn = fneg float %dn
  %rx = call float @llvm.fma.f32(float %Nx, float %ndn, float %vx)
  %ry = call float @llvm.fma.f32(float %Ny, float %ndn, float %vy)
  %rz = call float @llvm.fma.f32(float %Nz, float %ndn, float %vz)
  ; specular from the directional lights
  %sm = call float @cbf(<4 x i32> %cb, i32 44)
  %sm2 = fmul float %sm, %sm
  %sm4 = fmul float %sm2, %sm2
  %k500 = fmul float %sm4, 500.0
  %s0 = call <4 x float> @wfoLight(<4 x i32> %cb, i32 0, float %rx, float %ry, float %rz, float %wx, float %wy, float %wz, float %k500, <4 x float> zeroinitializer)
  %s1 = call <4 x float> @wfoLight(<4 x i32> %cb, i32 16, float %rx, float %ry, float %rz, float %wx, float %wy, float %wz, float %k500, <4 x float> %s0)
  %s2 = call <4 x float> @wfoLight(<4 x i32> %cb, i32 32, float %rx, float %ry, float %rz, float %wx, float %wy, float %wz, float %k500, <4 x float> %s1)
  %s3 = call <4 x float> @wfoLight(<4 x i32> %cb, i32 48, float %rx, float %ry, float %rz, float %wx, float %wy, float %wz, float %k500, <4 x float> %s2)
  %s4 = call <4 x float> @wfoLight(<4 x i32> %cb, i32 64, float %rx, float %ry, float %rz, float %wx, float %wy, float %wz, float %k500, <4 x float> %s3)
  ; box-projected probe
  %bxt = call float @wfoBox(<4 x i32> %cb, i32 0, float %rx, float %wx)
  %byt = call float @wfoBox(<4 x i32> %cb, i32 4, float %ry, float %wy)
  %bzt = call float @wfoBox(<4 x i32> %cb, i32 8, float %rz, float %wz)
  %bt0 = call float @llvm.minnum.f32(float %byt, float %bxt)
  %bt = call float @llvm.minnum.f32(float %bzt, float %bt0)
  %ppx = call float @cbf(<4 x i32> %cb, i32 256)
  %ppy = call float @cbf(<4 x i32> %cb, i32 260)
  %ppz = call float @cbf(<4 x i32> %cb, i32 264)
  %ox = fsub float %wx, %ppx
  %oy = fsub float %wy, %ppy
  %oz = fsub float %wz, %ppz
  %qx = call float @llvm.fma.f32(float %rx, float %bt, float %ox)
  %qy = call float @llvm.fma.f32(float %ry, float %bt, float %oy)
  %qz = call float @llvm.fma.f32(float %rz, float %bt, float %oz)
  %ro = fsub float 1.0, %sm
  %k7 = call float @llvm.fma.f32(float %ro, float f(-0.7), float f(1.7))
  %l0 = fmul float %ro, %k7
  %lod = fmul float %l0, 6.0
  %p1 = call <4 x float> @sampleCubeL(<8 x i32> %p1T, <4 x i32> %p1S, float %qx, float %qy, float %qz, float %lod)
  %p2 = call <4 x float> @sampleCubeL(<8 x i32> %p2T, <4 x i32> %p2S, float %qx, float %qy, float %qz, float %lod)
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
  ; diffuse
  %duv = call <2 x float> @wfoST(<4 x i32> %cb, i32 304, float %u0, float %v0)
  %du = extractelement <2 x float> %duv, i32 0
  %dv = extractelement <2 x float> %duv, i32 1
  %dif = call <4 x float> @sample2d(<8 x i32> %diT, <4 x i32> %diS, float %du, float %dv)
  ; emission
  %tmx = call float @cbf(<4 x i32> %cam, i32 0)
  %tmy = call float @cbf(<4 x i32> %cam, i32 4)
  %thx = call float @cbf(<4 x i32> %cb, i32 432)
  %thy = call float @cbf(<4 x i32> %cb, i32 436)
  %to = call float @cbf(<4 x i32> %cb, i32 100)
  %tx0 = fadd float %tmx, %thx
  %tt = call float @llvm.fma.f32(float %to, float f(0.05), float %tx0)
  %ty0 = fadd float %tmy, %thy
  %tty = fadd float %ty0, %to
  %dpz = call float @cbf(<4 x i32> %cb, i32 408)
  %dpw = call float @cbf(<4 x i32> %cb, i32 412)
  %dsx = call float @cbf(<4 x i32> %cb, i32 336)
  %dsy = call float @cbf(<4 x i32> %cb, i32 340)
  %duv0 = call <2 x float> @wfoST(<4 x i32> %cb, i32 336, float %u0, float %v0)
  %ty01 = fmul float %tty, f(0.1)
  %du1 = fmul float %ty01, %dpz
  %dv1 = fmul float %ty01, %dpw
  %du0 = extractelement <2 x float> %duv0, i32 0
  %dv0 = extractelement <2 x float> %duv0, i32 1
  %dsu = call float @llvm.fma.f32(float %du1, float %dsx, float %du0)
  %dsv = call float @llvm.fma.f32(float %dv1, float %dsy, float %dv0)
  %ds = call <4 x float> @sample2d(<8 x i32> %dT, <4 x i32> %dS, float %dsu, float %dsv)
  %dst = call float @cbf(<4 x i32> %cb, i32 88)
  %k = fmul float %dst, f(0.1)
  %eu0 = call float @wfoDistort(<4 x i32> %cb, <4 x float> %ds, i32 0, float %k, float %u0)
  %ev0 = call float @wfoDistort(<4 x i32> %cb, <4 x float> %ds, i32 1, float %k, float %v0)
  %euv = call <2 x float> @wfoPan(<4 x i32> %cb, i32 352, i32 384, float %eu0, float %ev0, float %tt)
  %muv = call <2 x float> @wfoPan(<4 x i32> %cb, i32 368, i32 392, float %u0, float %v0, float %tt)
  %eu = extractelement <2 x float> %euv, i32 0
  %ev = extractelement <2 x float> %euv, i32 1
  %mu = extractelement <2 x float> %muv, i32 0
  %mv = extractelement <2 x float> %muv, i32 1
  %es = call <4 x float> @sample2d(<8 x i32> %emT, <4 x i32> %emS, float %eu, float %ev)
  %ms = call <4 x float> @sample2d(<8 x i32> %maT, <4 x i32> %maS, float %mu, float %mv)
  %mi = call float @cbf(<4 x i32> %cb, i32 72)
  %eb = call float @cbf(<4 x i32> %cb, i32 60)
  %esx = extractelement <4 x float> %es, i32 0
  %esy = extractelement <4 x float> %es, i32 1
  %msx = extractelement <4 x float> %ms, i32 0
  %msy = extractelement <4 x float> %ms, i32 1
  %ex0 = call float @llvm.fma.f32(float %mi, float %msx, float %esx)
  %ey0 = call float @llvm.fma.f32(float %mi, float %msy, float %esy)
  %ex = fmul float %ex0, %eb
  %ey = fmul float %ey0, %eb
  %eca = call float @cbf(<4 x i32> %cb, i32 28)
  %ey2 = fmul float %ey, %ey
  %ey2a = fmul float %ey2, %eca
  %wbm = call float @cbf(<4 x i32> %cb, i32 68)
  %wb0 = fmul float %ey2a, %wbm
  %wb1 = fmul float %wb0, %wb0
  %bcb = call float @cbf(<4 x i32> %cb, i32 92)
  %bct = call float @cbf(<4 x i32> %cb, i32 96)
  %nbct = fneg float %bct
  %boost = call float @llvm.fma.f32(float %wb1, float %bcb, float %nbct)
  %exa = fmul float %ex, %eca
  ; per channel
  %pi = call float @cbf(<4 x i32> %cb, i32 76)
  %met = call float @cbf(<4 x i32> %cb, i32 48)
  %mk0 = call float @llvm.fma.f32(float %met, float f(0.8), float f(0.2))
  %mk1 = fadd float %mk0, %mk0
  %mk = fmul float %mk1, %sm
  %spi = call float @cbf(<4 x i32> %cb, i32 80)
  %r = call float @wfoChan(<4 x i32> %cb, i32 0, <4 x float> %dif, <4 x float> %s4, <4 x float> %a6, float %pi, float %met, float %mk, float %spi, float %exa, float %boost)
  %g = call float @wfoChan(<4 x i32> %cb, i32 1, <4 x float> %dif, <4 x float> %s4, <4 x float> %a6, float %pi, float %met, float %mk, float %spi, float %exa, float %boost)
  %b = call float @wfoChan(<4 x i32> %cb, i32 2, <4 x float> %dif, <4 x float> %s4, <4 x float> %a6, float %pi, float %met, float %mk, float %spi, float %exa, float %boost)
  %al0 = fmul float %ey2a, f(3.5)
  %ebi = call float @cbf(<4 x i32> %cb, i32 64)
  %al = fmul float %al0, %ebi
  %c0 = insertelement <4 x float> undef, float %r, i32 0
  %c1 = insertelement <4 x float> %c0, float %g, i32 1
  %c2 = insertelement <4 x float> %c1, float %b, i32 2
  %c = insertelement <4 x float> %c2, float %al, i32 3
  %ft = call float @probeFog(i32 0, <4 x i32> %cb, <4 x float> %cp, float %exa, float %wx, float %wy, float %wz)
  %fogged = call <4 x float> @bloomFog(<4 x float> %c, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)
  call void @export(<4 x float> %fogged)
  ret void
}
; uv * ST.xy + ST.zw (ST at off)
define internal <2 x float> @wfoST(<4 x i32> %cb, i32 %off, float %u, float %v) alwaysinline {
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
; (uv + t * speed) * ST.xy + ST.zw (ST at st, speed at sp)
define internal <2 x float> @wfoPan(<4 x i32> %cb, i32 %st, i32 %sp, float %u, float %v, float %t) alwaysinline {
  %sp1 = add i32 %sp, 4
  %su = call float @cbf(<4 x i32> %cb, i32 %sp)
  %sv = call float @cbf(<4 x i32> %cb, i32 %sp1)
  %u1 = call float @llvm.fma.f32(float %t, float %su, float %u)
  %v1 = call float @llvm.fma.f32(float %t, float %sv, float %v)
  %r = call <2 x float> @wfoST(<4 x i32> %cb, i32 %st, float %u1, float %v1)
  ret <2 x float> %r
}
; uv + 2 * k * d[c] * _DistortionAxes[c] - 1
define internal float @wfoDistort(<4 x i32> %cb, <4 x float> %d, i32 %c, float %k, float %uv) alwaysinline {
  %dc = extractelement <4 x float> %d, i32 %c
  %ao = mul i32 %c, 4
  %ao2 = add i32 %ao, 416
  %ax = call float @cbf(<4 x i32> %cb, i32 %ao2)
  %q0 = fmul float %k, %dc
  %q = fmul float %q0, %ax
  %r0 = call float @llvm.fma.f32(float %q, float 2.0, float %uv)
  %r = fsub float %r0, 1.0
  ret float %r
}
; x t + y b + z n, one component
define internal float @wfoTbn(float %x, float %y, float %z, float %t, float %b, float %n) alwaysinline {
  %r0 = fmul float %y, %b
  %r1 = call float @llvm.fma.f32(float %x, float %t, float %r0)
  %r = call float @llvm.fma.f32(float %z, float %n, float %r1)
  ret float %r
}
; The box-projection distance along one axis (c at 0, 4, 8)
define internal float @wfoBox(<4 x i32> %cb, i32 %c, float %r, float %w) alwaysinline {
  %omax = add i32 %c, 288
  %omin = add i32 %c, 272
  %bmax = call float @cbf(<4 x i32> %cb, i32 %omax)
  %bmin = call float @cbf(<4 x i32> %cb, i32 %omin)
  %pos = fcmp ogt float %r, 0.0
  %bd = select i1 %pos, float %bmax, float %bmin
  %d = fsub float %bd, %w
  %t = fdiv afn float %d, %r
  ret float %t
}
; One directional light's specular (its entries at i = 16 * index in each array), added to acc.rgb
define internal <4 x float> @wfoLight(<4 x i32> %cb, i32 %i, float %rx, float %ry, float %rz, float %wx, float %wy, float %wz, float %k500, <4 x float> %acc) alwaysinline {
  %od = add i32 %i, 448
  %op = add i32 %i, 528
  %oc = add i32 %i, 608
  %or = add i32 %i, 688
  %dir = call <4 x float> @col(<4 x i32> %cb, i32 %od)
  %pos = call <4 x float> @col(<4 x i32> %cb, i32 %op)
  %colr = call <4 x float> @col(<4 x i32> %cb, i32 %oc)
  %rad = call float @cbf(<4 x i32> %cb, i32 %or)
  %px = extractelement <4 x float> %pos, i32 0
  %py = extractelement <4 x float> %pos, i32 1
  %pz = extractelement <4 x float> %pos, i32 2
  %ax = fsub float %wx, %px
  %ay = fsub float %wy, %py
  %az = fsub float %wz, %pz
  %a0 = fmul float %ax, %ax
  %a1 = call float @llvm.fma.f32(float %ay, float %ay, float %a0)
  %a2 = call float @llvm.fma.f32(float %az, float %az, float %a1)
  %rr = fmul float %rad, %rad
  %aq = fdiv afn float %a2, %rr
  %ad = call float @llvm.fma.f32(float %aq, float 25.0, float 1.0)
  %att = fdiv afn float 1.0, %ad
  %dx = extractelement <4 x float> %dir, i32 0
  %dy = extractelement <4 x float> %dir, i32 1
  %dz = extractelement <4 x float> %dir, i32 2
  %ex = fsub float %dx, %rx
  %ey = fsub float %dy, %ry
  %ez = fsub float %dz, %rz
  %e0 = fmul float %ex, %ex
  %e1 = call float @llvm.fma.f32(float %ey, float %ey, float %e0)
  %e2 = call float @llvm.fma.f32(float %ez, float %ez, float %e1)
  %e3 = fmul float %e2, %k500
  %s0 = call float @llvm.fma.f32(float %e3, float -0.5, float 1.0)
  %s1 = call float @saturate(float %s0)
  %s2 = fmul float %s1, %s1
  %s4 = fmul float %s2, %s2
  %s8 = fmul float %s4, %s4
  %f = fmul float %s8, %att
  %fk = fmul float %f, %k500
  %fv = insertelement <4 x float> undef, float %fk, i32 0
  %fs = shufflevector <4 x float> %fv, <4 x float> undef, <4 x i32> zeroinitializer
  %r = call <4 x float> @llvm.fma.v4f32(<4 x float> %colr, <4 x float> %fs, <4 x float> %acc)
  ret <4 x float> %r
}
; One colour channel: lit (ambient, specular, probe) plus the clamped emission
define internal float @wfoChan(<4 x i32> %cb, i32 %c, <4 x float> %dif, <4 x float> %spec, <4 x float> %a, float %pi, float %met, float %mk, float %spi, float %exa, float %boost) alwaysinline {
  %o = mul i32 %c, 4
  %col = call float @cbf(<4 x i32> %cb, i32 %o)
  %dt = extractelement <4 x float> %dif, i32 %c
  %d = fmul float %col, %dt
  %d04 = fsub float %d, f(0.04)
  %f0 = call float @llvm.fma.f32(float %met, float %d04, float f(0.04))
  %f1 = fmul float %f0, %spi
  %sp = extractelement <4 x float> %spec, i32 %c
  %sv = fmul float %sp, %f1
  %on = add i32 %o, 32
  %ndl = call float @cbf(<4 x i32> %cb, i32 %on)
  %am = call float @cbf(<4 x i32> %cb, i32 52)
  %amin = call float @cbf(<4 x i32> %cb, i32 56)
  %amb0 = fmul float %am, %ndl
  %amb = call float @llvm.maxnum.f32(float %amb0, float %amin)
  %lit = call float @llvm.fma.f32(float %d, float %amb, float %sv)
  %q = call float @probeSat(<4 x float> %a, i32 %c, float %pi)
  %dm1 = fsub float %d, 1.0
  %tint = call float @llvm.fma.f32(float %met, float %dm1, float 1.0)
  %q1 = fmul float %q, %tint
  %lp = call float @llvm.fma.f32(float %q1, float %mk, float %lit)
  %oe = add i32 %o, 16
  %etc = call float @cbf(<4 x i32> %cb, i32 %oe)
  %e0 = call float @llvm.fma.f32(float %exa, float %etc, float %boost)
  %e = call float @saturate(float %e0)
  %r = fadd float %e, %lp
  ret float %r
}
