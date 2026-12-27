// Writes shaders/fence.frag.ll and dice.frag.ll (Hip Hop Mixtape 2's fence and floating dice) from one template:
// node tools/shaders/fence.js, then build with tools/shaders/build.js. Both are PC 1.47.0 SimpleLit variants with directional
// diffuse, the (not box-projected) probe dimmed by a distance-scaled rim, MESH_PACKING (fence.vert.ll); the fence adds dirt
// occlusion and distance darkening, the dice light both sides and add an emission texture with white boost.
'use strict';
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, '..', '..', 'shaders');
const FENCE = [['_Color',4,0],['_NominalDiffuseLevel',3,32],['_Smoothness',1,44],['_Metallic',1,48],['_AmbientMultiplier',1,52],['_AmbientMinimalValue',1,56],
['_OcclusionIntensity',1,60],['_RimScale',1,64],['_RimOffset',1,68],['_RimCameraDistanceOffset',1,72],['_ReflectionProbeIntensity',1,76],
['_RimCameraDistanceScale',1,80],['_RimSmoothness',1,84],['_RimDarkening',1,88],['_DarkeningScale',1,92],['_DarkeningIntensity',1,96],['_InputUvMultiplier',2,104],
...'ABCDEF'.split('').map((c,i)=>['_LightProbeLightBakeId'+c,4,112+16*i]),
['_FogStartOffset',1,208],['_FogScale',1,212],['_EmissionFogSuppression',1,216],['_CustomFogAttenuation',1,220],['_CustomFogOffset',1,224],
['_FogHeightScale',1,228],['_FogHeightOffset',1,232],['_CustomFogHeightFogStartY',1,236],['_CustomFogHeightFogHeight',1,240],
['_DarkeningCenter',3,256],['_DarkeningDirection',4,272],['_DiffuseTexture_ST',4,288],['_DirtTex_ST',4,304]];
// The dice: the occlusion and darkening members become the emission's.
const DICE = FENCE.filter(([n]) => !/^_(OcclusionIntensity|DarkeningScale|DarkeningIntensity|DarkeningCenter|DarkeningDirection|DirtTex_ST)$/.test(n)).concat([
  ['_EmissionTexColor', 4, 16], ['_EmissionBrightness', 1, 60], ['_BothSidesDiffuseMultiplier', 1, 92], ['_EmissionTexBloomIntensity', 1, 96],
  ['_EmissionTexWhiteboostMultiplier', 1, 100], ['_BaseColorBoost', 1, 244], ['_BaseColorBoostThreshold', 1, 248], ['_EmissionTexSpeed', 2, 256],
  ['_TimeOffset', 1, 264], ['_TimeHelperOffset', 4, 272], ['_EmissionTex_ST', 4, 304]]).sort((a, b) => a[2] - b[2]);
const LIGHTS = [{ name: '_DirectionalLightDirections', cols: 4, array: 5, offset: 320 }, { name: '_DirectionalLightColors', cols: 4, array: 5, offset: 400 }];
const iface = (D, M) => ({ stage: 'pixel', textures: ['_DiffuseTexture', D ? '_EmissionTex' : '_DirtTex', { name: '_ReflectionProbeTexture1', dim: 4 },
  { name: '_ReflectionProbeTexture2', dim: 4 }, '_BloomPrePassTexture'], inputs: 4,
  cbs: ['UnityPerCamera', { name: '__GLOBAL_CB__', size: 480, members: M.map(([name, cols, offset]) => ({ name, cols, offset })).concat(LIGHTS) }] });
