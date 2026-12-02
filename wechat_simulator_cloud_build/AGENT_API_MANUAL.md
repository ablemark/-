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
| `GET` | `/api/emojis` | 查询/校验内置 109 个微信小黄脸表情映射（支持 `?q=流泪`、`?index=5`、`?includeData=1` 返回独立 PNG base64） | 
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

## 4. Supported WeChat Native Emoji Codes (`109` total, Visually Verified)

Every code below has been **visually verified in Chromium** against the pre-sliced `wx_emojis_sprite.png` (`10×11` grid, 0–108). Pass these codes directly inside `type: "text"` message `content` or Moment `text`/`comments`.

* **Row 0 (0–9)**: `0:[微笑]` `1:[撇嘴]` `2:[色]` `3:[发呆]` `4:[得意]` `5:[流泪]` `6:[害羞]` `7:[闭嘴]` `8:[睡]` `9:[大哭]`

* **Row 1 (10–19)**: `10:[尴尬]` `11:[发怒]` `12:[调皮]` `13:[呲牙]` `14:[惊讶]` `15:[难过]` `16:[囧]` `17:[抓狂]` `18:[吐]` `19:[偷笑]`

* **Row 2 (20–29)**: `20:[愉快]` `21:[白眼]` `22:[傲慢]` `23:[困]` `24:[惊恐]` `25:[憨笑]` `26:[悠闲]` `27:[咒骂]` `28:[疑问]` `29:[嘘]`

* **Row 3 (30–39)**: `30:[晕]` `31:[衰]` `32:[骷髅]` `33:[敲打]` `34:[再见]` `35:[擦汗]` `36:[抠鼻]` `37:[鼓掌]` `38:[坏笑]` `39:[右哼哼]`

* **Row 4 (40–49)**: `40:[鄙视]` `41:[委屈]` `42:[快哭了]` `43:[阴险]` `44:[亲亲]` `45:[可怜]` `46:[笑脸]` `47:[生病]` `48:[脸红]` `49:[破涕为笑]`

* **Row 5 (50–59)**: `50:[恐惧]` `51:[失望]` `52:[无语]` `53:[嘿哈]` `54:[捂脸]` `55:[奸笑]` `56:[机智]` `57:[皱眉]` `58:[耶]` `59:[吃瓜]`

* **Row 6 (60–69)**: `60:[加油]` `61:[汗]` `62:[天啊]` `63:[Emm]` `64:[社会社会]` `65:[旺柴]` `66:[好的]` `67:[打脸]` `68:[哇]` `69:[翻白眼]`

* **Row 7 (70–79)**: `70:[666]` `71:[让我看看]` `72:[叹气]` `73:[苦涩]` `74:[裂开]` `75:[嘴唇]` `76:[爱心]` `77:[心碎]` `78:[拥抱]` `79:[强]`

* **Row 8 (80–89)**: `80:[弱]` `81:[握手]` `82:[胜利]` `83:[抱拳]` `84:[勾引]` `85:[拳头]` `86:[OK]` `87:[合十]` `88:[啤酒]` `89:[咖啡]`

* **Row 9 (90–99)**: `90:[蛋糕]` `91:[玫瑰]` `92:[凋谢]` `93:[菜刀]` `94:[炸弹]` `95:[便便]` `96:[月亮]` `97:[太阳]` `98:[庆祝]` `99:[礼物]`

* **Row 10 (100–108)**: `100:[红包]` `101:[發]` `102:[福]` `103:[烟花]` `104:[爆竹]` `105:[猪头]` `106:[跳跳]` `107:[发抖]` `108:[转圈]`

**Auto-mapped Common Aliases**: `[笑哭]`/`[哭笑]` → `[破涕为笑]`, `[doge]`/`[狗头]` → `[旺柴]`, `[赞]`/`[点赞]` → `[强]`, `[比心]` → `[爱心]`, `[抱抱]` → `[拥抱]`, `[苦笑]` → `[苦涩]`.

## 5. Built-in 100 Stickers Catalog (`stickerIndex` 0–99, Visually Verified)

Every single entry below has been **visually verified 1-to-1 against the exact bundled image** in `DEFAULT_STICKERS[0..99]`. Agents can call `GET /api/stickers?q=<keyword>` at runtime or pass `stickerIndex` / `stickerQuery` directly.

