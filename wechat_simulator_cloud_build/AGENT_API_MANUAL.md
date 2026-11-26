# WeChat Simulator Desktop — Agent / Workbuddy API Manual

This document is a **machine- and human-readable reference** for AI Agents (Workbuddy, Claude, OpenClaw, Python/Node automation scripts) to control the **WeChat Simulator Windows Desktop App** programmatically via its built-in local HTTP REST API.

---

## 1. Connection & Discovery

- **Base URL**: `http://127.0.0.1:17890` (override port with environment variable `WX_SIM_PORT`)
- **Prerequisite**: Launch `WeChatSimulator-Windows.exe` (or `npm start`) on Windows. The HTTP server starts automatically on `127.0.0.1:17890`.
- **Runtime Schema Discovery**: `GET http://127.0.0.1:17890/api/docs` returns all supported endpoints and schemas as JSON.
- **Local Image Support**: Anywhere an image field (`avatar`, `src`, `wallpaperImg`) is accepted, you may pass **either** a `data:image/...;base64,...` URI **or** a local Windows file path (e.g., `C:\\Users\\Alice\\Pictures\\avatar.jpg`). The desktop app automatically reads and encodes local files.

---

## 2. Endpoints Reference

### 2.1 Health & State
| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Verify app is running; returns `theme`, `fontSize`, `activeChatId`, `chatCount`, `apiPort`. |
| `GET` | `/api/docs` | Return JSON list of all endpoints. |
| `GET` | `/api/state` | Return `me`, `statusBar`, `theme`, `fontSize`, `chats` summary, `activeChat` (with messages), and `emojiCodes`. |

---

### 2.2 Chat & Navigation Management
- **Create a Single Chat or Group Chat**: `POST /api/chats`
  ```json
  {
    "name": "产品研发群",
    "isGroup": true,
    "groupCount": 48,
    "select": true,
    "members": [
      { "name": "林小夏", "avatar": "C:\\avatars\\a.jpg", "patSuffix": "的小脑袋" },
      { "name": "周明远" }
    ]
  }
  ```
  - For a single chat, set `"isGroup": false` and optionally `"avatar"` and `"patSuffix"`.
- **Switch Active Chat or Tab**: `POST /api/chats/select`
  - Switch to chat by ID or exact name: `{ "name": "产品研发群" }` or `{ "chatId": "chat_xxx" }`
  - Switch bottom tab: `{ "tab": "chats" }` (`"chats"` | `"contacts"` | `"discover"` | `"me"`)
- **Clear Messages in Chat**: `POST /api/chats/clear`
  - Body: `{ "chatId": "..." }` or `{ "name": "..." }` (omit to clear current active chat)
- **Delete Chat**: `DELETE /api/chats/:idOrName`

---

### 2.3 Sending, Batching, Editing & Deleting Messages

- **Send Single Message**: `POST /api/messages`
  - Omit `chatId`/`chatName` to append to the currently active chat.
  - `sender` accepts `"me"` (or your nickname), `"other"` (for single chat), or a **member name / member ID** (for group chat).

  **Supported `type` payloads:**
  1. **Text** (supports WeChat `[微笑]` emoji codes and auto-highlights URLs/phones/emails):
     ```json
     { "type": "text", "sender": "me", "content": "今晚一起吃火锅吗[旺柴]", "failed": false }
     ```
     Optional quote: `"quote": { "sender": "林小夏", "text": "下班一起走吗" }`
  2. **Time Separator**:
     ```json
     { "type": "time", "content": "21:30" }
     ```
  3. **System / Pat (拍一拍) / Recall**:
     ```json
     { "type": "system", "content": "\"林小夏\"拍了拍你的小脑袋" }
     ```
  4. **Voice Message**:
     ```json
     { "type": "voice", "sender": "other", "duration": 12, "unread": false, "transcript": "我马上到楼下了" }
     ```
  5. **Red Packet (微信红包)**:
     ```json
     { "type": "redpacket", "sender": "me", "greeting": "恭喜发财，大吉大利", "claimed": false }
     ```
  6. **Transfer (微信转账)**:
     ```json
     {
       "type": "transfer",
       "sender": "me",
       "amount": "8.00",
       "note": "你发起了一笔转账",
       "received": true,
       "statusText": "已被接收"
     }
     ```
     (`statusText` can be `"已被接收"` or `"已收款"`; set `"received": false` for pending bright-orange state.)
  7. **Audio / Video Call**:
     ```json
     { "type": "call", "sender": "other", "callType": "voice", "callText": "通话时长 06:18" }
     ```
  8. **Image or Sticker**:
     ```json
     { "type": "image", "sender": "me", "src": "C:\\Pictures\\photo.jpg" }
     ```

- **Batch Append Conversation Script**: `POST /api/messages/batch`
  ```json
  {
    "chatName": "林小夏",
    "messages": [
      { "type": "time", "content": "20:30" },
      { "type": "text", "sender": "other", "content": "到家了吗[微笑]" },
      { "type": "text", "sender": "me", "content": "刚到！[破涕为笑]" },
      { "type": "redpacket", "sender": "me", "greeting": "奶茶钱拿去喝", "claimed": true }
    ]
  }
  ```
