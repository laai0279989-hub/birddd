// =============================================
// idle.js —— 閒置彩蛋：一陣子沒動作，就會有肥鳥在整個畫面上到處亂走
// 畫風：手繪塗鴉感（平塗色塊 + 灰色粗描邊 + 白眼圈小黑眼）
// 一動滑鼠 / 鍵盤 / 捲動，牠們就會飛走
// =============================================

const IDLE_MS = 15000; // 幾毫秒沒動作算「閒置」（15 秒）

// 小鳥的配色：身體、翅膀、嘴
const BIRD_COLORS = [
  { name: "烏鴉",     body: "#1f1f1f", wing: "#2e2e2e", beak: "#1f1f1f" },
  { name: "烏鴉",     body: "#1f1f1f", wing: "#2e2e2e", beak: "#1f1f1f" },
  { name: "麻雀",     body: "#8a5a35", wing: "#5e3b22", beak: "#3a2a1e" },
  { name: "咕咕",     body: "#8d939b", wing: "#6d737b", beak: "#3a3a3a" },
  { name: "鑲金咕咕", body: "#a06e45", wing: "#7a4f2e", beak: "#3a3a3a" },
  { name: "綠繡眼",   body: "#8fa84a", wing: "#6c8236", beak: "#3a3a3a" },
];

const idleLayer = document.createElement("div");
idleLayer.className = "idle-layer";
document.body.appendChild(idleLayer);

// 讓線條抖抖的手繪濾鏡（全頁共用一份）
idleLayer.innerHTML = `
  <svg width="0" height="0" style="position:absolute">
    <filter id="doodle">
      <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="3"/>
      <feDisplacementMap in="SourceGraphic" scale="2.2"/>
    </filter>
  </svg>`;

let idleTimer = null;
let isIdle = false;
let spawnTimer = null;

// 一片小落葉
function leaf(x, y, rot, color) {
  return `<path d="M0 0 q5 -6 11 0 q-5 6 -11 0z" fill="${color}" stroke="#6b6b6b" stroke-width="1"
           transform="translate(${x} ${y}) rotate(${rot})"/>`;
}

// 畫一隻塗鴉肥鳥（SVG，臉朝右）
function birdSVG(c, withLeaves) {
  const leaves = withLeaves
    ? leaf(4, 74, -20, "#c8892b") + leaf(80, 76, 25, "#b5532c") + leaf(60, 70, 160, "#e0a73a") + leaf(22, 68, 70, "#b5532c")
    : "";
  return `
  <svg viewBox="0 0 100 82" aria-hidden="true">
    <g filter="url(#doodle)" stroke="#6b6b6b" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">
      <g class="scribble" fill="none" stroke="#2d2a24" stroke-width="1.6">
        <path d="M2 50 h7 M0 56 h9 M3 62 h6"/>
      </g>
      ${leaves}
      <g class="bird-all">
        <g class="legs" fill="none" stroke="#2d2a24" stroke-width="2.4">
          <path class="leg l1" d="M42 66 L40 76 M40 76 l-5 2 M40 76 l1 4 M40 76 l5 1"/>
          <path class="leg l2" d="M56 66 L57 76 M57 76 l-4 3 M57 76 l2 4 M57 76 l5 0"/>
        </g>
        <g class="bird-body">
          <path d="M18 44 L3 37 L7 51 Z" fill="${c.body}"/>
          <path d="M14 46 C13 30 30 21 47 23 C51 13 61 10 70 12 C82 15 87 26 82 36
                   C88 51 77 67 55 68 C35 70 15 63 14 46 Z" fill="${c.body}"/>
          <path class="wing" d="M24 38 C34 30 50 32 56 42 C52 50 46 54 40 52
                   C37 56 31 55 30 51 C26 52 22 47 24 38 Z" fill="${c.wing}"/>
          <path d="M83 26 L95 30 L83 34 Z" fill="${c.beak}"/>
          <g class="eye-open">
            <circle cx="72" cy="25" r="6" fill="#fff" stroke="#2d2a24" stroke-width="1.6"/>
            <circle class="pupil" cx="73.5" cy="25" r="2.8" fill="#111" stroke="none"/>
          </g>
          <path class="eye-happy" d="M66.5 27 Q72 19 77.5 27" fill="none" stroke="#fff" stroke-width="2.6"/>
          <ellipse class="blush" cx="74" cy="34" rx="4" ry="2.2" fill="#e8908a" stroke="none"/>
        </g>
      </g>
    </g>
  </svg>`;
}

// ---------- 到處亂走的鳥 ----------
// 每隻鳥記住自己的位置 (x, y) 和目的地 (tx, ty)，
// 每一格動畫往目的地走一點；走到了就停一下（啄地），再挑下一個隨機地點。
// 走了幾個地點之後，就走出畫面消失。
const birds = [];
let rafId = null;

function randomSpot(size) {
  return {
    x: Math.random() * (window.innerWidth - size),
    y: Math.random() * (window.innerHeight - size),
  };
}

// 畫面外隨便一邊的位置（進場 / 離場用）
function offscreenSpot(size) {
  const w = window.innerWidth, h = window.innerHeight;
  switch (Math.floor(Math.random() * 4)) {
    case 0:  return { x: -size - 20, y: Math.random() * h };   // 左
    case 1:  return { x: w + 20,     y: Math.random() * h };   // 右
    case 2:  return { x: Math.random() * w, y: -size - 20 };   // 上
    default: return { x: Math.random() * w, y: h + 20 };       // 下
  }
}

