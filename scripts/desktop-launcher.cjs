const os = require('node:os')
const path = require('node:path')
const net = require('node:net')
const { mkdir, writeFile } = require('node:fs/promises')
const { spawn } = require('node:child_process')
const QRCode = require('qrcode')

const PROJECT_ROOT = process.env.RADAR_PROJECT_ROOT || 'C:\\Users\\andrz\\radar'
const PORT = 5173

void main()

async function main() {
  const lanIp = pickLanIp()
  const localUrl = `https://localhost:${PORT}/`
  const networkUrl = `https://${lanIp}:${PORT}/`

  const launcherDir = path.join(os.homedir(), '.radar-launcher')
  const launcherHtmlPath = path.join(launcherDir, 'index.html')
  await mkdir(launcherDir, { recursive: true })
  await writeLauncherHtml(launcherHtmlPath, localUrl, networkUrl)

  const alreadyRunning = await isPortOpen(PORT)
  if (!alreadyRunning) startDevServer(PROJECT_ROOT)

  openInBrowser(launcherHtmlPath)
}

function startDevServer(cwd) {
  spawn('cmd', ['/c', 'npm run dev -- --host --port 5173'], {
    cwd,
    shell: true,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  }).unref()
}

async function writeLauncherHtml(filePath, localUrl, networkUrl) {
  const qr = await QRCode.toDataURL(networkUrl, { margin: 1, width: 280 })
  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Radar Launcher</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; background: #08121d; color: #e8f1fa; }
    .wrap { max-width: 620px; margin: 20px auto; padding: 16px; }
    .card { background: #0f1f31; border: 1px solid #274863; border-radius: 14px; padding: 16px; margin-bottom: 12px; }
    h1 { margin: 0 0 8px; color: #3ddc97; }
    p { margin: 0 0 8px; color: #aac0d3; line-height: 1.45; }
    .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
    a { display: block; text-align: center; text-decoration: none; background: #193149; border: 1px solid #2b516f; color: #e8f1fa; padding: 10px 8px; border-radius: 10px; font-weight: 600; }
    .url { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; background:#091725; padding: 8px; border-radius: 8px; overflow-wrap:anywhere; }
    img { width: 280px; height: 280px; border-radius: 10px; background: #fff; display: block; margin: 8px auto 2px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Radar est prêt</h1>
      <p>Ouvre l'app sur ce PC ou scanne le QR avec ton téléphone.</p>
      <div class="btns">
        <a href="${localUrl}">Ouvrir sur ce PC</a>
        <a href="${networkUrl}">Ouvrir sur le téléphone</a>
      </div>
    </div>
    <div class="card">
      <p>QR code (même réseau Wi-Fi) :</p>
      <img src="${qr}" alt="QR code Radar" />
      <div class="url">${networkUrl}</div>
      <p style="margin-top:8px;">Si avertissement certificat: Avancé → continuer.</p>
    </div>
  </div>
</body>
</html>`
  await writeFile(filePath, html, 'utf8')
}

function openInBrowser(filePath) {
  spawn('cmd', ['/c', 'start', '', `"${filePath}"`], {
    shell: true,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  }).unref()
}

function pickLanIp() {
  const nets = os.networkInterfaces()
  for (const entries of Object.values(nets)) {
    for (const netInfo of entries || []) {
      if (netInfo.family === 'IPv4' && !netInfo.internal) return netInfo.address
    }
  }
  return '127.0.0.1'
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host: '127.0.0.1' })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
    socket.setTimeout(800, () => {
      socket.destroy()
      resolve(false)
    })
  })
}
