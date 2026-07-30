const os = require('node:os')
const path = require('node:path')
const net = require('node:net')
const fs = require('node:fs')
const { mkdir, writeFile, access, rename } = require('node:fs/promises')
const { spawn, execFile, execFileSync } = require('node:child_process')
const QRCode = require('qrcode')

const PORT = 5173
const LAUNCHER_DIR = path.join(os.homedir(), '.radar-launcher')
const LAUNCHER_HTML = path.join(LAUNCHER_DIR, 'index.html')
const SERVER_LOG = path.join(LAUNCHER_DIR, 'server.log')
const START_BAT = path.join(LAUNCHER_DIR, 'start-server.bat')
const ROOT_FILE = path.join(LAUNCHER_DIR, 'project-root.txt')

void main().catch(async (err) => {
  await ensureDir()
  appendLog('error.log', err?.stack || String(err))
  const lanIp = pickLanIp()
  await writeLauncherHtmlSafe({
    localUrl: `https://localhost:${PORT}/`,
    networkUrl: `https://${lanIp}:${PORT}/`,
    status: 'error',
    message: `Erreur lanceur: ${err instanceof Error ? err.message : String(err)}`,
  })
  openInBrowser(LAUNCHER_HTML)
  process.exit(1)
})

async function main() {
  await ensureDir()
  const PROJECT_ROOT = resolveProjectRoot()
  await access(path.join(PROJECT_ROOT, 'package.json'))
  fs.writeFileSync(ROOT_FILE, PROJECT_ROOT, 'utf8')

  const nodeExe = resolveNodeExe()
  const viteJs = path.join(PROJECT_ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!fs.existsSync(viteJs)) {
    throw new Error(
      `Vite introuvable dans ${PROJECT_ROOT}. Lance "npm install" dans le dossier du projet.`,
    )
  }
  if (!nodeExe) {
    throw new Error('Node.js introuvable. Installe Node.js ou NVM, puis réessaie.')
  }

  const lanIp = pickLanIp()
  const localUrl = `https://localhost:${PORT}/`
  const networkUrl = `https://${lanIp}:${PORT}/`

  await writeLauncherHtmlSafe({
    localUrl,
    networkUrl,
    status: 'starting',
    message: 'Démarrage du serveur Radar… (10–20 s)',
  })
  openInBrowser(LAUNCHER_HTML)

  let running = await isPortOpen(PORT)
  if (!running) {
    await writeStartBat(PROJECT_ROOT, nodeExe, viteJs)
    startDevServer()
  }

  const ready = await waitForPort(PORT, 90_000)
  running = await isPortOpen(PORT)

  if (!ready || !running) {
    const tail = readLogTail(SERVER_LOG, 20)
    await writeLauncherHtmlSafe({
      localUrl,
      networkUrl,
      status: 'error',
      message:
        'Le serveur ne démarre pas automatiquement. ' +
        `Projet: ${PROJECT_ROOT}. Node: ${nodeExe}. ` +
        'Voir %USERPROFILE%\\.radar-launcher\\server.log',
    })
    appendLog('error.log', `start failed\nroot=${PROJECT_ROOT}\nnode=${nodeExe}\n${tail}`)
    openInBrowser(LAUNCHER_HTML)
    return
  }

  await writeLauncherHtmlSafe({
    localUrl,
    networkUrl,
    status: 'ready',
    message: 'Radar est prêt. Scanne le QR ou ouvre un lien.',
  })
  openInBrowser(LAUNCHER_HTML)
}

function resolveProjectRoot() {
  if (process.env.RADAR_PROJECT_ROOT && fs.existsSync(process.env.RADAR_PROJECT_ROOT)) {
    return path.resolve(process.env.RADAR_PROJECT_ROOT)
  }

  try {
    if (fs.existsSync(ROOT_FILE)) {
      const saved = fs.readFileSync(ROOT_FILE, 'utf8').trim()
      if (saved && looksLikeProject(saved)) return saved
    }
  } catch {
    // ignore
  }

  const candidates = [
    process.cwd(),
    path.resolve(__dirname, '..'),
    path.dirname(process.execPath),
    path.resolve(path.dirname(process.execPath), '..'),
  ]

  for (const candidate of candidates) {
    if (looksLikeProject(candidate)) return candidate
  }

  throw new Error(
    'Dossier projet Radar introuvable. Lance le .exe depuis le dossier du repo, ' +
      'ou définis RADAR_PROJECT_ROOT, ou place une fois le projet puis relance.',
  )
}

function looksLikeProject(dir) {
  return (
    fs.existsSync(path.join(dir, 'package.json')) &&
    fs.existsSync(path.join(dir, 'src', 'main.ts'))
  )
}

async function ensureDir() {
  await mkdir(LAUNCHER_DIR, { recursive: true })
}

function resolveNodeExe() {
  const candidates = [
    process.env.RADAR_NODE_EXE,
    process.env.NVM_SYMLINK ? path.join(process.env.NVM_SYMLINK, 'node.exe') : null,
    'C:\\nvm4w\\nodejs\\node.exe',
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'nodejs', 'node.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs', 'node.exe'),
  ].filter(Boolean)

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate
  }

  try {
    const out = execFileSync('where.exe', ['node.exe'], {
      encoding: 'utf8',
      windowsHide: true,
      env: process.env,
    })
    const first = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find((s) => s.toLowerCase().endsWith('node.exe'))
    if (first && fs.existsSync(first)) return first
  } catch {
    // ignore
  }

  return null
}

