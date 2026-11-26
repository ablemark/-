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
