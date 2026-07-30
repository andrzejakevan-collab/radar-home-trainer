import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import QRCode from 'qrcode'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const launcherDir = path.join(root, '.launcher')
const launcherHtmlPath = path.join(launcherDir, 'index.html')
const localUrl = 'https://localhost:5173/'
const networkUrl = `https://${pickLanIp()}:5173/`

await mkdir(launcherDir, { recursive: true })
await writeLauncherHtml()

const vite = spawn('npm', ['run', 'dev', '--', '--host', '--port', '5173'], {
  cwd: root,
  shell: true,
  windowsHide: true,
  detached: false,
  stdio: 'ignore',
})

vite.on('error', () => {})
openInBrowser(launcherHtmlPath)

process.on('SIGINT', () => vite.kill())
process.on('SIGTERM', () => vite.kill())

await new Promise(() => {})

async function writeLauncherHtml() {
  const qr = await QRCode.toDataURL(networkUrl, { margin: 1, width: 260 })
  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Radar Launcher</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; background: #08121d; color: #e8f1fa; }
    .wrap { max-width: 560px; margin: 22px auto; padding: 16px; }
    .card { background: #0f1f31; border: 1px solid #25425c; border-radius: 14px; padding: 16px; margin-bottom: 12px; }
    h1 { margin: 0 0 8px; color: #3ddc97; }
    p { margin: 0 0 8px; color: #aac0d3; line-height: 1.45; }
    .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
    a { display: block; text-align: center; text-decoration: none; background: #193149; border: 1px solid #2b516f; color: #e8f1fa; padding: 10px 8px; border-radius: 10px; font-weight: 600; }
    .url { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; background:#091725; padding: 8px; border-radius: 8px; overflow-wrap:anywhere; }
    img { width: 260px; height: 260px; border-radius: 10px; background: #fff; display: block; margin: 8px auto 2px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Radar</h1>
      <p>L'application est lancée en local. Ouvre-la sur ton PC ou scanne le QR avec ton téléphone.</p>
      <div class="btns">
        <a href="${localUrl}">Ouvrir sur ce PC</a>
        <a href="${networkUrl}">Ouvrir URL réseau</a>
      </div>
    </div>
    <div class="card">
      <p>QR code pour le téléphone (même Wi-Fi):</p>
      <img src="${qr}" alt="QR code Radar" />
      <div class="url">${networkUrl}</div>
      <p style="margin-top:8px;">Si Chrome affiche un avertissement certificat: Avancé → continuer.</p>
    </div>
  </div>
</body>
</html>`
  await writeFile(launcherHtmlPath, html, 'utf8')
}

function pickLanIp() {
  const nets = os.networkInterfaces()
  for (const entries of Object.values(nets)) {
    for (const net of entries || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address
    }
  }
  return '127.0.0.1'
}

function openInBrowser(filePath) {
  const quoted = `"${filePath}"`
  spawn('cmd', ['/c', 'start', '', quoted], { shell: true, detached: true, stdio: 'ignore' })
}
