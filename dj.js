// =============================================
// dj.js —— 鳥鳥 DJ 台：用「自己收集過的鳥」的叫聲來打碟
// 叫聲來源：iNaturalist 觀察紀錄裡附的錄音（免金鑰）
// （會用到 app.js 的 API、loadMyBirds、getNickname，dex.js 的 showToast）
// =============================================

const djPads      = document.getElementById("djPads");
const djSeq       = document.getElementById("djSeq");
const djEmpty     = document.getElementById("djEmpty");
const djDeck      = document.getElementById("djDeck");
const djPlay      = document.getElementById("djPlay");
const djBpm       = document.getElementById("djBpm");
const djBpmLabel  = document.getElementById("djBpmLabel");
const djPitch     = document.getElementById("djPitch");
const djPitchLabel= document.getElementById("djPitchLabel");
const djCredits   = document.getElementById("djCredits");

const STEPS = 16;                // 16 格（兩小節，每格是八分音符）
const PAD_KEYS = "123456789";    // 鍵盤 1~9 對應打擊墊
const PAD_SECONDS = 4;           // 打擊墊：叫聲播 4 秒
const STEP_SECONDS = 2;          // 節奏格：每次播 2 秒
const CANDIDATES = 5;            // 每種鳥最多比較幾段錄音

let djBirds = [];                // [{ id, label, sub, photo, audio, buffer, offset, gain, credit }]
let pattern = {};                // { rowKey: [true,false,...] }
let currentStep = 0;
let stepTimer = null;
let audioCtx = null;

// ---------- 找叫聲 ----------
// 1. 先向 iNaturalist 要這種鳥的幾段錄音（候選名單，存起來下次不用再問）
// 2. 再從候選裡挑「鳥叫最清楚」的一段，並找出叫聲在錄音裡的哪個位置
function loadSoundCache() {
  return JSON.parse(localStorage.getItem("birdSounds3") || "{}");
}
async function findCandidates(taxonId) {
  const cache = loadSoundCache();
  if (cache[taxonId] !== undefined) return cache[taxonId];

  const list = [];
  try {
    const params = new URLSearchParams({
      taxon_id: taxonId,
      sounds: "true",
      quality_grade: "research",
      order_by: "votes",
      per_page: 20,
    });
    const res = await fetch(`${API}/observations?${params}`);
    if (!res.ok) throw new Error("iNaturalist 回應錯誤 " + res.status);
    const data = await res.json();
    for (const obs of data.results || []) {
      for (const s of obs.sounds || []) {
        // 只用有 CC 授權的錄音（沒有授權代表「保留所有權利」，不能拿來用）
        if (s.file_url && s.license_code) list.push({
          url: s.file_url,
          type: s.file_content_type || "",
          credit: (obs.user ? obs.user.login : "iNaturalist") + "，" + s.license_code.toUpperCase(),
        });
      }
    }
  } catch (err) {
    console.error(err);
    return [];                // 網路錯誤：這次先不存，下次再試
  }
  // wav 檔通常很大，排到後面
  list.sort((a, b) => (a.type.includes("wav") ? 1 : 0) - (b.type.includes("wav") ? 1 : 0));
  cache[taxonId] = list.slice(0, CANDIDATES);
  localStorage.setItem("birdSounds3", JSON.stringify(cache));
  return cache[taxonId];
}

// 分析一段錄音：切成 0.05 秒一格算音量，找出「最大聲的 STEP_SECONDS 秒」。
// 分數 = 那一段的平均音量 ÷ 整段錄音的中位數音量 → 越高代表鳥叫越突出、背景越安靜
function analyse(buffer) {
  const data = buffer.getChannelData(0);
  const hop = Math.floor(buffer.sampleRate * 0.05);
  const frames = [];
  let peak = 0;
  for (let i = 0; i + hop <= data.length; i += hop) {
    let sum = 0;
    for (let j = i; j < i + hop; j++) {
      sum += data[j] * data[j];
      if (Math.abs(data[j]) > peak) peak = Math.abs(data[j]);
    }
    frames.push(sum / hop);
  }
  if (!frames.length) return null;

  const win = Math.min(frames.length, Math.round(STEP_SECONDS / 0.05));
  let cur = 0;
  for (let i = 0; i < win; i++) cur += frames[i];
  let best = cur, bestAt = 0;
  for (let i = win; i < frames.length; i++) {
    cur += frames[i] - frames[i - win];
    if (cur > best) { best = cur; bestAt = i - win + 1; }
  }
  const sorted = [...frames].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] + 1e-9;
  return {
    offset: Math.max(0, bestAt * 0.05 - 0.1),   // 往前留 0.1 秒，叫聲才不會被切頭
    score: best / win / median,
    gain: Math.min(4, 0.9 / (peak || 1)),       // 把音量拉到差不多大
  };
}

