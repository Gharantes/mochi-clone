const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  status: () => ipcRenderer.invoke('status'),
  versionProblem: (version, used) => ipcRenderer.invoke('version-problem', version, used),
  release: (version, platforms) => ipcRenderer.invoke('release', version, platforms),
  onProgress: (run) => ipcRenderer.on('progress', (_, progress) => run(progress)),
  open: (url) => ipcRenderer.invoke('open', url)
})
