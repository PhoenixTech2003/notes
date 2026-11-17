import { app, BrowserWindow, ipcMain, nativeImage, nativeTheme, net, protocol, session, shell } from 'electron'
import { extname, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { convexToken, hasSession, signIn, signOut } from './auth'
import { imageUrl } from './images'

/**
 * Production serves the renderer from app://notes rather than a file, so the
 * web app's real paths (/notes/:id, /sign-in) and history.pushState work as
 * they do in the browser. Dev loads the Vite server instead.
 */
const ORIGIN = 'app://notes'
const DEV_URL = process.env.ELECTRON_RENDERER_URL
const RENDERER = join(__dirname, '../renderer')
const IMAGE = /^\/api\/images\/([^/]+)$/

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }])

let window: BrowserWindow | null = null

// Packaged builds keep resources/ beside the asar (extraResources), not inside it.
const resource = (name: string) => join(app.isPackaged ? join(process.resourcesPath, 'resources') : join(__dirname, '../../resources'), name)

async function serve(request: Request) {
  const { pathname } = new URL(request.url)
  const image = IMAGE.exec(pathname)
  if (image) {
    const url = await imageUrl(decodeURIComponent(image[1]))
    return url ? net.fetch(url) : new Response('Image not found', { status: 404 })
  }
  // The built page links its scripts relatively (electron-vite's fixed `./assets/`),
  // so a page reloaded at /notes/:id asks for /notes/assets/…; they all live in /assets/.
  const asset = pathname.lastIndexOf('/assets/')
  const file = join(RENDERER, decodeURIComponent(asset > 0 ? pathname.slice(asset) : pathname))
  // Any path without a file extension is a workspace URL, answered by the app.
  const page = !extname(pathname) || !file.startsWith(RENDERER + sep)
  return net.fetch(pathToFileURL(page ? join(RENDERER, 'index.html') : file).toString())
}

const isApp = (url: string) => url.startsWith(`${ORIGIN}/`) || (!!DEV_URL && url.startsWith(DEV_URL))

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    show: false,
    title: 'Notes',
    icon: nativeImage.createFromPath(resource('icon.png')),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#161719' : '#f4f4f2',
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true },
  })
  window.once('ready-to-show', () => window?.show())
  window.on('closed', () => (window = null))
  // Links to other sites open in the browser, never inside the app.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (isApp(url)) return
    event.preventDefault()
    if (/^https?:/.test(url)) void shell.openExternal(url)
  })
  void window.loadURL(DEV_URL ?? `${ORIGIN}/`)
}

function open() {
  if (!window) createWindow()
  else {
    if (window.isMinimized()) window.restore()
    window.focus()
  }
}

// Dev keeps its own session and data, so it can run beside the production app.
if (import.meta.env.MODE !== 'prod') app.setPath('userData', `${app.getPath('userData')}-dev`)

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => open())

  app.whenReady().then(() => {
    app.setAppUserModelId('com.chiyembekezo.notes')
    protocol.handle('app', serve)
    // The Vite server can't answer /api/images, so dev redirects it here.
    if (DEV_URL)
      session.defaultSession.webRequest.onBeforeRequest({ urls: [`${DEV_URL}/api/images/*`] }, (details, callback) => {
        const id = IMAGE.exec(new URL(details.url).pathname)?.[1]
        void (id ? imageUrl(decodeURIComponent(id)) : Promise.resolve(null)).then((url) => callback(url ? { redirectURL: url } : { cancel: true }))
      })
    ipcMain.handle('auth:signIn', () => signIn())
    ipcMain.handle('auth:signOut', () => signOut())
    ipcMain.handle('auth:convexToken', (_, forceRefresh: boolean) => convexToken(forceRefresh))
    ipcMain.handle('auth:hasSession', () => hasSession())
    ipcMain.on('open-external', (_, url: string) => {
      if (/^https:\/\//.test(url)) void shell.openExternal(url)
    })

    createWindow()
    app.on('activate', () => open())
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
