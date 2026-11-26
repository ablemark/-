const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 860,
    height: 920,
    minWidth: 420,
    minHeight: 700,
    title: '微信模拟器',
    autoHideMenuBar: true,
    backgroundColor: '#141619',
    webPreferences: {
      contextIsolation: true
    }
  });
  win.loadFile(path.join(__dirname, 'www', 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
