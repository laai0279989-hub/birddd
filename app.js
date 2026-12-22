// =============================================
// 肥鳥你在哪 <3 —— 附近賞鳥推薦  app.js
// 資料來源：iNaturalist API v1（免金鑰）
// 概念：像推薦餐廳一樣推薦鳥 → 推薦指數、距離、熱門時段、導航
// =============================================

const API = "https://api.inaturalist.org/v1";

// ---- 抓網頁上的物件 ----
const btnLocate   = document.getElementById("btnLocate");
const selCity     = document.getElementById("selCity");
const selRadius   = document.getElementById("selRadius");
const selDays     = document.getElementById("selDays");
const selSort     = document.getElementById("selSort");
const statusText  = document.getElementById("status");
const speciesList = document.getElementById("speciesList");
const nowSlotText = document.getElementById("nowSlot");

// ---- 目前狀態 ----
let currentLat = null;
let currentLng = null;
let recommendations = [];   // 最近一次搜尋算好的推薦清單（排序時重複使用）

// ---- 鳥的暱稱 ----
// 內建暱稱（用學名對照）。想加更多就照格式往下加！
const NICKNAMES = {
  "Gorsachius melanolophus":  "地瓜",       // 黑冠麻鷺
  "Streptopelia orientalis":  "鑲金咕咕",   // 金背鳩
  "Columba livia":            "咕咕",       // 野鴿
  "Nycticorax nycticorax":    "企鵝",       // 夜鷺
};

// 自己取的暱稱存在 localStorage，優先於內建暱稱
function loadMyNicknames() {
  return JSON.parse(localStorage.getItem("myNicknames") || "{}");
}
function getNickname(taxon) {
  const mine = loadMyNicknames()[taxon.id];
  if (mine !== undefined) return mine;   // 自己取的（空字串代表刻意清掉）
  return NICKNAMES[taxon.name] || "";
}
function saveNickname(taxon, nickname) {
  const all = loadMyNicknames();
  all[taxon.id] = nickname.trim();
  localStorage.setItem("myNicknames", JSON.stringify(all));
}

// ---- 時段定義（像餐廳的營業時間） ----
const SLOTS = [
  { name: "清晨", from: 5,  to: 8  },
  { name: "上午", from: 8,  to: 11 },
  { name: "中午", from: 11, to: 14 },
  { name: "下午", from: 14, to: 17 },
  { name: "傍晚", from: 17, to: 19 },
  { name: "晚上", from: 19, to: 29 }, // 19 點到隔天 5 點
];
function slotOf(hour) {
  const h = hour < 5 ? hour + 24 : hour;
  return SLOTS.findIndex((s) => h >= s.from && h < s.to);
}

// ---- 地圖（Leaflet） ----
const map = L.map("map").setView([23.7, 121], 7); // 一開始看整個台灣
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap",
}).addTo(map);
const markerLayer = L.layerGroup().addTo(map);
let rangeCircle = null;
let meMarker = null;

// =============================================
// 事件 1：按「用我現在的位置」
// =============================================
btnLocate.addEventListener("click", () => {
  if (!navigator.geolocation) {
    showStatus("你的瀏覽器不支援定位，請改用下拉選單選城市。", true);
    return;
  }
  showStatus("定位中…（瀏覽器會問你是否允許）");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      selCity.value = "";
      setLocation(pos.coords.latitude, pos.coords.longitude);
    },
    () => showStatus("無法取得位置，請改用下拉選單選城市。", true)
  );
});

// 事件 2：選城市
selCity.addEventListener("change", () => {
  if (!selCity.value) return;
  const [lat, lng] = selCity.value.split(",").map(Number);
  setLocation(lat, lng);
});

// 事件 3：改範圍 / 時間 → 重新向 API 要資料
[selRadius, selDays].forEach((el) =>
  el.addEventListener("change", () => {
    if (currentLat !== null) searchBirds();
  })
);

// 事件 4：改排序 → 不用重新抓資料，直接重排卡片
selSort.addEventListener("change", renderRecommendations);

function setLocation(lat, lng) {
  currentLat = lat;
  currentLng = lng;
  searchBirds();
}