- **Edit Existing Message**: `PATCH /api/messages/:id`
  - Body: any fields to update, e.g. `{ "content": "修改后的内容", "claimed": true, "failed": false }`
- **Delete Message**: `DELETE /api/messages/:id`

---

### 2.4 Profiles, Theme, Font Size & Status Bar

- **Update My Profile**: `PATCH /api/profile/me`
  ```json
  { "name": "陈屿", "wxid": "chenyu_0819", "avatar": "C:\\me.jpg", "patSuffix": "的小脑袋", "walletBalance": "2,580.00" }
  ```
- **Update Target Chat or Group Member**: `PATCH /api/profile/chat`
  - Single chat / group settings: `{ "name": "万佳佳", "avatar": "C:\\a.jpg", "unread": 0, "typing": false, "pinned": true, "groupCount": 48 }`
  - Specific group member: `{ "chatName": "产品研发群", "memberName": "林小夏", "name": "小夏", "avatar": "C:\\b.jpg" }`
- **Update Theme, Font Size & Status Bar**: `PATCH /api/appearance`
  ```json
  {
    "theme": "dark",
    "fontSize": 15.5,
    "statusBar": {
      "time": "21:21",
      "network": "5G",
      "signal": 4,
      "battery": 86,
      "charging": false,
      "showBatteryNum": false,
      "showStatusBar": true,
      "showNotifIcons": true,
      "notifIcons": ["wechat", "bilibili"],
      "customNotifText": ""
    }
  }
  ```

---

### 2.5 Clean Mobile-Sized Screenshot (Zero Non-WeChat UI)

- **Endpoint**: `POST /api/screenshot`
- **Behavior**: Automatically hides all non-WeChat editor controls, modals, and rounded phone bezels, captures the exact mobile viewport using Electron's native `capturePage()`, and restores the UI immediately.
- **Request Body**:
  ```json
  { "savePath": "C:\\Users\\Alice\\Desktop\\wechat_shot.png" }
  ```
  (`savePath` is optional; the response always includes `"base64": "data:image/png;base64,..."`, `"width"`, `"height"`, and `"savedPath"`.)

---

## 3. Complete End-to-End Python Example (For Agents)

```python
import requests

BASE = "http://127.0.0.1:17890"

# 1. Set dark mode & status bar
requests.patch(f"{BASE}/api/appearance", json={
    "theme": "dark",
    "fontSize": 15.5,
    "statusBar": {"time": "21:21", "showNotifIcons": False}
})

# 2. Create a chat and switch to it
requests.post(f"{BASE}/api/chats", json={
    "name": "黄骨鱼",
    "isGroup": False,
    "select": True
})

# 3. Populate messages in batch
requests.post(f"{BASE}/api/messages/batch", json={
    "messages": [
        {"type": "time", "content": "21:21"},
        {"type": "text", "sender": "other", "content": "今晚项目上线顺利吗[微笑]"},
        {"type": "text", "sender": "me", "content": "顺利搞定！请大家喝奶茶[666]"},
        {"type": "redpacket", "sender": "me", "greeting": "恭喜发财，大吉大利", "claimed": False}
    ]
})

# 4. Capture clean mobile screenshot directly to Desktop
res = requests.post(f"{BASE}/api/screenshot", json={
    "savePath": r"C:\Users\Public\wechat_result.png"
}).json()
print("Saved:", res["savedPath"], res["width"], "x", res["height"])
```

---

## 4. Supported WeChat Native Emoji Codes (`109` total)
`[微笑] [撇嘴] [色] [发呆] [得意] [流泪] [害羞] [闭嘴] [睡] [大哭] [尴尬] [发怒] [调皮] [呲牙] [惊讶] [难过] [囧] [抓狂] [吐] [偷笑] [愉快] [白眼] [傲慢] [困] [惊恐] [憨笑] [悠闲] [咒骂] [疑问] [嘘] [晕] [衰] [骷髅] [敲打] [再见] [擦汗] [抠鼻] [鼓掌] [坏笑] [右哼哼] [鄙视] [委屈] [快哭了] [阴险] [亲亲] [可怜] [笑脸] [生病] [脸红] [破涕为笑] [恐惧] [失望] [无语] [嘿哈] [捂脸] [奸笑] [机智] [皱眉] [耶] [吃瓜] [加油] [汗] [天啊] [Emm] [社会社会] [旺柴] [好的] [打脸] [哇] [翻白眼] [666] [让我看看] [叹气] [苦涩] [裂开] [嘴唇] [爱心] [心碎] [拥抱] [强] [弱] [握手] [胜利] [抱拳] [勾引] [拳头] [OK] [合十] [啤酒] [咖啡] [蛋糕] [玫瑰] [凋谢] [菜刀] [炸弹] [便便] [月亮] [太阳] [庆祝] [礼物] [红包] [發] [福] [烟花] [爆竹] [猪头] [跳跳] [发抖] [转圈]`
