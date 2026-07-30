import os from 'node:os'
import path from 'node:path'
import https from 'node:https'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import { spawn, execFile } from 'node:child_process'
import QRCode from 'qrcode'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const launcherDir = path.join(os.homedir(), '.radar-launcher')
const launcherHtmlPath = path.join(launcherDir, 'index.html')
const PORT = 5173
const localUrl = `https://localhost:${PORT}/`
const networkUrl = `https://${pickLanIp()}:${PORT}/`

await mkdir(launcherDir, { recursive: true })

const qrSvg = await QRCode.toString(networkUrl, {
  type: 'svg',
  margin: 1,
  width: 280,
  color: { dark: '#000000', light: '#ffffff' },
})

await writeLauncherHtml('Démarrage du serveur Radar…', '#ffb020')
openInBrowser(launcherHtmlPath)

const vite = spawn('npm', ['run', 'dev', '--', '--host', '--port', '5173'], {
  cwd: root,
  shell: true,
  windowsHide: true,
  detached: false,
  stdio: 'ignore',
})

vite.on('error', () => {})

const ready = await waitForHttpsReady(localUrl, 60_000)
await writeLauncherHtml(
  ready
    ? 'Radar est prêt. Scanne le QR ou ouvre un lien.'
    : 'Échec démarrage serveur. Vérifie npm dans le dossier radar.',
  ready ? '#3ddc97' : '#ff5d6c',
)
openInBrowser(launcherHtmlPath)

process.on('SIGINT', () => vite.kill())
process.on('SIGTERM', () => vite.kill())
await new Promise(() => {})

async function writeLauncherHtml(message, statusColor) {
  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Radar Launcher</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; background: #08121d; color: #e8f1fa; }
    .wrap { max-width: 640px; margin: 20px auto; padding: 16px; }
    .card { background: #0f1f31; border: 1px solid #274863; border-radius: 14px; padding: 16px; margin-bottom: 12px; }
    h1 { margin: 0 0 8px; color: #3ddc97; }
    p { margin: 0 0 8px; color: #aac0d3; line-height: 1.45; }
    .status { color: ${statusColor}; font-weight: 700; margin-bottom: 10px; }
    .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
    a, button {
      display: block; text-align: center; text-decoration: none;
      background: #193149; border: 1px solid #2b516f; color: #e8f1fa;
      padding: 12px 8px; border-radius: 10px; font-weight: 600; cursor: pointer; font: inherit;
    }
    a.primary { background: #3ddc97; color: #04140d; border-color: transparent; }
    .url { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; background:#091725; padding: 8px; border-radius: 8px; overflow-wrap:anywhere; margin-top: 8px; }
    .qr { width: 280px; height: 280px; margin: 10px auto; background: #fff; border-radius: 10px; padding: 8px; box-sizing: border-box; }
    .qr svg { width: 100%; height: 100%; display: block; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Radar</h1>
      <p class="status">${message}</p>
      <div class="btns">
        <a class="primary" href="${localUrl}">Ouvrir sur ce PC</a>
        <a href="${networkUrl}">Ouvrir URL téléphone</a>
      </div>
      <button id="copy" style="margin-top:8px;width:100%">Copier l'URL téléphone</button>
      <div class="url" id="url">${networkUrl}</div>
    </div>
    <div class="card">
      <p><strong>QR code</strong> (même Wi-Fi) :</p>
      <div class="qr">${qrSvg}</div>
      <p>Chrome Android: Avancé → Continuer vers le site (certificat local).</p>
    </div>
  </div>
  <script>
    document.getElementById('copy').addEventListener('click', async () => {
      const url = document.getElementById('url').textContent
      try {
        await navigator.clipboard.writeText(url)
        document.getElementById('copy').textContent = 'Copié !'
      } catch {
        prompt('Copie cette URL :', url)
      }
    })
  </script>
</body>
</html>`
  await writeFile(launcherHtmlPath, html, 'utf8')
}

function pickLanIp() {
  const nets = os.networkInterfaces()
  const candidates = []
  for (const entries of Object.values(nets)) {
    for (const netInfo of entries || []) {
      const family = String(netInfo.family)
      const isV4 = family === 'IPv4' || family === '4'
      if (!isV4 || netInfo.internal) continue
      if (netInfo.address.startsWith('169.254.')) continue
      candidates.push(netInfo.address)
    }
  }
  return (
    candidates.find((a) => a.startsWith('192.168.')) ||
    candidates.find((a) => a.startsWith('10.')) ||
    candidates[0] ||
    '127.0.0.1'
  )
}

function openInBrowser(filePath) {
  execFile('cmd.exe', ['/c', 'start', '', filePath], { windowsHide: true }, () => undefined)
}

function waitForHttpsReady(url, timeoutMs) {
  const started = Date.now()
  return new Promise((resolve) => {
    const tick = () => {
      const req = https.get(
        url,
        { rejectUnauthorized: false, timeout: 1500 },
        (res) => {
          res.resume()
          resolve(true)
        },
      )
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) resolve(false)
        else setTimeout(tick, 700)
      })
      req.on('timeout', () => {
        req.destroy()
        if (Date.now() - started > timeoutMs) resolve(false)
        else setTimeout(tick, 700)
      })
    }
    tick()
  })
}