async function writeStartBat(projectRoot, nodeExe, viteJs) {
  const bat = `@echo off
setlocal
cd /d "${projectRoot}"
if not exist "%USERPROFILE%\\.radar-launcher" mkdir "%USERPROFILE%\\.radar-launcher"
echo ===== %DATE% %TIME% =====>> "%USERPROFILE%\\.radar-launcher\\server.log"
echo ROOT=${projectRoot}>> "%USERPROFILE%\\.radar-launcher\\server.log"
echo NODE=${nodeExe}>> "%USERPROFILE%\\.radar-launcher\\server.log"
echo VITE=${viteJs}>> "%USERPROFILE%\\.radar-launcher\\server.log"
"${nodeExe}" "${viteJs}" --host --port ${PORT} >> "%USERPROFILE%\\.radar-launcher\\server.log" 2>&1
`
  await writeFile(START_BAT, bat, 'utf8')
}

function startDevServer() {
  // IMPORTANT Windows: le 1er argument quoté de "start" est le TITRE.
  spawn('cmd.exe', ['/c', 'start', '/min', '', START_BAT], {
    windowsHide: true,
    detached: true,
    stdio: 'ignore',
  }).unref()
}

async function writeLauncherHtmlSafe(args) {
  const tmp = path.join(LAUNCHER_DIR, `index.${Date.now()}.html`)
  const html = await buildLauncherHtml(args)
  await writeFile(tmp, html, 'utf8')
  for (let i = 0; i < 8; i += 1) {
    try {
      await rename(tmp, LAUNCHER_HTML)
      return
    } catch {
      try {
        await writeFile(LAUNCHER_HTML, html, 'utf8')
        try {
          fs.unlinkSync(tmp)
        } catch {
          // ignore
        }
        return
      } catch {
        await sleep(200)
      }
    }
  }
  openInBrowser(tmp)
}

async function buildLauncherHtml({ localUrl, networkUrl, status, message }) {
  const qrSvg = await QRCode.toString(networkUrl, {
    type: 'svg',
    margin: 1,
    width: 280,
    color: { dark: '#000000', light: '#ffffff' },
  })
  const statusColor =
    status === 'ready' ? '#3ddc97' : status === 'error' ? '#ff5d6c' : '#ffb020'

  return `<!doctype html>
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
      padding: 12px 8px; border-radius: 10px; font-weight: 600; cursor: pointer; font: inherit; width: 100%;
      box-sizing: border-box;
    }
    a.primary { background: #3ddc97; color: #04140d; border-color: transparent; }
    .url { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; background:#091725; padding: 8px; border-radius: 8px; overflow-wrap:anywhere; margin-top: 8px; }
    .qr { width: 280px; height: 280px; margin: 10px auto; background: #fff; border-radius: 10px; padding: 8px; box-sizing: border-box; }
    .qr svg { width: 100%; height: 100%; display: block; }
    .hint { font-size: 0.9rem; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Radar</h1>
      <p class="status">${escapeHtml(message)}</p>
      <div class="btns">
        <a class="primary" href="${localUrl}">Ouvrir sur ce PC</a>
        <a href="${networkUrl}">Ouvrir URL téléphone</a>
      </div>
      <button id="copy" style="margin-top:8px">Copier l'URL téléphone</button>
      <div class="url" id="url">${networkUrl}</div>
    </div>
    <div class="card">
      <p><strong>QR code</strong> (même Wi-Fi que le PC) :</p>
      <div class="qr">${qrSvg}</div>
      <p class="hint">1) Scanne ce QR avec ton téléphone<br/>
      2) Sur Chrome: <strong>Avancé</strong> → <strong>Continuer vers le site</strong> (certificat local)<br/>
      3) Si ça charge pas: autorise Node.js dans le pare-feu Windows (réseau privé)</p>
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
}

function openInBrowser(filePath) {
  execFile('cmd.exe', ['/c', 'start', '', filePath], { windowsHide: true }, () => undefined)
}

function pickLanIp() {
  const nets = os.networkInterfaces()
  const candidates = []
  for (const entries of Object.values(nets)) {
    for (const netInfo of entries || []) {
      const family = String(netInfo.family)
      const isV4 = family === 'IPv4' || family === '4'
      if (!isV4 || netInfo.internal) continue
      const addr = netInfo.address
      if (addr.startsWith('169.254.')) continue
      if (addr.startsWith('172.17.') || addr.startsWith('172.18.') || addr.startsWith('172.19.')) continue
      candidates.push(addr)
    }
  }
  return (
    candidates.find((a) => a.startsWith('192.168.')) ||
    candidates.find((a) => a.startsWith('10.')) ||
    candidates[0] ||
    '127.0.0.1'
  )
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host: '127.0.0.1' })
    socket.setTimeout(700)
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('timeout', () => {
      socket.destroy()
      resolve(false)
    })
    socket.once('error', () => resolve(false))
  })
}

function waitForPort(port, timeoutMs) {
  const started = Date.now()
  return new Promise((resolve) => {
    const tick = async () => {
      if (await isPortOpen(port)) {
        resolve(true)
        return
      }
      if (Date.now() - started > timeoutMs) {
        resolve(false)
        return
      }
      setTimeout(() => {
        void tick()
      }, 700)
    }
    void tick()
  })
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function appendLog(name, text) {
  try {
    fs.appendFileSync(
      path.join(LAUNCHER_DIR, name),
      `${new Date().toISOString()} ${text}\n`,
    )
  } catch {
    // ignore
  }
}

function readLogTail(file, lines) {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    return raw.split(/\r?\n/).slice(-lines).join('\n')
  } catch {
    return ''
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}
