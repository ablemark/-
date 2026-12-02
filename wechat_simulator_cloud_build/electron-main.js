const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const os = require('os');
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
    title: '微聊工坊 ChatStudio · 对话体分镜创作工作台',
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
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    if (url.startsWith('file://') && url.includes('wechat_help.html')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1180,
          height: 820,
          autoHideMenuBar: true,
          title: '微聊工坊 · 交互式帮助中心'
        }
      };
    }
    return { action: 'deny' };
  });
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
  ['avatar', 'src', 'wallpaperImg', 'wallpaper', 'image', 'thumb', 'cardAvatar', 'senderAvatar', 'authorAvatar', 'toAvatar'].forEach(k => {
    if (copy[k]) copy[k] = maybeFileToDataUri(copy[k]);
  });
  if (copy.quote && typeof copy.quote === 'object') copy.quote = normalizeImageFields(copy.quote);
  if (Array.isArray(copy.images)) copy.images = copy.images.map(maybeFileToDataUri);
  if (Array.isArray(copy.members)) copy.members = copy.members.map(normalizeImageFields);
  if (Array.isArray(copy.messages)) copy.messages = copy.messages.map(normalizeImageFields);
  if (Array.isArray(copy.items)) copy.items = copy.items.map(normalizeImageFields);
  if (Array.isArray(copy.recipients)) copy.recipients = copy.recipients.map(normalizeImageFields);
  if (Array.isArray(copy.mappings)) copy.mappings = copy.mappings.map(normalizeImageFields);
  if (Array.isArray(copy.requests)) copy.requests = copy.requests.map(normalizeImageFields);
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
    version: '5.0.0',
    baseUrl: `http://${API_HOST}:${API_PORT}`,
    endpoints: [
      { method: 'GET', path: '/api/health', desc: 'Check app status, theme, fontSize, activeChatId' },
      { method: 'GET', path: '/api/license', desc: 'Check current license tier (free | pro | max)' },
      { method: 'POST', path: '/api/license/activate', desc: 'Activate Pro or Max license key', body: '{ key: "CSMAX-..." }' },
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
      { method: 'POST', path: '/api/slots/load', desc: 'Load saved scene from quick slot 1..4', body: '{ slot: 1 }' },
      { method: 'POST', path: '/api/persona/replace', desc: 'Globally replace role names/avatars across chats, quotes, @mentions and Moments', body: '{ fromName?, toName?, toAvatar?, mappings?: [{ fromName, toName, toAvatar? }] }' },
      { method: 'POST', path: '/api/templates/apply', desc: '[Max] Apply preset creator storyboard template (work | campus | love | antifraud)', body: '{ template: "work"|"campus"|"love"|"antifraud", chatId? }' },
      { method: 'POST', path: '/api/scene/export-script', desc: '[Max] Reverse-export active chat to voiceover .txt or /api/scene/run .json', body: '{ chatId?, format?: "txt"|"json" }' },
      { method: 'POST', path: '/api/screenshot/paginate', desc: '[Max] Auto-split long chat by bubble boundaries into multiple 9:16 PNGs (never cuts bubbles)', body: '{ outDir?: "C:\\\\out", prefix?: "page", cssSize?: false }' },
      { method: 'POST', path: '/api/scene/export-srt', desc: '[Max] Export Jianying-ready .srt subtitle timeline aligned to chat messages', body: '{ chatId?, intervalMs?: 1200, includeSpeaker?: true, savePath? }' },
      { method: 'POST', path: '/api/watch/start', desc: '[Max] Start desktop inbox folder auto-watcher (drop .json scripts to auto-render PNGs)', body: '{ inboxDir: "C:\\\\inbox", outDir: "C:\\\\output" }' },
      { method: 'POST', path: '/api/watch/stop', desc: '[Max] Stop inbox folder auto-watcher' },
      { method: 'GET', path: '/api/watch/status', desc: '[Max] Check inbox folder watcher status and processed count' },
      { method: 'POST', path: '/api/collage', desc: 'Compose 1-4 screenshots into Xiaohongshu 3:4, horizontal or 2x2 showcase PNG', body: '{ images: ["path_or_dataUrl"], layout?: "xhs_3_4"|"horizontal"|"grid_2x2", bgTheme?: "mint"|"warm"|"lavender"|"dark", title?, savePath? }' }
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


const MAX_PUBLIC_ROUTES = new Set(['/api/health', '/api/docs', '/api/license', '/api/license/activate']);
async function checkMaxApiAccess(pathname) {
  if (MAX_PUBLIC_ROUTES.has(pathname)) return { ok: true };
  const lic = await sendToRenderer('getLicense', {});
  if (lic && lic.tier === 'max') return { ok: true, license: lic };
  return {
    ok: false,
    error: '本地自动化 HTTP API 仅限「微聊工坊 工作室 Max 版」使用，请先在软件右上角或调用 POST /api/license/activate 激活 CSMAX 卡密',
    currentTier: (lic && lic.tier) || 'free',
    requiredTier: 'max'
  };
}


let watchState = { active: false, inboxDir: null, outDir: null, timer: null, busy: false, processedCount: 0, lastFile: null, lastError: null };

async function runSceneStepsInternal(steps, options = {}) {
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
    else if (act === 'replace_persona') r = await sendToRenderer('replacePersona', st);
    else if (act === 'wait') {
      await new Promise(resWait => setTimeout(resWait, Math.max(0, Math.min(10000, Number(st.ms) || 150))));
      r = { ok: true, waitedMs: Number(st.ms) || 150 };
    } else if (act === 'screenshot') {
      if (!st.savePath && options.defaultOutDir) {
        st.savePath = path.join(options.defaultOutDir, `${options.filePrefix || 'shot'}_${String(i + 1).padStart(2, '0')}.png`);
      }
      r = await captureScreenshotInternal(st);
      screenshots.push({ step: i, savedPath: r.savedPath, width: r.width, height: r.height, fullScroll: r.fullScroll });
      if (options.omitBase64 !== false && r.savedPath) {
        r = { ok: r.ok, width: r.width, height: r.height, fullScroll: r.fullScroll, bytes: r.bytes, savedPath: r.savedPath };
      }
    }
    results.push({ step: i, action: act, result: r });
    if (r && r.ok === false && options.stopOnError !== false) break;
  }
  return { ok: true, completedSteps: results.length, totalSteps: steps.length, screenshots, results };
}

