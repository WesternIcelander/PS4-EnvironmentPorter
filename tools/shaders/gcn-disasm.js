// A small GCN GFX7 (Sea Islands, the PS4's GPU) disassembler for reading shader programs: the instruction classes and
// opcodes the PS4's shaders use, written from AMD's Sea Islands ISA reference. Unknown opcodes print as their class and
// number. LLVM assembles GFX7 but can't disassemble it.
'use strict';
const SOP2 = ['s_add_u32', 's_sub_u32', 's_add_i32', 's_sub_i32', 's_addc_u32', 's_subb_u32', 's_min_i32', 's_min_u32', 's_max_i32', 's_max_u32', 's_cselect_b32', 's_cselect_b64', , , 's_and_b32', 's_and_b64', 's_or_b32', 's_or_b64', 's_xor_b32', 's_xor_b64', 's_andn2_b32', 's_andn2_b64', 's_orn2_b32', 's_orn2_b64', 's_nand_b32', 's_nand_b64', 's_nor_b32', 's_nor_b64', 's_xnor_b32', 's_xnor_b64', 's_lshl_b32', 's_lshl_b64', 's_lshr_b32', 's_lshr_b64', 's_ashr_i32', 's_ashr_i64', 's_bfm_b32', 's_bfm_b64', 's_mul_i32', 's_bfe_u32', 's_bfe_i32', 's_bfe_u64', 's_bfe_i64', 's_cbranch_g_fork', 's_absdiff_i32'];
const SOP1 = { 3: 's_mov_b32', 4: 's_mov_b64', 5: 's_cmov_b32', 6: 's_cmov_b64', 7: 's_not_b32', 8: 's_not_b64', 9: 's_wqm_b32', 10: 's_wqm_b64', 11: 's_brev_b32', 31: 's_getpc_b64', 32: 's_setpc_b64', 33: 's_swappc_b64', 34: 's_rfe_b64', 36: 's_and_saveexec_b64', 37: 's_or_saveexec_b64', 38: 's_xor_saveexec_b64', 39: 's_andn2_saveexec_b64' };
const SOPP = { 0: 's_nop', 1: 's_endpgm', 2: 's_branch', 4: 's_cbranch_scc0', 5: 's_cbranch_scc1', 6: 's_cbranch_vccz', 7: 's_cbranch_vccnz', 8: 's_cbranch_execz', 9: 's_cbranch_execnz', 10: 's_barrier', 12: 's_waitcnt', 13: 's_sethalt', 14: 's_sleep', 15: 's_setprio', 16: 's_sendmsg' };
const SOPC = ['s_cmp_eq_i32', 's_cmp_lg_i32', 's_cmp_gt_i32', 's_cmp_ge_i32', 's_cmp_lt_i32', 's_cmp_le_i32', 's_cmp_eq_u32', 's_cmp_lg_u32', 's_cmp_gt_u32', 's_cmp_ge_u32', 's_cmp_lt_u32', 's_cmp_le_u32', 's_bitcmp0_b32', 's_bitcmp1_b32', 's_bitcmp0_b64', 's_bitcmp1_b64', 's_setvskip'];
const SOPK = ['s_movk_i32', , 's_cmovk_i32', 's_cmpk_eq_i32', 's_cmpk_lg_i32', 's_cmpk_gt_i32', 's_cmpk_ge_i32', 's_cmpk_lt_i32', 's_cmpk_le_i32', 's_cmpk_eq_u32', 's_cmpk_lg_u32', 's_cmpk_gt_u32', 's_cmpk_ge_u32', 's_cmpk_lt_u32', 's_cmpk_le_u32', 's_addk_i32', 's_mulk_i32'];
const SMRD = { 0: ['s_load_dword', 1], 1: ['s_load_dwordx2', 2], 2: ['s_load_dwordx4', 4], 3: ['s_load_dwordx8', 8], 4: ['s_load_dwordx16', 16], 8: ['s_buffer_load_dword', 1], 9: ['s_buffer_load_dwordx2', 2], 10: ['s_buffer_load_dwordx4', 4], 11: ['s_buffer_load_dwordx8', 8], 12: ['s_buffer_load_dwordx16', 16], 30: ['s_memtime', 2], 31: ['s_dcache_inv', 0] };
const VOP2 = ['v_cndmask_b32', 'v_readlane_b32', 'v_writelane_b32', 'v_add_f32', 'v_sub_f32', 'v_subrev_f32', 'v_mac_legacy_f32', 'v_mul_legacy_f32', 'v_mul_f32', 'v_mul_i32_i24', 'v_mul_hi_i32_i24', 'v_mul_u32_u24', 'v_mul_hi_u32_u24', 'v_min_legacy_f32', 'v_max_legacy_f32', 'v_min_f32', 'v_max_f32', 'v_min_i32', 'v_max_i32', 'v_min_u32', 'v_max_u32', 'v_lshr_b32', 'v_lshrrev_b32', 'v_ashr_i32', 'v_ashrrev_i32', 'v_lshl_b32', 'v_lshlrev_b32', 'v_and_b32', 'v_or_b32', 'v_xor_b32', 'v_bfm_b32', 'v_mac_f32', 'v_madmk_f32', 'v_madak_f32', 'v_bcnt_u32_b32', 'v_mbcnt_lo_u32_b32', 'v_mbcnt_hi_u32_b32', 'v_add_i32', 'v_sub_i32', 'v_subrev_i32', 'v_addc_u32', 'v_subb_u32', 'v_subbrev_u32', 'v_ldexp_f32', 'v_cvt_pkaccum_u8_f32', 'v_cvt_pknorm_i16_f32', 'v_cvt_pknorm_u16_f32', 'v_cvt_pkrtz_f16_f32', 'v_cvt_pk_u16_u32', 'v_cvt_pk_i16_i32'];
const VOP1 = { 0: 'v_nop', 1: 'v_mov_b32', 2: 'v_readfirstlane_b32', 5: 'v_cvt_f32_i32', 6: 'v_cvt_f32_u32', 7: 'v_cvt_u32_f32', 8: 'v_cvt_i32_f32', 10: 'v_cvt_f16_f32', 11: 'v_cvt_f32_f16', 12: 'v_cvt_rpi_i32_f32', 13: 'v_cvt_flr_i32_f32', 17: 'v_cvt_f32_ubyte0', 18: 'v_cvt_f32_ubyte1', 19: 'v_cvt_f32_ubyte2', 20: 'v_cvt_f32_ubyte3', 32: 'v_fract_f32', 33: 'v_trunc_f32', 34: 'v_ceil_f32', 35: 'v_rndne_f32', 36: 'v_floor_f32', 37: 'v_exp_f32', 38: 'v_log_clamp_f32', 39: 'v_log_f32', 40: 'v_rcp_clamp_f32', 41: 'v_rcp_legacy_f32', 42: 'v_rcp_f32', 43: 'v_rcp_iflag_f32', 44: 'v_rsq_clamp_f32', 45: 'v_rsq_legacy_f32', 46: 'v_rsq_f32', 51: 'v_sqrt_f32', 53: 'v_sin_f32', 54: 'v_cos_f32', 55: 'v_not_b32', 56: 'v_bfrev_b32', 57: 'v_ffbh_u32', 58: 'v_ffbl_b32', 59: 'v_ffbh_i32', 64: 'v_movreld_b32', 65: 'v_movrels_b32', 66: 'v_movrelsd_b32' };
const VOP3ONLY = { 320: 'v_mad_legacy_f32', 321: 'v_mad_f32', 322: 'v_mad_i32_i24', 323: 'v_mad_u32_u24', 324: 'v_cubeid_f32', 325: 'v_cubesc_f32', 326: 'v_cubetc_f32', 327: 'v_cubema_f32', 328: 'v_bfe_u32', 329: 'v_bfe_i32', 330: 'v_bfi_b32', 331: 'v_fma_f32', 334: 'v_alignbit_b32', 335: 'v_alignbyte_b32', 337: 'v_min3_f32', 338: 'v_min3_i32', 339: 'v_min3_u32', 340: 'v_max3_f32', 341: 'v_max3_i32', 342: 'v_max3_u32', 343: 'v_med3_f32', 344: 'v_med3_i32', 345: 'v_med3_u32', 357: 'v_mul_lo_u32', 358: 'v_mul_hi_u32', 359: 'v_mul_lo_i32', 360: 'v_mul_hi_i32' };
const CMPF = ['f', 'lt', 'eq', 'le', 'gt', 'lg', 'ge', 'o', 'u', 'nge', 'nlg', 'ngt', 'nle', 'neq', 'nlt', 'tru'];
const CMPI = ['f', 'lt', 'eq', 'le', 'gt', 'ne', 'ge', 't'];
function vopc(op) {
  if (op < 0x20) return `v_cmp${op & 0x10 ? 'x' : ''}_${CMPF[op & 15]}_f32`;
  if (op >= 0x80 && op < 0x100) { const t = ['i32', , 'i64', , 'u32', , 'u64'][(op - 0x80) >> 4]; return `v_cmp${op & 8 ? 'x' : ''}_${CMPI[op & 7]}_${t || '?'}`; }
  return 'vopc_' + op;
}
const MUBUF = ['buffer_load_format_x', 'buffer_load_format_xy', 'buffer_load_format_xyz', 'buffer_load_format_xyzw', 'buffer_store_format_x', 'buffer_store_format_xy', 'buffer_store_format_xyz', 'buffer_store_format_xyzw', 'buffer_load_ubyte', 'buffer_load_sbyte', 'buffer_load_ushort', 'buffer_load_sshort', 'buffer_load_dword', 'buffer_load_dwordx2', 'buffer_load_dwordx4', 'buffer_load_dwordx3', 'buffer_store_byte', , 'buffer_store_short', , 'buffer_store_dword', 'buffer_store_dwordx2', 'buffer_store_dwordx4', 'buffer_store_dwordx3'];
const MIMG = { 0: 'image_load', 1: 'image_load_mip', 8: 'image_store', 14: 'image_get_resinfo', 32: 'image_sample', 33: 'image_sample_cl', 34: 'image_sample_d', 36: 'image_sample_l', 37: 'image_sample_b', 39: 'image_sample_lz', 40: 'image_sample_c', 44: 'image_sample_c_l', 45: 'image_sample_c_b', 47: 'image_sample_c_lz', 48: 'image_sample_o', 52: 'image_sample_l_o', 55: 'image_sample_lz_o', 64: 'image_gather4' };
const INLINE = { 240: '0.5', 241: '-0.5', 242: '1.0', 243: '-1.0', 244: '2.0', 245: '-2.0', 246: '4.0', 247: '-4.0' };
const SPECIAL = { 106: 'vcc_lo', 107: 'vcc_hi', 124: 'm0', 126: 'exec_lo', 127: 'exec_hi', 251: 'vccz', 252: 'execz', 253: 'scc' };
const f32 = u => { const b = Buffer.alloc(4); b.writeUInt32LE(u >>> 0); const f = b.readFloatLE(0); return Number.isFinite(f) && Math.abs(f) > 1e-6 && Math.abs(f) < 1e7 ? ` (${+f.toPrecision(6)})` : ''; };
function src(s, lit) {
  if (s < 104) return 's' + s; if (s in SPECIAL) return SPECIAL[s]; if (s === 128) return '0';
  if (s >= 129 && s <= 192) return String(s - 128); if (s >= 193 && s <= 208) return String(192 - s);
  if (s in INLINE) return INLINE[s]; if (s === 255) return '0x' + (lit >>> 0).toString(16) + f32(lit); if (s >= 256) return 'v' + (s - 256); return '?' + s;
}
const sreg = (base, n) => n <= 1 ? 's' + base : `s[${base}:${base + n - 1}]`;
const vreg = (base, n) => n <= 1 ? 'v' + base : `v[${base}:${base + n - 1}]`;
const EXPT = t => t < 8 ? 'mrt' + t : t === 8 ? 'mrtz' : t === 9 ? 'null' : t >= 12 && t < 16 ? 'pos' + (t - 12) : t >= 32 && t < 64 ? 'param' + (t - 32) : 'tgt' + t;