// =============================================
// 核心：呼叫 iNaturalist API，算出推薦
// =============================================
async function searchBirds() {
  const radius = Number(selRadius.value); // 公里
  const days = Number(selDays.value);

  // 算出「幾天前」的日期，格式 YYYY-MM-DD
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

  const params = new URLSearchParams({
    lat: currentLat,
    lng: currentLng,
    radius: radius,
    d1: since,
    quality_grade: "research", // 只用經過社群鑑定的紀錄
    locale: "zh-TW",           // 讓鳥名顯示中文
    iconic_taxa: "Aves",       // 只要鳥類
  });

  showStatus("幫你找附近的鳥中…");
  speciesList.innerHTML = "";
  drawRange(radius);

  try {
    // 同時要兩份資料：
    //  1. species_counts：每種鳥被記錄幾次（算推薦指數）
    //  2. observations：每一筆紀錄的位置與時間（算距離、熱門時段、畫地圖）
    const [speciesRes, obsRes] = await Promise.all([
      fetch(`${API}/observations/species_counts?${params}&per_page=30`),
      fetch(`${API}/observations?${params}&per_page=200&order_by=observed_on`),
    ]);
    if (!speciesRes.ok || !obsRes.ok) throw new Error("API 回應錯誤");

    const speciesData = await speciesRes.json();
    const obsData = await obsRes.json();

    recommendations = buildRecommendations(speciesData.results, obsData.results);
    saveDexTargets(recommendations); // dex.js：這附近常見的鳥＝圖鑑要收集的目標
    renderRecommendations();
    renderMarkers(obsData.results);

    showStatus(
      recommendations.length
        ? `半徑 ${radius} 公里、${days} 天內共有 ${speciesData.total_results} 種鳥、${obsData.total_results} 筆紀錄。`
        : "這個範圍裡沒有紀錄，試試把範圍或時間拉大。"
    );
  } catch (err) {
    console.error(err);
    showStatus("讀取資料失敗，請檢查網路後再試一次。", true);
  }
}

// =============================================
// 推薦演算法：把 API 資料整理成「餐廳評分卡」
// =============================================
function buildRecommendations(speciesResults, observations) {
  // 先把每一筆觀察依物種分組，算出：最近的那一筆、最後出現日、各時段次數
  const stats = {};
  observations.forEach((obs) => {
    if (!obs.taxon || !obs.geojson) return;
    const id = obs.taxon.id;
    const [lng, lat] = obs.geojson.coordinates; // 注意：API 給 [經度, 緯度]
    const dist = distanceMeters(currentLat, currentLng, lat, lng);

    if (!stats[id]) stats[id] = { nearest: null, lastDate: null, slots: Array(SLOTS.length).fill(0) };
    const s = stats[id];

    if (!s.nearest || dist < s.nearest.dist) s.nearest = { dist, lat, lng };
    if (obs.observed_on && (!s.lastDate || obs.observed_on > s.lastDate)) s.lastDate = obs.observed_on;
    if (obs.time_observed_at) s.slots[slotOf(new Date(obs.time_observed_at).getHours())]++;
  });

  const maxCount = Math.max(1, ...speciesResults.map((r) => r.count));
  const nowSlot = slotOf(new Date().getHours());

  return speciesResults.map(({ count, taxon }) => {
    const s = stats[taxon.id] || {};
    // 推薦指數 1~5 顆星：被記錄越多次越好遇到（用開根號讓分數不要太兩極）
    const stars = Math.max(1, Math.ceil(5 * Math.sqrt(count / maxCount)));
    // 熱門時段：記錄最多的那個時段
    let bestSlot = -1;
    if (s.slots && Math.max(...s.slots) > 0) bestSlot = s.slots.indexOf(Math.max(...s.slots));

    return {
      taxon,
      count,
      stars,
      nearest: s.nearest || null,
      lastDate: s.lastDate || null,
      bestSlot,
      isNow: bestSlot === nowSlot, // 現在正是牠的熱門時段
    };
  });
}

// 兩個經緯度之間的距離（公尺），Haversine 公式
function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// =============================================
// 畫出推薦卡片
// =============================================
function renderRecommendations() {
  speciesList.innerHTML = "";
  nowSlotText.textContent = `（現在是${SLOTS[slotOf(new Date().getHours())].name}）`;

  if (!recommendations.length) {
    speciesList.innerHTML = `<p class="empty">先選位置，就會推薦給你。</p>`;
    return;
  }

  // 依照選的方式排序（複製一份再排，不動到原資料）
  const sorted = [...recommendations].sort((a, b) => {
    if (selSort.value === "distance") {
      return (a.nearest ? a.nearest.dist : Infinity) - (b.nearest ? b.nearest.dist : Infinity);
    }
    if (selSort.value === "recent") {
      return (b.lastDate || "").localeCompare(a.lastDate || "");
    }
    // 最推薦：星等高的優先，同分時「現在正是時候」的優先，再比次數
    return b.stars - a.stars || b.isNow - a.isNow || b.count - a.count;
  });

  sorted.forEach((rec, i) => speciesList.appendChild(makeRecCard(rec, i + 1)));
}

