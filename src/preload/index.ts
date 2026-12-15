import { contextBridge, ipcRenderer } from 'electron'
import type { Db, Kind, Kinds, Ref } from '../core/types.ts'

const api = {
  load: (): Promise<Db> => ipcRenderer.invoke('load'),
  put: <K extends Kind>(kind: K, doc: Kinds[K]): Promise<void> => ipcRenderer.invoke('put', kind, doc),
  remove: (refs: Ref[]): Promise<void> => ipcRenderer.invoke('remove', refs),
  import: (): Promise<string | null> => ipcRenderer.invoke('import'),
  export: (): Promise<string | null> => ipcRenderer.invoke('export'),
  update: (): Promise<string | null> => ipcRenderer.invoke('update'),
  onUpdateProgress: (run: (percent: number) => void) => {
    const listener = (_: unknown, percent: number) => run(percent)
    ipcRenderer.on('update-progress', listener)
    return () => void ipcRenderer.off('update-progress', listener)
  }
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
