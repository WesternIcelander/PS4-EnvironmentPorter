; SimpleLit stand-in for Prodigy's floating side blocks (PC 1.47.0 Custom/SimpleLit with DIFFUSE NORMAL_MAP FOG HEIGHT_FOG, ENABLE_BLOOM_FOG;
; METAL_SMOOTHNESS_TEXTURE, MULTIPLY_REFLECTIONS and the emission keywords change nothing without REFLECTION_PROBE or an emission
; texture). The PS4's nearest variant drops the normal map and adds specular and an emission texture: flat red faces.
; Written from that variant's compiled code:
;   n = _NormalTexture(uv _InputUvMultiplier ST): xy = (r a, g) 2 - 1, z = sqrt(1 - min(|xy|^2, 1)), xy *= _NormalScale; N = normalize(x T + y B + z N)
;   rgb = _Color (1 - _Metallic) sum over the 5 directional lights of max(dot(N, dir), 0) colour
;         + _Color max(_AmbientMultiplier _NominalDiffuseLevel, _AmbientMinimalValue)
;   then the bloom fog (no emission suppression); bloom alpha 0. NOISE_DITHERING's +-0.5/255 is left out.
; User data: _NormalTexture s[0:7], its sampler s[8:11], table s[12:13]: _BloomPrePassTexture 0, its sampler 32, UnityPerCamera 48,
; __GLOBAL_CB__ 64. Inputs as waterfallopaque.vert.ll exports them: param0 uv, param1 world, param2 fog screen position, param3 normal,
; param4 tangent, param5 bitangent.
; ps4: {"stage":"pixel","textures":["_NormalTexture","_BloomPrePassTexture"],"inputs":6,"cbs":["UnityPerCamera",{"name":"__GLOBAL_CB__","size":480,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_NominalDiffuseLevel","cols":3,"offset":32},{"name":"_Metallic","cols":1,"offset":48},{"name":"_AmbientMultiplier","cols":1,"offset":52},{"name":"_AmbientMinimalValue","cols":1,"offset":56},{"name":"_NormalScale","cols":1,"offset":60},{"name":"_InputUvMultiplier","cols":2,"offset":104},{"name":"_FogStartOffset","cols":1,"offset":208},{"name":"_FogScale","cols":1,"offset":212},{"name":"_EmissionFogSuppression","cols":1,"offset":216},{"name":"_CustomFogAttenuation","cols":1,"offset":220},{"name":"_CustomFogOffset","cols":1,"offset":224},{"name":"_FogHeightScale","cols":1,"offset":228},{"name":"_FogHeightOffset","cols":1,"offset":232},{"name":"_CustomFogHeightFogStartY","cols":1,"offset":236},{"name":"_CustomFogHeightFogHeight","cols":1,"offset":240},{"name":"_NormalTexture_ST","cols":4,"offset":304},{"name":"_DirectionalLightDirections","cols":4,"array":5,"offset":320},{"name":"_DirectionalLightColors","cols":4,"array":5,"offset":400}]}]}
define amdgpu_ps void @main(<8 x i32> inreg %nT, <4 x i32> inreg %nS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %bT = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 0)
  %bS = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 32)
  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 48)
  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 64)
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
  %sx = call float @cbf(<4 x i32> %cb, i32 304)
  %sy = call float @cbf(<4 x i32> %cb, i32 308)
  %sz = call float @cbf(<4 x i32> %cb, i32 312)
  %sw = call float @cbf(<4 x i32> %cb, i32 316)
  %nu = call float @llvm.fma.f32(float %u0, float %sx, float %sz)
  %nv = call float @llvm.fma.f32(float %v0, float %sy, float %sw)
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
  %nsc = call float @cbf(<4 x i32> %cb, i32 60)
  %qx = fmul float %px, %nsc
  %qy = fmul float %py, %nsc
  %m0 = call float @ndTbn(float %qx, float %qy, float %pz, float %tx, float %bx, float %nx)
  %m1 = call float @ndTbn(float %qx, float %qy, float %pz, float %ty, float %by, float %ny)
  %m2 = call float @ndTbn(float %qx, float %qy, float %pz, float %tz, float %bz, float %nz)
  %ml0 = fmul float %m0, %m0
  %ml1 = call float @llvm.fma.f32(float %m1, float %m1, float %ml0)
  %ml = call float @llvm.fma.f32(float %m2, float %m2, float %ml1)
  %mrs = call float @llvm.amdgcn.rsq.f32(float %ml)
  %Nx = fmul float %m0, %mrs
  %Ny = fmul float %m1, %mrs
  %Nz = fmul float %m2, %mrs
  %l1 = call <4 x float> @ndLight(<4 x i32> %cb, i32 0, float %Nx, float %Ny, float %Nz, <4 x float> zeroinitializer)
  %l2 = call <4 x float> @ndLight(<4 x i32> %cb, i32 16, float %Nx, float %Ny, float %Nz, <4 x float> %l1)
  %l3 = call <4 x float> @ndLight(<4 x i32> %cb, i32 32, float %Nx, float %Ny, float %Nz, <4 x float> %l2)
  %l4 = call <4 x float> @ndLight(<4 x i32> %cb, i32 48, float %Nx, float %Ny, float %Nz, <4 x float> %l3)
  %l5 = call <4 x float> @ndLight(<4 x i32> %cb, i32 64, float %Nx, float %Ny, float %Nz, <4 x float> %l4)
  %met = call float @cbf(<4 x i32> %cb, i32 48)
  %om = fsub float 1.0, %met
  %r = call float @ndChan(<4 x i32> %cb, i32 0, <4 x float> %l5, float %om)
  %g = call float @ndChan(<4 x i32> %cb, i32 1, <4 x float> %l5, float %om)
  %b = call float @ndChan(<4 x i32> %cb, i32 2, <4 x float> %l5, float %om)
  %c0 = insertelement <4 x float> undef, float %r, i32 0
  %c1 = insertelement <4 x float> %c0, float %g, i32 1
  %c2 = insertelement <4 x float> %c1, float %b, i32 2
  %c = insertelement <4 x float> %c2, float 0.0, i32 3
  %cp = call <4 x float> @camPos(<4 x i32> %cam)
  %ft = call float @probeFog(i32 0, <4 x i32> %cb, <4 x float> %cp, float 0.0, float %wx, float %wy, float %wz)
  %fogged = call <4 x float> @bloomFog(<4 x float> %c, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)
  call void @export(<4 x float> %fogged)
  ret void
}
define internal float @ndTbn(float %x, float %y, float %z, float %t, float %b, float %n) alwaysinline {
  %r0 = fmul float %y, %b
  %r1 = call float @llvm.fma.f32(float %x, float %t, float %r0)
  %r = call float @llvm.fma.f32(float %z, float %n, float %r1)
  ret float %r
}
; max(dot(n, direction), 0) * colour, added to acc (entry i = 16 * index)
define internal <4 x float> @ndLight(<4 x i32> %cb, i32 %i, float %nx, float %ny, float %nz, <4 x float> %acc) alwaysinline {
  %od = add i32 %i, 320
  %oc = add i32 %i, 400
  %dir = call <4 x float> @col(<4 x i32> %cb, i32 %od)
  %colr = call <4 x float> @col(<4 x i32> %cb, i32 %oc)
  %d = call float @dot3(<4 x float> %dir, float %nx, float %ny, float %nz)
  %dm = call float @llvm.maxnum.f32(float %d, float 0.0)
  %fv = insertelement <4 x float> undef, float %dm, i32 0
  %fs = shufflevector <4 x float> %fv, <4 x float> undef, <4 x i32> zeroinitializer
  %r = call <4 x float> @llvm.fma.v4f32(<4 x float> %colr, <4 x float> %fs, <4 x float> %acc)
  ret <4 x float> %r
}
; _Color[c] ((1 - _Metallic) diffuse[c] + max(_AmbientMultiplier _NominalDiffuseLevel[c], _AmbientMinimalValue))
define internal float @ndChan(<4 x i32> %cb, i32 %c, <4 x float> %lt, float %om) alwaysinline {
  %o = mul i32 %c, 4
  %col = call float @cbf(<4 x i32> %cb, i32 %o)
  %l = extractelement <4 x float> %lt, i32 %c
  %on = add i32 %o, 32
  %ndl = call float @cbf(<4 x i32> %cb, i32 %on)
  %am = call float @cbf(<4 x i32> %cb, i32 52)
  %amin = call float @cbf(<4 x i32> %cb, i32 56)
  %amb0 = fmul float %am, %ndl
  %amb = call float @llvm.maxnum.f32(float %amb0, float %amin)
  %k = call float @llvm.fma.f32(float %om, float %l, float %amb)
  %r = fmul float %col, %k
  ret float %r
}