function makeRecCard(rec, rank) {
  const lines = [
    ["pin", rec.nearest ? "最近一筆離你 " + formatDistance(rec.nearest.dist) : "距離不明"],
    ["clock", `熱門時段：${rec.bestSlot >= 0 ? SLOTS[rec.bestSlot].name : "資料不足"}`],
    ["calendar", rec.lastDate ? formatDaysAgo(rec.lastDate) + "出現過" : "最近出現日不明"],
    ["eye", `被記錄 ${rec.count} 次`],
  ];
  const card = makeCard(rec.taxon, lines, rec.nearest);

  const stars = document.createElement("div");
  stars.className = "stars";
  stars.innerHTML = starIcons(rec.stars);
  stars.title = `推薦指數 ${rec.stars} / 5`;
  card.querySelector(".sci").after(stars);

  const rankTag = document.createElement("span");
  rankTag.className = "rank";
  rankTag.textContent = `#${rank}`;
  card.prepend(rankTag);

  if (rec.isNow) {
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.innerHTML = icon("flame") + " 現在正是時候";
    card.prepend(badge);
  }
  return card;
}

// 共用的卡片外框：照片、名稱、資訊行、按鈕
function makeCard(taxon, lines, nearest) {
  const card = document.createElement("div");
  card.className = "card";

  const img = document.createElement("img");
  img.src = taxon.default_photo ? taxon.default_photo.medium_url : "";
  img.alt = taxon.preferred_common_name || taxon.name;
  img.loading = "lazy";

  const info = document.createElement("div");
  info.className = "info";

  const name = document.createElement("div");
  name.className = "name";
  name.textContent = taxon.preferred_common_name || taxon.name;

  const sci = document.createElement("div");
  sci.className = "sci";
  sci.textContent = taxon.name;

  info.append(name, makeNicknameRow(taxon), sci);
  // 每一行是 [圖示名稱, 文字]
  lines.forEach(([iconName, text]) => {
    const line = document.createElement("div");
    line.className = "meta";
    line.innerHTML = icon(iconName);
    line.append(" " + text); // 文字用 append 加入，避免被當成 HTML
    info.appendChild(line);
  });

  const actions = document.createElement("div");
  actions.className = "actions";

  // 「帶我去」：用 Google 地圖導航到最近那一筆紀錄
  if (nearest) {
    const go = document.createElement("a");
    go.className = "go";
    go.innerHTML = icon("navigate") + " 帶我去";
    go.target = "_blank";
    go.href = `https://www.google.com/maps/dir/?api=1&destination=${nearest.lat},${nearest.lng}&travelmode=walking`;
    actions.appendChild(go);
  }

  // 「我看到了」按鈕
  const btn = document.createElement("button");
  updateSeenButton(btn, taxon.id);
  btn.addEventListener("click", () => {
    toggleSeen(taxon);
    updateSeenButton(btn, taxon.id);
  });
  actions.appendChild(btn);

  card.append(img, info, actions);
  return card;
}

// 暱稱列：顯示暱稱 + 鉛筆按鈕，點了可以直接改
function makeNicknameRow(taxon) {
  const row = document.createElement("div");
  row.className = "nickname";

  function showView() {
    row.innerHTML = "";
    const nick = getNickname(taxon);
    const label = document.createElement("span");
    label.className = nick ? "nick-text" : "nick-empty";
    label.innerHTML = nick ? icon("heart") : "";
    label.append(nick ? " " + nick : "幫牠取個暱稱");

    const editBtn = document.createElement("button");
    editBtn.className = "nick-edit";
    editBtn.title = "編輯暱稱";
    editBtn.innerHTML = icon("edit");
    editBtn.addEventListener("click", showEdit);

    row.append(label, editBtn);
  }

  function showEdit() {
    row.innerHTML = "";
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 12;
    input.placeholder = "輸入暱稱，按 Enter 儲存";
    input.value = getNickname(taxon);
    row.appendChild(input);
    input.focus();

    let done = false;
    const save = () => {
      if (done) return;
      done = true;
      saveNickname(taxon, input.value);
      showView();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") save();
      if (e.key === "Escape") { done = true; showView(); }
    });
    input.addEventListener("blur", save);
  }

  showView();
  return row;
}

