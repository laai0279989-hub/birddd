// =============================================
// Vercel 後端函式：/api/sound?url=...
// 幫前端把 iNaturalist 的鳥叫錄音「轉手」拿過來。
// 原因：錄音網站沒有開放跨網域讀取（CORS），網頁可以播放、但讀不到聲音資料，
// 就沒辦法分析「哪一段才是鳥叫」。經過自己的網域轉一手就讀得到了。
// 只允許 iNaturalist 的錄音網址，避免被拿去當成任意網址的代理。
// =============================================

const ALLOWED = "https://static.inaturalist.org/sounds/";
const MAX_BYTES = 4 * 1024 * 1024; // Vercel 回應上限約 4.5MB，太大的錄音就不轉

module.exports = async (req, res) => {
  const url = String((req.query && req.query.url) || "");
  if (!url.startsWith(ALLOWED)) {
    return res.status(400).json({ error: "只接受 iNaturalist 的錄音網址" });
  }
  try {
    const upstream = await fetch(url);
    if (!upstream.ok) return res.status(502).json({ error: "抓不到錄音" });
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTES) return res.status(413).json({ error: "錄音檔太大" });
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800");
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(500).json({ error: "轉手錄音失敗" });
  }
};
