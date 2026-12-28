import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { GitTrackApi } from '../shared/api'

function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, value: T) => listener(value)
  ipcRenderer.on(channel, wrapped)
  return () => ipcRenderer.off(channel, wrapped)
}

const api: GitTrackApi = {
  state: () => ipcRenderer.invoke('state'),
  startProject: () => ipcRenderer.invoke('start-project'),
  onState: (listener) => listen('state', listener),
  onOpenProject: (listener) => listen('open-project', listener),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  removeFolder: (folder) => ipcRenderer.invoke('remove-folder', folder),
  refresh: () => ipcRenderer.invoke('refresh'),
  measure: () => ipcRenderer.invoke('measure'),
  checkOnline: (id) => (id === undefined ? ipcRenderer.invoke('check-online') : ipcRenderer.invoke('check-online', id)),
  setChoice: (id, choice) => ipcRenderer.invoke('set-choice', id, choice),
  setSettings: (change) => ipcRenderer.invoke('set-settings', change),
  release: (id) => ipcRenderer.invoke('release', id),
  openFolder: (id) => ipcRenderer.invoke('open-folder', id),
  openWeb: (id, page) => ipcRenderer.invoke('open-web', id, page),
  copy: (text) => ipcRenderer.invoke('copy', text),
  testReminder: () => ipcRenderer.invoke('test-reminder')
}

contextBridge.exposeInMainWorld('gitTrack', api)