| `stickerIndex` | Category | Actual Image Content & Usage | Keywords (`tags`) | 
| ----- | ----- | ----- | ----- | 
| `0` | 奶龙 | 奶龙侧脸偷看/无语凝视 | `奶龙,偷看,无语,盯` | 
| `1` | 奶龙 | 奶龙捂肚子憋笑 | `奶龙,憋笑,偷笑,搞笑` | 
| `2` | 奶龙 | 两只奶龙勾肩搭背狂笑 | `奶龙,大笑,狂笑,开心,兄弟` | 
| `3` | 奶龙 | 奶龙看手机哈哈大笑 | `奶龙,看手机,大笑,吃瓜` | 
| `4` | 奶龙 | 奶龙仰天大笑 | `奶龙,仰天大笑,哈哈,开心` | 
| `5` | 美团老鼠 | 猫和老鼠骑车「你说你有点难追」梗图 | `美团老鼠,难追,骑车,玩梗` | 
| `6` | 月薪猫 | 月薪猫单格捂脸害羞/无奈 | `月薪猫,捂脸,害羞,猫咪` | 
| `7` | 月薪猫 | 月薪猫四格连续捂脸 | `月薪猫,捂脸,社死,猫咪` | 
| `8` | 月薪猫 | 月薪猫吐舌欢呼开心 | `月薪猫,开心,欢呼,吐舌,猫咪` | 
| `9` | 月薪猫 | 月薪猫戴墨镜酷炫走路 | `月薪猫,墨镜,酷,大佬,猫咪` | 
| `10` | 吗喽 | 吗喽挠头困惑迷茫 | `吗喽,挠头,困惑,迷茫,猴子` | 
| `11` | 吗喽 | 吗喽背粉色书包转身下班/放学 | `吗喽,背书包,下班,放学,溜了` | 
| `12` | 吗喽 | 吗喽坐电脑前疯狂敲键盘加班 | `吗喽,敲键盘,加班,打工人,工作` | 
| `13` | 线条小狗 | 线条小狗敲笔记本电脑办公 | `线条小狗,办公,敲电脑,可爱` | 
| `14` | 线条小狗 | 线条小狗抱红色爱心比心 | `线条小狗,比心,爱心,喜欢,可爱` | 
| `15` | 线条小狗 | 线条小狗呆萌站立 | `线条小狗,呆萌,可爱,发呆` | 
| `16` | Loopy | Loopy露比粉色大头微笑 | `loopy,露比,微笑,可爱` | 
| `17` | Loopy | Loopy露比戴粉色毛绒帽站立 | `loopy,露比,可爱,粉帽` | 
| `18` | Loopy | Loopy露比吹头发搞怪 | `loopy,露比,吹头发,搞怪` | 
| `19` | Chiikawa | Chiikawa蓝底小八呆萌站立 | `chiikawa,吉伊卡哇,小八,可爱` | 
| `20` | Chiikawa | Chiikawa坐椅子淡定喝茶 | `chiikawa,吉伊卡哇,喝茶,淡定,吃瓜` | 
| `21` | Chiikawa | Chiikawa小刺猬害羞脸红 | `chiikawa,吉伊卡哇,害羞,脸红,可爱` | 
| `22` | 卡皮巴拉 | 卡皮巴拉拿粉色水枪滋人 | `卡皮巴拉,水豚,水枪,滋人,调皮` | 
| `23` | 卡皮巴拉 | 卡皮巴拉戴墨镜冲浪「卡皮巴拉冲浪时间到」 | `卡皮巴拉,冲浪,墨镜,放假,淡定` | 
| `24` | 卡皮巴拉 | 卡皮巴拉戴粉围巾呆萌微笑 | `卡皮巴拉,水豚,呆萌,佛系,可爱` | 
| `25` | 打工人 | 熊猫头「打工人 今天上班超有活力的」 | `打工人,上班,活力,早安,反讽` | 
| `26` | 打工人 | 红底「打工人打工魂打工都是人上人」 | `打工人,打工魂,职场,搞笑` | 
| `27` | 打工人 | 卡皮巴拉举白板淡定围观 | `打工人,卡皮巴拉,淡定,围观` | 
| `28` | 打工人 | 卡皮巴拉穿古装官服「微臣在」 | `打工人,微臣在,收到,领导,回复` | 
| `29` | 打工人 | 钉钉图标配字「狗带」 | `打工人,钉钉,狗带,加班,吐槽` | 
| `30` | 摸鱼 | 简笔画兔子啃鱼「摸鱼」 | `摸鱼,兔子,上班,偷懒` | 
| `31` | 摸鱼 | 黄脸抱蓝色小鱼摸鱼 | `摸鱼,抱鱼,划水,可爱` | 
| `32` | 摸鱼 | Loopy露比在办公室工位摸鱼 | `摸鱼,loopy,工位,上班` | 
| `33` | 摸鱼 | 女生抱玩偶「摸鱼」 | `摸鱼,偷懒,可爱` | 
| `34` | 摸鱼 | 彩虹特效「摸鱼的最高境界」 | `摸鱼,最高境界,搞笑,划水` | 
| `35` | 柴犬 | 柴犬套救生圈呆萌站立 | `柴犬,游泳圈,可爱,狗狗` | 
| `36` | 柴犬 | 柴犬套救生圈呆萌站立（同款） | `柴犬,游泳圈,可爱,狗狗` | 
| `37` | 柴犬 | 哈士奇裹白色被子躺平 | `柴犬,哈士奇,躺平,被子,赖床` | 
| `38` | 柴犬 | 魔性彩色旋涡柴犬盯人 | `柴犬,魔性,盯,搞笑` | 
| `39` | 柴犬 | 震惊柴犬张嘴「!!!」 | `柴犬,震惊,惊讶,离谱` | 
| `40` | 小猫 | 呆萌灰白小猫坐着看镜头 | `小猫,猫咪,呆萌,可爱` | 
| `41` | 小猫 | 眼泪汪汪极度委屈的小猫 | `小猫,猫咪,委屈,哭泣,可怜` | 
| `42` | 小猫 | 小猫毛绒爪子特写 | `小猫,猫爪,可爱` | 
| `43` | 小猫 | 卡通橘猫微笑 | `小猫,卡通,可爱` | 
| `44` | 小猫 | 小猫站起来拨弄门把手 | `小猫,猫咪,开门,好奇` | 
| `45` | 鼠鼠 | 小仓鼠骑白色玩具车 | `鼠鼠,仓鼠,开车,出发,可爱` | 
| `46` | 鼠鼠 | 灰鼠喷火「鼠鼠我啊 毁灭世界咯」 | `鼠鼠,毁灭世界,崩溃,搞笑` | 
| `47` | 鼠鼠 | 灰鼠「鼠鼠我啊 今天被抓咯」 | `鼠鼠,被抓,完蛋,自嘲` | 
| `48` | 鼠鼠 | 仓鼠躺平「鼠鼠我啊 真的顶不住啦」 | `鼠鼠,顶不住,累了,躺平` | 
| `49` | 鼠鼠 | 仓鼠直立发呆「鼠鼠懵比」 | `鼠鼠,懵比,发呆,困惑` | 
| `50` | 萌猫 | 二次元橘猫「就不给你整！」 | `萌猫,傲娇,不给,搞笑` | 
| `51` | 萌猫 | 二次元橘猫举平底锅「劳资还要整」 | `萌猫,平底锅,倔强,搞笑` | 
| `52` | 萌猫 | 二次元橘猫脸红流汗「整完以后」 | `萌猫,脸红,尴尬,可爱` | 
| `53` | 萌猫 | 二次元橘猫慌张「别打了，我不整了」 | `萌猫,认怂,求饶,搞笑` | 
| `54` | 萌猫 | 二次元橘猫坐地委屈「不整了 不整了」 | `萌猫,认错,委屈,可爱` | 
| `55` | 海绵宝宝 | 熊猫头张嘴大喊「海绵宝宝——」 | `海绵宝宝,呼喊,找人,搞笑` | 
| `56` | 海绵宝宝 | 熊猫头张嘴大喊「海绵宝宝——」（同款） | `海绵宝宝,呼喊,找人,搞笑` | 
| `57` | 海绵宝宝 | 海绵宝宝双手比耶开心微笑 | `海绵宝宝,比耶,开心,胜利` | 
| `58` | 海绵宝宝 | 海绵宝宝双手比耶开心微笑（同款） | `海绵宝宝,比耶,开心,胜利` | 
| `59` | 海绵宝宝 | 海绵宝宝魔性坏笑奸笑 | `海绵宝宝,坏笑,奸笑,搞怪` | 
| `60` | 谢谢 | 黄子华认真道谢「谢谢」 | `谢谢,感谢,礼貌,搞笑` | 
| `61` | 谢谢 | 白色圆团子献小红花「谢谢」 | `谢谢,感谢,送花,可爱` | 
| `62` | 谢谢 | 小熊猫抱爱心鞠躬「谢谢」 | `谢谢,感谢,比心,可爱` | 
| `63` | 谢谢 | 经典红玫瑰中老年风「谢谢」 | `谢谢,感谢,玫瑰,长辈风` | 
| `64` | 晚安 | 蓝发二次元盖被子「晚安…」 | `晚安,睡觉,温柔,可爱` | 
| `65` | 晚安 | 白色小猫闭眼乖巧「晚安」 | `晚安,小猫,睡觉,可爱` | 
| `66` | 晚安 | 卡通小人拉开关关灯睡觉 | `晚安,关灯,睡觉,搞笑` | 
| `67` | 晚安 | 蓝色星空盖被子「晚安 Good Night」 | `晚安,好梦,睡觉,温馨` | 
| `68` | 猫咪日常 | 橘猫娘「你给不给我整一个？不整我打死你」 | `猫咪日常,整一个,威胁,搞笑` | 
| `69` | 猫咪日常 | 橘猫娘「你知道我要说什么吧」 | `猫咪日常,暗示,默契,可爱` | 
| `70` | 猫咪日常 | 橘猫娘「你们都给我整一个！」 | `猫咪日常,整一个,种草,搞笑` | 
| `71` | 猫咪日常 | 橘猫娘「给我也整一个！」 | `猫咪日常,整一个,跟风,可爱` | 
| `72` | 猫咪日常 | 橘猫娘欢呼「噢力给」 | `猫咪日常,奥利给,加油,鼓励` | 
| `73` | 开心鸭 | 唐老鸭丧脸「今天不想加油鸭」 | `开心鸭,不想加油,摆烂,打工人` | 
| `74` | 开心鸭 | 小鸭子仰面摔倒「哎鸭」 | `开心鸭,哎鸭,摔倒,尴尬,可爱` | 
| `75` | 开心鸭 | 白鸭子歪头「尼在干嘛鸭」 | `开心鸭,在干嘛,打招呼,开场` | 
| `76` | 开心鸭 | 白鸭子低头认错「对不起鸭」 | `开心鸭,对不起,道歉,可爱` | 
| `77` | 开心鸭 | 唐老鸭仰天举手「苍天鸭」 | `开心鸭,苍天鸭,崩溃,感叹` | 
| `78` | 狗狗 | 柴犬群聚「大家都听我说！我们都是狗！」 | `狗狗,柴犬,自嘲,群聊,搞笑` | 
| `79` | 狗狗 | 雪地柴犬呆立「迷茫」 | `狗狗,柴犬,迷茫,发呆` | 
| `80` | 狗狗 | 柴犬壁咚尖叫鸡 | `狗狗,柴犬,壁咚,搞笑` | 
| `81` | 狗狗 | 白狗淡定表情「行8」 | `狗狗,行吧,好吧,敷衍` | 
| `82` | 可爱女孩纸 | 萌娃递棒棒糖「给你吃\~」 | `可爱女孩,给你吃,投喂,萌娃` | 
| `83` | 可爱女孩纸 | 萌娃翻白眼「对方白了你一眼并且不想理你」 | `可爱女孩,白眼,不想理你,傲娇` | 
| `84` | 可爱女孩纸 | 萌娃乖巧喝酸奶 | `可爱女孩,喝酸奶,吃瓜,乖巧` | 
| `85` | 可爱女孩纸 | 萌娃低头害羞偷笑 | `可爱女孩,害羞,偷笑,可爱` | 
| `86` | 可爱男孩纸 | 古装小男孩「就是秤坏了」 | `可爱男孩,减肥,自嘲,搞笑` | 
| `87` | 可爱男孩纸 | 小男孩皱眉委屈囧脸 | `可爱男孩,委屈,囧,尴尬` | 
| `88` | 可爱男孩纸 | 萌娃裹白毛巾「满脸单纯」 | `可爱男孩,满脸单纯,无辜,可爱` | 
| `89` | 猫和老鼠 | 杰瑞伸手「比心给你」 | `猫和老鼠,杰瑞,比心,喜欢` | 
| `90` | 猫和老鼠 | 汤姆起床发懵「我是谁 我在哪 现在才几点」 | `猫和老鼠,汤姆,睡醒,迷糊` | 
| `91` | 猫和老鼠 | 杰瑞举酒杯「我没醉 给我满上」 | `猫和老鼠,杰瑞,喝酒,聚会` | 
| `92` | 企鹅 | 三只企鹅敬仰「大佬」 | `企鹅,大佬,膜拜,夸奖` | 
| `93` | 企鹅 | 黑企鹅举食指发言 | `企鹅,举手,发言,搞笑` | 
| `94` | 企鹅 | 黑企鹅比耶剪刀手 | `企鹅,比耶,开心,搞笑` | 
| `95` | 熊猫头 | 熊猫头拿卫生纸「卖力」 | `熊猫头,卖力,努力,搞笑` | 
| `96` | 熊猫头 | 熊猫头抹泪「你让我再也不会快乐了」 | `熊猫头,委屈,哭泣,难过` | 
| `97` | 熊猫头 | 熊猫头脸红「这多不好意思啊」 | `熊猫头,不好意思,害羞,收红包` | 
| `98` | 熊猫头 | 熊猫头满头大汗「憨如雨下」 | `熊猫头,憨笑,尴尬,流汗` | 
| `99` | 熊猫头 | 熊猫头「无奈 没话讲，真的没话讲」 | `熊猫头,无奈,无语,没话讲` | 

