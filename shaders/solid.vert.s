; Solid colour, vertex program: object position to clip space.
; ps4: {"stage":"vertex","inputs":[{"channel":0,"vgpr":4,"size":3}],"cbs":["UnityPerDraw","UnityPerFrame"],"exports":1}
; Inputs: s[0:1] fetch shader, s[2:3] vertex buffers, s[4:7] UnityPerDraw, s[8:11] UnityPerFrame; position in v[4:6].
; Matrices are column-major: column c at dwords 4c..4c+3.
s_swappc_b64 s[0:1], s[0:1]
s_buffer_load_dwordx16 s[12:27], s[4:7], 0x0        ; unity_ObjectToWorld
s_buffer_load_dwordx16 s[28:43], s[8:11], 0x44      ; unity_MatrixVP at 0x110
s_waitcnt vmcnt(0) lgkmcnt(0)
; world = ObjectToWorld * (position, 1)
v_mul_f32 v8, s12, v4
v_mac_f32 v8, s16, v5
v_mac_f32 v8, s20, v6
v_add_f32 v8, s24, v8
v_mul_f32 v9, s13, v4
v_mac_f32 v9, s17, v5
v_mac_f32 v9, s21, v6
v_add_f32 v9, s25, v9
v_mul_f32 v10, s14, v4
v_mac_f32 v10, s18, v5
v_mac_f32 v10, s22, v6
v_add_f32 v10, s26, v10
v_mul_f32 v11, s15, v4
v_mac_f32 v11, s19, v5
v_mac_f32 v11, s23, v6
v_add_f32 v11, s27, v11
; clip = MatrixVP * world
v_mul_f32 v12, s28, v8
v_mac_f32 v12, s32, v9
v_mac_f32 v12, s36, v10
v_mac_f32 v12, s40, v11
v_mul_f32 v13, s29, v8
v_mac_f32 v13, s33, v9
v_mac_f32 v13, s37, v10
v_mac_f32 v13, s41, v11
v_mul_f32 v14, s30, v8
v_mac_f32 v14, s34, v9
v_mac_f32 v14, s38, v10
v_mac_f32 v14, s42, v11
v_mul_f32 v15, s31, v8
v_mac_f32 v15, s35, v9
v_mac_f32 v15, s39, v10
v_mac_f32 v15, s43, v11
exp pos0 v12, v13, v14, v15 done
v_mov_b32 v0, 0
exp param0 v0, v0, v0, v0
s_endpgm
