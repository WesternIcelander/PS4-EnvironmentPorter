'use strict';
// A small FTP client for GoldHEN's FTP server (passive mode, binary): enough to create folders, upload, download.
const net = require('net');

class Ftp {
  // Connects and logs in (anonymous). Throws with a readable message when the console can't be reached.
  static async connect(host, port = 2121, timeoutMs = 8000) {
    const f = new Ftp(host, timeoutMs);
    await new Promise((resolve, reject) => {
      const s = net.connect({ host, port });
      const fail = e => { s.destroy(); reject(new Error(`Can't reach the PS4 at ${host}:${port} (${e.code || e.message}). Is the PS4 on, GoldHEN running and its FTP server enabled?`)); };
      s.setTimeout(timeoutMs, () => fail({ message: 'no answer' }));
      s.once('error', fail);
      s.once('connect', () => { s.setTimeout(0); s.removeListener('error', fail); f.socket = s; s.on('data', d => f.onData(d)); s.on('error', e => f.onError(e)); s.on('close', () => f.onError(new Error('connection closed'))); resolve(); });
    });
    await f.expect(null, [220]);
    const user = await f.send('USER anonymous');
    if (user.code === 331) await f.expect('PASS anonymous', [230, 202]);
    else if (user.code !== 230) throw new Error('FTP login refused: ' + user.text);
    await f.expect('TYPE I', [200]);
    return f;
  }

  constructor(host, timeoutMs) { this.host = host; this.timeoutMs = timeoutMs; this.buf = ''; this.waiters = []; this.replies = []; }

  onData(d) {
    this.buf += d.toString('latin1');
    for (;;) { // a reply ends with a line "NNN text" (multi-line replies start with "NNN-")
      const m = /^(\d{3}) [^\r\n]*\r?\n/m.exec(this.buf); if (!m) return;
      const end = m.index + m[0].length; const text = this.buf.slice(0, end).trim(); this.buf = this.buf.slice(end);
      const reply = { code: +m[1], text };
      const w = this.waiters.shift(); if (w) w.resolve(reply); else this.replies.push(reply);
    }
  }
  onError(e) { this.dead = e; for (const w of this.waiters.splice(0)) w.reject(e); }

  reply() {
    if (this.replies.length) return Promise.resolve(this.replies.shift());
    if (this.dead) return Promise.reject(this.dead);
    return new Promise((resolve, reject) => {
      const w = { resolve: r => { clearTimeout(t); resolve(r); }, reject: e => { clearTimeout(t); reject(e); } };
      const t = setTimeout(() => { const i = this.waiters.indexOf(w); if (i >= 0) this.waiters.splice(i, 1); reject(new Error('the PS4 stopped answering')); }, this.timeoutMs * 4);
      this.waiters.push(w);
    });
  }
  async send(cmd) { this.socket.write(cmd + '\r\n'); return this.reply(); }
  async expect(cmd, codes) {
    const r = cmd === null ? await this.reply() : await this.send(cmd);
    if (!codes.includes(r.code)) throw new Error(`FTP ${cmd ? cmd.split(' ')[0] : 'greeting'}: ${r.text}`);
    return r;
  }

  async dataConnection() {
    const r = await this.expect('PASV', [227]);
    const n = /(\d+),(\d+),(\d+),(\d+),(\d+),(\d+)/.exec(r.text).slice(1).map(Number);
    return new Promise((resolve, reject) => {
      const s = net.connect({ host: this.host, port: n[4] * 256 + n[5] }); // the console's own address (as given), not the reply's
      s.once('connect', () => resolve(s)); s.once('error', reject);
    });
  }

  // Creates a folder and its parents; existing folders are fine.
  async mkdirs(dir) {
    let cur = '';
    for (const part of dir.split('/').filter(Boolean)) {
      cur += '/' + part;
      const r = await this.send('MKD ' + cur);
      if (r.code !== 257 && r.code !== 550 && r.code !== 521) throw new Error('FTP MKD: ' + r.text);
    }
  }

  // Uploads a Buffer to a file path; onProgress(bytesSent).
  async put(data, remote, onProgress) {
    const d = await this.dataConnection();
    const start = await this.send('STOR ' + remote);
    if (start.code !== 150 && start.code !== 125) { d.destroy(); throw new Error('FTP STOR: ' + start.text); }
    await new Promise((resolve, reject) => {
      d.once('error', reject);
      let off = 0; const CH = 256 * 1024;
      const pump = () => {
        while (off < data.length) {
          const chunk = data.subarray(off, off + CH); off += chunk.length;
          if (onProgress) onProgress(off);
          if (!d.write(chunk)) { d.once('drain', pump); return; }
        }
        d.end(); d.once('close', resolve);
      };
      pump();
    });
    const done = await this.reply();
    if (done.code !== 226 && done.code !== 250) throw new Error('FTP upload: ' + done.text);
  }

  // Downloads a file; null if it doesn't exist.
  async get(remote) {
    const d = await this.dataConnection();
    const start = await this.send('RETR ' + remote);
    if (start.code !== 150 && start.code !== 125) { d.destroy(); if (start.code === 550) return null; throw new Error('FTP RETR: ' + start.text); }
    const parts = [];
    await new Promise((resolve, reject) => { d.on('data', c => parts.push(c)); d.once('end', resolve); d.once('error', reject); });
    const done = await this.reply();
    if (done.code !== 226 && done.code !== 250) throw new Error('FTP download: ' + done.text);
    return Buffer.concat(parts);
  }

  async close() { try { await this.send('QUIT'); } catch { /* gone */ } if (this.socket) this.socket.destroy(); }
}

module.exports = { Ftp };