## 9. v2.0 新增功能与接口速查

### 9.1 新增 6 类微信消息卡片与撤回提示（`POST /api/messages`）

* **链接 / 公众号文章卡片 (`type: "link"`)**：`{ type: "link", sender, title, desc, sourceName?: "微信公众号", thumb?: "本地路径或URL" }`

* **小程序卡片 (`type: "miniprogram"`)**：`{ type: "miniprogram", sender, title, desc?, sourceName?: "美团外卖", thumb?: "本地路径或URL" }`

* **文件卡片 (`type: "file"`)**：`{ type: "file", sender, fileName: "结题报告.pdf", fileSize: "4.8 MB", fileExt?: "PDF", sourceName?: "微信电脑版" }`（自动按后缀匹配 PDF/DOCX/XLSX/PPTX/ZIP/MP4 图标色）

* **位置卡片 (`type: "location"`)**：`{ type: "location", sender, title: "中关村软件园二期", address: "北京市海淀区西北旺东路10号院", thumb?: "可选自定义地图图" }`（不传 `thumb` 自动渲染内置矢量街道地图 + 红针）

* **视频气泡 (`type: "video"`)**：`{ type: "video", sender, duration: "0:18", thumb?: "封面本地路径或URL" }`

* **合并转发聊天记录 (`type: "chatrecord"`)**：`{ type: "chatrecord", sender, title: "群聊的聊天记录", dateRange?: "2026年11月29日", items: [{ sender: "陈师兄", text: "方案已发群里", time?: "10:12" }] }`

