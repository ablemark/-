# WeChat Simulator Desktop — Agent / Workbuddy API Manual

This document is a **machine- and human-readable reference** for AI Agents (Workbuddy, Claude, OpenClaw, Python/Node automation scripts) to control the **WeChat Simulator Windows Desktop App** programmatically via its built-in local HTTP REST API.

## 1. Connection & Discovery

* **Base URL**: `http://127.0.0.1:17890` (override port with environment variable `WX_SIM_PORT`)

* **Prerequisite**: Launch `WeChatSimulator-Windows.exe` (or `npm start`) on Windows. The HTTP server starts automatically on `127.0.0.1:17890`.

* **Runtime Schema Discovery**: `GET http://127.0.0.1:17890/api/docs` returns all supported endpoints and schemas as JSON.

* **Local Image Support**: Anywhere an image field (`avatar`, `src`, `wallpaperImg`) is accepted, you may pass **either** a `data:image/...;base64,...` URI **or** a local Windows file path (e.g., `C:\\Users\\Alice\\Pictures\\avatar.jpg`). The desktop app automatically reads and encodes local files.

## 2. Endpoints Reference

### 2.1 Health & State

| Method | Path | Description | 
| ----- | ----- | ----- | 
| `GET` | `/api/health` | Verify app is running; returns `theme`, `fontSize`, `activeChatId`, `chatCount`, `apiPort`. | 
| `GET` | `/api/docs` | Return JSON list of all endpoints. | 
| `GET` | `/api/state` | Return `me`, `statusBar`, `theme`, `fontSize`, `chats` summary, `activeChat` (with messages), and `emojiCodes`. | 
| `GET` | `/api/stickers` | Return metadata catalog (`index`, `category`, `desc`, `tags`) for all 100 built-in stickers. Supports optional `?q=keyword` search (e.g. `/api/stickers?q=奶龙`). | 

### 2.2 Chat & Navigation Management

* **Create a Single Chat or Group Chat**: `POST /api/chats`

  ```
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

  * For a single chat, set `"isGroup": false` and optionally `"avatar"` and `"patSuffix"`.

* **Switch Active Chat or Tab**: `POST /api/chats/select`

  * Switch to chat by ID or exact name: `{ "name": "产品研发群" }` or `{ "chatId": "chat_xxx" }`

  * Switch bottom tab: `{ "tab": "chats" }` (`"chats"` | `"contacts"` | `"discover"` | `"me"`)

* **Clear Messages in Chat**: `POST /api/chats/clear`

  * Body: `{ "chatId": "..." }` or `{ "name": "..." }` (omit to clear current active chat)

* **Delete Chat**: `DELETE /api/chats/:idOrName`

### 2.3 Sending, Batching, Editing & Deleting Messages

* **Send Single Message**: `POST /api/messages`

  * Omit `chatId`/`chatName` to append to the currently active chat.

  * `sender` accepts `"me"` (or your nickname), `"other"` (for single chat), or a **member name / member ID** (for group chat).

  **Supported `type` payloads:**

  1. **Text** (supports WeChat `[微笑]` emoji codes and auto-highlights URLs/phones/emails):

     ```
     { "type": "text", "sender": "me", "content": "今晚一起吃火锅吗[旺柴]", "failed": false }
     
     
     
     ```

     Optional quote: `"quote": { "sender": "林小夏", "text": "下班一起走吗" }`

  2. **Time Separator**:

     ```
     { "type": "time", "content": "21:30" }
     
     
     
     ```

  3. **System / Pat (拍一拍) / Recall**:

     ```
     { "type": "system", "content": "\"林小夏\"拍了拍你的小脑袋" }
     
     
     
     ```

  4. **Voice Message**:

     ```
     { "type": "voice", "sender": "other", "duration": 12, "unread": false, "transcript": "我马上到楼下了" }
     
     
     
     ```

  5. **Red Packet (微信红包)**:

     ```
     { "type": "redpacket", "sender": "me", "greeting": "恭喜发财，大吉大利", "claimed": false }
     
     
     
     ```

  6. **Transfer (微信转账)**:

     ```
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

     ```
     { "type": "call", "sender": "other", "callType": "voice", "callText": "通话时长 06:18" }
     
     
     
     ```

  8. **Image**:

     ```
     { "type": "image", "sender": "me", "src": "C:\Pictures\photo.jpg" }
     
     
     ```

  9. **Sticker (表情包 — invoke built-in 100-sticker library by index or keyword, OR custom image)**:

     * **By exact `stickerIndex` (`0`–`99`, see Section 5 catalog)**:

       ```
       { "type": "sticker", "sender": "me", "stickerIndex": 0 }
       
       
       ```

     * **By keyword / mood search (`stickerQuery` + optional `variant`: `0`, `1`, `2`...)**:

       ```
       { "type": "sticker", "sender": "other", "stickerQuery": "月薪猫", "variant": 0 }
       
       
       ```

     * **By custom local image path or base64**:

       ```
       { "type": "sticker", "sender": "me", "src": "C:\Pictures\my_meme.png" }
       
       
       ```

