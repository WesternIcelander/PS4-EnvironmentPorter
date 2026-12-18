'use strict';
// The whole job: convert the chosen environments from the user's PC install, then put them (and optionally the
// plugin) on the PS4 over FTP, or into a folder. Reports progress through onEvent({ type, ... }).
const fs = require('fs'); const path = require('path');
const { PcGame } = require('../../converter/lib/pcgame');
const { convertEnvironment } = require('../../converter/convert.js');
const { Ftp } = require('./ftp');

// Bundle prefix -> name in the game. `note`: shown next to it.
const ENVIRONMENTS = [
  { id: 'hiphopmixtape2environment', name: 'Hip Hop Mixtape 2' },
  { id: 'halloween2026environment', name: 'Ghastly' },
  { id: 'halloween2environment', name: 'Spoooky' },
  { id: 'coldplayenvironment', name: 'Coldplay' },
  { id: 'prodigyenvironment', name: 'Prodigy' },
  { id: 'prismenvironment', name: 'Prism' },
  { id: 'rockmixtape2environment', name: 'Rock Mixtape 2' },
  { id: 'gridenvironment', name: 'Cube', note: 'mostly empty for now: its moving cube grid needs code the PS4 game lacks' },
];

const PS4_ENV_DIR = '/data/beatsaber/environments';
const PS4_PLUGIN = '/data/GoldHEN/plugins/environmentporter.prx';
const PS4_PLUGINS_INI = '/data/GoldHEN/plugins.ini';
const TITLE = 'CUSA12878';

// plugins.ini with our plugin in the game's section (added if missing; the rest kept as it is).
function withPlugin(ini) {
  const lines = (ini || '').replace(/\r\n/g, '\n').split('\n');
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  if (lines.some(l => l.trim() === PS4_PLUGIN)) {
    // Already listed: only make sure it is in the game's section.
    let section = null;
    for (const l of lines) { const m = /^\s*\[(.+)\]\s*$/.exec(l); if (m) section = m[1].trim(); else if (l.trim() === PS4_PLUGIN && (section === TITLE || section === 'default')) return null; }
  }
  const at = lines.findIndex(l => l.trim() === `[${TITLE}]`);
  if (at < 0) { if (lines.length) lines.push(''); lines.push(`[${TITLE}]`, PS4_PLUGIN); }
  else lines.splice(at + 1, 0, PS4_PLUGIN);
  return lines.join('\n') + '\n';
}

// job: { folder (PC game), envs: [ids], target: { type: 'ps4', host, port } | { type: 'folder', dir }, plugin: path or
// null (environmentporter.prx to install) }. Returns { converted: [names], warnings: [] }.
async function run(job, onEvent = () => {}) {
  const say = (msg, extra = {}) => onEvent({ type: 'log', msg, ...extra });
  const envs = ENVIRONMENTS.filter(e => job.envs.includes(e.id));
  if (!envs.length) throw new Error('No environment chosen.');
  const total = envs.length * 2 + (job.plugin ? 1 : 0); let done = 0;
  const step = label => onEvent({ type: 'progress', done: ++done, total, label });

  let ftp = null;
  if (job.target.type === 'ps4') {
    say(`Connecting to the PS4 at ${job.target.host}…`);
    ftp = await Ftp.connect(job.target.host, job.target.port || 2121);
    say('Connected.');
  }
  const result = { converted: [], warnings: [] };
  try {
    for (const e of envs) {
      say(`Converting ${e.name}…`); onEvent({ type: 'progress', done, total, label: `Converting ${e.name}` });
      const r = convertEnvironment(new PcGame(job.folder), e.id); // a fresh PcGame each time keeps memory use low
      const n = x => Object.values(x).reduce((a, b) => a + b, 0);
      const dropped = n(r.report.droppedObjects) - (r.report.droppedObjects['MonoScript (copy; the PS4 has its own)'] || 0);
      say(`${e.name}: converted${dropped ? `, ${dropped} parts the PS4 game can't run left out` : ''}.`);
      step(`Converted ${e.name}`);

      const files = [...r.files.map(f => ({ name: f.name, data: f.data })), { name: 'environment.json', data: Buffer.from(JSON.stringify(r.manifest, null, 2) + '\n') }];
      const size = files.reduce((a, f) => a + f.data.length, 0);
      if (ftp) {
        const dir = `${PS4_ENV_DIR}/${r.name}`;
        await ftp.mkdirs(dir);
        let sent = 0;
        for (const f of files) {
          const before = sent;
          await ftp.put(f.data, `${dir}/${f.name}`, b => onEvent({ type: 'bytes', label: `Sending ${e.name}`, sent: before + b, size }));
          sent += f.data.length;
        }
        say(`${e.name}: sent to the PS4 (${(size / 1048576).toFixed(1)} MB).`);
      } else {
        const dir = path.join(job.target.dir, 'data', 'beatsaber', 'environments', r.name);
        fs.mkdirSync(dir, { recursive: true });
        for (const f of files) fs.writeFileSync(path.join(dir, f.name), f.data);
        say(`${e.name}: saved.`);
      }
      result.converted.push(e.name);
      step(`Saved ${e.name}`);
    }

    if (job.plugin) {
      const prx = fs.readFileSync(job.plugin);
      if (ftp) {
        say('Installing the plugin…');
        await ftp.mkdirs('/data/GoldHEN/plugins');
        await ftp.put(prx, PS4_PLUGIN);
        const ini = await ftp.get(PS4_PLUGINS_INI);
        const updated = withPlugin(ini && ini.toString('utf8'));
        if (updated !== null) { await ftp.put(Buffer.from(updated), PS4_PLUGINS_INI); say('Plugin installed and added to GoldHEN\'s plugins.ini.'); }
        else say('Plugin updated (it was already in plugins.ini).');
      } else {
        const dir = path.join(job.target.dir, 'data', 'GoldHEN', 'plugins'); fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'environmentporter.prx'), prx);
        result.warnings.push(`Add the line ${PS4_PLUGIN} under [${TITLE}] in ${PS4_PLUGINS_INI} on the PS4.`);
        say('Plugin saved.');
      }
      step('Plugin');
    }
  } finally { if (ftp) await ftp.close(); }
  return result;
}

module.exports = { ENVIRONMENTS, run, withPlugin };