* **个人 / 公众号名片 (`type: "contact"`)**：`{ type: "contact", sender, cardName: "陈师兄", cardWxid?: "wxid_chen", cardAvatar?: "本地路径", isOfficial?: false }`

* **撤回并带「重新编辑」 (`type: "recall"`)**：`{ type: "recall", content?: "你撤回了一条消息" }`（或在 `type: "system"` 中传 `reEdit: true`）

* **文本 `@成员` 高亮与图片引用**：文本中 `@某人` 自动蓝色高亮；`quote` 支持 `{ sender, text, thumb }` 显示引用缩略图。

### 9.2 对方正在输入与未读悬浮条（`PATCH /api/profile/chat`）

* `typing: true` 或自定义 `typingText: "对方正在输入..."`：顶部标题栏显示输入中状态（清空 `typingText: ""` 且 `typing: false` 恢复）。

* `unreadJumpCount: 15`：在聊天区右上角显示微信原生 `↑ 15条新消息` 绿色悬浮跳转气泡（设为 `0` 隐藏）。

### 9.3 整段对话长截图与精准滚动

* **长截图 (`POST /api/screenshot`)**：传入 `{ fullScroll: true, savePath: "C:\\out\\long.png" }`，自动滚动 `#chatScrollArea` 并在物理像素空间无缝拼接为一张完整长图（顶栏与底栏仅保留一次）。

