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
      backgroundThrottling: false,
      preload: path.join(__dirname, 'electron-preload.js')
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'www', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

function sendToRenderer(action, payload, timeoutMs = 10000) {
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
  ['avatar', 'src', 'wallpaperImg', 'wallpaper', 'image', 'thumb', 'cardAvatar', 'senderAvatar', 'authorAvatar'].forEach(k => {
    if (copy[k]) copy[k] = maybeFileToDataUri(copy[k]);
  });
  if (copy.quote && typeof copy.quote === 'object') copy.quote = normalizeImageFields(copy.quote);
  if (Array.isArray(copy.images)) copy.images = copy.images.map(maybeFileToDataUri);
  if (Array.isArray(copy.members)) copy.members = copy.members.map(normalizeImageFields);
  if (Array.isArray(copy.messages)) copy.messages = copy.messages.map(normalizeImageFields);
  if (Array.isArray(copy.items)) copy.items = copy.items.map(normalizeImageFields);
  if (Array.isArray(copy.recipients)) copy.recipients = copy.recipients.map(normalizeImageFields);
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
    version: '3.0.0',
    baseUrl: `http://${API_HOST}:${API_PORT}`,
    endpoints: [
      { method: 'GET', path: '/api/health', desc: 'Check app status, theme, fontSize, activeChatId' },
      { method: 'GET', path: '/api/docs', desc: 'Return this machine-readable API schema' },
      { method: 'GET', path: '/api/state', desc: 'Get full simulator state, chats, members, and active messages' },
      { method: 'GET', path: '/api/stickers', desc: 'List or search built-in 100 + custom stickers by keyword (?q=奶龙)', query: '?q=keyword' },
      { method: 'POST', path: '/api/stickers/register', desc: 'Register custom local stickers (supports items[] or local dirPath)', body: '{ dirPath?: "C:\\\\stickers", category?, tags?, items?: [{ src, desc, category?, tags? }] }' },
      { method: 'DELETE', path: '/api/stickers/custom', desc: 'Clear all registered custom stickers' },
      { method: 'GET', path: '/api/emojis', desc: 'List or verify built-in 109 inline WeChat emojis (?q=流泪, ?index=5, ?includeData=1)', query: '?q=&index=&includeData=1' },
      { method: 'POST', path: '/api/chats', desc: 'Create single chat or group chat', body: '{ name, isGroup?, groupCount?, avatar?, members? }' },
      { method: 'POST', path: '/api/chats/select', desc: 'Switch active chat or tab', body: '{ chatId? | name? | tab? }' },
      { method: 'POST', path: '/api/chats/clear', desc: 'Clear all messages in a chat', body: '{ chatId? | name? }' },
      { method: 'DELETE', path: '/api/chats/:id', desc: 'Delete a chat by id or name' },
      { method: 'POST', path: '/api/messages', desc: 'Send/append a message (text, image, sticker, voice, redpacket, transfer, call, time, system, recall, link, miniprogram, file, location, video, chatrecord, contact)', body: '{ chatId?, type, sender, content?, ... }' },
      { method: 'POST', path: '/api/messages/batch', desc: 'Batch append multiple messages', body: '{ chatId?, messages: [...] }' },
      { method: 'PATCH', path: '/api/messages/:id', desc: 'Edit message fields', body: '{ content?, sender?, claimed?, received?, statusText?, failed? }' },
      { method: 'DELETE', path: '/api/messages/:id', desc: 'Delete a message by id' },
      { method: 'PATCH', path: '/api/profile/me', desc: 'Update my profile (supports local file path for avatar)', body: '{ name?, wxid?, avatar?, patSuffix?, walletBalance? }' },
      { method: 'PATCH', path: '/api/profile/chat', desc: 'Update target chat or group member profile (including typing, typingText, unreadJumpCount)', body: '{ chatId?, memberId?, memberName?, name?, avatar?, patSuffix?, pinned?, muted?, unread?, typing?, typingText?, unreadJumpCount?, groupCount?, wallpaper?, wallpaperImg? }' },
      { method: 'PATCH', path: '/api/appearance', desc: 'Update theme, fontSize, and statusBar', body: '{ theme?: "dark"|"light", fontSize?: 12.5..22, statusBar?: {...} }' },
      { method: 'POST', path: '/api/scroll', desc: 'Scroll active chat or Moments feed before screenshot', body: '{ messageId? | index? | position?: "top"|"bottom" | percent?: 0..100 | offset?: number }' },
      { method: 'POST', path: '/api/detail/open', desc: 'Open secondary voucher/detail page (redpacket, transfer, bill, wallet, profile, chatrecord)', body: '{ type: "redpacket"|"transfer"|"bill"|"wallet"|"profile"|"chatrecord", messageId?, ... }' },
      { method: 'GET', path: '/api/moments', desc: 'List all Moments or filter by friend (?author=王老师(导))' },
      { method: 'POST', path: '/api/moments', desc: 'Publish a Moment as any friend/me (supports 1-9 local image paths)', body: '{ author?, text, images?, time?, location?, likes?, comments? }' },
      { method: 'POST', path: '/api/moments/open', desc: 'Open full Moments feed or a specific friend Moments page before screenshot', body: '{ author?: "王老师(导)" }' },
      { method: 'POST', path: '/api/moments/comment', desc: 'Add a comment/reply to a Moment', body: '{ momentId?, user, replyTo?, text }' },
      { method: 'DELETE', path: '/api/moments/:id', desc: 'Delete a Moment by id' },
      { method: 'GET', path: '/api/scene/export', desc: 'Export full simulator scene (profiles, chats, moments, theme, custom stickers) as JSON' },
      { method: 'POST', path: '/api/scene/import', desc: 'Import full scene JSON template and switch immediately', body: '{ scene: {...} }' },
      { method: 'POST', path: '/api/scene/run', desc: 'Execute a multi-step storyboard script and output all screenshots in one request', body: '{ steps: [{ action, ... }] }' },
      { method: 'POST', path: '/api/screenshot', desc: 'Capture clean mobile PNG screenshot (set fullScroll: true for full-conversation long screenshot)', body: '{ savePath?: "C:\\\\path\\\\out.png", fullScroll?: false, cssSize?: false }' },
      { method: 'POST', path: '/api/video/record', desc: 'Record active chat playback as vertical WebM video with optional typing & pop sound', body: '{ chatId?, intervalMs?: 1000, typing?: true, sound?: true, savePath?: "C:\\\\path\\\\chat.webm" }' },
      { method: 'POST', path: '/api/video/gif', desc: 'Export active chat or message range as looping GIF89a animation', body: '{ chatId?, startIdx?, endIdx?, intervalMs?: 900, savePath?: "C:\\\\path\\\\clip.gif" }' },
      { method: 'POST', path: '/api/messages/auto-time', desc: 'Auto-insert incrementing timestamps across active chat', body: '{ chatId?, startTime?: "20:00", everyN?: 3, stepMinutes?: 2, replaceExisting?: true }' },
      { method: 'POST', path: '/api/text/parse', desc: 'Smart-parse pasted WeChat text or novel dialogue into chat messages', body: '{ chatId?, text, clearFirst?: false }' },
      { method: 'POST', path: '/api/history/undo', desc: 'Undo last editing action' },
      { method: 'POST', path: '/api/history/redo', desc: 'Redo previously undone action' },
      { method: 'GET', path: '/api/slots', desc: 'List 4 local scene quick-switch slots' },
      { method: 'POST', path: '/api/slots/save', desc: 'Save current scene to quick slot 1..4', body: '{ slot: 1, label?: "课题组" }' },
      { method: 'POST', path: '/api/slots/load', desc: 'Load saved scene from quick slot 1..4', body: '{ slot: 1 }' }
    ]
  };
}