let proxyWorks = true;   // 本機 Live Server 沒有 /api，失敗一次就不再試

// 方法 A（上架到 Vercel 後）：經過 /api/sound 拿到聲音資料，真的分析每段錄音
async function pickByAnalysis(cands) {
  let best = null;
  for (const c of cands.slice(0, 3)) {
    try {
      const res = await fetch(`/api/sound?url=${encodeURIComponent(c.url)}`);
      if (res.status === 404 || res.status === 405) { proxyWorks = false; return null; }
      if (!res.ok) continue;
      const buffer = await getCtx().decodeAudioData(await res.arrayBuffer());
      const a = analyse(buffer);
      if (a && (!best || a.score > best.score)) best = { ...c, ...a, buffer };
    } catch (err) {
      if (err instanceof TypeError) { proxyWorks = false; return null; }
    }
  }
  return best;
}

// 方法 B（本機測試時）：讀不到聲音資料，只能看長度 → 挑最短的錄音（通常就是剪好的鳥叫）
function durationOf(url) {
  return new Promise((ok) => {
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => ok(a.duration);
    a.onerror = () => ok(Infinity);
    setTimeout(() => ok(Infinity), 6000);
    a.src = url;
  });
}
async function pickByLength(cands) {
  const lens = await Promise.all(cands.map((c) => durationOf(c.url)));
  let bi = -1;
  lens.forEach((len, i) => { if (len >= 1 && len !== Infinity && (bi < 0 || len < lens[bi])) bi = i; });
  if (bi < 0) bi = 0;
  return cands[bi] ? { ...cands[bi], offset: 0, gain: 1 } : null;
}

// 挑好的叫聲記在記憶體裡，再回到 DJ 頁就不用重新下載、分析
const soundMemo = new Map();
async function findSound(taxonId) {
  if (soundMemo.has(taxonId)) return soundMemo.get(taxonId);
  const cands = await findCandidates(taxonId);
  const snd = cands.length
    ? (proxyWorks && (await pickByAnalysis(cands))) || (await pickByLength(cands))
    : null;
  soundMemo.set(taxonId, snd);
  return snd;
}

