; Textured, pixel program: _MainTex(uv * _MainTex_ST.xy + _MainTex_ST.zw) * _Color.
; User data: s[0:7] _MainTex, s[8:11] its sampler, s[12:15] __GLOBAL_CB__; s16 the primitive mask (m0 for interp).
; ps4: {"stage":"pixel","textures":["_MainTex"],"cbs":[{"name":"__GLOBAL_CB__","size":32,"members":[{"name":"_Color","cols":4,"offset":0},{"name":"_MainTex_ST","cols":4,"offset":16}]}],"inputs":1}
define amdgpu_ps void @main(<8 x i32> inreg %tex, <4 x i32> inreg %samp, <4 x i32> inreg %cb, i32 inreg %prim, <2 x i32> %psample, <2 x float> %ij) #0 {
  %u = interp %ij, %prim, 0, 0
  %v = interp %ij, %prim, 0, 1
  %col = call <4 x float> @llvm.amdgcn.s.buffer.load.v4f32(<4 x i32> %cb, i32 0, i32 0)
  %st = call <4 x float> @llvm.amdgcn.s.buffer.load.v4f32(<4 x i32> %cb, i32 16, i32 0)
  %sx = extractelement <4 x float> %st, i32 0
  %sy = extractelement <4 x float> %st, i32 1
  %sz = extractelement <4 x float> %st, i32 2
  %sw = extractelement <4 x float> %st, i32 3
  %uu = call float @llvm.fma.f32(float %u, float %sx, float %sz)
  %vv = call float @llvm.fma.f32(float %v, float %sy, float %sw)
  %t = call <4 x float> @sample2d(<8 x i32> %tex, <4 x i32> %samp, float %uu, float %vv)
  %c = fmul <4 x float> %t, %col
  call void @export(<4 x float> %c)
  ret void
}