* **精准滚动 (`POST /api/scroll`)**：支持 `{ messageId }`, `{ index: 3 }`, `{ position: "top" | "bottom" }`, `{ percent: 50 }`, `{ offset: 320 }`。

### 9.4 二级微信详情/凭证页（`POST /api/detail/open`）

切换后直接调 `POST /api/screenshot` 即可截凭证页：

* **红包详情页（含手气最佳）**：`{ type: "redpacket", messageId?, senderName?, greeting?, amount?: "88.88", summary?, recipients?: [{ name, avatar?, time, amount, best?: true }] }`

* **转账收款详情页**：`{ type: "transfer", messageId?, amount?: "520.00", received?: true, statusText?: "已收钱", note?, transferTime?, receiveTime? }`

* **微信账单详情页**：`{ type: "bill", title, amount: "-188.00", status: "支付成功", product, merchant, payTime, payMethod: "零钱", orderId }`

* **我的零钱页**：`{ type: "wallet", walletBalance?: "12850.50" }`

* **好友资料主页**：`{ type: "profile", chatId?: "..." }`

* **合并聊天记录详情页**：`{ type: "chatrecord", messageId?, title?, dateRange?, items?: [...] }`

### 9.5 整场剧本一键执行、场景模板与自定义贴纸库

* **整场剧本一键运行 (`POST /api/scene/run`)**：一次提交 `{ steps: [...] }`，按顺序执行 `appearance` / `profile_me` / `profile_chat` / `create_chat` / `select_chat` / `clear_chat` / `message` / `messages_batch` / `scroll` / `moments_publish` / `moments_open` / `open_detail` / `wait` / `screenshot`，一次返回所有截图结果。

