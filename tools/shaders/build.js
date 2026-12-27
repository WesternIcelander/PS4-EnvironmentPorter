// Builds our PS4 GPU programs (shaders/) with LLVM in the build image into converter/data/ps4-shaders.json, which the
// converter ships: per program its code (base64), the registers it uses and the source's hash.
// - *.s: GCN assembly (vertex programs: they call the fetch shader, which IR can't express).
// - *.vert.ll: LLVM IR vertex programs; the fetch shader's VGPRs are the function's arguments, and the build puts the
//   call to it (s_swappc_b64 s[0:1], s[0:1]) in front of llc's code.
// - *.frag.ll: LLVM IR pixel programs. Each is built twice, as <name>.frag16 (colour exported as 16-bit pairs) and
//   <name>.frag32 (32-bit), by appending the matching @export(<4 x float>) definition.
// f(<number>) writes a float constant (LLVM wants floats that aren't exact in hex).
// IR programs get shaders/common.ll appended, and describe their interface on a "; ps4: {json}" line, stored with the
// code (inputs, constant buffers, textures: what converter/lib/ps4shader.js binds).
// - IR programs are also built as their stereo-instancing variant, <name>/stereo (stereo() below; @worldToClipStereo in
//   common.ll), which the converter puts under the STEREO_INSTANCING_ON keyword.
// node tools/shaders/build.js [--check]   (--check: exit 1 if the JSON is not up to date with the sources)
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { assemble, compile } = require('./asm');
const dir = path.join(__dirname, '../../shaders'), out = path.join(__dirname, '../../converter/data/ps4-shaders.json');
const EXPORT = {
  frag16: `
define internal void @export(<4 x float> %c) alwaysinline {
  %r = extractelement <4 x float> %c, i32 0
  %g = extractelement <4 x float> %c, i32 1
  %b = extractelement <4 x float> %c, i32 2
  %a = extractelement <4 x float> %c, i32 3
  %lo = call <2 x half> @llvm.amdgcn.cvt.pkrtz(float %r, float %g)
  %hi = call <2 x half> @llvm.amdgcn.cvt.pkrtz(float %b, float %a)
  call void @llvm.amdgcn.exp.compr.v2f16(i32 0, i32 15, <2 x half> %lo, <2 x half> %hi, i1 true, i1 true)
  ret void
}
declare <2 x half> @llvm.amdgcn.cvt.pkrtz(float, float)
declare void @llvm.amdgcn.exp.compr.v2f16(i32, i32, <2 x half>, <2 x half>, i1, i1)
`,
  frag32: `
define internal void @export(<4 x float> %c) alwaysinline {
  %r = extractelement <4 x float> %c, i32 0
  %g = extractelement <4 x float> %c, i32 1
  %b = extractelement <4 x float> %c, i32 2
  %a = extractelement <4 x float> %c, i32 3
  call void @llvm.amdgcn.exp.f32(i32 0, i32 15, float %r, float %g, float %b, float %a, i1 true, i1 true)
  ret void
}
`,
};
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const sources = fs.readdirSync(dir).filter(f => /\.(s|ll)$/.test(f) && f !== 'common.ll').sort();
const common = fs.readFileSync(path.join(dir, 'common.ll'), 'utf8');
const SWAPPC = Buffer.from('002180be', 'hex'); // s_swappc_b64 s[0:1], s[0:1]
let tmp = 0;
const fhex = x => { const d = Buffer.alloc(8); d.writeDoubleBE(Math.fround(Number(x))); return '0x' + d.toString('hex').toUpperCase(); };
const macros = src => src.replace(/\bf\(([-+0-9.eE]+)\)/g, (m, x) => fhex(x)).replace(/^(\s*)(%[\w.]+) = interp (%[\w.]+), (%[\w.]+), (\d+), (\d+)\s*$/gm, (m, sp, dst, ij, prim, attr, ch) => { const t = '%_m' + tmp++;
  return `${sp}${t}i = extractelement <2 x float> ${ij}, i32 0\n${sp}${t}j = extractelement <2 x float> ${ij}, i32 1\n` +
    `${sp}${t} = call float @llvm.amdgcn.interp.p1(float ${t}i, i32 ${ch}, i32 ${attr}, i32 ${prim})\n` +
    `${sp}${dst} = call float @llvm.amdgcn.interp.p2(float ${t}, float ${t}j, i32 ${ch}, i32 ${attr}, i32 ${prim})`; });