const DIRT = "  %ruv = call <2 x float> @fenST(<4 x i32> %cb, i32 304, float %u0, float %v0)\n  %ru = extractelement <2 x float> %ruv, i32 0\n  %rv = extractelement <2 x float> %ruv, i32 1\n  %dirt = call <4 x float> @sample2d(<8 x i32> %t0T, <4 x i32> %t0S, float %ru, float %rv)\n  %dirtr = extractelement <4 x float> %dirt, i32 0\n  %oi = call float @cbf(<4 x i32> %cb, i32 60)\n  %occ0 = call float @llvm.fma.f32(float %oi, float %dirtr, float 1.0)\n  %occ = fsub float %occ0, %oi\n";
const DARK = "  ; distance darkening: 1 - saturate(sum((_DarkeningCenter - world)^2 * 0.0001 _DarkeningDirection.yzw) _DarkeningScale) _DarkeningIntensity\n  %ddx = call float @fenDark(<4 x i32> %cb, i32 0, float %wx)\n  %ddy = call float @fenDark(<4 x i32> %cb, i32 4, float %wy)\n  %ddz = call float @fenDark(<4 x i32> %cb, i32 8, float %wz)\n  %dds0 = fadd float %ddx, %ddy\n  %dds = fadd float %dds0, %ddz\n  %dsc = call float @cbf(<4 x i32> %cb, i32 92)\n  %dd2 = fmul float %dds, %dsc\n  %ddsat = call float @saturate(float %dd2)\n  %din = call float @cbf(<4 x i32> %cb, i32 96)\n  %ndd = fneg float %ddsat\n  %ddk = call float @llvm.fma.f32(float %ndd, float %din, float 1.0)\n";
const EMITCH = `  %oe = add i32 %o, 16
  %etc = call float @cbf(<4 x i32> %cb, i32 %oe)
  %e0 = call float @llvm.fma.f32(float %exa, float %etc, float %boost)
  %e = call float @saturate(float %e0)
  %r = fadd float %lo, %e
`;
const EMIT = "  ; emission: _EmissionTex(uv0 ST + t _EmissionTexSpeed ST.xy).xy _EmissionBrightness, t = _Time.x + _TimeHelperOffset.x + 0.05 _TimeOffset\n  %tmx = call float @cbf(<4 x i32> %cam, i32 0)\n  %thx = call float @cbf(<4 x i32> %cb, i32 272)\n  %to = call float @cbf(<4 x i32> %cb, i32 264)\n  %tx0 = fadd float %tmx, %thx\n  %tt = call float @llvm.fma.f32(float %to, float f(0.05), float %tx0)\n  %esu = call float @cbf(<4 x i32> %cb, i32 256)\n  %esv = call float @cbf(<4 x i32> %cb, i32 260)\n  %eu1 = call float @llvm.fma.f32(float %tt, float %esu, float %u0)\n  %ev1 = call float @llvm.fma.f32(float %tt, float %esv, float %v0)\n  %euv = call <2 x float> @fenST(<4 x i32> %cb, i32 304, float %eu1, float %ev1)\n  %eu = extractelement <2 x float> %euv, i32 0\n  %ev = extractelement <2 x float> %euv, i32 1\n  %es = call <4 x float> @sample2d(<8 x i32> %t0T, <4 x i32> %t0S, float %eu, float %ev)\n  %eb = call float @cbf(<4 x i32> %cb, i32 60)\n  %esx = extractelement <4 x float> %es, i32 0\n  %esy = extractelement <4 x float> %es, i32 1\n  %ex = fmul float %esx, %eb\n  %ey = fmul float %esy, %eb\n  %eca = call float @cbf(<4 x i32> %cb, i32 28)\n  %exa = fmul float %ex, %eca\n  %ey2 = fmul float %ey, %ey\n  %ey2a = fmul float %ey2, %eca\n  %wbm = call float @cbf(<4 x i32> %cb, i32 100)\n  %wb0 = fmul float %ey2a, %wbm\n  %wb1 = fmul float %wb0, %wb0\n  %bcb = call float @cbf(<4 x i32> %cb, i32 244)\n  %bct = call float @cbf(<4 x i32> %cb, i32 248)\n  %nbct = fneg float %bct\n  %boost = call float @llvm.fma.f32(float %wb1, float %bcb, float %nbct)\n  %al0 = fmul float %ey2a, f(3.5)\n  %ebi = call float @cbf(<4 x i32> %cb, i32 96)\n  %al = fmul float %al0, %ebi\n";
const HEAD = {
  fence: `; SimpleLit stand-in for Hip Hop Mixtape 2's fence (PC 1.47.0 Custom/SimpleLit with DIFFUSE DIFFUSE_TEXTURE OCCLUSION
; REFLECTION_PROBE MULTIPLY_REFLECTIONS DIRECTIONAL_RIM ENABLE_RIM_DIM DISTANCE_DARKENING MESH_PACKING FOG HEIGHT_FOG,
; ENABLE_BLOOM_FOG). The PS4's nearest variant adds an emission texture the material doesn't have (the default white): the
; fence glowed white. Written from that variant's compiled code (no emission; bloom alpha 0):
;   rim = saturate(1 + _RimOffset - dot(normalize(camera - world), n)) (per vertex on PC)
;   k = (max(distance - _RimCameraDistanceOffset, 0) _RimCameraDistanceScale + _RimScale) rim
;   s = saturate(_Smoothness - k _RimSmoothness); probe at reflect(view, n) with lod from s (not box projected)
;   probe = saturate(2 * sum of @probeChannel) _ReflectionProbeIntensity (1 + _Metallic (D - 1)) 2 (0.8 _Metallic + 0.2) (1 - k _RimDarkening)
;   D = _DiffuseTexture(uv _InputUvMultiplier ST) _Color; diffuse = sum over the 5 directional lights of max(dot(n, dir), 0) colour
;   lit = probe s + D max(_AmbientMultiplier _NominalDiffuseLevel, _AmbientMinimalValue) + D (1 - _Metallic) diffuse
;   lit *= 1 - saturate(sum((_DarkeningCenter - world)^2 0.0001 _DarkeningDirection.yzw) _DarkeningScale) _DarkeningIntensity
;   lit *= 1 + _OcclusionIntensity (_DirtTex(uv ST).r - 1); then the bloom fog (no emission suppression)
; NOISE_DITHERING's +-0.5/255 blue noise is left out.
; User data: _DiffuseTexture s[0:7], its sampler s[8:11], table s[12:13]: _DirtTex 0, the probe cubes 32, 64, _BloomPrePassTexture 96,
; their samplers 128-176, UnityPerCamera 192, __GLOBAL_CB__ 208. Inputs: param0 uv, param1 world, param2 fog screen position,
; param3 normal. Vertex program: fence.vert.ll.
`,
  dice: `; SimpleLit stand-in for Hip Hop Mixtape 2's floating dice (PC 1.47.0 Custom/SimpleLit with DIFFUSE DIFFUSE_TEXTURE BOTH_SIDES_DIFFUSE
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
`,
};
for (const [name, D] of [['fence', 0], ['dice', 1]]) {
  const body = `define amdgpu_ps void @main(<8 x i32> inreg %diT, <4 x i32> inreg %diS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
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
${D ? EMIT : DIRT}  ; diffuse from the directional lights
  %l1 = call <4 x float> @fenLight(i32 ${D}, <4 x i32> %cb, i32 0, float %nx, float %ny, float %nz, <4 x float> zeroinitializer)
  %l2 = call <4 x float> @fenLight(i32 ${D}, <4 x i32> %cb, i32 16, float %nx, float %ny, float %nz, <4 x float> %l1)
  %l3 = call <4 x float> @fenLight(i32 ${D}, <4 x i32> %cb, i32 32, float %nx, float %ny, float %nz, <4 x float> %l2)
  %l4 = call <4 x float> @fenLight(i32 ${D}, <4 x i32> %cb, i32 48, float %nx, float %ny, float %nz, <4 x float> %l3)
  %l5 = call <4 x float> @fenLight(i32 ${D}, <4 x i32> %cb, i32 64, float %nx, float %ny, float %nz, <4 x float> %l4)
${D ? "" : DARK}  %ft = call float @probeFog(i32 0, <4 x i32> %cb, <4 x float> %cp, float ${D ? "%exa" : "0.0"}, float %wx, float %wy, float %wz)
  %pi = call float @cbf(<4 x i32> %cb, i32 76)
  %met = call float @cbf(<4 x i32> %cb, i32 48)
  %mk0 = call float @llvm.fma.f32(float %met, float f(0.8), float f(0.2))
  %mk1 = fadd float %mk0, %mk0
  %mk = fmul float %mk1, %dark
  %r = call float @fenChan(<4 x i32> %cb, i32 0, <4 x float> %dif, <4 x float> %l5, <4 x float> %a6, float %pi, float %met, float %mk, float %smr, ${D ? "float 1.0, float 1.0, float %exa, float %boost" : "float %ddk, float %occ, float 0.0, float 0.0"})
  %g = call float @fenChan(<4 x i32> %cb, i32 1, <4 x float> %dif, <4 x float> %l5, <4 x float> %a6, float %pi, float %met, float %mk, float %smr, ${D ? "float 1.0, float 1.0, float %exa, float %boost" : "float %ddk, float %occ, float 0.0, float 0.0"})
  %b = call float @fenChan(<4 x i32> %cb, i32 2, <4 x float> %dif, <4 x float> %l5, <4 x float> %a6, float %pi, float %met, float %mk, float %smr, ${D ? "float 1.0, float 1.0, float %exa, float %boost" : "float %ddk, float %occ, float 0.0, float 0.0"})
  %c0 = insertelement <4 x float> undef, float %r, i32 0
  %c1 = insertelement <4 x float> %c0, float %g, i32 1
  %c2 = insertelement <4 x float> %c1, float %b, i32 2
  %c = insertelement <4 x float> %c2, float ${D ? "%al" : "0.0"}, i32 3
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
${D ? EMITCH : "  %r = fadd float %lo, 0.0\n"}  ret float %r
}
`;
  fs.writeFileSync(path.join(out, name + '.frag.ll'), HEAD[name] + '; ps4: ' + JSON.stringify(iface(D, D ? DICE : FENCE)) + '\n' + body);
}
