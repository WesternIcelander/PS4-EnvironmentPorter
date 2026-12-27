// Writes shaders/probelit*.frag.ll, the probe-lit pixel programs (Halloween2), from one template: node tools/shaders/probelit.js
// Then build with tools/shaders/build.js. Each wrapper only picks its textures and the flags of @probeLitColor and @probeFog
// (common.ll).
const fs=require('fs');
const M=[['_Color',4,0],['_EmissionTexColor',4,16],['_NominalDiffuseLevel',3,32],['_Smoothness',1,44],['_Metallic',1,48],['_AmbientMultiplier',1,52],['_AmbientMinimalValue',1,56],['_EmissionBrightness',1,60],['_EmissionTexBloomIntensity',1,64],['_EmissionTexWhiteboostMultiplier',1,68],['_EmissionMaskIntensity',1,72],['_ReflectionProbeIntensity',1,76],['_ReflectionProbeGrayscale',1,80],['_ColoredMetalMultiplier',1,84],['_WhiteOffset',1,88],['_BaseColorBoost',1,92],['_BaseColorBoostThreshold',1,96],...'ABCDEF'.split('').map((c,i)=>['_LightProbeLightBakeId'+c,4,112+16*i]),['_FogStartOffset',1,208],['_FogScale',1,212],['_EmissionFogSuppression',1,216],['_CustomFogAttenuation',1,220],['_CustomFogOffset',1,224],['_FogHeightScale',1,228],['_FogHeightOffset',1,232],['_CustomFogHeightFogStartY',1,236],['_CustomFogHeightFogHeight',1,240],['_FogSoften',1,244],['_FogSoftenOffset',1,248]];
const CB={name:'__GLOBAL_CB__',size:256,members:M.map(([name,cols,offset])=>({name,cols,offset}))};
const V=[
 ['probelit',1,1,0,"with a white-boosted emission through an added mask (EMISSION_MASK _MASKBLEND_ADD _EMISSIONCOLORTYPE_WHITEBOOST; Halloween2's trees and pumpkins)"],
 ['probelitflat',0,0,0,"with a plain emission (Halloween2's house, MESH_PACKING)"],
 ['probelitlight',2,1,1,"with a white-boosted emission through a multiplied mask and depth-softened height fog (EMISSION_MASK _EMISSIONCOLORTYPE_MAINEFFECT HEIGHT_FOG_DEPTH_SOFTEN; Halloween2's pumpkin faces)"],
 ['probelitflatsoft',0,0,1,"with a plain emission and depth-softened height fog (HEIGHT_FOG_DEPTH_SOFTEN; the pumpkin faces' bloom)"],
];
for(const [name,mask,wb,soft,what] of V){
 const tex=['_EmissionTex',...(mask?['_EmissionMask']:[]),{name:'_ReflectionProbeTexture1',dim:4},{name:'_ReflectionProbeTexture2',dim:4},'_BloomPrePassTexture'];
 const rest=tex.slice(1).map(t=>t.name||t);const n=rest.length;
 const off=i=>i*32, soff=i=>n*32+i*16, cam=n*32+n*16, cb=cam+16;
 const L=[];
 L.push(`; SimpleLit stand-in lit by the baked reflection probe (PC 1.47.0 Custom/SimpleLit with REFLECTION_PROBE`);
 L.push(`; _PROBE_CALCULATION_PRECISE OCCLUSION_BEFORE_EMISSION _OCCLUSION_SOURCE_MPM_B _EMISSIONTEXTURE_SIMPLE _EMISSION_ALPHA_SOURCE_COPY_EMISSION`);
 L.push(`; HEIGHT_FOG ENABLE_BLOOM_FOG), ${what}.`);
 L.push(`; Written from that variant's compiled code: @probeLight, @probeLitColor (mask ${mask}, white boost ${wb}) and @probeFog (soften ${soft}) in`);
 L.push(`; common.ll, then the bloom fog. Generated with the other probelit*.frag.ll from one template; keep them alike.`);
 L.push(`; User data: _EmissionTex s[0:7], its sampler s[8:11], table pointer s[12:13]: ${rest.map((t,i)=>t+' '+off(i)).join(', ')}, their samplers ${soff(0)}-${soff(n-1)},`);
 L.push(`; UnityPerCamera ${cam}, __GLOBAL_CB__ ${cb}. Inputs: param0 emission and mask uv, param1 world position, param2 fog screen position, param3 world normal.`);
 L.push(`; ps4: ${JSON.stringify({stage:'pixel',textures:tex,inputs:4,cbs:['UnityPerCamera',CB]})}`);
 L.push(`define amdgpu_ps void @main(<8 x i32> inreg %emT, <4 x i32> inreg %emS, ptr addrspace(4) inreg %tab, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {`);
 const vars=mask?['maT','p1T','p2T','bT']:['p1T','p2T','bT'];
 vars.forEach((v,i)=>L.push(`  %${v} = call <8 x i32> @tableTex(ptr addrspace(4) %tab, i32 ${off(i)})`));
 vars.forEach((v,i)=>L.push(`  %${v.replace('T','S')} = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 ${soff(i)})`));
 L.push(`  %cam = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 ${cam})`,`  %cb = call <4 x i32> @table4(ptr addrspace(4) %tab, i32 ${cb})`);
 if(!mask) L.push(`  %maT = bitcast <8 x i32> %emT to <8 x i32>`,`  %maS = bitcast <4 x i32> %emS to <4 x i32>`);
 for(const [v,a,c] of [['eu',0,0],['ev',0,1],['mu',0,2],['mv',0,3],['wx',1,0],['wy',1,1],['wz',1,2],['nx',3,0],['ny',3,1],['nz',3,2],['fu',2,0],['fv',2,1],['fw',2,3]]) L.push(`  %${v} = interp %ij, %prim, ${a}, ${c}`);
 L.push(`  %cp = call <4 x float> @camPos(<4 x i32> %cam)`);
 L.push(`  %l = call <4 x float> @probeLight(<4 x i32> %cb, <4 x float> %cp, <8 x i32> %p1T, <4 x i32> %p1S, <8 x i32> %p2T, <4 x i32> %p2S, float %wx, float %wy, float %wz, float %nx, float %ny, float %nz)`);
 L.push(`  %c = call <4 x float> @probeLitColor(i32 ${mask}, i32 ${wb}, <4 x i32> %cb, <4 x float> %l, <8 x i32> %emT, <4 x i32> %emS, <8 x i32> %maT, <4 x i32> %maS, float %eu, float %ev, float %mu, float %mv)`);
 L.push(`  %xa = call float @probeXa(i32 ${mask}, <4 x i32> %cb, <8 x i32> %emT, <4 x i32> %emS, <8 x i32> %maT, <4 x i32> %maS, float %eu, float %ev, float %mu, float %mv)`);
 L.push(`  %ft = call float @probeFog(i32 ${soft}, <4 x i32> %cb, <4 x float> %cp, float %xa, float %wx, float %wy, float %wz)`);
 L.push(`  %fogged = call <4 x float> @bloomFog(<4 x float> %c, float %ft, <8 x i32> %bT, <4 x i32> %bS, float %fu, float %fv, float %fw)`);
 L.push(`  call void @export(<4 x float> %fogged)`,`  ret void`,`}`);
 fs.writeFileSync(require('path').join(__dirname,'../../shaders',name+'.frag.ll'),L.join('\n')+'\n');
}