// 鳥名、暱稱放進 HTML 前先跳脫，避免暱稱裡有 < > 之類的符號把畫面弄壞
function esc(text) {
  return String(text).replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

// ---------- 畫出 DJ 台 ----------
let renderId = 0;                // 載入到一半又重新進來時，舊的那次就作廢
async function renderDJ() {
  stopLoop();
  const myId = ++renderId;
  const mine = loadMyBirds();
  djEmpty.hidden = mine.length > 0;
  djDeck.hidden = mine.length === 0;
  if (!mine.length) return;

  djPads.innerHTML = `<p class="dj-loading">${icon("loader", "spin")} 正在幫每隻鳥挑叫聲最清楚的錄音…</p>`;

  // 依序處理，避免同時下載太多錄音；湊滿 9 隻有叫聲的鳥就停
  const sounds = [];
  let found = 0;
  for (const b of mine) {
    if (found >= PAD_KEYS.length) { sounds.push(undefined); continue; }
    const snd = await findSound(b.id);
    if (myId !== renderId) return;   // 使用者已經離開又回來，這次的結果不用了
    sounds.push(snd);
    if (snd) found++;
  }
  djBirds = mine
    .map((b, i) => {
      if (!sounds[i]) return null;
      const name = b.preferred_common_name || b.name;
      const nick = getNickname(b);
      const snd = sounds[i];
      const audio = snd.buffer ? null : new Audio(snd.url);
      if (audio) audio.preload = "auto";
      return {
        id: b.id,
        label: nick || name,
        sub: nick ? name : "",
        photo: b.default_photo ? b.default_photo.square_url : "",
        audio,
        buffer: snd.buffer || null,
        offset: snd.offset || 0,
        gain: snd.gain || 1,
        credit: snd.credit,
      };
    })
    .filter(Boolean)
    .slice(0, PAD_KEYS.length);

  const noSound = mine.filter((b, i) => sounds[i] === null).map((b) => b.preferred_common_name || b.name);

  // 打擊墊
  djPads.innerHTML = djBirds.length
    ? djBirds.map((b, i) => `
        <button class="dj-pad" data-i="${i}">
          <span class="dj-key">${PAD_KEYS[i]}</span>
          ${b.photo ? `<img src="${esc(b.photo)}" alt="">` : ""}
          <strong>${esc(b.label)}</strong>
          ${b.sub ? `<small>${esc(b.sub)}</small>` : ""}
        </button>`).join("")
    : `<p class="dj-loading">你收集的鳥在 iNaturalist 上都還沒有錄音，再去收集幾隻吧！</p>`;

  djPads.querySelectorAll(".dj-pad").forEach((pad) =>
    pad.addEventListener("click", () => hitPad(Number(pad.dataset.i), PAD_SECONDS))
  );

  // 節奏格：每隻鳥一列，再加兩列鼓
  const rows = [
    ...djBirds.map((b, i) => ({ key: "b" + b.id, label: b.label, bird: i })),
    { key: "kick", label: "大鼓" },
    { key: "hat",  label: "鈸" },
  ];
  rows.forEach((r) => {
    if (!pattern[r.key]) pattern[r.key] = Array(STEPS).fill(false);
  });
  if (!pattern._init) {          // 第一次：先給一個基本節奏
    pattern.kick = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0].map(Boolean);
    pattern.hat  = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1].map(Boolean);
    pattern._init = true;
  }

  djSeq.innerHTML = rows.map((r) => `
    <div class="seq-row" data-key="${r.key}" ${r.bird !== undefined ? `data-bird="${r.bird}"` : ""}>
      <span class="seq-label">${esc(r.label)}</span>
      ${pattern[r.key].map((on, s) =>
        `<button class="seq-cell${on ? " on" : ""}${s % 4 === 0 ? " beat" : ""}" data-step="${s}" aria-label="${esc(r.label)} 第 ${s + 1} 格"></button>`
      ).join("")}
    </div>`).join("");

  djSeq.querySelectorAll(".seq-cell").forEach((cell) =>
    cell.addEventListener("click", () => {
      const key = cell.closest(".seq-row").dataset.key;
      const s = Number(cell.dataset.step);
      pattern[key][s] = !pattern[key][s];
      cell.classList.toggle("on", pattern[key][s]);
    })
  );

  djCredits.textContent =
    "叫聲錄音來自 iNaturalist：" + djBirds.map((b) => `${b.label}（@${b.credit}）`).join("、") +
    (noSound.length ? `。沒有找到錄音的鳥：${noSound.join("、")}` : "");
}

// ---------- 發出聲音 ----------
// 播一次某隻鳥的叫聲：從「鳥叫最大聲的地方」開始播，結尾淡出
function playBird(i, seconds) {
  const b = djBirds[i];
  if (!b) return;
  const rate = Number(djPitch.value);

  if (b.buffer) {
    // 有聲音資料：用 Web Audio 播，可以精準從叫聲開始、同時疊很多聲
    const ctx = getCtx(), t = ctx.currentTime;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = b.buffer;
    src.playbackRate.value = rate;                 // 速度變快聲音也變高（花栗鼠效果）
    gain.gain.setValueAtTime(b.gain, t);
    gain.gain.setValueAtTime(b.gain, t + seconds - 0.3);
    gain.gain.linearRampToValueAtTime(0, t + seconds);
    src.connect(gain).connect(ctx.destination);
    src.start(t, b.offset, seconds * rate);
    return;
  }
  // 沒有聲音資料（本機測試）：用一般的 audio 播
  const a = b.audio.cloneNode();
  a.preservesPitch = false;
  a.playbackRate = rate;
  a.currentTime = b.offset;
  a.play().catch(() => {});
  setTimeout(() => { a.pause(); a.src = ""; }, seconds * 1000);
}

