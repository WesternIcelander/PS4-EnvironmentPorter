'use strict';
// Finding the user's Beat Saber PC install and telling whether the converter supports it.
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const VERSIONS = require('../../converter/data/pc-versions.json').versions;
const ENVIRONMENTS = require('./environments');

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

// Which of the environments this install has: its Addressables catalog lists each scene by path.
function availableEnvironments(dir) {
  let catalog = '';
  try { catalog = fs.readFileSync(path.join(dir, 'Beat Saber_Data', 'StreamingAssets', 'aa', 'catalog.json'), 'utf8'); } catch { return []; }
  return ENVIRONMENTS.filter(e => catalog.includes('/Scenes/' + e.scene + '.unity')).map(e => e.id);
}

const names = ids => ENVIRONMENTS.filter(e => ids.includes(e.id)).map(e => e.name).join(', ');
// The tested versions, newest first, for messages: "1.47.0 (all 8 environments), 1.44.1 (Spoooky, Coldplay, …)".
function testedList() {
  return [...VERSIONS].sort((a, b) => compare(b.version, a.version)).map(v =>
    `${v.version.split('_')[0]} (${v.environments.length === ENVIRONMENTS.length ? 'all ' + v.environments.length + ' environments' : names(v.environments)})`).join(', ');
}

// { ok, status, folder, version, unity, known, available: [ids], message, advice }.
// status: 'tested' (a version EnvironmentPorter was tested with, its files as expected), 'untested' (any other: allowed,
// with a warning) or 'invalid' (not a Beat Saber install, or none of the environments in it). ok: it can be used.
function check(dir) {
  if (!isGameFolder(dir)) return { ok: false, status: 'invalid', folder: dir, available: [], message: 'This folder is not a Beat Saber PC install (Beat Saber_Data is missing).' };
  const { version, unity } = gameVersion(dir);
  const available = availableEnvironments(dir);
  const base = { folder: dir, version, unity, available };
  if (!available.length) return { ...base, ok: false, status: 'invalid',
    message: `Beat Saber ${pretty(version)} found, but it has none of the environments EnvironmentPorter brings to the PS4.`,
    advice: `Update the game. Tested versions: ${testedList()}.` };
  const have = new Set(fs.readdirSync(path.join(dir, BUNDLE_DIR)));
  const latest = [...VERSIONS].sort((a, b) => compare(b.version, a.version))[0];
  for (const v of VERSIONS) if (v.bundles.every(b => have.has(b))) {
    const fewer = available.length < latest.environments.length && v !== latest;
    return { ...base, ok: true, status: 'tested', known: v.version, message: `Beat Saber ${pretty(version)} found: a tested version.`,
      advice: fewer ? `It has ${available.length} of the ${ENVIRONMENTS.length} environments. Updating the game to ${latest.version.split('_')[0]} gets you all of them.` : undefined };
  }

  const exact = VERSIONS.find(v => v.version === version);
  const newer = version && VERSIONS.every(v => compare(version, v.version) > 0);
  const advice = exact ? 'Its files differ from the tested copy of this version. Let Steam check them (Library → Beat Saber → Properties → Installed Files → Verify integrity of game files), then choose the folder again.'
    : newer ? `This version is newer than the ones EnvironmentPorter was tested with. Look for a newer EnvironmentPorter, or use a tested version: ${testedList()}. A version manager such as BSManager can install one next to your game.`
      : `Updating the game to ${latest.version.split('_')[0]} is recommended. Tested versions: ${testedList()}.`;
  return { ...base, ok: true, status: 'untested',
    message: `Beat Saber ${pretty(version)} found. EnvironmentPorter hasn't been tested with it: the environments may look wrong, and the game on the PS4 may be unstable or crash.`, advice };
}
// Compares "1.47.0_38915"-style versions.
function compare(a, b) {
  const pa = a.split(/[._]/).map(Number); const pb = b.split(/[._]/).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
const pretty = v => (v || 'of an unknown version').replace(/_(\d+)$/, ' (build $1)');

module.exports = { findInstalls, check, gameVersion, steamLibraries, availableEnvironments };