// The stereo variant of an IR program: the calls renamed to their stereo helpers, and the constant buffers the game's
// stereo programs bind (UnityStereoGlobals for UnityPerFrame; UnityPerCamera without _WorldSpaceCameraPos, whose stereo
// copy is in UnityStereoGlobals).
const stereo = (src, vertex) => {
  const fog = !vertex && (src.includes('@fogAmount(') || src.includes('@camPos('));
  let t = vertex
    ? src.replace(/@worldToClip\(<4 x i32> %frame, /g, '@worldToClipStereo(<4 x i32> %frame, i32 %v3, ').replace(/@exportPos\(<4 x float> (%\w+)\)/g, '@exportPosStereo(<4 x float> $1, i32 %v3)')
      .replace(/@fogParam\(/g, '@fogParamStereo(').replace(/@eyeIndex\(/g, '@eyeIndexStereo(')
    : src.replace(/@fogAmount\(/g, '@fogAmountStereo(').replace(/@camPos\(/g, '@camPosStereo(');
  if (vertex && /@worldToClip\(|@exportPos\(/.test(t)) throw new Error('stereo: a call left unrenamed');
  return t.replace(/^; ps4: (\{.*\})\s*$/m, (m, j) => { const x = JSON.parse(j);
    x.cbs = x.cbs.map(c => (c === 'UnityPerFrame' ? 'UnityStereoGlobals' : c === 'UnityPerCamera' ? (fog ? 'UnityStereoGlobals' : 'UnityPerCamera/stereo') : c));
    return '; ps4: ' + JSON.stringify({ ...x, stereo: true }); });
};
const iface = src => { const m = src.match(/^; ps4: (\{.*\})\s*$/m); return m ? JSON.parse(m[1]) : undefined; };
const outputsOf = f => { const n = f.endsWith('.frag.ll') ? Object.keys(EXPORT).map(k => f.replace(/\.frag\.ll$/, '.' + k)) : [f.replace(/\.(vert\.ll|s)$/, (m, x) => (x === 's' ? '' : '.vert'))];
  return f.endsWith('.ll') ? [...n, ...n.map(x => x + '/stereo')] : n; };
if (process.argv.includes('--check')) {
  const have = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
  const stale = sources.filter(f => { const src = fs.readFileSync(path.join(dir, f), 'utf8'); return outputsOf(f).some(n => !have[n] || have[n].source !== hash(src + common)); });
  if (stale.length) { console.error('out of date:', stale.join(', '), '- run node tools/shaders/build.js'); process.exit(1); }
  console.log('ps4-shaders.json is up to date'); process.exit(0);
}
const progs = {};
for (const f of sources) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  if (f.endsWith('.s')) {
    const text = src.replace(/;.*$/gm, '');
    const max = re => { let m = -1; for (const x of text.matchAll(re)) m = Math.max(m, Number(x[2] ?? x[1])); return m + 1; };
    const sgprs = Math.max(max(/\bs\[(\d+):(\d+)\]/g), max(/\bs(\d+)\b/g));
    const vgprs = Math.max(max(/\bv\[(\d+):(\d+)\]/g), max(/\bv(\d+)\b/g));
    const code = assemble(src); const name = f.replace(/\.s$/, '');
    progs[name] = { code: code.toString('base64'), sgprs, vgprs, iface: iface(src), source: hash(src + common) };
    console.log(name, code.length, 'bytes', sgprs, 'SGPRs', vgprs, 'VGPRs');
  } else if (f.endsWith('.vert.ll')) {
    for (const st of [false, true]) {
      const s2 = st ? stereo(src, true) : src;
      const r = compile(macros(s2) + macros(common)); const name = outputsOf(f)[0] + (st ? '/stereo' : ''); const code = Buffer.concat([SWAPPC, r.code]);
      progs[name] = { code: code.toString('base64'), sgprs: r.sgprs, vgprs: r.vgprs, iface: iface(s2), source: hash(src + common) };
      console.log(name, code.length, 'bytes', r.sgprs, 'SGPRs', r.vgprs, 'VGPRs');
    }
  } else if (f.endsWith('.frag.ll')) {
    for (const st of [false, true]) for (const [k, def] of Object.entries(EXPORT)) {
      const s2 = st ? stereo(src, false) : src;
      const r = compile(macros(s2) + macros(common) + def); const name = f.replace(/\.frag\.ll$/, '.' + k) + (st ? '/stereo' : '');
      progs[name] = { code: r.code.toString('base64'), sgprs: r.sgprs, vgprs: r.vgprs, iface: iface(s2), source: hash(src + common) };
      console.log(name, r.code.length, 'bytes', r.sgprs, 'SGPRs', r.vgprs, 'VGPRs');
    }
  } else throw new Error('unknown source kind: ' + f);
}
fs.writeFileSync(out, JSON.stringify(progs, null, 1) + '\n');
