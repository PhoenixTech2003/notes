import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopApi } from '../shared/ipc'

const api: DesktopApi = {
  signIn: () => ipcRenderer.invoke('auth:signIn'),
  signOut: () => ipcRenderer.invoke('auth:signOut'),
  convexToken: (forceRefresh) => ipcRenderer.invoke('auth:convexToken', forceRefresh),
  hasSession: () => ipcRenderer.invoke('auth:hasSession'),
  openExternal: (url) => ipcRenderer.send('open-external', url),
}

contextBridge.exposeInMainWorld('desktop', api)