function updateSeenButton(btn, id) {
  const seen = loadMyBirds().some((b) => b.id === id);
  btn.innerHTML = seen ? icon("check") + " 已看過" : icon("eye") + " 我看到了";
  btn.classList.toggle("seen", seen);
}

// 推薦指數：實心星 + 空心星
function starIcons(n) {
  return icon("star", "filled").repeat(n) + icon("star").repeat(5 - n);
}

function formatDistance(m) {
  return m < 1000 ? `${Math.round(m)} 公尺` : `${(m / 1000).toFixed(1)} 公里`;
}

function formatDaysAgo(dateStr) {
  const days = Math.floor((Date.now() - new Date(dateStr)) / 86400000);
  if (days <= 0) return "今天";
  if (days === 1) return "昨天";
  return `${days} 天前`;
}

// =============================================
// 地圖標記
// =============================================
function renderMarkers(observations) {
  markerLayer.clearLayers();
  observations.forEach((obs) => {
    if (!obs.geojson || !obs.taxon) return;
    const [lng, lat] = obs.geojson.coordinates;
    const name = obs.taxon.preferred_common_name || obs.taxon.name;
    const photo = obs.photos && obs.photos[0]
      ? obs.photos[0].url.replace("square", "small")
      : "";

    const popup = document.createElement("div");
    popup.innerHTML = `<strong></strong><br><small></small><br>`;
    popup.querySelector("strong").textContent = name;
    popup.querySelector("small").textContent = obs.observed_on || "";
    if (photo) {
      const img = document.createElement("img");
      img.src = photo;
      img.width = 120;
      popup.appendChild(img);
    }
    L.marker([lat, lng]).bindPopup(popup).addTo(markerLayer);
  });
}

function drawRange(radiusKm) {
  if (rangeCircle) map.removeLayer(rangeCircle);
  if (meMarker) map.removeLayer(meMarker);
  rangeCircle = L.circle([currentLat, currentLng], {
    radius: radiusKm * 1000,
    color: "#e0a526",
    fillOpacity: 0.08,
  }).addTo(map);
  meMarker = L.circleMarker([currentLat, currentLng], {
    radius: 8, color: "#fff", weight: 3, fillColor: "#d84315", fillOpacity: 1,
  }).bindTooltip("你在這裡").addTo(map);
  map.fitBounds(rangeCircle.getBounds());
}

// =============================================
// 我的收集（存在 localStorage，圖鑑會用到）
// =============================================
function loadMyBirds() {
  return JSON.parse(localStorage.getItem("myBirds") || "[]");
}

function toggleSeen(taxon) {
  const birds = loadMyBirds();
  if (birds.some((b) => b.id === taxon.id)) {
    saveMyBirds(birds.filter((b) => b.id !== taxon.id));
  } else {
    addSeen(taxon);
    return;
  }
  refreshAfterCollect();
}

// 收進圖鑑（已經有就不重複加）
function addSeen(taxon) {
  const birds = loadMyBirds();
  if (birds.some((b) => b.id === taxon.id)) return false;
  birds.push({
    id: taxon.id,
    name: taxon.name,
    preferred_common_name: taxon.preferred_common_name,
    default_photo: taxon.default_photo,
    date: new Date().toLocaleDateString("zh-TW"),
  });
  saveMyBirds(birds);
  checkNewBadge(birds.length); // dex.js：達到 5、10、20 種時跳出徽章
  refreshAfterCollect();
  return true;
}

function saveMyBirds(birds) {
  localStorage.setItem("myBirds", JSON.stringify(birds));
}

function refreshAfterCollect() {
  renderDex();              // dex.js：更新圖鑑
  renderRecommendations();  // 讓推薦卡片上的按鈕狀態同步
}

// ---- 小工具 ----
function showStatus(msg, isError = false) {
  statusText.textContent = msg;
  statusText.classList.toggle("error", isError);
}

// 網頁打開時先畫出空的推薦區（圖鑑在 dex.js 最後畫）
renderRecommendations();
