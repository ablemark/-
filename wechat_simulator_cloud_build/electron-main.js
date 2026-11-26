const { app, BrowserWindow, ipcMain } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const API_HOST = '127.0.0.1';
const API_PORT = Number(process.env.WX_SIM_PORT || 17890);

let mainWindow = null;
let apiServer = null;
let reqSeq = 0;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 880,
    height: 920,
    minWidth: 420,
    minHeight: 700,
    title: '微信模拟器',
    autoHideMenuBar: true,
    backgroundColor: '#141619',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'electron-preload.js')
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'www', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

function sendToRenderer(action, payload, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return reject(new Error('Main window is not available'));
    }
    const reqId = `req_${++reqSeq}_${Date.now()}`;
    const channel = `wx-api-res:${reqId}`;
    const timer = setTimeout(() => {
      ipcMain.removeAllListeners(channel);
      reject(new Error(`Renderer IPC timeout for action: ${action}`));
    }, timeoutMs);

    ipcMain.once(channel, (_event, result) => {
      clearTimeout(timer);
      resolve(result);
    });
    mainWindow.webContents.send('wx-api-cmd', { reqId, action, payload });
  });
}

// Convert local Windows/Mac image path to data URI if caller passes a filesystem path
function maybeFileToDataUri(val) {
  if (typeof val !== 'string') return val;
  if (val.startsWith('data:') || val.startsWith('http://') || val.startsWith('https://')) return val;
  try {
    if (fs.existsSync(val) && fs.statSync(val).isFile()) {
      const ext = path.extname(val).toLowerCase().replace('.', '');
      const mime = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : (ext === 'gif' ? 'image/gif' : 'image/jpeg'));
      const b64 = fs.readFileSync(val).toString('base64');
      return `data:${mime};base64,${b64}`;
    }
  } catch (_) {}
  return val;
}

function normalizeImageFields(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(normalizeImageFields);
  const copy = { ...obj };
  ['avatar', 'src', 'wallpaperImg'].forEach(k => {
    if (copy[k]) copy[k] = maybeFileToDataUri(copy[k]);
  });
  if (Array.isArray(copy.members)) copy.members = copy.members.map(normalizeImageFields);
  if (Array.isArray(copy.messages)) copy.messages = copy.messages.map(normalizeImageFields);
  return copy;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(body);
}

function getApiDocs() {
  return {
    name: 'WeChat Simulator Local Agent API',
    version: '1.0.0',
    baseUrl: `http://${API_HOST}:${API_PORT}`,
    endpoints: [
      { method: 'GET', path: '/api/health', desc: 'Check app status, theme, fontSize, activeChatId' },
      { method: 'GET', path: '/api/docs', desc: 'Return this machine-readable API schema' },
      { method: 'GET', path: '/api/state', desc: 'Get full simulator state, chats, members, and active messages' },
      { method: 'POST', path: '/api/chats', desc: 'Create single chat or group chat', body: '{ name, isGroup?, groupCount?, avatar?, members? }' },
      { method: 'POST', path: '/api/chats/select', desc: 'Switch active chat or tab', body: '{ chatId? | name? | tab? }' },
      { method: 'POST', path: '/api/chats/clear', desc: 'Clear all messages in a chat', body: '{ chatId? | name? }' },
      { method: 'DELETE', path: '/api/chats/:id', desc: 'Delete a chat by id or name' },
      { method: 'POST', path: '/api/messages', desc: 'Send/append a message (text, image, sticker, voice, redpacket, transfer, call, time, system)', body: '{ chatId?, type, sender, content?, ... }' },
      { method: 'POST', path: '/api/messages/batch', desc: 'Batch append multiple messages', body: '{ chatId?, messages: [...] }' },
      { method: 'PATCH', path: '/api/messages/:id', desc: 'Edit message fields', body: '{ content?, sender?, claimed?, received?, statusText?, failed? }' },
      { method: 'DELETE', path: '/api/messages/:id', desc: 'Delete a message by id' },
      { method: 'PATCH', path: '/api/profile/me', desc: 'Update my profile (supports local file path for avatar)', body: '{ name?, wxid?, avatar?, patSuffix?, walletBalance? }' },
      { method: 'PATCH', path: '/api/profile/chat', desc: 'Update target chat or group member profile', body: '{ chatId?, memberId?, memberName?, name?, avatar?, patSuffix?, pinned?, muted?, unread?, groupCount?, wallpaper?, wallpaperImg? }' },
      { method: 'PATCH', path: '/api/appearance', desc: 'Update theme, fontSize, and statusBar', body: '{ theme?: "dark"|"light", fontSize?: 12.5..22, statusBar?: {...} }' },
      { method: 'POST', path: '/api/screenshot', desc: 'Capture clean mobile-sized PNG screenshot of phone screen (zero editor UI)', body: '{ savePath?: "C:\\\\path\\\\out.png" }' }
    ]
  };
}