* **场景模板导入导出**：`GET /api/scene/export` 导出全量 JSON，`POST /api/scene/import` 一键切换场景。

* **自定义贴纸目录注册**：`POST /api/stickers/register` 支持传入 `{ dirPath: "C:\\my_stickers", category: "项目专属", tags: "定制" }` 自动扫描本地图片并分配 `100+` 编号；`DELETE /api/stickers/custom` 清空自定义贴纸。

### 9.6 对话自动录屏导出（`POST /api/video/record`）

* 请求体：`{ chatId?, intervalMs?: 1000, typing?: true, sound?: true, savePath?: "C:\\out\\chat.webm", omitBase64?: true }`

* 自动逐条播放当前对话、叠加「对方正在输入…」停顿与微信提示音，导出 2× 清晰度竖屏 `.webm` 视频。

## 10. v3.0 新增原生场景、后期打码与动图导出接口

* **视频号与音乐卡片 (`POST /api/messages`)**：

  * `type: "channels"`：`{ sender, title, author, authorAvatar?, thumb?, pauseMs? }`

  * `type: "music"`：`{ sender, title, artist, sourceName?: "QQ音乐", thumb?, pauseMs? }`

  * 任意消息均支持 `pauseMs`（如 `2500`）控制录屏与 GIF 导出时的单条停留时长。

* **锁屏推送 / 通话中 / 记录搜索 / 群公告 (`POST /api/detail/open`)**：

  * `type: "lockscreen"`：`{ time?: "22:48", date?: "11月29日 星期日", wallpaper?, notifications: [{ title, text, time }] }`

  * `type: "callScreen"`：`{ name?, avatar?, callType?: "voice"|"video", status?: "connected"|"ringing"|"calling", duration?: "08:26" }`

  * `type: "chatSearch"`：`{ chatId?, query: "关键词" }`

  * `type: "groupNotice"`：`{ chatId?, author?, time?, text, show?: true }`

* **隐私打码、机型外观与顶部悬浮推送 (`PATCH /api/appearance`)**：

  * `privacyMask: { avatars: true, names: true, numbers: true }`

  * `deviceStyle: "island" | "punchhole" | "classic" | "none"`

  * `topBanner: { show: true, title: "王老师(导)", text: "收到新消息", time: "现在" }`（传 `null` 关闭）

