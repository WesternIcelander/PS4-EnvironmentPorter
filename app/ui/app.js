'use strict';
// The window's behaviour. Talks to the app only through window.porter (app/preload.js).
const $ = id => document.getElementById(id);
const state = { game: null, output: null, running: false, ps4Tested: false };

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const target = () => document.querySelector('input[name=target]:checked').value;
const chosenEnvs = () => [...document.querySelectorAll('#env-list input:checked')].map(i => i.value);
const validHost = h => /^(\d{1,3}\.){3}\d{1,3}$/.test(h) && h.split('.').every(n => +n <= 255);

// Step 1's message (green: a tested version; yellow: untested, allowed with a warning; red: can't be used), and
// which environments step 2 offers: the ones this install has.
function showGame(c) {
  state.game = c;
  const s = $('game-status');
  if (!c) { s.className = 'status bad'; s.innerHTML = 'Beat Saber wasn\'t found on this PC. Choose its folder (the one with <b>Beat Saber.exe</b>).'; }
  else {
    const look = { tested: ['ok', '✔'], untested: ['warn', '⚠'], invalid: ['bad', '✖'] }[c.status] || ['bad', '✖'];
    s.className = 'status ' + look[0];
    s.innerHTML = `${look[1]} ${esc(c.message)}${c.advice ? `<span class="advice">${esc(c.advice)}</span>` : ''}<span class="path">${esc(c.folder)}</span>`;
  }
  showEnvironments();
  update();
}

function showEnvironments() {
  const have = state.game && state.game.ok ? state.game.available : null;
  for (const box of document.querySelectorAll('#env-list input')) {
    const missing = have && !have.includes(box.value);
    box.disabled = state.running || !!missing;
    if (missing) box.checked = false; else if (box.dataset.missing) box.checked = true;
    box.dataset.missing = missing ? '1' : '';
    box.closest('label').classList.toggle('missing', !!missing);
  }
}

// The Go button, and one line saying what's still missing.
function update() {
  let why = '';
  if (!state.game || !state.game.ok) why = 'Step 1: a supported Beat Saber install is needed.';
  else if (!chosenEnvs().length) why = 'Step 2: choose at least one environment.';
  else if (target() === 'ps4' && !validHost($('host').value.trim())) why = 'Step 3: enter your PS4\'s address.';
  else if (target() === 'folder' && !state.output) why = 'Step 3: choose a folder.';
  $('why').textContent = state.running ? '' : why;
  $('untested').classList.toggle('hidden', !(state.game && state.game.status === 'untested'));
  $('go').disabled = state.running || !!why;
  $('ps4-box').classList.toggle('hidden', target() !== 'ps4');
  $('folder-box').classList.toggle('hidden', target() !== 'folder');
}

function log(line) { const l = $('log'); l.textContent += line + '\n'; l.scrollTop = l.scrollHeight; $('details').classList.remove('hidden'); }
function progress(frac, label) { $('progress').classList.remove('hidden'); $('bar').style.width = Math.round(frac * 100) + '%'; if (label) $('progress-label').textContent = label; }

function finish(ok, html) {
  state.running = false;
  const r = $('result'); r.className = 'result ' + (ok ? 'ok' : 'bad'); r.innerHTML = html;
  for (const el of document.querySelectorAll('input, button.secondary, button.link')) el.disabled = false;
  if (!state.plugin) $('install-plugin').disabled = true;
  showEnvironments();
  update();
}

