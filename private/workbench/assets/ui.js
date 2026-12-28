/* 通用 UI 工具 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (n === null || n === undefined || n === "") ? "—" : Number(n).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money0 = (n) => (n === null || n === undefined || n === "") ? "—" : Number(n).toLocaleString("zh-CN", { maximumFractionDigits: 0 });

/* 线上版：API 前缀与口令 */
const WB_BASE = location.pathname.replace(/[^/]+$/, "") + "api";
const WB_KEY = () => localStorage.getItem("wb_key") || "";
function wbUrl(path) { return path.startsWith("/api/") ? WB_BASE + path.slice(4) : path; }

async function api(path, opts = {}) {
  const headers = Object.assign(
    { "X-WB-Key": WB_KEY() },
    opts.body instanceof FormData ? {} : { "Content-Type": "application/json" },
    opts.headers || {}
  );
  const res = await fetch(wbUrl(path), { ...opts, headers });
  if (res.status === 401) {
    if (WB_KEY()) { localStorage.removeItem("wb_key"); location.reload(); }
    throw new Error("需要访问口令");
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = j.detail || j.error || msg; } catch (e) {}
    throw new Error(msg);
  }
  const ct = res.headers.get("content-type") || "";
  return ct.includes("json") ? res.json() : res;
}

function toast(msg, type = "") {
  let wrap = $(".toast-wrap");
  if (!wrap) { wrap = document.createElement("div"); wrap.className = "toast-wrap"; document.body.appendChild(wrap); }
  const t = document.createElement("div");
  t.className = "toast " + type;
  t.textContent = msg;
  wrap.appendChild(t);
  setTimeout(() => { t.style.opacity = "0"; t.style.transition = ".3s"; setTimeout(() => t.remove(), 300); }, 2600);
}

const STATUS_CLASS = {
  "已通过": "b-green", "已提交": "b-blue", "填报中": "b-amber", "需补正": "b-red",
  "未开始": "b-gray", "不适用": "b-gray",
  "已归档": "b-purple", "已报送": "b-green", "待报送": "b-green", "结算中": "b-amber", "待结算": "b-gold",
  "办班中": "b-blue", "预算中": "b-blue", "待启动": "b-gray",
};
const badge = (s) => `<span class="badge ${STATUS_CLASS[s] || "b-gray"}">${esc(s)}</span>`;

function ring(pct, size = 72, label = "完成") {
  const r = (size - 12) / 2, c = 2 * Math.PI * r, off = c * (1 - pct / 100);
  const color = pct >= 100 ? "#1f9d74" : pct >= 60 ? "#2f6fed" : pct >= 30 ? "#c9821a" : "#b9c4d4";
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#eef1f7" stroke-width="7"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="7"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" style="transition:.5s"/>
    </svg>
    <div class="txt">${pct}%<small>${label}</small></div>
  </div>`;
}

function fileSize(n) {
  if (!n) return "0 B";
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
  return (n / 1048576).toFixed(1) + " MB";
}

function downloadUrl(url) {
  const a = document.createElement("a");
  a.href = wbUrl(url);
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 7h7M8 11h7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  money: '<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  down: '<path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  check: '<path d="m4 12 5 5L20 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  alert: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7v6M12 16.5v.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  up: '<path d="M12 21V9m0 0 4.5 4.5M12 9l-4.5 4.5M4 4h16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  upload: '<path d="M12 16V4m0 0 4.5 4.5M12 4 7.5 8.5M4 20h16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  clock: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7v5.5l3.5 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  edit: '<path d="M4 20h4.2L19 9.2 14.8 5 4 15.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="m13.5 6.3 4.2 4.2" stroke="currentColor" stroke-width="1.6"/><path d="M4 20h16" stroke="currentColor" stroke-width="1.4"/>',
  tax: '<rect x="4.5" y="2.8" width="15" height="18.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 6.6h8v3.2H8z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8.4 13.4h.01M12 13.4h.01M15.6 13.4h.01M8.4 17h.01M12 17h.01M15.6 17h.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  archive: '<path d="M4 8h16v11H4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M4 8l2-4h12l2 4M9 12h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/>',
  people: '<circle cx="9" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 19.5c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.8 15.4c.6.7 1 1.5 1.2 2.6" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  print: '<path d="M7 8h10V5.5A1.5 1.5 0 0 0 15.5 4h-7A1.5 1.5 0 0 0 7 5.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><rect x="4" y="8" width="16" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 13.5h8V19H8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M17.6 11.5h.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
};
const icon = (k, cls = "ico") => `<svg class="${cls}" viewBox="0 0 24 24" width="18" height="18">${ICON[k] || ""}</svg>`;