function hitPad(i, seconds) {
  playBird(i, seconds);
  const pad = djPads.querySelector(`.dj-pad[data-i="${i}"]`);
  if (pad) {
    pad.classList.remove("hit");
    void pad.offsetWidth;        // 重新觸發動畫
    pad.classList.add("hit");
  }
}

// 鼓聲用 Web Audio 現場合成，不用音檔
function getCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  // 瀏覽器規定要使用者點過才能出聲：還沒啟動的話，在點擊時順便啟動
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}
function playKick() {
  const ctx = getCtx(), t = ctx.currentTime;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.frequency.setValueAtTime(150, t);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.25);
  gain.gain.setValueAtTime(0.9, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t); osc.stop(t + 0.3);
}
function playHat() {
  const ctx = getCtx(), t = ctx.currentTime;
  const buf = ctx.createBuffer(1, ctx.sampleRate * 0.08, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = buf;
  filter.type = "highpass"; filter.frequency.value = 7000;
  gain.gain.setValueAtTime(0.35, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t);
}

// ---------- 大烏鴉跟著節拍搖 ----------
const djHero = document.getElementById("djHero");
function bop() {
  djHero.classList.remove("bop");
  void djHero.offsetWidth;          // 重新觸發動畫
  djHero.classList.add("bop");
}

// ---------- 循環播放 ----------
function tickStep() {
  djSeq.querySelectorAll(".seq-cell.now").forEach((c) => c.classList.remove("now"));
  djSeq.querySelectorAll(`.seq-cell[data-step="${currentStep}"]`).forEach((c) => c.classList.add("now"));

  // 每一拍（兩格）讓 DJ 頁的大烏鴉點一下頭
  if (currentStep % 2 === 0) bop();

  if (pattern.kick && pattern.kick[currentStep]) playKick();
  if (pattern.hat && pattern.hat[currentStep]) playHat();
  djBirds.forEach((b, i) => {
    if (pattern["b" + b.id] && pattern["b" + b.id][currentStep]) hitPad(i, STEP_SECONDS);
  });

  currentStep = (currentStep + 1) % STEPS;
  const stepMs = (60 / Number(djBpm.value) / 2) * 1000;   // 每格是八分音符
  stepTimer = setTimeout(tickStep, stepMs);
}
function startLoop() {
  getCtx().resume();
  currentStep = 0;
  djPlay.classList.add("playing");
  djHero.classList.add("partying");
  djPlay.innerHTML = `${icon("pause")} 停止`;
  tickStep();
}
function stopLoop() {
  clearTimeout(stepTimer);
  stepTimer = null;
  djPlay.classList.remove("playing");
  djHero.classList.remove("bop", "partying");
  djPlay.innerHTML = `${icon("play")} 播放節奏`;
  djSeq.querySelectorAll(".seq-cell.now").forEach((c) => c.classList.remove("now"));
}

// 事件：播放 / 停止
djPlay.addEventListener("click", () => (stepTimer ? stopLoop() : startLoop()));

// 事件：拉 BPM、拉音高 → 更新旁邊的數字
djBpm.addEventListener("input", () => (djBpmLabel.textContent = djBpm.value));
djPitch.addEventListener("input", () => (djPitchLabel.textContent = Number(djPitch.value).toFixed(2) + "x"));

// 事件：在 DJ 頁按鍵盤 1~9 → 打對應的墊子
window.addEventListener("keydown", (e) => {
  if (!document.getElementById("page-dj").classList.contains("active")) return;
  if (e.target.matches("input:not([type=range]), textarea, select")) return;
  if (e.repeat) return;            // 按住不放不要一直重複
  const i = PAD_KEYS.indexOf(e.key);
  if (i >= 0) hitPad(i, PAD_SECONDS);
  // 空白鍵：播放 / 停止（游標停在按鈕上時，交給按鈕自己處理，避免按一次觸發兩次）
  if (e.key === " " && !e.target.closest("button")) { e.preventDefault(); djPlay.click(); }
});

djPlay.innerHTML = `${icon("play")} 播放節奏`;
