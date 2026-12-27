const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('hoffleDesktop', {
  isElectron: true,
  platform: process.platform,
  openFolder: () => ipcRenderer.invoke('hoffle:openFolder'),
  openAudioFiles: () => ipcRenderer.invoke('hoffle:openAudioFiles'),
  getFilePath: (file) => {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch {
      return null;
    }
  },
  openExternal: (url) => ipcRenderer.send('hoffle:openExternal', url),
});