function spawnWalker() {
  const color = BIRD_COLORS[Math.floor(Math.random() * BIRD_COLORS.length)];
  const size = 60 + Math.random() * 30;
  const el = document.createElement("div");
  el.className = "idle-bird";
  el.style.width = size + "px";
  el.title = color.name;
  el.innerHTML = birdSVG(color, false);
  idleLayer.appendChild(el);

  const start = offscreenSpot(size);
  const first = randomSpot(size);
  birds.push({
    el, size,
    x: start.x, y: start.y,
    tx: first.x, ty: first.y,
    speed: 55 + Math.random() * 45,          // 每秒走幾 px
    stops: 3 + Math.floor(Math.random() * 4), // 逛幾個地點才離開
    restUntil: 0,
    leaving: false,
  });
  if (!rafId) rafId = requestAnimationFrame(tick);
}

let lastTime = 0;
function tick(now) {
  const dt = Math.min((now - (lastTime || now)) / 1000, 0.05);
  lastTime = now;

  for (let i = birds.length - 1; i >= 0; i--) {
    const b = birds[i];
    if (b.el.classList.contains("fly")) { birds.splice(i, 1); continue; }

    // 正在停下來啄地
    if (now < b.restUntil) continue;
    b.el.classList.remove("rest");

    const dx = b.tx - b.x, dy = b.ty - b.y;
    const dist = Math.hypot(dx, dy);
    const step = b.speed * dt;

    if (dist <= step) {
      // 到達目的地
      b.x = b.tx; b.y = b.ty;
      if (b.leaving) { b.el.remove(); birds.splice(i, 1); continue; }
      b.stops--;
      if (b.stops <= 0) {
        const out = offscreenSpot(b.size);
        b.tx = out.x; b.ty = out.y; b.leaving = true;
      } else {
        const next = randomSpot(b.size);
        b.tx = next.x; b.ty = next.y;
        b.restUntil = now + 600 + Math.random() * 1400;  // 停 0.6~2 秒
        b.el.classList.add("rest");
      }
    } else {
      b.x += (dx / dist) * step;
      b.y += (dy / dist) * step;
      // 臉朝要去的方向（只看左右）
      if (Math.abs(dx) > 2) b.el.classList.toggle("go-left", dx < 0);
    }
    b.el.style.transform = `translate(${b.x}px, ${b.y}px)`;
  }

  rafId = birds.length ? requestAnimationFrame(tick) : null;
  if (!rafId) lastTime = 0;
}

function spawnBird() {
  if (!isIdle) return;
  spawnWalker();

  // 過幾秒再來一隻（最多同時 4 隻）
  spawnTimer = setTimeout(() => {
    if (birds.length < 4) spawnBird();
    else spawnTimer = setTimeout(spawnBird, 3000);
  }, 3000 + Math.random() * 5000);
}

// 一有動作：所有小鳥飛走，重新計時
function wakeUp() {
  if (isIdle) {
    isIdle = false;
    clearTimeout(spawnTimer);
    idleLayer.querySelectorAll(".idle-bird").forEach((bird) => {
      bird.classList.add("fly");
      setTimeout(() => bird.remove(), 900);
    });
  }
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    isIdle = true;
    spawnBird();
  }, IDLE_MS);
}

// 有設定「減少動態」的人就不放小鳥
if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "wheel"].forEach((type) =>
    window.addEventListener(type, wakeUp, { passive: true })
  );
  wakeUp();
}

// 標題旁邊的大隻烏鴉：點一下就瞇眼、冒愛心（DJ 頁那隻還會跟著節拍搖）
const HEART_SVG = `<svg viewBox="0 0 24 22"><path d="M12 20.5S2 14.4 2 7.6A5.1 5.1 0 0 1 12 5.3a5.1 5.1 0 0 1 10 2.3C22 14.4 12 20.5 12 20.5z"
  fill="#d9665a" stroke="#6b6b6b" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
// 主頁和 DJ 頁各有一隻（class="hero-bird"）
document.querySelectorAll(".hero-bird").forEach((heroBird) => {
  heroBird.innerHTML = birdSVG(BIRD_COLORS[0], true);
  let happyTimer = null;
  heroBird.addEventListener("click", () => {
    heroBird.classList.add("happy");
    clearTimeout(happyTimer);
    happyTimer = setTimeout(() => heroBird.classList.remove("happy"), 1800);

    // 從頭上冒出 3 顆愛心，往上飄、慢慢消失
    for (let i = 0; i < 3; i++) {
      const heart = document.createElement("span");
      heart.className = "heart";
      heart.innerHTML = HEART_SVG;
      heart.style.left = 10 + Math.random() * 30 + "%";   // 鳥臉朝左，愛心從左邊頭上冒
      heart.style.setProperty("--drift", (Math.random() * 40 - 20) + "px");
      heart.style.animationDelay = i * 0.18 + "s";
      heart.style.width = 18 + Math.random() * 12 + "px";
      heart.addEventListener("animationend", () => heart.remove());
      heroBird.appendChild(heart);
    }
  });
});