async function captureScreenshotInternal(body = {}) {
  const prep = await sendToRenderer('prepareCapture', {});
  try {
    await new Promise(r => setTimeout(r, 80));

    // Full-conversation seamless long screenshot mode
    if (body && body.fullScroll) {
      const metrics = await sendToRenderer('getScrollMetrics', {});
      if (metrics && metrics.ok && metrics.canScroll) {
        const origScroll = metrics.scrollTop;
        try {
          const fullSample = await mainWindow.webContents.capturePage();
          const fullSize = fullSample.getSize();
          const vpW = (prep.viewport && prep.viewport.width) || mainWindow.getContentSize()[0] || fullSize.width;
          const vpH = (prep.viewport && prep.viewport.height) || mainWindow.getContentSize()[1] || fullSize.height;
          const sx = fullSize.width / vpW;
          const sy = fullSize.height / vpH;
          const cx = Math.max(0, Math.min(fullSize.width - 1, Math.round(prep.rect.x * sx)));
          const cy = Math.max(0, Math.min(fullSize.height - 1, Math.round(prep.rect.y * sy)));
          const cw = Math.max(1, Math.min(fullSize.width - cx, Math.round(prep.rect.width * sx)));
          const ch = Math.max(1, Math.min(fullSize.height - cy, Math.round(prep.rect.height * sy)));

          const viewH = metrics.clientHeight;
          const totalScrollH = metrics.scrollHeight;
          const maxScroll = metrics.maxScroll;
          const step = Math.max(60, viewH - 24);
          const positions = [0];
          let y = 0;
          while (y < maxScroll) {
            y = Math.min(maxScroll, y + step);
            positions.push(y);
          }

          const headerPx = Math.round(metrics.headerHeight * sy);
          const footerSrcY = Math.round(metrics.footerTop * sy);
          const footerPx = Math.max(0, ch - footerSrcY);
          const totalBodyPx = Math.round(totalScrollH * sy);
          const totalHeight = headerPx + totalBodyPx + footerPx;

          const frames = [];
          let prevEnd = 0;
          for (const pos of positions) {
            await sendToRenderer('scrollView', { offset: pos });
            await new Promise(r => setTimeout(r, 70));
            const cap = await mainWindow.webContents.capturePage();
            const cropped = cap.crop({ x: cx, y: cy, width: cw, height: ch });
            const sliceStartInView = Math.max(0, prevEnd - pos);
            const sliceH = Math.min(viewH - sliceStartInView, totalScrollH - (pos + sliceStartInView));
            frames.push({
              dataUrl: cropped.toDataURL(),
              sy: Math.round((metrics.headerHeight + sliceStartInView) * sy),
              sh: Math.max(0, Math.round(sliceH * sy)),
              dy: Math.round((metrics.headerHeight + pos + sliceStartInView) * sy)
            });
            prevEnd = pos + viewH;
          }

          const stitchPayload = {
            frames,
            width: cw,
            totalHeight,
            headerPx,
            footerSrcY,
            footerPx,
            targetCssWidth: body.cssSize ? Math.round(prep.rect.width) : 0,
            targetCssHeight: body.cssSize ? Math.round(metrics.headerHeight + totalScrollH + metrics.footerHeight) : 0
          };
          const stitched = await sendToRenderer('stitchLongScreenshot', stitchPayload, 30000);
          if (!stitched || !stitched.ok) {
            throw new Error((stitched && stitched.error) || 'Failed to stitch long screenshot');
          }
          const b64Raw = stitched.base64.split(',')[1];
          const pngBuffer = Buffer.from(b64Raw, 'base64');
          let savedPath = null;
          if (body && body.savePath) {
            const absPath = path.resolve(String(body.savePath));
            fs.mkdirSync(path.dirname(absPath), { recursive: true });
            fs.writeFileSync(absPath, pngBuffer);
            savedPath = absPath;
          }
          return {
            ok: true,
            fullScroll: true,
            framesCaptured: frames.length,
            width: stitched.width,
            height: stitched.height,
            scale: Number(sx.toFixed(3)),
            bytes: pngBuffer.length,
            savedPath,
            base64: stitched.base64
          };
        } finally {
          await sendToRenderer('scrollView', { offset: origScroll }).catch(() => {});
        }
      }
    }

    // Standard single-screen capture
    const fullImg = await mainWindow.webContents.capturePage();
    const fullSize = fullImg.getSize();
    const vpW = (prep.viewport && prep.viewport.width) || mainWindow.getContentSize()[0] || fullSize.width;
    const vpH = (prep.viewport && prep.viewport.height) || mainWindow.getContentSize()[1] || fullSize.height;
    const sx = fullSize.width / vpW;
    const sy = fullSize.height / vpH;
    const cx = Math.max(0, Math.min(fullSize.width - 1, Math.round(prep.rect.x * sx)));
    const cy = Math.max(0, Math.min(fullSize.height - 1, Math.round(prep.rect.y * sy)));
    const cw = Math.max(1, Math.min(fullSize.width - cx, Math.round(prep.rect.width * sx)));
    const ch = Math.max(1, Math.min(fullSize.height - cy, Math.round(prep.rect.height * sy)));
    let finalImg = fullImg.crop({ x: cx, y: cy, width: cw, height: ch });
    if (body && body.cssSize) {
      finalImg = finalImg.resize({ width: Math.round(prep.rect.width), height: Math.round(prep.rect.height), quality: 'best' });
    }
    const finalSize = finalImg.getSize();
    const pngBuffer = finalImg.toPNG();
    let savedPath = null;
    if (body && body.savePath) {
      const absPath = path.resolve(String(body.savePath));
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, pngBuffer);
      savedPath = absPath;
    }
    return {
      ok: true,
      fullScroll: false,
      width: finalSize.width,
      height: finalSize.height,
      cssWidth: Math.round(prep.rect.width),
      cssHeight: Math.round(prep.rect.height),
      scale: Number(sx.toFixed(3)),
      bytes: pngBuffer.length,
      savedPath,
      base64: 'data:image/png;base64,' + pngBuffer.toString('base64')
    };
  } finally {
    await sendToRenderer('restoreCapture', { prevClean: prep.prevClean }).catch(() => {});
  }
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
      if (req.method === 'GET' && pathname === '/api/stickers') {
        const q = urlObj.searchParams.get('q') || '';
        const result = await sendToRenderer('getStickers', { q });
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST' && pathname === '/api/stickers/register') {
        const raw = await readJsonBody(req);
        const items = Array.isArray(raw.items) ? raw.items.map(normalizeImageFields) : [];
        if (raw.dirPath && typeof raw.dirPath === 'string' && fs.existsSync(raw.dirPath) && fs.statSync(raw.dirPath).isDirectory()) {
          const files = fs.readdirSync(raw.dirPath).filter(fn => /\.(png|jpe?g|webp|gif)$/i.test(fn)).sort();
          for (const fn of files) {
            const full = path.join(raw.dirPath, fn);
            const base = path.basename(fn, path.extname(fn));
            items.push({
              src: maybeFileToDataUri(full),
              desc: base,
              category: raw.category || path.basename(raw.dirPath),
              tags: raw.tags ? `${raw.tags} ${base}` : base
            });
          }
        }
        const result = await sendToRenderer('registerStickers', { items, category: raw.category, tags: raw.tags }, 20000);
        return sendJson(res, 200, result);
      }
      if (req.method === 'DELETE' && pathname === '/api/stickers/custom') {
        const result = await sendToRenderer('clearCustomStickers', {});
        return sendJson(res, 200, result);
      }
      if (req.method === 'GET' && pathname === '/api/emojis') {
        const q = urlObj.searchParams.get('q') || '';
        const index = urlObj.searchParams.get('index');
        const includeData = urlObj.searchParams.get('includeData') === '1' || urlObj.searchParams.get('includeData') === 'true';
        const result = await sendToRenderer('getEmojis', { q, index, includeData });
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
      if (req.method === 'POST' && pathname === '/api/scroll') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('scrollView', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && pathname === '/api/detail/open') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('openDetail', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'GET' && pathname === '/api/moments') {
        const author = urlObj.searchParams.get('author') || '';
        const result = await sendToRenderer('getMoments', { author });
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST' && pathname === '/api/moments') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('postMoment', body);
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST' && pathname === '/api/moments/open') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('openMoments', body);
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST' && pathname === '/api/moments/comment') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('addMomentComment', body);
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'DELETE' && pathname.startsWith('/api/moments/')) {
        const id = decodeURIComponent(pathname.slice('/api/moments/'.length));
        const result = await sendToRenderer('deleteMoment', { id });
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'GET' && pathname === '/api/scene/export') {
        const result = await sendToRenderer('exportScene', {});
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST' && pathname === '/api/scene/import') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('importScene', body, 20000);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && pathname === '/api/scene/run') {
        const body = await readJsonBody(req);
        const steps = Array.isArray(body.steps) ? body.steps : [];
        const results = [];
        const screenshots = [];
        for (let i = 0; i < steps.length; i++) {
          const st = normalizeImageFields(steps[i] || {});
          const act = String(st.action || '').toLowerCase();
          let r = { ok: false, error: 'Unknown step action: ' + act };
          if (act === 'appearance') r = await sendToRenderer('updateAppearance', st);
          else if (act === 'profile_me') r = await sendToRenderer('updateMyProfile', st);
          else if (act === 'profile_chat') r = await sendToRenderer('updateChatProfile', st);
          else if (act === 'create_chat') r = await sendToRenderer('createChat', st);
          else if (act === 'select_chat') r = await sendToRenderer('selectChat', st);
          else if (act === 'clear_chat') r = await sendToRenderer('clearMessages', st);
          else if (act === 'message') r = await sendToRenderer('addMessage', st);
          else if (act === 'messages_batch') r = await sendToRenderer('addMessagesBatch', st);
          else if (act === 'scroll') r = await sendToRenderer('scrollView', st);
          else if (act === 'moments_publish') r = await sendToRenderer('postMoment', st);
          else if (act === 'moments_open') r = await sendToRenderer('openMoments', st);
          else if (act === 'open_detail') r = await sendToRenderer('openDetail', st);
          else if (act === 'auto_time') r = await sendToRenderer('autoTimestamps', st);
          else if (act === 'parse_text') r = await sendToRenderer('parseFreeText', st);
          else if (act === 'wait') {
            await new Promise(resWait => setTimeout(resWait, Math.max(0, Math.min(10000, Number(st.ms) || 150))));
            r = { ok: true, waitedMs: Number(st.ms) || 150 };
          } else if (act === 'screenshot') {
            r = await captureScreenshotInternal(st);
            screenshots.push({ step: i, savedPath: r.savedPath, width: r.width, height: r.height, fullScroll: r.fullScroll });
            if (body.omitBase64 !== false && r.savedPath) {
              r = { ok: r.ok, width: r.width, height: r.height, fullScroll: r.fullScroll, bytes: r.bytes, savedPath: r.savedPath };
            }
          }
          results.push({ step: i, action: act, result: r });
          if (r && r.ok === false && body.stopOnError !== false) break;
        }
        return sendJson(res, 200, { ok: true, completedSteps: results.length, totalSteps: steps.length, screenshots, results });
      }
      if (req.method === 'POST' && pathname === '/api/screenshot') {
        const body = await readJsonBody(req);
        const result = await captureScreenshotInternal(body);
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST' && pathname === '/api/video/record') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('recordChatVideo', body, 120000);
        if (!result || !result.ok) {
          return sendJson(res, 400, result || { ok: false, error: 'Video recording failed' });
        }
        let savedPath = null;
        if (body && body.savePath && result.base64) {
          const absPath = path.resolve(String(body.savePath));
          fs.mkdirSync(path.dirname(absPath), { recursive: true });
          const rawB64 = result.base64.split(',')[1];
          fs.writeFileSync(absPath, Buffer.from(rawB64, 'base64'));
          savedPath = absPath;
        }
        return sendJson(res, 200, {
          ok: true,
          mimeType: result.mimeType,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
          messageCount: result.messageCount,
          savedPath,
          base64: (body && body.omitBase64 && savedPath) ? undefined : result.base64
        });
      }

      if (req.method === 'POST' && pathname === '/api/messages/auto-time') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await sendToRenderer('autoTimestamps', body));
      }
      if (req.method === 'POST' && pathname === '/api/text/parse') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('parseFreeText', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && pathname === '/api/history/undo') {
        return sendJson(res, 200, await sendToRenderer('undo', {}));
      }
      if (req.method === 'POST' && pathname === '/api/history/redo') {
        return sendJson(res, 200, await sendToRenderer('redo', {}));
      }
      if (req.method === 'GET' && pathname === '/api/slots') {
        return sendJson(res, 200, await sendToRenderer('listSlots', {}));
      }
      if (req.method === 'POST' && pathname === '/api/slots/save') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await sendToRenderer('saveSlot', body));
      }
      if (req.method === 'POST' && pathname === '/api/slots/load') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('loadSlot', body);
        return sendJson(res, result.ok ? 200 : 404, result);
      }
      if (req.method === 'POST' && pathname === '/api/video/gif') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('exportChatGif', body, 120000);
        if (!result || !result.ok) {
          return sendJson(res, 400, result || { ok: false, error: 'GIF export failed' });
        }
        let savedPath = null;
        if (body && body.savePath && result.base64) {
          const absPath = path.resolve(String(body.savePath));
          fs.mkdirSync(path.dirname(absPath), { recursive: true });
          const rawB64 = result.base64.split(',')[1];
          fs.writeFileSync(absPath, Buffer.from(rawB64, 'base64'));
          savedPath = absPath;
        }
        return sendJson(res, 200, {
          ok: true,
          mimeType: result.mimeType,
          width: result.width,
          height: result.height,
          frames: result.frames,
          bytes: result.bytes,
          savedPath,
          base64: (body && body.omitBase64 && savedPath) ? undefined : result.base64
        });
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