function startApiServer() {
  apiServer = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      });
      return res.end();
    }

    const urlObj = new URL(req.url, `http://${API_HOST}:${API_PORT}`);
    const pathname = urlObj.pathname;

    try {
      if (req.method === 'GET' && pathname === '/api/docs') {
        return sendJson(res, 200, getApiDocs());
      }
      if (req.method === 'GET' && pathname === '/api/health') {
        const result = await sendToRenderer('health', {});
        return sendJson(res, 200, { ...result, apiPort: API_PORT });
      }
      if (req.method === 'GET' && pathname === '/api/state') {
        const result = await sendToRenderer('getState', {});
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST' && pathname === '/api/chats') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('createChat', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && pathname === '/api/chats/select') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('selectChat', body);
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'POST' && pathname === '/api/chats/clear') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('clearMessages', body);
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'DELETE' && pathname.startsWith('/api/chats/')) {
        const id = decodeURIComponent(pathname.slice('/api/chats/'.length));
        const result = await sendToRenderer('deleteChat', { id });
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'POST' && pathname === '/api/messages') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('addMessage', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && pathname === '/api/messages/batch') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('addMessagesBatch', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'PATCH' && pathname.startsWith('/api/messages/')) {
        const id = decodeURIComponent(pathname.slice('/api/messages/'.length));
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('updateMessage', { id, patch: body });
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'DELETE' && pathname.startsWith('/api/messages/')) {
        const id = decodeURIComponent(pathname.slice('/api/messages/'.length));
        const result = await sendToRenderer('deleteMessage', { id });
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'PATCH' && pathname === '/api/profile/me') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('updateMyProfile', body);
        return sendJson(res, 200, result);
      }
      if (req.method === 'PATCH' && pathname === '/api/profile/chat') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('updateChatProfile', body);
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'PATCH' && pathname === '/api/appearance') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('updateAppearance', body);
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST' && pathname === '/api/screenshot') {
        const body = await readJsonBody(req);
        const prep = await sendToRenderer('prepareCapture', {});
        try {
          await new Promise(r => setTimeout(r, 80));
          const nativeImg = await mainWindow.webContents.capturePage(prep.rect);
          const pngBuffer = nativeImg.toPNG();
          let savedPath = null;
          if (body && body.savePath) {
            const absPath = path.resolve(String(body.savePath));
            fs.mkdirSync(path.dirname(absPath), { recursive: true });
            fs.writeFileSync(absPath, pngBuffer);
            savedPath = absPath;
          }
          return sendJson(res, 200, {
            ok: true,
            width: prep.rect.width,
            height: prep.rect.height,
            bytes: pngBuffer.length,
            savedPath,
            base64: 'data:image/png;base64,' + pngBuffer.toString('base64')
          });
        } finally {
          await sendToRenderer('restoreCapture', { prevClean: prep.prevClean }).catch(() => {});
        }
      }

      sendJson(res, 404, { ok: false, error: `Unknown endpoint: ${req.method} ${pathname}`, docs: `http://${API_HOST}:${API_PORT}/api/docs` });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: String(err && err.message ? err.message : err) });
    }
  });

  apiServer.listen(API_PORT, API_HOST, () => {
    console.log(`[WeChat Simulator API] Listening on http://${API_HOST}:${API_PORT}`);
  });
}

app.whenReady().then(() => {
  createWindow();
  startApiServer();
});

app.on('window-all-closed', () => {
  if (apiServer) apiServer.close();
  if (process.platform !== 'darwin') app.quit();
});