* **Batch Append Conversation Script**: `POST /api/messages/batch`

  ```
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

* **Edit Existing Message**: `PATCH /api/messages/:id`

  * Body: any fields to update, e.g. `{ "content": "修改后的内容", "claimed": true, "failed": false }`

* **Delete Message**: `DELETE /api/messages/:id`

### 2.4 Profiles, Theme, Font Size & Status Bar

* **Update My Profile**: `PATCH /api/profile/me`

  ```
  { "name": "陈屿", "wxid": "chenyu_0819", "avatar": "C:\\me.jpg", "patSuffix": "的小脑袋", "walletBalance": "2,580.00" }
  
  
  
  ```

* **Update Target Chat or Group Member**: `PATCH /api/profile/chat`

  * Single chat / group settings: `{ "name": "万佳佳", "avatar": "C:\\a.jpg", "unread": 0, "typing": false, "pinned": true, "groupCount": 48 }`

  * Specific group member: `{ "chatName": "产品研发群", "memberName": "林小夏", "name": "小夏", "avatar": "C:\\b.jpg" }`

* **Update Theme, Font Size & Status Bar**: `PATCH /api/appearance`

  ```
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
    },
    "ui": { "showPlusDrawer": false, "showEmojiDrawer": false, "showHeaderMenu": false }
  }
  
  
  
  ```

### 2.5 Clean Mobile-Sized Screenshot (Zero Non-WeChat UI)

* **Endpoint**: `POST /api/screenshot`

* **Behavior**: Automatically hides all non-WeChat editor controls, modals, and rounded phone bezels, captures the exact mobile viewport using Electron's native `capturePage()`, and restores the UI immediately.

* **Request Body**:

  ```
  { "savePath": "C:\\Users\\Alice\\Desktop\\wechat_shot.png" }
  
  
  
  ```

  (`savePath` is optional; the response always includes `"base64": "data:image/png;base64,..."`, `"width"`, `"height"`, and `"savedPath"`.)

### 2.6 Moments (朋友圈) & Friend Moments Screenshot

| Method | Path | Description | 
| ----- | ----- | ----- | 
| `GET` | `/api/moments` | List all Moments; pass optional `?author=王老师(导)` to filter by a specific friend. | 
| `POST` | `/api/moments` | Publish a Moment as yourself or any friend (supports 1–9 local image paths or Base64). | 
| `POST` | `/api/moments/open` | Navigate to the full Moments feed (`{}`) or a specific friend's Moments page (`{ "author": "王老师(导)" }`) before calling `POST /api/screenshot`. | 
| `POST` | `/api/moments/comment` | Append a comment or reply to an existing Moment. | 
| `DELETE` | `/api/moments/:id` | Delete a Moment by its `id`. | 

* **Publish a Moment**: `POST /api/moments`

  ```
  {
    "author": "王老师(导)",
    "text": "国家重点项目阶段评审顺利通过，感谢团队辛苦付出[强]",
    "images": ["C:\\Pictures\\lab1.jpg", "C:\\Pictures\\lab2.jpg"],
    "time": "10分钟前",
    "location": "苏州 · 中科院纳米所",
    "likes": ["陈屿", "陈师兄", "小师妹"],
    "comments": [
      { "user": "陈师兄", "text": "老师辛苦了！[鼓掌]" },
      { "user": "小师妹", "replyTo": "陈师兄", "text": "今晚聚餐庆祝[庆祝]" }
    ],
    "open": true,
    "filterToAuthor": false
  }
  
  ```

  * `author`: Exact name of `"me"` or any friend (e.g. `"王老师(导)"`, `"陈师兄"`, `"小师妹"`). Avatar is auto-matched from contacts unless `avatar` is explicitly provided.

  * `images`: Array of up to 9 local Windows file paths or Base64 data URIs (renders authentic 1-photo / 2×2 / 3×3 WeChat Moments grid).

  * `open`: `true` (default) switches screen directly to Moments after posting.

  * `filterToAuthor`: Set `true` to immediately filter the view to only `author`'s Moments.

* **Open Full Moments or a Specific Friend's Moments**: `POST /api/moments/open`

  * All Moments feed: `{}` (or `{ "author": null }`)

  * Specific friend's Moments page (for screenshotting that friend's Moments): `{ "author": "王老师(导)" }`

  * Follow up immediately with `POST /api/screenshot` (`{ "savePath": "C:\\Users\\Public\\friend_moments.png" }`) — all non-WeChat edit/filter controls are automatically hidden during capture.

* **Add Comment / Reply**: `POST /api/moments/comment`

  ```
  {
    "momentId": "mom_xxxxxxx",
    "user": "小师妹",
    "replyTo": "陈师兄",
    "text": "今晚聚餐庆祝[庆祝]"
  }
  
  ```

  (Omit `momentId` to comment on the latest Moment; omit `replyTo` for a top-level comment.)

* **Delete a Moment**: `DELETE /api/moments/:id`

## 3. Complete End-to-End Python Example (For Agents)

```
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
        {"type": "sticker", "sender": "other", "stickerQuery": "奶龙", "variant": 0},
        {"type": "sticker", "sender": "me", "stickerIndex": 60},
        {"type": "redpacket", "sender": "me", "greeting": "恭喜发财，大吉大利", "claimed": False}
    ]
})