async function pollWatchInboxOnce() {
  if (!watchState.active || watchState.busy || !watchState.inboxDir) return;
  watchState.busy = true;
  try {
    const files = fs.readdirSync(watchState.inboxDir).filter(fn => fn.toLowerCase().endsWith('.json')).sort();
    for (const fn of files) {
      const full = path.join(watchState.inboxDir, fn);
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
      const base = path.basename(fn, path.extname(fn));
      try {
        const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
        const steps = Array.isArray(parsed.steps)
          ? parsed.steps
          : (Array.isArray(parsed) ? [{ action: 'clear_chat' }, { action: 'messages_batch', messages: parsed }, { action: 'screenshot', fullScroll: true }] : []);
        if (steps.length) {
          await runSceneStepsInternal(steps, { defaultOutDir: watchState.outDir, filePrefix: base, omitBase64: true });
        }
        const doneDir = path.join(watchState.inboxDir, 'done');
        fs.mkdirSync(doneDir, { recursive: true });
        fs.renameSync(full, path.join(doneDir, `${base}_${Date.now()}.json`));
        watchState.processedCount++;
        watchState.lastFile = fn;
        watchState.lastError = null;
      } catch (e) {
        watchState.lastError = `${fn}: ${e && e.message ? e.message : String(e)}`;
      }
    }
  } catch (e) {
    watchState.lastError = String(e && e.message ? e.message : e);
  } finally {
    watchState.busy = false;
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
      if (req.method === 'GET' && pathname === '/api/license') {
        return sendJson(res, 200, await sendToRenderer('getLicense', {}));
      }
      if (req.method === 'POST' && pathname === '/api/license/activate') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('activateLicense', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      const maxGate = await checkMaxApiAccess(pathname);
      if (!maxGate.ok) {
        return sendJson(res, 403, maxGate);
      }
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
          else if (act === 'replace_persona') r = await sendToRenderer('replacePersona', st);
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

      if (req.method === 'POST' && pathname === '/api/persona/replace') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('replacePersona', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && pathname === '/api/templates/apply') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('applyCreatorTemplate', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && pathname === '/api/scene/export-script') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('exportDialogueScript', body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && pathname === '/api/screenshot/paginate') {
        const body = await readJsonBody(req);
        const plan = await sendToRenderer('getPaginatePlan', {});
        if (!plan || !plan.ok) return sendJson(res, 400, plan || { ok: false, error: 'Failed to compute pagination' });
        const outDir = body && body.outDir ? path.resolve(String(body.outDir)) : null;
        const prefix = (body && body.prefix) ? String(body.prefix) : 'page';
        if (outDir) fs.mkdirSync(outDir, { recursive: true });
        const pages = [];
        for (let i = 0; i < plan.offsets.length; i++) {
          await sendToRenderer('scrollView', { offset: plan.offsets[i] });
          await new Promise(r => setTimeout(r, 70));
          const savePath = outDir ? path.join(outDir, `${prefix}_${String(i + 1).padStart(2, '0')}.png`) : undefined;
          const cap = await captureScreenshotInternal({ savePath, cssSize: !!(body && body.cssSize) });
          pages.push({ page: i + 1, scrollTop: plan.offsets[i], width: cap.width, height: cap.height, savedPath: cap.savedPath, base64: (body && body.omitBase64 && cap.savedPath) ? undefined : cap.base64 });
        }
        return sendJson(res, 200, { ok: true, pageCount: pages.length, pages });
      }
      if (req.method === 'POST' && pathname === '/api/scene/export-srt') {
        const body = await readJsonBody(req);
        const result = await sendToRenderer('exportSrt', body);
        if (!result || !result.ok) return sendJson(res, 400, result || { ok: false, error: 'SRT export failed' });
        let savedPath = null;
        if (body && body.savePath) {
          const absPath = path.resolve(String(body.savePath));
          fs.mkdirSync(path.dirname(absPath), { recursive: true });
          fs.writeFileSync(absPath, result.content, 'utf8');
          savedPath = absPath;
        }
        return sendJson(res, 200, { ...result, savedPath });
      }
      if (req.method === 'POST' && pathname === '/api/watch/start') {
        const body = await readJsonBody(req);
        if (!body || !body.inboxDir) return sendJson(res, 400, { ok: false, error: 'inboxDir is required' });
        const inboxDir = path.resolve(String(body.inboxDir));
        const outDir = path.resolve(String(body.outDir || path.join(inboxDir, 'output')));
        fs.mkdirSync(inboxDir, { recursive: true });
        fs.mkdirSync(outDir, { recursive: true });
        if (watchState.timer) clearInterval(watchState.timer);
        watchState = { active: true, inboxDir, outDir, timer: setInterval(pollWatchInboxOnce, 1500), busy: false, processedCount: 0, lastFile: null, lastError: null };
        pollWatchInboxOnce();
        return sendJson(res, 200, { ok: true, active: true, inboxDir, outDir });
      }
      if (req.method === 'POST' && pathname === '/api/watch/stop') {
        if (watchState.timer) clearInterval(watchState.timer);
        watchState.active = false; watchState.timer = null;
        return sendJson(res, 200, { ok: true, active: false, processedCount: watchState.processedCount });
      }
      if (req.method === 'GET' && pathname === '/api/watch/status') {
        return sendJson(res, 200, { ok: true, active: watchState.active, inboxDir: watchState.inboxDir, outDir: watchState.outDir, processedCount: watchState.processedCount, lastFile: watchState.lastFile, lastError: watchState.lastError });
      }
      if (req.method === 'POST' && pathname === '/api/collage') {
        const body = normalizeImageFields(await readJsonBody(req));
        const result = await sendToRenderer('createCollage', body, 30000);
        if (!result || !result.ok) return sendJson(res, 400, result || { ok: false, error: 'Collage failed' });
        let savedPath = null;
        if (body && body.savePath && result.base64) {
          const absPath = path.resolve(String(body.savePath));
          fs.mkdirSync(path.dirname(absPath), { recursive: true });
          const rawB64 = result.base64.split(',')[1];
          fs.writeFileSync(absPath, Buffer.from(rawB64, 'base64'));
          savedPath = absPath;
        }
        return sendJson(res, 200, {
          ok: true, layout: result.layout, width: result.width, height: result.height, count: result.count,
          savedPath, base64: (body && body.omitBase64 && savedPath) ? undefined : result.base64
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


// =========================================================================
// 局域网文件传输助手（类似微信文件传输助手，免费版可用，零依赖流式直传）
// =========================================================================
const LAN_PORT = Number(process.env.WX_LAN_PORT || 17891);
let lanServer = null;
let lanItems = []; // { id, kind:'text'|'file', from:'pc'|'mobile', text, fileName, fileSize, mimeType, isImage, filePath, createdAt }
let lanSaveDir = null;

function ensureLanSaveDir() {
  if (!lanSaveDir) {
    const base = app.getPath ? app.getPath('downloads') : os.homedir();
    lanSaveDir = path.join(base, 'ChatStudio_LAN_Transfer');
  }
  fs.mkdirSync(lanSaveDir, { recursive: true });
  return lanSaveDir;
}

function getLanIpv4Urls(port) {
  const nets = os.networkInterfaces();
  const list = [];
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal) {
        list.push(ni.address);
      }
    }
  }
  list.sort((a, b) => {
    const score = (ip) => ip.startsWith('192.168.') ? 0 : (ip.startsWith('10.') ? 1 : (ip.startsWith('172.') ? 2 : 3));
    return score(a) - score(b);
  });
  return list.map((ip) => `http://${ip}:${port}`);
}

function guessSimpleMime(filename) {
  const ext = path.extname(filename || '').toLowerCase();
  const map = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
    '.pdf': 'application/pdf', '.zip': 'application/zip', '.apk': 'application/vnd.android.package-archive',
    '.exe': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
  return map[ext] || 'application/octet-stream';
}

function sanitizeLanFileName(rawName) {
  const base = path.basename(String(rawName || 'file.bin')).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
  return base || `file_${Date.now()}.bin`;
}

function serializeLanItems() {
  return lanItems.map((it) => ({
    id: it.id,
    kind: it.kind,
    from: it.from,
    text: it.text || '',
    fileName: it.fileName || '',
    fileSize: it.fileSize || 0,
    mimeType: it.mimeType || '',
    isImage: !!it.isImage,
    createdAt: it.createdAt,
    downloadPath: it.kind === 'file' ? `/lan/file/${encodeURIComponent(it.id)}` : ''
  }));
}

function getLanMobileWebHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>微聊工坊 · 局域网文件传输助手</title>
<style>
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{font:15px/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#ededed;color:#111;display:flex;flex-direction:column}
header{background:#ededed;border-bottom:1px solid #dcdcdc;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0}
header h1{font-size:16px;margin:0;display:flex;align-items:center;gap:6px}
.dot{width:8px;height:8px;border-radius:50%;background:#07c160;display:inline-block}
.sub{font-size:12px;color:#666}
#feed{flex:1;overflow-y:auto;padding:14px 12px;display:flex;flex-direction:column;gap:12px}
.row{display:flex;align-items:flex-start;gap:8px}
.row.me{flex-direction:row-reverse}
.av{width:36px;height:36px;border-radius:6px;flex:none;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#fff;background:#07c160}
.row.pc .av{background:#2b6cb0}
.bubble{max-width:78%;background:#fff;border-radius:7px;padding:9px 11px;word-break:break-word;box-shadow:0 1px 1px rgba(0,0,0,.04)}
.row.me .bubble{background:#95ec69}
.meta{font-size:11px;color:#777;margin-top:5px;display:flex;align-items:center;gap:10px}
.meta a,.meta button{font:inherit;font-size:12px;color:#576b95;background:none;border:0;padding:0;cursor:pointer;text-decoration:none}
.thumb{max-width:190px;max-height:190px;border-radius:6px;display:block;margin-bottom:6px;background:#f4f4f4}
.fcard{display:flex;align-items:center;gap:10px;min-width:190px}
.fico{width:38px;height:42px;border-radius:5px;background:#153f38;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none}
.fname{font-size:13.5px;font-weight:600;line-height:1.3;word-break:break-all}
.fsize{font-size:11.5px;color:#777;margin-top:2px}
footer{background:#f7f7f7;border-top:1px solid #dcdcdc;padding:8px 10px calc(8px + env(safe-area-inset-bottom));display:flex;gap:8px;align-items:center;flex-shrink:0}
input[type=text]{flex:1;padding:9px 11px;border:1px solid #ddd;border-radius:7px;background:#fff;font:inherit;outline:none}
button.btn{border:0;border-radius:7px;padding:9px 13px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.btn-file{background:#fff;border:1px solid #ccc;color:#222}
.btn-send{background:#07c160;color:#fff}
#prog{display:none;padding:6px 12px;background:#e6f7ee;color:#115e38;font-size:12.5px;text-align:center}
</style>
</head>
<body>
<header>
  <h1><span class="dot"></span>文件传输助手（局域网）</h1>
  <span class="sub" id="st">已连接电脑</span>
</header>
<div id="prog"></div>
<div id="feed"></div>
<footer>
  <input id="filePick" type="file" multiple hidden>
  <button class="btn btn-file" id="btnPick" type="button">📎 传文件</button>
  <input id="txt" type="text" placeholder="发文字给电脑...">
  <button class="btn btn-send" id="btnSend" type="button">发送</button>
</footer>
<script>
const $=id=>document.getElementById(id);
const fmtSize=b=>b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(2)+' MB';
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
let lastSig='';
async function refresh(){
  try{
    const r=await fetch('/lan/list').then(x=>x.json());
    if(!r.ok)return;
    const sig=JSON.stringify(r.items.map(i=>i.id));
    if(sig===lastSig)return;
    lastSig=sig;
    const feed=$('feed');
    if(!r.items.length){
      feed.innerHTML='<div style="text-align:center;color:#888;margin-top:36px;font-size:13.5px;">暂无传输记录<br>点击下方「📎 传文件」或发文字即可与电脑秒传</div>';
      return;
    }
    feed.innerHTML=r.items.map(it=>{
      const isMe=it.from==='mobile';
      let content='';
      if(it.kind==='text'){
        content='<div>'+esc(it.text)+'</div><div class="meta"><span>'+(isMe?'手机':'电脑')+' · '+it.createdAt+'</span><button type="button" data-copy="'+esc(it.text)+'">复制</button></div>';
      }else{
        const ext=(it.fileName.split('.').pop()||'FILE').slice(0,4).toUpperCase();
        content=(it.isImage?'<img class="thumb" src="'+it.downloadPath+'?inline=1" alt="">':'')
          +'<div class="fcard"><div class="fico">'+esc(ext)+'</div><div><div class="fname">'+esc(it.fileName)+'</div><div class="fsize">'+fmtSize(it.fileSize)+'</div></div></div>'
          +'<div class="meta"><span>'+(isMe?'手机':'电脑')+' · '+it.createdAt+'</span><a href="'+it.downloadPath+'" download="'+esc(it.fileName)+'">⬇ 下载文件</a></div>';
      }
      return '<div class="row '+(isMe?'me':'pc')+'"><div class="av">'+(isMe?'手机':'电脑')+'</div><div class="bubble">'+content+'</div></div>';
    }).join('');
    feed.scrollTop=feed.scrollHeight;
  }catch(e){$('st').textContent='连接中断';}
}
$('feed').addEventListener('click',e=>{
  const b=e.target.closest('button[data-copy]');if(!b)return;
  const t=b.dataset.copy;
  if(navigator.clipboard)navigator.clipboard.writeText(t).catch(()=>{});
  b.textContent='已复制';setTimeout(()=>b.textContent='复制',1200);
});
$('btnSend').onclick=async()=>{
  const text=$('txt').value.trim();if(!text)return;
  $('txt').value='';
  await fetch('/lan/text',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,from:'mobile'})});
  lastSig='';refresh();
};
$('txt').addEventListener('keydown',e=>{if(e.key==='Enter')$('btnSend').click();});
$('btnPick').onclick=()=>$('filePick').click();
$('filePick').onchange=async e=>{
  const files=[...e.target.files];if(!files.length)return;
  const p=$('prog');p.style.display='block';
  for(let i=0;i<files.length;i++){
    const f=files[i];
    p.textContent='正在上传 ('+(i+1)+'/'+files.length+'): '+f.name+' ('+fmtSize(f.size)+')...';
    await fetch('/lan/upload',{method:'POST',headers:{'X-File-Name':encodeURIComponent(f.name),'X-From':'mobile','Content-Type':f.type||'application/octet-stream'},body:f});
  }
  p.style.display='none';e.target.value='';lastSig='';refresh();
};
refresh();setInterval(refresh,1600);
</script>
</body>
</html>`;
}

function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function startLanServer() {
  if (lanServer) {
    return { ok: true, active: true, port: LAN_PORT, urls: getLanIpv4Urls(LAN_PORT), saveDir: ensureLanSaveDir() };
  }
  const dir = ensureLanSaveDir();
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-File-Name, X-From');
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

      const u = new URL(req.url, `http://127.0.0.1:${LAN_PORT}`);
      const p = u.pathname;
      try {
        if (req.method === 'GET' && p === '/') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end(getLanMobileWebHtml());
        }
        if (req.method === 'GET' && p === '/lan/info') {
          return sendJson(res, 200, { ok: true, hostName: os.hostname(), port: LAN_PORT, urls: getLanIpv4Urls(LAN_PORT), saveDir: dir, count: lanItems.length });
        }
        if (req.method === 'GET' && p === '/lan/list') {
          return sendJson(res, 200, { ok: true, items: serializeLanItems() });
        }
        if (req.method === 'POST' && p === '/lan/text') {
          const body = await readJsonBody(req);
          const text = String((body && body.text) || '').trim();
          if (!text) return sendJson(res, 400, { ok: false, error: 'text is required' });
          const item = { id: `lan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, kind: 'text', from: body.from === 'pc' ? 'pc' : 'mobile', text, createdAt: nowTimeStr() };
          lanItems.push(item);
          return sendJson(res, 200, { ok: true, item: serializeLanItems().slice(-1)[0] });
        }
        if (req.method === 'POST' && p === '/lan/upload') {
          let rawName = 'file.bin';
          try { rawName = decodeURIComponent(req.headers['x-file-name'] || 'file.bin'); } catch {}
          const safeName = sanitizeLanFileName(rawName);
          const from = req.headers['x-from'] === 'pc' ? 'pc' : 'mobile';
          const id = `lan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const outPath = path.join(ensureLanSaveDir(), `${Date.now()}_${safeName}`);
          const ws = fs.createWriteStream(outPath);
          let totalBytes = 0;
          const MAX_BYTES = 300 * 1024 * 1024;
          let aborted = false;
          req.on('data', (chunk) => {
            totalBytes += chunk.length;
            if (totalBytes > MAX_BYTES && !aborted) {
              aborted = true;
              ws.destroy();
              try { fs.unlinkSync(outPath); } catch {}
              sendJson(res, 413, { ok: false, error: '单文件超过 300MB 上限' });
              req.destroy();
              return;
            }
            if (!aborted) ws.write(chunk);
          });
          req.on('end', () => {
            if (aborted) return;
            ws.end(() => {
              const mimeType = String(req.headers['content-type'] || '') || guessSimpleMime(safeName);
              const isImage = /^image\//i.test(mimeType) || /\.(png|jpe?g|gif|webp)$/i.test(safeName);
              lanItems.push({ id, kind: 'file', from, fileName: safeName, fileSize: totalBytes, mimeType, isImage, filePath: outPath, createdAt: nowTimeStr() });
              sendJson(res, 200, { ok: true, item: serializeLanItems().slice(-1)[0] });
            });
          });
          req.on('error', () => { ws.destroy(); });
          return;
        }
        if (req.method === 'GET' && p.startsWith('/lan/file/')) {
          const id = decodeURIComponent(p.slice('/lan/file/'.length));
          const it = lanItems.find((x) => x.id === id && x.kind === 'file');
          if (!it || !fs.existsSync(it.filePath)) return sendJson(res, 404, { ok: false, error: 'File not found' });
          const inline = u.searchParams.get('inline') === '1';
          const stat = fs.statSync(it.filePath);
          res.writeHead(200, {
            'Content-Type': it.mimeType || guessSimpleMime(it.fileName),
            'Content-Length': stat.size,
            'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(it.fileName)}`
          });
          fs.createReadStream(it.filePath).pipe(res);
          return;
        }
        if (req.method === 'DELETE' && p.startsWith('/lan/item/')) {
          const id = decodeURIComponent(p.slice('/lan/item/'.length));
          const idx = lanItems.findIndex((x) => x.id === id);
          if (idx === -1) return sendJson(res, 404, { ok: false, error: 'Item not found' });
          lanItems.splice(idx, 1);
          return sendJson(res, 200, { ok: true });
        }
        sendJson(res, 404, { ok: false, error: 'Not found' });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: String(err && err.message ? err.message : err) });
      }
    });
    srv.on('error', (err) => {
      resolve({ ok: false, active: false, error: String(err && err.message ? err.message : err) });
    });
    srv.listen(LAN_PORT, '0.0.0.0', () => {
      lanServer = srv;
      console.log(`[ChatStudio LAN Transfer] Listening on 0.0.0.0:${LAN_PORT}`);
      resolve({ ok: true, active: true, port: LAN_PORT, urls: getLanIpv4Urls(LAN_PORT), saveDir: dir });
    });
  });
}

function stopLanServer() {
  if (lanServer) {
    try { lanServer.close(); } catch {}
    lanServer = null;
  }
  return { ok: true, active: false };
}

ipcMain.handle('lan:start', async () => await startLanServer());
ipcMain.handle('lan:stop', async () => stopLanServer());
ipcMain.handle('lan:status', async () => ({
  ok: true,
  active: !!lanServer,
  port: LAN_PORT,
  urls: getLanIpv4Urls(LAN_PORT),
  saveDir: ensureLanSaveDir(),
  count: lanItems.length
}));
ipcMain.handle('lan:list', async () => ({ ok: true, items: serializeLanItems() }));
ipcMain.handle('lan:sendText', async (_e, { text }) => {
  const t = String(text || '').trim();
  if (!t) return { ok: false, error: '内容不能为空' };
  lanItems.push({ id: `lan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, kind: 'text', from: 'pc', text: t, createdAt: nowTimeStr() });
  return { ok: true, items: serializeLanItems() };
});
ipcMain.handle('lan:pickAndSendFiles', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择要发送到手机的文件',
    properties: ['openFile', 'multiSelections']
  });
  if (res.canceled || !res.filePaths || !res.filePaths.length) return { ok: true, added: 0, items: serializeLanItems() };
  let added = 0;
  for (const fp of res.filePaths) {
    if (!fs.existsSync(fp)) continue;
    const stat = fs.statSync(fp);
    const fileName = path.basename(fp);
    const mimeType = guessSimpleMime(fileName);
    const isImage = /^image\//i.test(mimeType) || /\.(png|jpe?g|gif|webp)$/i.test(fileName);
    lanItems.push({
      id: `lan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'file',
      from: 'pc',
      fileName,
      fileSize: stat.size,
      mimeType,
      isImage,
      filePath: fp,
      createdAt: nowTimeStr()
    });
    added++;
  }
  return { ok: true, added, items: serializeLanItems() };
});
ipcMain.handle('lan:deleteItem', async (_e, { id }) => {
  const idx = lanItems.findIndex((x) => x.id === id);
  if (idx !== -1) lanItems.splice(idx, 1);
  return { ok: true, items: serializeLanItems() };
});
ipcMain.handle('lan:openFolder', async () => {
  const dir = ensureLanSaveDir();
  await shell.openPath(dir);
  return { ok: true, saveDir: dir };
});

app.whenReady().then(() => {
  createWindow();
  startApiServer();
});

app.on('window-all-closed', () => {
  if (apiServer) apiServer.close();
  if (lanServer) lanServer.close();
  if (process.platform !== 'darwin') app.quit();
});
