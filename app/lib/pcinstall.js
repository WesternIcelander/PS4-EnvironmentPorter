'use strict';
// Finding the user's Beat Saber PC install and telling whether the converter supports it.
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const VERSIONS = require('../../converter/data/pc-versions.json').versions;

const BUNDLE_DIR = 'Beat Saber_Data/StreamingAssets/aa/StandaloneWindows64';
// Paths without duplicates (Windows paths compare without case).
const uniq = list => { const seen = new Set(); return list.filter(p => { const k = process.platform === 'win32' ? p.toLowerCase() : p; if (seen.has(k)) return false; seen.add(k); return true; }); };
const isGameFolder = dir => { try { return fs.existsSync(path.join(dir, 'Beat Saber_Data', 'globalgamemanagers')) && fs.existsSync(path.join(dir, BUNDLE_DIR)); } catch { return false; } };

// Steam's own folder, from the registry (Windows), else the usual places.
function steamRoots() {
  const roots = [];
  if (process.platform === 'win32') for (const key of ['HKCU\\Software\\Valve\\Steam', 'HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam']) {
    try {
      const out = execFileSync('reg', ['query', key, '/v', key.startsWith('HKCU') ? 'SteamPath' : 'InstallPath'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      const m = /REG_SZ\s+(.+)/.exec(out); if (m) roots.push(m[1].trim());
    } catch { /* not there */ }
  }
  roots.push('C:/Program Files (x86)/Steam', 'C:/Program Files/Steam', path.join(require('os').homedir(), '.steam/steam'));
  return uniq(roots.map(r => path.resolve(r))).filter(r => fs.existsSync(r));
}

// Every Steam library folder (steamapps/libraryfolders.vdf lists them as "path" entries).
function steamLibraries() {
  const libs = new Set();
  for (const root of steamRoots()) {
    libs.add(root);
    try {
      const vdf = fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8');
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(path.resolve(m[1].replace(/\\\\/g, '\\')));
    } catch { /* no file */ }
  }
  return uniq([...libs]);
}

// Beat Saber folders found on this PC (Steam, and the Oculus/Meta PC app's usual places).
function findInstalls() {
  const found = [];
  for (const lib of steamLibraries()) found.push(path.join(lib, 'steamapps', 'common', 'Beat Saber'));
  for (const d of ['C:/Program Files/Oculus/Software/Software/hyperbolic-magnetism-beat-saber', 'C:/Program Files/Meta Horizon/Software/Software/hyperbolic-magnetism-beat-saber']) found.push(path.resolve(d));
  return uniq(found).filter(isGameFolder);
}

// The game version ("1.47.0_38915"), from PlayerSettings.bundleVersion in globalgamemanagers, and Unity's.
function gameVersion(dir) {
  const s = fs.readFileSync(path.join(dir, 'Beat Saber_Data', 'globalgamemanagers')).toString('latin1');
  const unity = (/\d{4}\.\d+\.\d+f\d+/.exec(s) || [null])[0];
  const version = (/\b1\.\d{1,3}\.\d{1,3}_\d+\b/.exec(s) || /\b1\.\d{1,3}\.\d{1,3}\b/.exec(s) || [null])[0];
  return { version, unity };
}

// { ok, folder, version, unity, known, missing: [bundle file names], message }.
function check(dir) {
  if (!isGameFolder(dir)) return { ok: false, folder: dir, message: 'This folder is not a Beat Saber PC install (Beat Saber_Data is missing).' };
  const { version, unity } = gameVersion(dir);
  const have = new Set(fs.readdirSync(path.join(dir, BUNDLE_DIR)));
  for (const v of VERSIONS) {
    const missing = v.bundles.filter(b => !have.has(b));
    if (!missing.length) return { ok: true, folder: dir, version, unity, known: v.version, message: `Beat Saber ${pretty(version)} found: supported.` };
  }
  const exact = VERSIONS.find(v => v.version === version);
  const supported = VERSIONS.map(v => pretty(v.version)).join(', ');
  const older = version && VERSIONS.every(v => compare(version, v.version) < 0);
  return { ok: false, folder: dir, version, unity,
    message: exact ? `Beat Saber ${pretty(version)} found, but some of its files are missing or changed. Let Steam verify the game's files (Library → Beat Saber → Properties → Installed Files), then try again.`
      : older ? `Beat Saber ${pretty(version)} found. It is older than the versions EnvironmentPorter supports (${supported}): update the game, then try again.`
        : `Beat Saber ${pretty(version)} found. This version isn't supported yet (supported: ${supported}). Look for a newer EnvironmentPorter.` };
}
// Compares "1.47.0_38915"-style versions.
function compare(a, b) {
  const pa = a.split(/[._]/).map(Number); const pb = b.split(/[._]/).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
const pretty = v => (v || 'of an unknown version').replace(/_(\d+)$/, ' (build $1)');

module.exports = { findInstalls, check, gameVersion, steamLibraries };