# 4. Capture clean mobile screenshot directly to Desktop
res = requests.post(f"{BASE}/api/screenshot", json={
    "savePath": r"C:\Users\Public\wechat_result.png"
}).json()
print("Saved:", res["savedPath"], res["width"], "x", res["height"])

# 5. Publish a Moment as a friend, add a comment, and screenshot that friend's Moments
mom = requests.post(f"{BASE}/api/moments", json={
    "author": "王老师(导)",
    "text": "国家重点项目阶段评审顺利通过，感谢大家！[强]",
    "time": "15分钟前",
    "location": "苏州 · 纳米所",
    "likes": ["陈屿", "陈师兄", "小师妹"]
}).json()

requests.post(f"{BASE}/api/moments/comment", json={
    "momentId": mom["moment"]["id"],
    "user": "陈师兄",
    "text": "老师辛苦了！[鼓掌]"
})

# Switch to 王老师(导)'s Moments page and capture clean mobile screenshot
requests.post(f"{BASE}/api/moments/open", json={"author": "王老师(导)"})
mshot = requests.post(f"{BASE}/api/screenshot", json={
    "savePath": r"C:\Users\Public\wang_moments.png"
}).json()
print("Saved Moments screenshot:", mshot["savedPath"])



```

## 4. Supported WeChat Native Emoji Codes (`109` total)

`[微笑] [撇嘴] [色] [发呆] [得意] [流泪] [害羞] [闭嘴] [睡] [大哭] [尴尬] [发怒] [调皮] [呲牙] [惊讶] [难过] [囧] [抓狂] [吐] [偷笑] [愉快] [白眼] [傲慢] [困] [惊恐] [憨笑] [悠闲] [咒骂] [疑问] [嘘] [晕] [衰] [骷髅] [敲打] [再见] [擦汗] [抠鼻] [鼓掌] [坏笑] [右哼哼] [鄙视] [委屈] [快哭了] [阴险] [亲亲] [可怜] [笑脸] [生病] [脸红] [破涕为笑] [恐惧] [失望] [无语] [嘿哈] [捂脸] [奸笑] [机智] [皱眉] [耶] [吃瓜] [加油] [汗] [天啊] [Emm] [社会社会] [旺柴] [好的] [打脸] [哇] [翻白眼] [666] [让我看看] [叹气] [苦涩] [裂开] [嘴唇] [爱心] [心碎] [拥抱] [强] [弱] [握手] [胜利] [抱拳] [勾引] [拳头] [OK] [合十] [啤酒] [咖啡] [蛋糕] [玫瑰] [凋谢] [菜刀] [炸弹] [便便] [月亮] [太阳] [庆祝] [礼物] [红包] [發] [福] [烟花] [爆竹] [猪头] [跳跳] [发抖] [转圈]`

## 5. Built-in 100 Stickers Catalog (`stickerIndex` 0–99)

Agents can either call `GET /api/stickers?q=<keyword>` at runtime or pick directly from the table below using `stickerIndex` (or `stickerQuery` + `variant`).

| `stickerIndex` | Category | Usage & Mood Description | Keywords (`tags`) | 
| ----- | ----- | ----- | ----- | 
| `0` | 奶龙 | 奶龙开心大笑/卖萌，适合活跃气氛、调侃 | `奶龙,开心,大笑,卖萌` | 
| `1` | 奶龙 | 奶龙搞怪表情，适合日常斗图、搞笑回应 | `奶龙,搞怪,搞笑,可爱` | 
| `2` | 奶龙 | 奶龙傻笑/得意，适合炫耀或轻松聊天 | `奶龙,得意,傻笑,俏皮` | 
| `3` | 奶龙 | 奶龙呆萌互动，适合撒娇、求夸 | `奶龙,呆萌,撒娇,可爱` | 
| `4` | 奶龙 | 奶龙表情包，适合接梗、玩梗 | `奶龙,玩梗,斗图,搞笑` | 
| `5` | 美团老鼠 | 美团老鼠/你说你有点难追梗图，适合玩梗、幽默调侃 | `美团老鼠,老鼠,鼠鼠,难追,玩梗` | 
| `6` | 月薪猫 | 月薪猫打工日常，适合吐槽工资、上班摸鱼 | `月薪猫,猫咪,打工,上班,摆烂` | 
| `7` | 月薪猫 | 月薪猫搞笑反应，适合自嘲、无奈 | `月薪猫,猫咪,自嘲,无奈,打工` | 
| `8` | 月薪猫 | 月薪猫摆烂/放空，适合累了、不想干活 | `月薪猫,猫咪,摆烂,累了` | 
| `9` | 月薪猫 | 月薪猫可爱互动，适合轻松聊天、发工资 | `月薪猫,猫咪,可爱,搞笑` | 
| `10` | 吗喽 | 吗喽挠头困惑，适合表示听不懂、迷茫、尴尬 | `吗喽,挠头,困惑,迷茫,猴子` | 
| `11` | 吗喽 | 吗喽背书包转圈圈，适合下班、放学、开心出发 | `吗喽,下班,放学,开心,出发` | 
| `12` | 吗喽 | 吗喽疯狂敲键盘，适合加班、赶工、努力干活 | `吗喽,敲键盘,加班,赶工,工作` | 
| `13` | 线条小狗 | 线条小狗可爱贴贴，适合情侣/好友表达喜欢、温柔互动 | `线条小狗,小狗,可爱,贴贴,温柔` | 
| `14` | 线条小狗 | 线条小狗日常萌图，适合轻松打招呼、撒娇 | `线条小狗,小狗,撒娇,萌` | 
| `15` | 线条小狗 | 线条小狗暖心陪伴，适合安慰、鼓励对方 | `线条小狗,小狗,安慰,暖心` | 
| `16` | Loopy | Loopy 露比委屈流泪，适合装可怜、撒娇、表达难过 | `loopy,露比,流泪,委屈,难过` | 
| `17` | Loopy | Loopy 露比傲娇/可爱，适合女生日常斗图、俏皮回应 | `loopy,露比,傲娇,可爱` | 
| `18` | Loopy | Loopy 露比搞怪反应，适合阴阳怪气或开玩笑 | `loopy,露比,搞怪,玩梗` | 
| `19` | Chiikawa | Chiikawa 吉伊卡哇软萌表情，适合卖萌、表达开心 | `chiikawa,吉伊卡哇,萌,可爱` | 
| `20` | Chiikawa | Chiikawa 小八/兔兔互动，适合好友日常聊天、应援 | `chiikawa,吉伊卡哇,小八,可爱` | 
| `21` | Chiikawa | Chiikawa 治愈系表情，适合温柔回应、撒娇 | `chiikawa,吉伊卡哇,治愈,温柔` | 
| `22` | 卡皮巴拉 | 卡皮巴拉拿水枪滋人，适合调皮捣蛋、开玩笑反击 | `卡皮巴拉,水豚,水枪,调皮,滋人` | 
| `23` | 卡皮巴拉 | 卡皮巴拉冲浪/情绪稳定，适合佛系、淡定、放假 | `卡皮巴拉,水豚,冲浪,佛系,淡定` | 
| `24` | 卡皮巴拉 | 卡皮巴拉呆萌发呆，适合佛系摆烂、情绪稳定 | `卡皮巴拉,水豚,佛系,发呆,可爱` | 
| `25` | 打工人 | 打工人上班状态，适合吐槽早起、通勤、开工 | `打工人,上班,早起,工作` | 
| `26` | 打工人 | 打工人努力搬砖，适合加班、赶PPT、回复收到 | `打工人,搬砖,加班,收到` | 
| `27` | 打工人 | 打工人疲惫/崩溃，适合吐槽需求多、工作累 | `打工人,累了,疲惫,崩溃` | 
| `28` | 打工人 | 打工人发薪/下班期待，适合盼周末、盼下班 | `打工人,下班,周末,期待` | 
| `29` | 打工人 | 打工人自我安慰，适合职场互勉、加油 | `打工人,加油,职场,共鸣` | 
| `30` | 摸鱼 | 上班摸鱼暗中观察，适合偷偷聊天、带薪摸鱼 | `摸鱼,上班,偷懒,搞笑` | 
| `31` | 摸鱼 | 摸鱼划水，适合工作间隙闲聊 | `摸鱼,划水,放松,日常` | 
| `32` | 摸鱼 | 摸鱼喝茶/躺平，适合不想干活、佛系应对 | `摸鱼,躺平,喝茶,摆烂` | 
| `33` | 摸鱼 | 摸鱼约饭/约奶茶，适合同事群活跃气氛 | `摸鱼,同事,奶茶,轻松` | 
| `34` | 摸鱼 | 快乐摸鱼等下班，适合周五下午、临近下班 | `摸鱼,下班,周五,开心` | 
| `35` | 柴犬 | 柴犬呆萌微笑，适合友好打招呼、卖萌 | `柴犬,狗狗,微笑,可爱` | 
| `36` | 柴犬 | 柴犬狗头保命/滑稽，适合开玩笑、反讽 | `柴犬,狗头,滑稽,搞笑` | 
| `37` | 柴犬 | 柴犬开心摇尾巴，适合夸奖、赞同对方 | `柴犬,开心,点赞,可爱` | 
| `38` | 柴犬 | 柴犬委屈巴巴，适合撒娇、求原谅 | `柴犬,委屈,撒娇,可爱` | 
| `39` | 柴犬 | 柴犬疑惑歪头，适合表示疑问、不解 | `柴犬,疑惑,问号,可爱` | 
| `40` | 小猫 | 可爱小猫卖萌，适合撒娇、发可爱图 | `小猫,猫咪,卖萌,可爱` | 
| `41` | 小猫 | 小猫盯/暗中观察，适合好奇、吃瓜 | `小猫,猫咪,观察,吃瓜` | 
| `42` | 小猫 | 小猫委屈/求抱抱，适合求安慰、撒娇 | `小猫,猫咪,委屈,抱抱` | 
| `43` | 小猫 | 小猫震惊/无语，适合表达惊讶、吐槽 | `小猫,猫咪,震惊,无语` | 
| `44` | 小猫 | 小猫开心贴贴，适合表达喜欢、感谢 | `小猫,猫咪,开心,贴贴` | 
| `45` | 鼠鼠 | 鼠鼠我呀/自嘲表情，适合卑微自嘲、搞笑吐槽 | `鼠鼠,老鼠,自嘲,卑微,搞笑` | 
| `46` | 鼠鼠 | 鼠鼠委屈/破防，适合表达难过、求安慰 | `鼠鼠,老鼠,委屈,难过` | 
| `47` | 鼠鼠 | 鼠鼠开心干饭，适合聊美食、约饭 | `鼠鼠,老鼠,干饭,开心` | 
| `48` | 鼠鼠 | 鼠鼠发呆/放空，适合无聊、摸鱼 | `鼠鼠,老鼠,发呆,摸鱼` | 
| `49` | 鼠鼠 | 鼠鼠偷笑/搞怪，适合调侃朋友 | `鼠鼠,老鼠,偷笑,搞怪` | 
| `50` | 蜡笔小新 | 蜡笔小新搞怪调皮，适合开玩笑、逗趣 | `蜡笔小新,小新,调皮,搞笑` | 
| `51` | 蜡笔小新 | 蜡笔小新开心大笑，适合表达高兴、赞同 | `蜡笔小新,小新,开心,大笑` | 
| `52` | 蜡笔小新 | 蜡笔小新敷衍/无语，适合吐槽、敷衍回应 | `蜡笔小新,小新,无语,敷衍` | 
| `53` | 蜡笔小新 | 蜡笔小新撒娇卖萌，适合亲密好友/情侣互动 | `蜡笔小新,小新,撒娇,可爱` | 
| `54` | 蜡笔小新 | 蜡笔小新吃瓜看戏，适合群聊吃瓜 | `蜡笔小新,小新,吃瓜,搞笑` | 
| `55` | 海绵宝宝 | 海绵宝宝热情开心，适合打招呼、表达兴奋 | `海绵宝宝,开心,热情,搞笑` | 
| `56` | 海绵宝宝 | 海绵宝宝/派大星迷惑，适合表示听不懂、震惊 | `海绵宝宝,派大星,迷惑,震惊` | 
| `57` | 海绵宝宝 | 海绵宝宝崩溃/哭泣，适合夸张表达难过 | `海绵宝宝,哭泣,崩溃,搞笑` | 
| `58` | 海绵宝宝 | 海绵宝宝工作/努力，适合上班打气 | `海绵宝宝,上班,努力,打工人` | 
| `59` | 海绵宝宝 | 海绵宝宝彩虹/赞美，适合夸奖、感谢 | `海绵宝宝,夸奖,开心,可爱` | 
| `60` | 谢谢 | 谢谢老板/感谢表情，适合领红包或收到帮助后道谢 | `谢谢,感谢,谢谢老板,礼貌` | 
| `61` | 谢谢 | 可爱比心道谢，适合朋友间表达感谢 | `谢谢,感谢,比心,可爱` | 
| `62` | 谢谢 | 鞠躬致谢，适合正式或俏皮地表达感谢 | `谢谢,感谢,鞠躬,礼貌` | 
| `63` | 谢谢 | 感激涕零，适合夸张感谢对方帮忙 | `谢谢,感谢,感动,搞笑` | 
| `64` | 晚安 | 温柔晚安盖被子，适合睡前道别 | `晚安,睡觉,道别,温柔` | 
| `65` | 晚安 | 可爱晚安好梦，适合情侣/好友睡前问候 | `晚安,好梦,可爱,睡觉` | 
| `66` | 晚安 | 困了去睡了，适合结束夜间聊天 | `晚安,困了,睡觉,日常` | 
| `67` | 晚安 | 熬夜互道晚安，适合深夜告别 | `晚安,熬夜,睡觉,搞笑` | 
| `68` | 猫咪日常 | 猫咪日常萌照，适合分享可爱、缓和气氛 | `猫咪日常,猫咪,可爱` | 
| `69` | 猫咪日常 | 猫咪：你知道我要说什么吧，适合暗示、默契互动 | `猫咪日常,暗示,默契,搞笑` | 
| `70` | 猫咪日常 | 猫咪：都给我整一个，适合种草、想要同款 | `猫咪日常,整一个,想要,搞笑` | 
| `71` | 猫咪日常 | 猫咪：给我也整一个，适合凑热闹、跟风 | `猫咪日常,整一个,凑热闹` | 
| `72` | 猫咪日常 | 猫咪：奥利给，适合加油打气、鼓励 | `猫咪日常,奥利给,加油,鼓励` | 
| `73` | 开心鸭 | 开心鸭：今天不想加油鸭，适合摆烂、撒娇不想干活 | `开心鸭,鸭子,不想加油,摆烂,可爱` | 
| `74` | 开心鸭 | 开心鸭：哎鸭，适合小尴尬、叹气 | `开心鸭,鸭子,哎鸭,叹气,可爱` | 
| `75` | 开心鸭 | 开心鸭：尼在干嘛鸭，适合主动找人聊天开场 | `开心鸭,鸭子,在干嘛,开场,可爱` | 
| `76` | 开心鸭 | 开心鸭：对不起鸭，适合卖萌道歉 | `开心鸭,鸭子,对不起,道歉,可爱` | 
| `77` | 开心鸭 | 开心鸭：苍天鸭，适合夸张感叹、崩溃 | `开心鸭,鸭子,苍天鸭,感叹` | 
| `78` | 狗狗 | 狗狗：大家都听我说我们都是狗，适合群聊开玩笑自嘲 | `狗狗,单身狗,自嘲,群聊,搞笑` | 
| `79` | 狗狗 | 狗狗迷茫表情，适合表示不知所措、发懵 | `狗狗,迷茫,困惑,可爱` | 
| `80` | 狗狗 | 狗狗壁咚，适合调皮撩人、情侣互动 | `狗狗,壁咚,调皮,情侣` | 
| `81` | 狗狗 | 狗狗：行8，适合勉强答应、佛系回复好吧 | `狗狗,行吧,好吧,答应` | 
| `82` | 可爱女孩纸 | 可爱女孩：给你吃，适合分享零食、投喂示好 | `可爱女孩,给你吃,投喂,可爱` | 
| `83` | 可爱女孩纸 | 可爱女孩：对方白了你一眼并不想理你，适合傲娇生气 | `可爱女孩,白眼,不想理你,傲娇` | 
| `84` | 可爱女孩纸 | 可爱女孩：喝酸奶，适合乖巧听话、吃瓜看戏 | `可爱女孩,喝酸奶,乖巧,可爱` | 
| `85` | 可爱女孩纸 | 可爱女孩：啊哈，适合俏皮回应、恍然大悟 | `可爱女孩,啊哈,俏皮,可爱` | 
| `86` | 可爱男孩纸 | 可爱男孩：就是秤坏了，适合聊减肥/美食自嘲 | `可爱男孩,减肥,自嘲,搞笑` | 
| `87` | 可爱男孩纸 | 可爱男孩：囧表情，适合尴尬、无语 | `可爱男孩,囧,尴尬,可爱` | 
| `88` | 可爱男孩纸 | 可爱男孩：满脸单纯，适合装无辜、装傻 | `可爱男孩,单纯,无辜,可爱` | 
| `89` | 猫和老鼠 | 猫和老鼠：比心给你，适合表白、感谢、示好 | `猫和老鼠,比心,喜欢,感谢` | 
| `90` | 猫和老鼠 | 猫和老鼠：我是谁我在哪儿现在才几点，适合刚睡醒、犯迷糊 | `猫和老鼠,睡醒,迷糊,搞笑` | 
| `91` | 猫和老鼠 | 猫和老鼠：我没醉给我满上，适合约酒、聚会调侃 | `猫和老鼠,喝酒,聚会,搞笑` | 
| `92` | 企鹅 | 沙雕企鹅搞笑反应1，适合轻松斗图 | `企鹅,沙雕,搞笑,可爱` | 
| `93` | 企鹅 | 沙雕企鹅搞笑反应2，适合吐槽接梗 | `企鹅,沙雕,吐槽,搞笑` | 
| `94` | 企鹅 | 沙雕企鹅搞笑反应3，适合群聊活跃气氛 | `企鹅,沙雕,群聊,搞笑` | 
| `95` | 熊猫头 | 熊猫头：努力，适合自嘲奋斗、加油搬砖 | `熊猫头,努力,加油,斗图` | 
| `96` | 熊猫头 | 熊猫头：哭泣，适合夸张大哭、委屈 | `熊猫头,哭泣,委屈,斗图` | 
| `97` | 熊猫头 | 熊猫头：害羞，适合反差萌害羞、脸红 | `熊猫头,害羞,脸红,搞笑` | 
| `98` | 熊猫头 | 熊猫头：憨笑，适合傻笑、打圆场 | `熊猫头,憨笑,傻笑,搞笑` | 
| `99` | 熊猫头 | 熊猫头：无语，适合吐槽、翻白眼、沉默 | `熊猫头,无语,吐槽,斗图` | 
