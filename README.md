# 肥鳥你在哪 <3 —— 期末實用工具

## 解決什麼問題
期中做了烏鴉的網頁，但我發現自己其實不知道「我家附近到底有哪些鳥」。
賞鳥 App 多半是英文、功能太複雜，或需要註冊。
這個工具的概念就像「推薦附近餐廳」，只是推薦的是鳥：按一下定位，就會列出附近最容易看到的鳥，每一種都有
⭐ 推薦指數（依被記錄的次數換算成 1 到 5 顆星）、📍 離你多遠、🕒 熱門時段（清晨、傍晚…）、🗓️ 幾天前出現過，
另外還有「🧭 帶我去」按鈕可以直接用 Google 地圖導航；如果現在剛好是某種鳥的熱門時段，卡片會標示「🔥 現在正是時候」。

**發想起點**：網路社團常有人貼照片問「這是什麼鳥？」，所以加了「📷 拍照辨識」：
上傳照片 → Gemini AI 認出鳥名與判斷依據 → 再對照附近的紀錄，告訴你「這附近常見嗎、在哪裡、什麼時段」。

## 檔案結構
```
index.html      網頁畫面（左側選單 + 5 個頁面）
style.css       樣式（黏土風格）
icons.js        線條小圖示
app.js          定位、iNaturalist 查詢、推薦演算法、地圖、暱稱、收集
dex.js          換頁、我的圖鑑、徽章
photo.js        拍照辨識（前端）
idle.js         閒置時滿畫面亂走的塗鴉肥鳥、標題旁的大烏鴉
dj.js           鳥鳥 DJ：用收集到的鳥叫聲打碟
api/identify.js Vercel 後端函式：藏 Gemini 金鑰並呼叫 Gemini
api/sound.js    Vercel 後端函式：轉手 iNaturalist 錄音，讓網頁能分析哪一段是鳥叫
```

## 用到的 API / 技術
| 項目 | 用途 |
|---|---|
| iNaturalist API v1（公開資料，免金鑰） | 查詢指定座標、半徑、日期內的鳥類觀察紀錄 |
| Gemini API（透過 Vercel 後端函式呼叫） | 看照片辨識鳥種，回傳中文名、學名、判斷依據 |
| Geolocation API（瀏覽器內建） | 取得使用者目前位置 |
| Leaflet + OpenStreetMap | 顯示地圖、範圍圓圈與觀察標記 |
| localStorage | 儲存圖鑑收集、暱稱、錄音候選名單 |
| Web Audio API（瀏覽器內建） | 分析錄音找出鳥叫段落、播放叫聲、合成大鼓和鈸 |

## 報告用：最關鍵的程式碼（app.js）
```js
// 事件：使用者改變「範圍」或「時間」
[selRadius, selDays].forEach((el) =>
  el.addEventListener("change", () => {
    if (currentLat !== null) searchBirds();
  })
);

async function searchBirds() {
  const radius = Number(selRadius.value);   // 抓取數值：半徑
  const days = Number(selDays.value);       // 抓取數值：天數
  ...
  const [speciesRes, obsRes] = await Promise.all([
    fetch(`${API}/observations/species_counts?${params}&per_page=30`),
    fetch(`${API}/observations?${params}&per_page=200&order_by=observed_on`),
  ]);
  ...
  recommendations = buildRecommendations(speciesData.results, obsData.results);
  renderRecommendations();                  // 改變物件：#speciesList 的卡片
}
```

