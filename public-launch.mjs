// Public deploy from this PC: opens a Cloudflare quick tunnel, then runs the server with that https URL
// (so table QR codes and cookies use it). Restarts the server if it crashes. URL saved to data/PUBLIC-URL.txt.
// Run: node public-launch.mjs   (or double-click Start-Photographicode.vbs)
// shortcut: quick-tunnel URL changes on every restart; upgrade to a named tunnel + own domain or a VPS for real customers.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4000;
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
const log = fs.createWriteStream(path.join(ROOT, 'data', 'public.log'), { flags: 'a' });
const say = m => { const line = `[${new Date().toISOString()}] ${m}\n`; log.write(line); process.stdout.write(line); };

const tunnel = spawn(path.join(ROOT, '.tools', 'cloudflared.exe'), ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`], { windowsHide: true });
let url;
const watch = buf => {
  const m = !url && /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(buf));
  if (!m) return;
  url = m[0];
  fs.writeFileSync(path.join(ROOT, 'data', 'PUBLIC-URL.txt'), url + '\n');
  say(`public URL: ${url}`);
  startServer();
};
tunnel.stdout.on('data', watch);
tunnel.stderr.on('data', watch);
tunnel.on('exit', code => { say(`tunnel exited (${code})`); server?.removeAllListeners('exit'); server?.kill(); process.exit(1); });

let server;
function startServer() {
  server = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { cwd: ROOT, env: { ...process.env, PORT, PUBLIC_URL: url }, windowsHide: true });
  server.stdout.on('data', d => log.write(d));
  server.stderr.on('data', d => log.write(d));
  server.on('exit', code => { say(`server exited (${code}), restarting in 3s`); setTimeout(startServer, 3000); });
}
const stop = () => { server?.removeAllListeners('exit'); server?.kill(); tunnel.kill(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