async function main() {
  const init = await window.porter.init();
  $('app-version').textContent = 'EnvironmentPorter ' + init.version;
  $('env-list').innerHTML = init.environments.map(e => `<label><input type="checkbox" value="${e.id}" checked><span>${esc(e.name)}${e.note ? `<span class="note">${esc(e.note)}</span>` : ''}<span class="absent">not in this version of Beat Saber</span></span></label>`).join('');
  if (init.settings.host) $('host').value = init.settings.host;
  if (init.settings.output) { state.output = init.settings.output; $('output-path').textContent = state.output; }
  state.plugin = init.plugin;
  if (!init.plugin) { $('install-plugin').checked = false; $('install-plugin').disabled = true; }
  showGame(init.game);

  $('choose-game').onclick = async () => { const c = await window.porter.chooseGameFolder(); if (c) showGame(c); };
  $('choose-output').onclick = async () => { const d = await window.porter.chooseOutputFolder(); if (d) { state.output = d; $('output-path').textContent = d; update(); } };
  $('all-envs').onclick = () => { for (const i of document.querySelectorAll('#env-list input:not(:disabled)')) i.checked = true; update(); };
  $('no-envs').onclick = () => { for (const i of document.querySelectorAll('#env-list input')) i.checked = false; update(); };
  document.addEventListener('change', update);
  $('host').addEventListener('input', () => { $('ps4-status').textContent = ''; update(); });
  $('test-ps4').onclick = async () => {
    const host = $('host').value.trim(); const s = $('ps4-status');
    if (!validHost(host)) { s.className = 'status bad'; s.textContent = 'That doesn\'t look like an address. It is four numbers with dots, like 192.168.1.20.'; return; }
    s.className = 'status'; s.textContent = 'Connecting…'; $('test-ps4').disabled = true;
    const r = await window.porter.testPs4(host);
    $('test-ps4').disabled = false; s.className = 'status ' + (r.ok ? 'ok' : 'bad'); s.textContent = (r.ok ? '✔ ' : '✖ ') + r.message;
  };

  $('go').onclick = async () => {
    const job = { folder: state.game.folder, envs: chosenEnvs(), installPlugin: $('install-plugin').checked,
      target: target() === 'ps4' ? { type: 'ps4', host: $('host').value.trim() } : { type: 'folder', dir: state.output } };
    state.running = true; state.job = job;
    for (const el of document.querySelectorAll('input, button.secondary, button.link')) el.disabled = true;
    $('result').className = 'result hidden'; $('log').textContent = ''; progress(0, 'Starting…'); update();
    const r = await window.porter.start(job);
    if (!r.ok) finish(false, `<h3>Couldn't start</h3>${esc(r.message)}`);
  };

  let total = 1, done = 0;
  window.porter.onEvent(m => {
    if (m.type === 'log') log(m.msg);
    else if (m.type === 'progress') { total = m.total; done = m.done; progress(done / total, m.label + '…'); }
    else if (m.type === 'bytes') progress((done + 0.999 * m.sent / m.size) / total, `${m.label}: ${(m.sent / 1048576).toFixed(1)} of ${(m.size / 1048576).toFixed(1)} MB`);
    else if (m.type === 'done') {
      progress(1, 'Done.');
      const toPs4 = state.job.target.type === 'ps4';
      finish(true, `<h3>✔ Done: ${esc(m.converted.join(', '))}</h3>` + (toPs4
        ? `<ol><li>Close Beat Saber on the PS4 if it's running, and start it again (GoldHEN must be running).</li>
             <li>Custom maps made for these environments now use them by themselves.</li>
             <li>To play any song in one: <b>Solo → Environments → Override Default Environments</b>, then choose it.</li></ol>`
        : `<ol><li>Copy the <b>data</b> folder inside <span class="path">${esc(state.job.target.dir)}</span> to the root of the PS4's internal storage (over FTP, for example).</li>
             ${m.warnings.map(w => `<li>${esc(w)}</li>`).join('')}
             <li>Start Beat Saber on the PS4 with GoldHEN running.</li></ol>
           <p><button class="secondary" id="open-out">Open the folder</button></p>`));
      if (!toPs4) $('open-out').onclick = () => window.porter.openFolder(state.job.target.dir);
    } else if (m.type === 'failed') {
      log('Error: ' + m.message);
      finish(false, `<h3>✖ Something went wrong</h3><p>${esc(m.message)}</p><p class="small">Nothing on the PS4 was removed; you can try again.</p>`);
    }
  });
}

main();