### Event → 數值 → 物件
| 使用者做了什麼（Event） | 程式抓取了什麼數值 | 改變了網頁哪個物件 |
|---|---|---|
| 按「📍用我現在的位置」(`click`) | `pos.coords.latitude / longitude` | 地圖 `#map` 移到該處並畫範圍圓圈 |
| 改「範圍」「時間」下拉選單 (`change`) | `selRadius.value`、`selDays.value` | `#speciesList` 卡片重新產生、`#status` 文字更新 |
| 改「排序」(`change`) | `selSort.value`（最推薦／離我最近／最近出現） | `#speciesList` 卡片依新順序重排（不用重新抓資料） |
| 選擇照片 (`change`) | `photoInput.files[0]`，用 canvas 縮成 1024px | `#photoPreview` 顯示照片、`#btnIdentify` 變成可以按 |
| 按「🔍 幫我辨識」(`click`) | 照片的 base64 → 後端回傳 `nameZh`、`scientificName` | `#identifyResult` 顯示鳥名、判斷依據、「這附近常見嗎」 |
| 按卡片上「我看到了」(`click`) | 該鳥的 `taxon.id`、名稱、照片 | 收進圖鑑 `#dexGrid`、進度條更新、按鈕變成「已看過」 |
| 點鉛筆改暱稱（`keydown` Enter） | 輸入框的文字 | 卡片上的暱稱、DJ 打擊墊上的名字 |
| 點左側選單（`click`） | 按鈕的 `data-page` | 切換顯示的 `.page` |
| 15 秒沒動滑鼠鍵盤（計時器） | 視窗寬高 `innerWidth / innerHeight` | `.idle-bird` 在畫面上亂走，一動就飛走 |
| 點 DJ 打擊墊或按鍵盤 1~9 (`click` / `keydown`) | 該鳥的錄音、叫聲起點、`djPitch.value`（音高倍率） | 播放叫聲、`.dj-pad` 閃一下 |
| 按「播放節奏」(`click`) | `djBpm.value`、節奏格開關 `pattern` | 每拍亮起 `.seq-cell.now`，播放鳥叫與合成鼓聲 |

### 推薦演算法（也可以放進簡報）
1. 同時向 API 要兩份資料：`species_counts`（每種鳥被記錄幾次）和 `observations`（每筆紀錄的座標與時間）
2. 推薦指數：`stars = ceil(5 × √(這種鳥的次數 ÷ 最多的次數))`，開根號是為了讓常見度中等的鳥不會全部都只有 1 顆星
3. 距離：用 Haversine 公式算出每筆紀錄離使用者的距離，取最近的那一筆
4. 熱門時段：把每筆紀錄的時間分到 6 個時段，取次數最多的那個時段

## 上架（GitHub + Vercel）
1. GitHub 新增 repo（例如 `bird-finder`），把所有檔案上傳到最外層，**`api` 資料夾要整個保留**（裡面是 `identify.js` 和 `sound.js`）。
2. 到 [Google AI Studio](https://aistudio.google.com/apikey) 免費申請 Gemini API 金鑰。**金鑰不要放進 GitHub！**
3. Vercel → Add New → Project → Import 這個 repo → Framework 選 Other。
   展開 **Environment Variables**，Key 填 `GEMINI_API_KEY`，Value 貼上金鑰 → Deploy。
   （已經部署過的話：Project → Settings → Environment Variables 加上去，再到 Deployments 按 Redeploy）
4. 如果辨識時出現「model not found」之類的錯誤，就再加一個環境變數 `GEMINI_MODEL`，填 AI Studio 上看得到的模型名稱（例如 `gemini-3.6-flash` 以外的其他 Flash 版本）。
5. 拍照辨識和 DJ 的「自動找鳥叫段落」要上架之後才能用（本機用 Live Server 打開時沒有 `api`，DJ 會改成挑最短的錄音、從頭播）。
6. 注意：定位功能只能在 https 網址上使用，Vercel 預設就是 https，所以沒問題；直接雙擊打開本機檔案時，定位可能會失敗，這時改用城市選單即可。

## AI 協作心得（可以照自己的經驗改寫）
- 一開始不知道要做什麼，透過 AI 問我生活習慣與興趣，從期中的烏鴉延伸出這個題目。
- 困難 1：API 回傳的資料很多層，看不懂。→ 先用 `console.log(data)` 印出來，在瀏覽器 F12 看結構，才知道中文名稱在 `taxon.preferred_common_name`。
- 困難 2：`fetch` 是非同步的，資料還沒回來就去畫卡片會出錯。→ 學會用 `async / await` 等資料回來再處理。
- 困難 3：Gemini 金鑰如果寫在 JavaScript 裡，任何人按 F12 都看得到。→ 改用 Vercel 的後端函式 `api/identify.js`，金鑰放在環境變數，前端只呼叫自己的 `/api/identify`。
- 困難 4：地圖的座標順序，API 給的是 `[經度, 緯度]`，Leaflet 要的是 `[緯度, 經度]`，標記一開始跑到海上。