// One instruction at p: { n (bytes), text }.
function decode(b, p) {
  const w = b.readUInt32LE(p) >>> 0, w2 = p + 4 < b.length ? b.readUInt32LE(p + 4) >>> 0 : 0;
  const top6 = w >>> 26;
  if ((w >>> 23) === 0x17d) { const op = (w >>> 8) & 0xff, s0 = w & 0xff, d = (w >>> 16) & 0x7f; return { n: s0 === 255 ? 8 : 4, text: `${SOP1[op] || 'sop1_' + op} ${src(d)}, ${src(s0, w2)}` }; }
  if ((w >>> 23) === 0x17e) { const op = (w >>> 16) & 0x7f, s0 = w & 0xff, s1 = (w >>> 8) & 0xff; return { n: s0 === 255 || s1 === 255 ? 8 : 4, text: `${SOPC[op] || 'sopc_' + op} ${src(s0, w2)}, ${src(s1, w2)}` }; }
  if ((w >>> 23) === 0x17f) {
    const op = (w >>> 16) & 0x7f, k = w & 0xffff; let a = String(k);
    if (op === 12) a = `vmcnt(${k & 15}) expcnt(${(k >> 4) & 7}) lgkmcnt(${(k >> 8) & 31})`;
    if (op >= 2 && op <= 9) a = '+' + (((k << 16) >> 16) * 4 + 4);
    return { n: 4, text: `${SOPP[op] || 'sopp_' + op} ${op === 1 ? '' : a}` };
  }
  if ((w >>> 28) === 0xb) { const op = (w >>> 23) & 31, d = (w >>> 16) & 0x7f; return { n: 4, text: `${SOPK[op] || 'sopk_' + op} ${src(d)}, 0x${(w & 0xffff).toString(16)}` }; }
  if ((w >>> 30) === 2) { const op = (w >>> 23) & 0x7f, d = (w >>> 16) & 0x7f, s0 = w & 0xff, s1 = (w >>> 8) & 0xff; return { n: s0 === 255 || s1 === 255 ? 8 : 4, text: `${SOP2[op] || 'sop2_' + op} ${src(d)}, ${src(s0, w2)}, ${src(s1, w2)}` }; }
  if ((w >>> 27) === 0x18) {
    const op = (w >>> 22) & 31, d = (w >>> 15) & 0x7f, base = ((w >>> 9) & 0x3f) * 2, imm = (w >>> 8) & 1, off = w & 0xff; const [name, n] = SMRD[op] || ['smrd_' + op, 1];
    const lit = !imm && off === 255; const o = imm ? '0x' + (off * 4).toString(16) + ' (dword ' + off + ')' : lit ? '0x' + w2.toString(16) : src(off);
    return { n: lit ? 8 : 4, text: `${name} ${sreg(d, n)}, ${sreg(base, name.includes('buffer') ? 4 : 2)}, ${o}` };
  }
  if ((w >>> 25) === 0x3f) { const op = (w >>> 9) & 0xff, d = (w >>> 17) & 0xff, s0 = w & 0x1ff; return { n: s0 === 255 ? 8 : 4, text: `${VOP1[op] || 'vop1_' + op} v${d}, ${src(s0, w2)}` }; }
  if ((w >>> 25) === 0x3e) { const op = (w >>> 17) & 0xff, s0 = w & 0x1ff, v1 = (w >>> 9) & 0xff; return { n: s0 === 255 ? 8 : 4, text: `${vopc(op)} vcc, ${src(s0, w2)}, v${v1}` }; }
  if ((w >>> 31) === 0) {
    const op = (w >>> 25) & 0x3f, d = (w >>> 17) & 0xff, s0 = w & 0x1ff, v1 = (w >>> 9) & 0xff; const k = op === 32 || op === 33;
    return { n: s0 === 255 || k ? 8 : 4, text: `${VOP2[op] || 'vop2_' + op} v${d}, ${src(s0, w2)}, v${v1}${k ? ', 0x' + w2.toString(16) + f32(w2) : ''}${op === 0 ? ', vcc' : ''}` };
  }
  if (top6 === 0x32) { const d = (w >>> 18) & 0xff, op = (w >>> 16) & 3, attr = (w >>> 10) & 0x3f, ch = (w >>> 8) & 3, vs = w & 0xff; return { n: 4, text: `${['v_interp_p1_f32', 'v_interp_p2_f32', 'v_interp_mov_f32'][op]} v${d}, ${op === 2 ? ['p10', 'p20', 'p0'][vs] || vs : 'v' + vs}, attr${attr}.${'xyzw'[ch]}` }; }
  if (top6 === 0x34) {
    const op = (w >>> 17) & 0x1ff, d = w & 0xff, abs = (w >>> 8) & 7, clamp = (w >>> 11) & 1;
    const s = [w2 & 0x1ff, (w2 >>> 9) & 0x1ff, (w2 >>> 18) & 0x1ff], neg = (w2 >>> 29) & 7, omod = (w2 >>> 27) & 3;
    let name, nsrc = 2, dst = 'v' + d;
    if (op < 256) { name = vopc(op); dst = src(d); }
    else if (op < 320) { name = VOP2[op - 256] || 'vop2_' + (op - 256); if (op - 256 === 0) nsrc = 3; }
    else if (op < 384) { name = VOP3ONLY[op] || 'vop3_' + op; nsrc = 3; if (op >= 357) nsrc = 2; }
    else { name = VOP1[op - 384] || 'vop1_' + (op - 384); nsrc = 1; }
    const ops = s.slice(0, nsrc).map((x, i) => { let t = src(x); if (abs >> i & 1) t = `|${t}|`; if (neg >> i & 1) t = '-' + t; return t; });
    return { n: 8, text: `${name}_e64 ${dst}, ${ops.join(', ')}${clamp ? ' clamp' : ''}${omod ? ' omod' + omod : ''}` };
  }
  if (top6 === 0x38 || top6 === 0x3a) {
    const mt = top6 === 0x3a; const op = mt ? (w >>> 16) & 7 : (w >>> 18) & 0x7f; const off = w & 0xfff, offen = (w >>> 12) & 1, idxen = (w >>> 13) & 1, glc = (w >>> 14) & 1, a64 = (w >>> 15) & 1;
    const va = w2 & 0xff, vd = (w2 >>> 8) & 0xff, rs = ((w2 >>> 16) & 31) * 4, so = (w2 >>> 24) & 0xff;
    const name = mt ? ['tbuffer_load_format_x', 'tbuffer_load_format_xy', 'tbuffer_load_format_xyz', 'tbuffer_load_format_xyzw', 'tbuffer_store_format_x', 'tbuffer_store_format_xy', 'tbuffer_store_format_xyz', 'tbuffer_store_format_xyzw'][op] : (MUBUF[op] || 'mubuf_' + op);
    const nd = /xyzw|x4/.test(name) ? 4 : /xyz|x3/.test(name) ? 3 : /xy|x2/.test(name) ? 2 : 1;
    const fmt = mt ? ` dfmt:${(w >>> 19) & 15} nfmt:${(w >>> 23) & 7}` : '';
    return { n: 8, text: `${name} ${vreg(vd, nd)}, ${offen || idxen ? 'v' + va : 'off'}, ${sreg(rs, 4)}, ${src(so)}${idxen ? ' idxen' : ''}${offen ? ' offen' : ''}${off ? ' offset:' + off : ''}${glc ? ' glc' : ''}${a64 ? ' addr64' : ''}${fmt}` };
  }
  if (top6 === 0x3c) {
    const op = (w >>> 18) & 0x7f, dmask = (w >>> 8) & 15; const va = w2 & 0xff, vd = (w2 >>> 8) & 0xff, rs = ((w2 >>> 16) & 31) * 4, ss = ((w2 >>> 21) & 31) * 4;
    const nd = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4][dmask];
    return { n: 8, text: `${MIMG[op] || 'mimg_' + op} ${vreg(vd, nd)}, v${va}.., ${sreg(rs, 8)}, ${sreg(ss, 4)} dmask:0x${dmask.toString(16)}` };
  }
  if (top6 === 0x3e) {
    const en = w & 15, tgt = (w >>> 4) & 0x3f, compr = (w >>> 10) & 1, done = (w >>> 11) & 1, vm = (w >>> 12) & 1;
    const v = [w2 & 0xff, (w2 >>> 8) & 0xff, (w2 >>> 16) & 0xff, (w2 >>> 24) & 0xff].map((x, i) => (en >> i & 1) ? 'v' + x : 'off');
    return { n: 8, text: `exp ${EXPT(tgt)} ${v.join(', ')}${compr ? ' compr' : ''}${done ? ' done' : ''}${vm ? ' vm' : ''}` };
  }
  if (top6 === 0x36) return { n: 8, text: 'ds_' + ((w >>> 18) & 0xff) };
  return { n: 4, text: '.long 0x' + w.toString(16) };
}
// Disassembles code (a Buffer) up to and including s_endpgm.
function disassemble(code) {
  const out = [];
  for (let p = 0; p < code.length;) { const d = decode(code, p); out.push(`${p.toString(16).padStart(4, '0')}: ${d.text}`); if (d.text.startsWith('s_endpgm')) break; p += d.n; }
  return out.join('\n');
}
module.exports = { decode, disassemble };