* **时间戳自动递增 & 自由文本解析 & 撤销重做**：

  * `POST /api/messages/auto-time`：`{ startTime?: "20:00", everyN?: 3, stepMinutes?: 2, replaceExisting?: true }`

  * `POST /api/text/parse`：`{ text: "张三 20:15\n今晚开会\n我: 收到", clearFirst?: false }`

  * `POST /api/history/undo` / `POST /api/history/redo`（界面端支持 `Ctrl+Z` / `Ctrl+Y` 与消息拖拽排序）

* **多场景快捷槽位（1–4）**：

  * `GET /api/slots`、`POST /api/slots/save` (`{ slot: 1, label }`)、`POST /api/slots/load` (`{ slot: 1 }`)

* **动态 GIF 导出 (`POST /api/video/gif`)**：

  * `{ chatId?, startIdx?: 0, endIdx?, intervalMs?: 900, savePath?: "C:\\out\\clip.gif", omitBase64?: true }`

## 11. v4.0 新增服务通知、好友验证、收款码、拼版与换人设接口

* **被删好友验证灰条 (`POST /api/messages`)**：

  * `type: "friendVerify"`：`{ targetName?: "陈师兄", content?: "自定义验证提示（默认自动生成并附蓝色发送朋友验证）" }`

* **微信支付服务通知 / 新的朋友 / 收款码与二维码名片 (`POST /api/detail/open`)**：

  * `type: "payNotice"`：`{ time?: "21:18", title?: "收款到账通知", subtitle?: "收款金额", amount?: "¥5,200.00", payer?, remark?, summary?, notices?: [...] }`

  * `type: "newFriends"`：`{ requests: [{ name, avatar?, msg, status: "pending"|"added" }] }`

  * `type: "qrCard"`：`{ mode: "pay"|"profile"|"group", name?, avatar?, amount?: "520.00", region?, hint? }`

* **壁纸模糊与压暗调节 (`PATCH /api/profile/chat`)**：

  * 支持 `wallpaperBlur` (`0..12`) 与 `wallpaperDim` (`0..65`)，仅作用于背景层，气泡文字保持锐利。

* **一键全局换人设 (`POST /api/persona/replace`)**：

  * `{ fromName: "陈师兄", toName: "李总监", toAvatar?: "本地路径" }` 或批量 `{ mappings: [...] }`，同步替换聊天标题、群成员、引用、`@提及` 与朋友圈。

* **多图一键拼版成片 (`POST /api/collage`)**：

  * `{ images: ["C:\\out\\1.png", "C:\\out\\2.png"], layout: "xhs_3_4"|"horizontal"|"grid_2x2", bgTheme: "mint"|"warm"|"lavender"|"dark", title: "真实聊天记录", savePath: "C:\\out\\cover.png" }`

## 12. 工作室 Max 版权限与新增创作接口

* **API 鉴权**：除 `/api/health`、`/api/docs`、`/api/license`、`/api/license/activate` 外，所有本地自动化 HTTP 接口均需激活 **Max 版**（`CSMAX-...`），否则返回 HTTP `403`。

* **激活接口 (`POST /api/license/activate`)**：`{ key: "CSMAX-..." }`。

* **一键套用爆款剧情模板 (`POST /api/templates/apply`)**：`{ template: "work"|"campus"|"love"|"antifraud", chatId? }`。

* **对话反导配音台本 / 标准剧本 (`POST /api/scene/export-script`)**：`{ chatId?, format: "txt"|"json" }`。

## 13. v5.0 Max 自动化生产工厂接口

* **按气泡边界智能分页切片 (`POST /api/screenshot/paginate`)**：`{ outDir?: "C:\\out", prefix?: "page", cssSize?: false, omitBase64?: true }` — 自动按气泡边界分页，绝不截断消息气泡，连续输出多张 9:16 组图。

* **导出剪映时间轴字幕 (`POST /api/scene/export-srt`)**：`{ chatId?, intervalMs?: 1200, includeSpeaker?: true, savePath?: "C:\\out\\sub.srt" }` — 自动对齐每条消息停顿时长生成标准 `.srt` 字幕。

* **桌面端收件箱文件夹自动监听**：

  * `POST /api/watch/start`：`{ inboxDir: "C:\\inbox", outDir: "C:\\output" }` — 任何外部 AI 往 `inboxDir` 写入 `.json` 剧本文件，软件后台自动静默渲染输出 PNG 到 `outDir`，并将已处理剧本归档至 `inboxDir/done/`。

  * `GET /api/watch/status` / `POST /api/watch/stop` — 查询或停止监听。