// =============================================
// Vercel 後端函式：/api/identify
// 收到前端傳來的照片 → 交給 Gemini 辨識 → 回傳鳥名
// 金鑰放在 Vercel 的環境變數 GEMINI_API_KEY，不會出現在網頁原始碼裡
// =============================================

const MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";

const PROMPT = `你是台灣的賞鳥專家。請辨識這張照片裡的鳥，只回傳 JSON，格式如下：
{
  "isBird": true 或 false（照片裡有沒有鳥）,
  "nameZh": "台灣常用的中文鳥名",
  "scientificName": "學名（拉丁文二名法）",
  "confidence": "高" 或 "中" 或 "低",
  "features": "你是根據哪些外觀特徵判斷的（一到兩句話）",
  "lookalikes": ["容易搞混的鳥（中文名）", "..."]
}
如果照片裡沒有鳥，isBird 填 false，其他欄位填空字串或空陣列。`;

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "只接受 POST" });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "伺服器還沒設定 GEMINI_API_KEY" });
  }

  const { image, mimeType } = req.body || {};
  if (!image) {
    return res.status(400).json({ error: "沒有收到照片" });
  }

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: PROMPT },
              { inline_data: { mime_type: mimeType || "image/jpeg", data: image } },
            ],
          }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );

    const data = await geminiRes.json();
    if (!geminiRes.ok) {
      console.error(data);
      return res.status(502).json({ error: "Gemini 回應錯誤：" + (data.error?.message || geminiRes.status) });
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    return res.status(200).json(JSON.parse(text));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "辨識失敗，請再試一次" });
  }
};
