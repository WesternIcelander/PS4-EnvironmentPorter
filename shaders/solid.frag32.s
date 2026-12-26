; Solid colour, pixel program, colour exported as 32-bit values. s[0:3]: __GLOBAL_CB__ with _Color at 0.
; ps4: {"stage":"pixel","cbs":[{"name":"__GLOBAL_CB__","size":16,"members":[{"name":"_Color","cols":4,"offset":0}]}],"inputs":0}
s_buffer_load_dwordx4 s[4:7], s[0:3], 0x0
s_waitcnt lgkmcnt(0)
v_mov_b32 v0, s4
v_mov_b32 v1, s5
v_mov_b32 v2, s6
v_mov_b32 v3, s7
exp mrt0 v0, v1, v2, v3 done vm
s_endpgm
