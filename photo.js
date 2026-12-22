// =============================================
// photo.js —— 拍照問「這是什麼鳥？」
// 流程：選照片 → 縮小 → 傳給自己的後端 /api/identify（Gemini）
//      → 拿學名去 iNaturalist 查照片 → 對照附近的推薦清單
// （會用到 app.js 裡的 API、recommendations、currentLat、makeCard 等）
// =============================================

const photoInput     = document.getElementById("photoInput");
const btnIdentify    = document.getElementById("btnIdentify");
const photoPreview   = document.getElementById("photoPreview");
const identifyResult = document.getElementById("identifyResult");

let photoBase64 = null; // 縮小後的照片（base64，不含開頭的 data:...）

// 事件 5：選了照片 → 縮小並預覽
photoInput.addEventListener("change", async () => {
  const file = photoInput.files[0];
  if (!file) return;
  identifyResult.innerHTML = "";
  let dataUrl;
  try {
    dataUrl = await resizeImage(file, 1024); // 手機照片很大，先縮到最長邊 1024px
  } catch {
    identifyResult.innerHTML = icon("xcircle");
    identifyResult.append(" 這張照片打不開，換成 JPG 或 PNG 再試一次。");
    btnIdentify.disabled = true;
    return;
  }
  photoPreview.src = dataUrl;
  photoPreview.hidden = false;
  photoBase64 = dataUrl.split(",")[1];
  btnIdentify.disabled = false;
});

// 事件 6：按「幫我辨識」
btnIdentify.addEventListener("click", async () => {
  if (!photoBase64) return;
  btnIdentify.disabled = true;
  identifyResult.innerHTML = icon("loader", "spin") + " AI 正在看這隻鳥…";

  try {
    const res = await fetch("/api/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: photoBase64, mimeType: "image/jpeg" }),
    });
    // 本機 Live Server 沒有後端，會回一頁 HTML 而不是 JSON，要先擋下來
    const result = await res.json().catch(() => ({ error: "伺服器沒有回應辨識結果" }));
    if (!res.ok) throw new Error(result.error || "辨識失敗");
    await showIdentifyResult(result);
  } catch (err) {
    console.error(err);
    identifyResult.innerHTML = icon("xcircle");
    identifyResult.append(" " + err.message +
      "（如果你是直接在電腦上打開檔案，要上架到 Vercel 之後才能用這個功能）");
  } finally {
    btnIdentify.disabled = false;
  }
});

async function showIdentifyResult(result) {
  identifyResult.innerHTML = "";

  if (!result.isBird) {
    identifyResult.innerHTML = icon("info") + " 這張照片裡好像沒有鳥，換一張試試看？";
    return;
  }

  // 1. AI 的辨識結果
  const title = document.createElement("div");
  title.className = "big";
  title.textContent = `${result.nameZh}`;

  const detail = document.createElement("div");
  detail.className = "meta";
  detail.textContent = `${result.scientificName}｜可信度：${result.confidence}`;

  const why = document.createElement("p");
  why.innerHTML = icon("search");
  why.append(` 判斷依據：${result.features}`);

  identifyResult.append(title, detail, why);

  if (result.lookalikes && result.lookalikes.length) {
    const alike = document.createElement("p");
    alike.className = "meta";
    alike.innerHTML = icon("alert");
    alike.append(` 容易搞混：${result.lookalikes.join("、")}`);
    identifyResult.appendChild(alike);
  }

  // 2. 拿學名去 iNaturalist 查這種鳥的資料（照片、id）
  const taxon = await findTaxon(result.scientificName);

  // 3. 對照「附近推薦清單」
  const nearby = document.createElement("div");
  nearby.className = "nearby";
  if (currentLat === null) {
    nearby.innerHTML = icon("pin") + " 先在上面選位置，就能告訴你這種鳥在你附近常不常出現。";
  } else {
    const rec = taxon && recommendations.find((r) => r.taxon.id === taxon.id);
    if (rec) {
      nearby.innerHTML = icon("check") + " 這附近常見！推薦指數 " + starIcons(rec.stars);
      nearby.append(`，被記錄 ${rec.count} 次` +
        (rec.nearest ? `，最近一筆離你 ${formatDistance(rec.nearest.dist)}` : "") +
        (rec.bestSlot >= 0 ? `，熱門時段是${SLOTS[rec.bestSlot].name}` : "") + "。");
    } else {
      nearby.innerHTML = icon("info") + " 這種鳥最近在你附近的紀錄很少，可能是稀客，或 AI 認錯了，可以再對照看看容易搞混的鳥。";
    }
  }
  identifyResult.appendChild(nearby);

  // 4. 顯示一張可以「我看到了」的卡片
  if (taxon) {
    // 辨識成功就自動收進圖鑑
    if (addSeen(taxon)) {
      const got = document.createElement("p");
      got.innerHTML = icon("book") + " 已收進你的圖鑑！";
      identifyResult.appendChild(got);
    }
    identifyResult.appendChild(makeCard(taxon, [["camera", "由照片辨識"]], null));
  }
}

// 用學名查 iNaturalist 的物種資料
async function findTaxon(scientificName) {
  if (!scientificName) return null;
  try {
    const res = await fetch(`${API}/taxa?q=${encodeURIComponent(scientificName)}&locale=zh-TW&per_page=1`);
    const data = await res.json();
    return data.results[0] || null;
  } catch {
    return null;
  }
}

// 用 canvas 把照片縮小，回傳 JPEG 的 dataURL
function resizeImage(file, maxSize) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
