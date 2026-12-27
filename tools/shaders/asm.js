// Assembles GFX7 (PS4) code with LLVM in the build image: assemble(src) for GCN assembly, compile(ir) for LLVM IR.
// Both return { code: .text bytes, ... }. Dev-time only: what the converter ships is the output of our own sources.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
function inDocker(files, script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gcnasm'));
  for (const [n, s] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), s);
  try {
    execFileSync('docker', ['run', '--rm', '-v', dir.replace(/\\/g, '/') + ':/w', 'ps4-goldhen-build', 'sh', '-c', script],
      { env: { ...process.env, MSYS_NO_PATHCONV: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = {}; for (const n of fs.readdirSync(dir)) out[n] = fs.readFileSync(path.join(dir, n)); return out;
  } catch (e) { throw new Error('LLVM: ' + (e.stderr || e.message).toString()); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const TEXT = 'llvm-objcopy-18 -O binary --only-section=.text /w/a.o /w/a.bin';
function assemble(src) {
  return inDocker({ 'a.s': src }, 'llvm-mc-18 -arch=amdgcn -mcpu=bonaire -filetype=obj /w/a.s -o /w/a.o && ' + TEXT)['a.bin'];
}
// LLVM IR -> code plus the register counts llc reports (NumSgprs counts VCC) and its assembly listing.
function compile(ir) {
  const llc = 'llc-18 -march=amdgcn -mcpu=bonaire -O2';
  const r = inDocker({ 'a.ll': ir }, `${llc} /w/a.ll -o /w/a.lst && ${llc} -filetype=obj /w/a.ll -o /w/a.o && ` + TEXT);
  const lst = r['a.lst'].toString(); const num = k => Number((lst.match(new RegExp('; ' + k + ': (\\d+)')) || [])[1]);
  if (num('ScratchSize') !== 0) {
    const keep = path.join(os.tmpdir(), 'gcn-scratch.lst'); fs.writeFileSync(keep, lst);
    throw new Error('program needs scratch memory (listing: ' + keep + ')');
  }
  return { code: r['a.bin'], sgprs: num('NumSgprs'), vgprs: num('NumVgprs'), listing: lst };
}
module.exports = { assemble, compile };
