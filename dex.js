// =============================================
// dex.js —— 左側選單切換頁面 ＋ 我的圖鑑（收集、徽章）
// （會用到 app.js 裡的 map、makeCard、loadMyBirds 等）
// =============================================

// =============================================
// 一、左側選單：切換頁面
// =============================================
const navItems    = document.querySelectorAll(".nav-item");
const pages       = document.querySelectorAll(".page");
const sidebar     = document.getElementById("sidebar");
const sidebarMask = document.getElementById("sidebarMask");
const btnMenu     = document.getElementById("btnMenu");
const mapEl       = document.getElementById("map");
const mapSlot     = document.getElementById("mapSlot");
const mapFull     = document.getElementById("mapFull");

// 事件 7：點選單項目 → 換頁
navItems.forEach((item) =>
  item.addEventListener("click", () => showPage(item.dataset.page))
);

function showPage(name) {
  // 選單：被點的那一個變成 active
  navItems.forEach((item) => item.classList.toggle("active", item.dataset.page === name));
  // 內容：只顯示對應的頁面
  pages.forEach((page) => page.classList.toggle("active", page.id === "page-" + name));

  // 地圖只有一個：在「地圖」頁就搬到大框框，其他時候放回附近推薦
  if (name === "map") mapFull.appendChild(mapEl);
  else mapSlot.appendChild(mapEl);
  setTimeout(() => map.invalidateSize(), 50); // 地圖換位置後要重新計算大小

  if (name === "dex") renderDex();
  if (name === "dj") renderDJ();          // dj.js：用收集過的鳥排出 DJ 台
  else if (typeof stopLoop === "function") stopLoop();   // 離開 DJ 頁就停止音樂

  closeMenu();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// 手機版：☰ 按鈕打開 / 關閉選單
btnMenu.addEventListener("click", () => {
  sidebar.classList.toggle("open");
  sidebarMask.classList.toggle("show");
});
sidebarMask.addEventListener("click", closeMenu);
function closeMenu() {
  sidebar.classList.remove("open");
  sidebarMask.classList.remove("show");
}

// =============================================
// 二、圖鑑：要收集哪些鳥？
// 每次在「附近推薦」搜尋完，就把那附近最常見的鳥存起來當收集目標
// =============================================
function saveDexTargets(recs) {
  const targets = [...recs]
    .sort((a, b) => b.count - a.count) // 越常見的編號越前面
    .map((r) => ({
      id: r.taxon.id,
      name: r.taxon.name,
      preferred_common_name: r.taxon.preferred_common_name,
      default_photo: r.taxon.default_photo,
    }));
  localStorage.setItem("dexTargets", JSON.stringify(targets));
  renderDex();
}

function loadDexTargets() {
  return JSON.parse(localStorage.getItem("dexTargets") || "[]");
}

// =============================================
// 三、畫出圖鑑
// =============================================
const dexGrid      = document.getElementById("dexGrid");
const dexExtra     = document.getElementById("dexExtra");
const dexExtraWrap = document.getElementById("dexExtraWrap");

function renderDex() {
  const targets = loadDexTargets();
  const birds = loadMyBirds();
  const seen = {};
  birds.forEach((b) => (seen[b.id] = b));

  const collected = targets.filter((t) => seen[t.id]).length;
  updateProgress(collected, targets.length);
  renderBadges(birds.length);

  // 附近常見的鳥：收集到的顯示彩色卡片，沒收集到的顯示剪影
  dexGrid.innerHTML = "";
  if (!targets.length) {
    dexGrid.innerHTML = `<p class="empty">先到「附近推薦」選一個位置，就會產生你的專屬圖鑑！</p>`;
  }
  targets.forEach((t, i) => {
    const no = "No." + String(i + 1).padStart(2, "0");
    const card = seen[t.id]
      ? makeCard(t, [["calendar", `${seen[t.id].date} 收集`]], null)
      : makeLockedCard(t);
    const tag = document.createElement("span");
    tag.className = "dex-no";
    tag.textContent = no;
    card.prepend(tag);
    dexGrid.appendChild(card);
  });

  // 額外收集：看過、但不在附近常見名單裡的鳥
  const targetIds = new Set(targets.map((t) => t.id));
  const extras = birds.filter((b) => !targetIds.has(b.id));
  dexExtraWrap.hidden = extras.length === 0;
  dexExtra.innerHTML = "";
  extras.forEach((b) => dexExtra.appendChild(makeCard(b, [["calendar", `${b.date} 收集`]], null)));
}

// 還沒收集到的鳥：灰色剪影 + ？？？
function makeLockedCard(taxon) {
  const card = document.createElement("div");
  card.className = "card locked";

  const img = document.createElement("img");
  img.src = taxon.default_photo ? taxon.default_photo.medium_url : "";
  img.alt = "還沒收集到的鳥";
  img.loading = "lazy";

  const info = document.createElement("div");
  info.className = "info";
  info.innerHTML = `<div class="name">？？？</div><div class="meta">還沒遇到，出門找找看！</div>`;

  card.append(img, info);
  return card;
}

// 進度條（圖鑑頁 + 左側選單各一個）
function updateProgress(collected, total) {
  const pct = total ? Math.round((collected / total) * 100) : 0;
  document.getElementById("dexCollected").textContent = collected;
  document.getElementById("dexTotal").textContent = total;
  document.getElementById("dexBar").style.width = pct + "%";
  document.getElementById("sideDexCount").textContent = `${collected} / ${total}`;
  document.getElementById("sideDexBar").style.width = pct + "%";
}

// =============================================
// 四、徽章
// =============================================
const BADGES = [
  { need: 5,  name: "見習鳥友" },
  { need: 10, name: "賞鳥達人" },
  { need: 20, name: "鳥類博士" },
];

function renderBadges(count) {
  const list = document.getElementById("badgeList");
  list.innerHTML = "";
  BADGES.forEach((b) => {
    const el = document.createElement("div");
    el.className = "badge-item" + (count >= b.need ? " earned" : "");
    el.innerHTML = icon("trophy");
    el.append(` ${b.name}（${b.need} 種）`);
    list.appendChild(el);
  });
}

// 剛好達到門檻時跳出提示
function checkNewBadge(count) {
  const badge = BADGES.find((b) => b.need === count);
  if (badge) showToast(`獲得新徽章：${badge.name}！已經收集 ${count} 種鳥`);
}

let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.innerHTML = icon("trophy");
  toast.append(" " + msg);
  toast.hidden = false;
  toast.classList.remove("pop");
  void toast.offsetWidth; // 重新觸發動畫
  toast.classList.add("pop");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 3500);
}

// 網頁打開時先畫出圖鑑與進度
renderDex();
