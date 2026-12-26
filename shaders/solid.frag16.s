; Solid colour, pixel program, colour exported as 16-bit pairs. s[0:3]: __GLOBAL_CB__ with _Color at 0.
; ps4: {"stage":"pixel","cbs":[{"name":"__GLOBAL_CB__","size":16,"members":[{"name":"_Color","cols":4,"offset":0}]}],"inputs":0}
s_buffer_load_dwordx4 s[4:7], s[0:3], 0x0
s_waitcnt lgkmcnt(0)
v_mov_b32 v0, s5
v_mov_b32 v1, s7
v_cvt_pkrtz_f16_f32 v0, s4, v0
v_cvt_pkrtz_f16_f32 v1, s6, v1
exp mrt0 v0, v0, v1, v1 done compr vm
s_endpgm
