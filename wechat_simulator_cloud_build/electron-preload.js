const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wxAgentBridge', {
  onCommand(handler) {
    ipcRenderer.on('wx-api-cmd', (_event, { reqId, action, payload }) => {
      handler(reqId, action, payload);
    });
  },
  sendResponse(reqId, result) {
    ipcRenderer.send(`wx-api-res:${reqId}`, result);
  }
});

contextBridge.exposeInMainWorld('wxLanBridge', {
  start: (opts) => ipcRenderer.invoke('lan:start', opts || {}),
  stop: () => ipcRenderer.invoke('lan:stop'),
  status: () => ipcRenderer.invoke('lan:status'),
  list: () => ipcRenderer.invoke('lan:list'),
  sendText: (text) => ipcRenderer.invoke('lan:sendText', { text }),
  pickAndSendFiles: () => ipcRenderer.invoke('lan:pickAndSendFiles'),
  deleteItem: (id) => ipcRenderer.invoke('lan:deleteItem', { id }),
  openFolder: () => ipcRenderer.invoke('lan:openFolder')
});
