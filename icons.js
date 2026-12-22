// =============================================
// icons.js —— 簡單的線條小圖示（SVG），取代 emoji
// 用法：
//   JavaScript 裡：icon("pin") 會回傳一段 <svg> 字串
//   HTML 裡：<i data-icon="pin"></i>，網頁載入時會自動換成圖示
// =============================================

const ICON_PATHS = {
  pin:      '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  clock:    '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  eye:      '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  navigate: '<path d="M3 11l18-8-8 18-2-8-8-2z"/>',
  check:    '<path d="M5 12.5l4.5 4.5L19 7"/>',
  camera:   '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  search:   '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  star:     '<path d="M12 3l2.8 5.8 6.2.8-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.8z"/>',
  flame:    '<path d="M12 3c.8 3.2 5 5.4 5 10a5 5 0 0 1-10 0c0-2.4 1.3-3.6 2-5 .9 1.3 2 2 2 2-.2-2.6.1-4.8 1-7z"/>',
  alert:    '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18h.01"/>',
  xcircle:  '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
  loader:   '<path d="M12 3a9 9 0 1 0 9 9"/>',
  info:     '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  edit:     '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>',
  heart:    '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  menu:     '<path d="M4 7h16M4 12h16M4 17h16"/>',
  book:     '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
  map:      '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6z"/><path d="M9 3v15M15 6v15"/>',
  trophy:   '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 21h6M10 17h4"/>',
  music:    '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  play:     '<path d="M7 4.5v15l12-7.5z"/>',
  pause:    '<path d="M8 5v14M16 5v14"/>',
  gauge:    '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/>',
  feather:  '<path d="M20 4c-8 0-14 5-14 13v3h3c8 0 11-8 11-16z"/><path d="M4 20L14 10"/>',
};

function icon(name, extraClass = "") {
  return `<svg class="icon ${extraClass}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;
}

// 把 HTML 裡的 <i data-icon="..."> 換成圖示
document.querySelectorAll("[data-icon]").forEach((el) => {
  el.outerHTML = icon(el.dataset.icon);
});
