/* 援外工作台：招生 / 带班 / 财务 三角色 */
let META = null;
let POLICY = null;
const state = { projects: [], current: null, tab: "overview", filter: { q: "", status: "" }, revealPassport: false };

const ROLE_META = {
  "招生": { label: "招生老师", cls: "role-badge role-recruit", desc: "名单 / 护照 / 行程单" },
  "带班": { label: "带班老师", cls: "role-badge role-lead", desc: "日程 / 翻译 / 影像票据" },
  "财务": { label: "财务老师", cls: "role-badge role-fin", desc: "预算 / 费用 / 结算归档" },
};
const ROLE_ORDER = ["招生", "带班", "财务"];
const roleBadge = (r) => { const m = ROLE_META[r] || ROLE_META["财务"]; return `<span class="${m.cls}">${m.label}</span>`; };
const rolePass = (p) => ROLE_ORDER.map((role) => {
  const nodes = p.materials.filter((m) => (m.role || "财务") === role && m.required);
  const done = nodes.filter((m) => m.status === "已通过").length;
  const busy = nodes.filter((m) => ["已提交", "填报中", "需补正"].includes(m.status)).length;
  const pct = nodes.length ? Math.round((done / nodes.length) * 100) : 100;
  return { role, total: nodes.length, done, busy, pct, meta: ROLE_META[role] || ROLE_META["财务"] };
});
const stageKeyByRole = (p, role) => {
  const node = p.materials.find((m) => (m.role || "财务") === role);
  return node ? node.stage : "budget";
};

const FIN_GROUPS = [
  {
    title: "一、培训费", keys: [
      { k: "training_fee", label: "培训费", hint: "450 元/人/天 × 人数 × 天数（可扣证书费 20 元/人）" },
    ],
  },
  {
    title: "二、接待费", keys: [
      { k: "meal", label: "1. 伙食费", hint: "190 元/人/天 × 人天" },
      { k: "lodging", label: "2. 住宿费", hint: "北京 500 元/人/天，京外 350 元/人/天" },
      { k: "intercity_student", label: "3. 城市间交通费（学员）", hint: "机票/车票票面 + 服务费，须与票据一致" },
      { k: "banquet", label: "4. 宴请费", hint: "200 元/人次，京内京外各 1 次" },
      { k: "pocket", label: "5. 零用费", hint: "150 元/人/天（副部级及以上 200）" },
      { k: "gift", label: "6. 小礼品费", hint: "200 元/人" },
      { k: "insurance", label: "7. 保险费", hint: "学员 150 元/人；中方人员 0 元（不再单列）" },
      { k: "medical", label: "8. 医疗费", hint: "据实" },
      { k: "vip", label: "9. 贵宾室费", hint: "非部级为 0" },
    ],
  },
  {
    title: "三、国际旅费", keys: [
      { k: "intl_travel", label: "1. 国际旅费（交通费）", hint: "" },
      { k: "transit_overseas", label: "2. 境外中转费", hint: "1400 元/人（副部级及以上 2100 元/人）" },
      { k: "transit_domestic", label: "3. 境内中转费", hint: "" },
      { k: "baggage", label: "4. 行李托运接续费", hint: "" },
    ],
  },
  {
    title: "四、管理费和税费", keys: [
      { k: "staff_lodging", label: "2. 管理人员食宿费", hint: "中方人员伙食 + 住宿" },
      { k: "staff_intercity", label: "3. 管理人员城市间交通费", hint: "" },
    ],
    derived: ["承办管理费（培训费＋接待费）×6%", "税费（培训费＋接待费＋国际旅费＋管理费＋管理人员费）×3%"],
  },
  { title: "五、其它", keys: [{ k: "other", label: "其它", hint: "须有批准依据" }] },
];

/* ---------------- 工具 ---------------- */
function rmbUpper(amount) {
  amount = Math.round((Number(amount) || 0) * 100) / 100;
  if (!amount) return "零元整";
  const neg = amount < 0; amount = Math.abs(amount);
  let integer = Math.floor(amount + 1e-9);
  let dec = Math.round((amount - integer) * 100);
  if (dec === 100) { integer += 1; dec = 0; }
  const jiao = Math.floor(dec / 10), fen = dec % 10;
  const NUM = "零壹贰叁肆伍陆柒捌玖", UNIT = ["", "拾", "佰", "仟"], BIG = ["", "万", "亿", "万亿"];
  const gs = (g) => {
    let s = "";
    for (let i = 3; i >= 0; i--) {
      const d = Math.floor(g / Math.pow(10, i)) % 10;
      if (d) s += NUM[d] + UNIT[i];
      else if (s && !s.endsWith("零")) s += "零";
    }
    return s.replace(/零+$/, "");
  };
  let groups = [], n = integer;
  while (n > 0) { groups.push(n % 10000); n = Math.floor(n / 10000); }
  let ip = "";
  for (let idx = groups.length - 1; idx >= 0; idx--) {
    const g = groups[idx], s = gs(g);
    if (s) {
      if (ip && String(g).length < 4 && !ip.endsWith("零")) ip += "零";
      ip += s + (BIG[idx] || "");
    } else if (ip && !ip.endsWith("零")) ip += "零";
  }
  ip = ip.replace(/零+$/, "") || "零";
  let res = ip + "元";
  if (!jiao && !fen) res += "整";
  else {
    if (jiao) res += NUM[jiao] + "角";
    else if (integer) res += "零";
    if (fen) res += NUM[fen] + "分";
  }
  return (neg ? "负" : "") + res;
}

function round2(v, halfDown = false) {
  const fixed = Number(v).toFixed(6);
  const neg = fixed.startsWith("-");
  const [i, d = "000"] = (neg ? fixed.slice(1) : fixed).split(".");
  let cents = Number(i) * 100 + Number(d.slice(0, 2));
  const third = Number(d[2]);
  if (third > 5 || (third === 5 && !halfDown)) cents += 1;
  return (neg ? -1 : 1) * (cents / 100);
}

function calcLines(f) {
  const g = (k) => Number(f[k] || 0);
  const training = g("training_fee");
  const reception = g("meal") + g("lodging") + g("intercity_student") + g("banquet") + g("pocket") +
    g("gift") + g("insurance") + g("medical") + g("vip");
  const intl = g("intl_travel") + g("transit_overseas") + g("transit_domestic") + g("baggage");
  const mrate = g("management_rate") || policyRate("承办管理费", 0.06), trate = g("tax_rate") || policyRate("税费", 0.03);
  const mgmt = round2((training + reception) * mrate);
  const base = training + reception + intl + mgmt + g("staff_lodging") + g("staff_intercity") + g("other");
  const tax = round2(base * trate, true);
  const total = round2(training + reception + intl + mgmt + g("staff_lodging") + g("staff_intercity") + tax + g("other"));
  return { training, reception, intl, mgmt, tax, total };
}

/* ---------------- 启动 ---------------- */
/* ---------------- 全局检索（命令面板）----------------
   数据源：班级（stats）+ 材料定义（META.defs）+ 资料库清单（manifest）。
   Ctrl/⌘+K 聚焦，↑↓ 选择，Enter 打开，Esc 收起。 */
let SEARCH_IDX = null;
const PAL_PAGES = [
  { kind: "页面", title: "工作台总览", href: "#/home" },
  { kind: "页面", title: "全流程（五阶段材料）", href: "#/flow" },
  { kind: "页面", title: "全部班级", href: "#/projects" },
  { kind: "页面", title: "报销台账", href: "#/ledger" },
  { kind: "页面", title: "预算测算", href: "#/budget" },
  { kind: "页面", title: "劳务费税费测算（个税预扣）", href: "#/tax" },
  { kind: "页面", title: "费用标准 · 住宿查询 · 测算器", href: "#/standards" },
  { kind: "页面", title: "模板与合同", href: "#/library" },
  { kind: "页面", title: "指南库（FAQ / 话术 / 师资 / 年度合同）", href: "#/guidebook" },
  { kind: "页面", title: "年度基础信息", href: "#/base" },
];

async function buildSearchIndex() {
  if (SEARCH_IDX) return SEARCH_IDX;
  const [stats, man] = await Promise.all([
    api("/api/stats").catch(() => null),
    api("/api/lib/manifest.json").catch(() => null),
  ]);
  const projs = ((stats && stats.projects) || []).map((p) => ({
    kind: "班级", title: `${String(p.code).replace("YY26-", "")} 期 · ${p.name}`,
    meta: p.status, href: `#/class/${p.code}/overview`,
  }));
  const mats = ((META && META.defs) || []).map((d) => ({
    kind: "材料", title: d.name, meta: d.code, href: `#/guide/${d.stage}`,
  }));
  const libs = ((man && man.items) || []).filter((i) => i.group === "form" || i.group === "tpl" || i.group === "std")
    .map((i) => ({
      kind: "模板", title: i.name, meta: i.group === "form" ? "空白表" : i.group === "std" ? "标准" : "合同/模板",
      href: libHref(i.file.replace("assets/library/", "")), dl: true,
    }));
  SEARCH_IDX = [...PAL_PAGES, ...projs, ...mats, ...libs];
  return SEARCH_IDX;
}

function palRender(list, active) {
  const box = document.getElementById("pal");
  if (!box) return;
  if (!list.length) { box.innerHTML = `<div class="pal-empty">没有匹配项 · 试试班级期号、材料名或“附件18”</div>`; box.hidden = false; return; }
  box.innerHTML = list.map((r, i) => `
    <a class="pal-row${i === active ? " on" : ""}" data-i="${i}" href="${r.href}" ${r.dl ? "download" : ""}>
      <span class="pal-kind k-${r.kind}">${r.kind}</span>
      <span class="pal-title">${esc(r.title)}</span>
      <span class="pal-meta">${esc(r.meta || "")}</span>
    </a>`).join("") + `<div class="pal-foot"><b>↑↓</b> 选择 <b>Enter</b> 打开 <b>Esc</b> 收起</div>`;
  box.hidden = false;
}

function initSearch() {
  const input = document.getElementById("globalSearch");
  const wrap = input && input.closest(".search");
  if (!input || !wrap) return;
  wrap.style.position = "relative";
  let list = [], active = 0, box = document.getElementById("pal");
  if (!box) { box = document.createElement("div"); box.id = "pal"; box.className = "pal"; box.hidden = true; wrap.appendChild(box); }

  const run = async () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { box.hidden = true; return; }
    const idx = await buildSearchIndex();
    list = idx.filter((r) => (r.title + " " + (r.meta || "") + " " + r.kind).toLowerCase().includes(q)).slice(0, 12);
    active = 0;
    palRender(list, active);
  };
  input.addEventListener("input", run);
  input.addEventListener("focus", () => { if (input.value.trim()) run(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { box.hidden = true; input.blur(); return; }
    if (box.hidden || !list.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % list.length; palRender(list, active); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + list.length) % list.length; palRender(list, active); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const r = list[active];
      if (!r) return;
      box.hidden = true;
      if (r.dl) window.open(r.href, "_blank");
      else location.hash = r.href;
      input.value = "";
    }
  });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) box.hidden = true; });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); input.focus(); input.select(); }
  });
}

async function boot() {
  initDensity();
  initFont();
  initSearch();
  setTopDate();
  try {
    [META, POLICY] = await Promise.all([api("/api/meta"), api("/api/policy")]);
    renderSidebar();
    window.addEventListener("hashchange", route);
    watchTables();
    route();
  } catch (e) {
    $("#view").innerHTML = `<div class="empty">服务未启动或接口异常：${esc(e.message)}</div>`;
  }
}

/* 表格密度：紧凑/舒适，记住选择（财务表格常年一屏要放下十几行） */
function initDensity() {
  const btn = document.getElementById("densBtn");
  const set = (dense) => {
    document.body.dataset.density = dense ? "compact" : "comfortable";
    if (btn) { btn.setAttribute("aria-pressed", dense ? "true" : "false"); btn.textContent = dense ? "舒适" : "紧凑"; }
  };
  let saved = "0";
  try { saved = localStorage.getItem("wb_density") || "0"; } catch (e) {}
  set(saved === "1");
  if (btn) btn.addEventListener("click", () => {
    const next = document.body.dataset.density !== "compact";
    set(next);
    try { localStorage.setItem("wb_density", next ? "1" : "0"); } catch (e) {}
  });
}

/* 字体切换：宋体（衬线）/ 黑体（非衬线），记住选择 */
function initFont() {
  const btn = document.getElementById("fontBtn");
  const set = (serif) => {
    document.body.dataset.font = serif ? "serif" : "sans";
    if (btn) { btn.setAttribute("aria-pressed", serif ? "true" : "false"); btn.textContent = serif ? "宋体" : "黑体"; }
  };
  let saved = "sans";
  try { saved = localStorage.getItem("wb_font") || "sans"; } catch (e) {}
  set(saved === "serif");
  if (btn) btn.addEventListener("click", () => {
    const next = document.body.dataset.font !== "serif";
    set(next);
    try { localStorage.setItem("wb_font", next ? "serif" : "sans"); } catch (e) {}
  });
}

/* 数字纪律：表里凡「纯数字/金额/百分比」的单元格，自动右对齐 + 等宽数字；
   空表给一句下一步，而不是留一片白。 */
const NUM_RE = /^[¥￥]?\s*-?[\d,]+(\.\d+)?\s*(元|%|‰)?$/;
function decorateTables(root = document) {
  root.querySelectorAll("table.tbl").forEach((tb) => {
    const tbody = tb.tBodies[0];
    if (tbody && tbody.rows.length === 0) {
      const cols = tb.tHead?.rows[0]?.cells.length || 4;
      const tr = tbody.insertRow();
      const td = tr.insertCell();
      td.className = "empty-cell";
      td.colSpan = cols;
      td.textContent = "暂无记录 · 数据产生后自动出现在这里";
    }
    tb.querySelectorAll("tbody td").forEach((td) => {
      const txt = (td.textContent || "").trim();
      if (!txt || td.colSpan > 1) return;
      if (NUM_RE.test(txt)) td.classList.add("num");
      else td.classList.remove("num");
    });
  });
}
function watchTables() {
  const view = document.getElementById("view");
  if (!view) return;
  let t = null;
  new MutationObserver(() => {
    clearTimeout(t);
    t = setTimeout(() => decorateTables(view), 60);
  }).observe(view, { childList: true, subtree: true });
}

function renderSidebar(active = "") {
  const groups = [
    { label: "总览", items: [
      { href: "#/home", icon: "home", text: "工作台" },
      { href: "#/flow", icon: "clock", text: "全流程" },
    ] },
    { label: "业务", items: [
      { href: "#/projects", icon: "list", text: "全部班级" },
      { href: "#/ledger", icon: "money", text: "报销台账" },
      { href: "#/budget", icon: "chart", text: "预算测算" },
      { href: "#/tax", icon: "tax", text: "劳务税费" },
      { href: "#/teachers", icon: "people", text: "师资库" },
    ] },
    { label: "标准与资料", items: [
      { href: "#/standards", icon: "check", text: "费用标准" },
      { href: "#/library", icon: "book", text: "模板与合同" },
      { href: "#/guidebook", icon: "book", text: "指南库" },
      { href: "#/base", icon: "grid", text: "年度基础信息" },
    ] },
    { label: "年终汇总", items: [
      { href: "#/archive", icon: "archive", text: "档案签收归档" },
    ] },
  ];
  const on = (h) => (h === "#/flow" ? (active.startsWith("#/flow") || active.startsWith("#/guide") || active.startsWith("#/manual")) : active === h);
  $("#nav").innerHTML = groups.map((g) => `<div class="nav-label">${g.label}</div>` + g.items.map((n) =>
    `<a href="${n.href}" class="${on(n.href) ? "active" : ""}">${icon(n.icon)}<span>${n.text}</span></a>`).join("")).join("");
}

function setCrumb(html) { $("#crumb").innerHTML = html; }

/* 顶栏日期：常驻今日，省得每次点开日历确认“今天几号” */
function setTopDate() {
  const bar = document.querySelector(".top-actions");
  if (!bar || document.getElementById("topDate")) return;
  const d = new Date();
  const wd = "日一二三四五六"[d.getDay()];
  const el = document.createElement("span");
  el.id = "topDate";
  el.className = "topdate";
  el.textContent = `${d.getMonth() + 1} 月 ${d.getDate()} 日 · 周${wd}`;
  bar.parentElement.insertBefore(el, bar);
}

async function route() {
  const h = location.hash.slice(1) || "/home";
  const parts = h.split("/").filter(Boolean);
  if (parts[0] === "class" && parts[1]) return openClass(parts[1], parts[2] || "overview");
  if (parts[0] === "projects") { renderSidebar("#/projects"); return viewProjects(); }
  if (parts[0] === "archive") { renderSidebar("#/archive"); return parts[1] ? viewArchiveClass(parts[1]) : viewArchive(); }
  if (parts[0] === "flow") { renderSidebar("#/flow"); return viewFlow(parts[1]); }
  if (parts[0] === "ledger") { renderSidebar("#/ledger"); return viewLedger(parts[1] ? decodeURIComponent(parts[1]) : ""); }
  if (parts[0] === "library") { renderSidebar("#/library"); return viewLibrary(); }
  if (parts[0] === "guidebook") { renderSidebar("#/guidebook"); return viewGuidebook(); }
  if (parts[0] === "teachers") { renderSidebar("#/teachers"); return viewTeachers(); }
  if (parts[0] === "base") { renderSidebar("#/base"); return viewBase(); }
  if (parts[0] === "manual") { renderSidebar("#/flow"); return viewFlow(MANUAL_STAGE_MAP[parts[1]] || parts[1]); }
  if (parts[0] === "budget") { renderSidebar("#/budget"); return viewBudget(); }
  if (parts[0] === "tax") { renderSidebar("#/tax"); return viewTax(); }
  if (parts[0] === "guide") { renderSidebar("#/flow"); return viewFlow(parts[1]); }
  if (parts[0] === "standards") { renderSidebar("#/standards"); return viewStandards(); }
  if (parts[0] === "policy") { POLICY_DRAFT = []; renderSidebar("#/standards"); return viewPolicy(); }
  renderSidebar("#/home");
  return viewHome();
}

/* ---------------- 年终汇总（档案签收 · 仅 4 个班级） ---------------- */
const ARCHIVE_CODES = ["YY26-06", "YY26-16", "YY26-32", "YY26-39"];
const ARCHIVE_PREFIX = "【年终汇总】";
const ARCHIVE_COLS = [
  { label: "结算材料", desc: "收支情况表、拨款申请、食宿明细、结算明细等决算套表" },
  { label: "事务所核定表", desc: "费用核定表（报送前核定环节填写）" },
  { label: "课酬发放表", desc: "课时费发放信息与签收" },
  { label: "翻译发放表", desc: "翻译费发放信息与签收" },
  { label: "景点门票", desc: "文化体验、参观门票发票" },
  { label: "交通住宿材料", desc: "住宿、用车、租车、城际交通、中转行程等票据与合同" },
  { label: "小礼品品样", desc: "小礼品采购合同、发票与分摊说明" },
  { label: "桌签", desc: "接送机、入住、落地表与桌签名单" },
  { label: "电子档案", desc: "财务卷归档清单与电子归档材料" },
];
const ARCHIVE_ALIAS = { "交通、住宿材料": "交通住宿材料" };
function archiveLabel(note) {
  const s = String(note || "");
  const raw = s.startsWith(ARCHIVE_PREFIX) ? s.slice(ARCHIVE_PREFIX.length).trim() : "";
  return ARCHIVE_ALIAS[raw] || raw;
}
async function archiveFiles(code) {
  const files = await api(`/api/projects/${code}/files/all`);
  return (files || []).filter((f) => String(f.note || "").startsWith(ARCHIVE_PREFIX));
}
function groupArchive(files) {
  const by = {};
  for (const f of files) {
    const k = archiveLabel(f.note) || "其他归档材料";
    (by[k] ||= []).push(f);
  }
  return by;
}

async function viewArchive() {
  setCrumb("援外工作台 / <b>年终汇总</b>");
  $("#view").innerHTML = `<div class="skeleton" style="height:160px"></div>`;
  const projects = await api("/api/projects");
  const list = projects.filter((p) => ARCHIVE_CODES.includes(p.code));
  const cards = await Promise.all(list.map(async (p) => {
    const files = await archiveFiles(p.code);
    const by = groupArchive(files);
    const submitted = ARCHIVE_COLS.filter((c) => (by[c.label] || []).length > 0).length;
    const pct = ARCHIVE_COLS.length ? Math.round(submitted / ARCHIVE_COLS.length * 100) : 0;
    return { p, files, by, submitted, pct };
  }));
  $("#view").innerHTML = `
    <div class="page-head">
      <div><h2>年终汇总材料 · 档案签收</h2>
        <p>仅含 YY26-06 / YY26-16 / YY26-32 / YY26-39 四个班级，按《年短期援外项目档案签收表》栏目顺序归档</p></div>
    </div>
    <div class="grid archive-grid">${cards.map(({ p, files, by, submitted, pct }) => `
      <div class="acard">
        <div class="acard-head">
          <div class="acard-id">
            <span class="acard-code">${p.code.replace("YY26-", "")}</span>
            <div class="acard-title">
              <h3>${esc(p.name)}</h3>
              <p class="acard-meta">${p.start_date || "—"} ~ ${p.end_date || "—"}　·　归档 <b>${files.length}</b> 个</p>
            </div>
          </div>
          <div class="acard-stat">
            <div class="acard-pct">${pct}<i>%</i></div>
            <div class="acard-stat-meta">栏目归集 ${submitted}/${ARCHIVE_COLS.length}</div>
            <div class="acard-bar"><i class="${pct >= 100 ? "full" : pct >= 60 ? "mid" : "low"}" style="width:${pct}%"></i></div>
          </div>
        </div>
        <div class="acard-cols">${ARCHIVE_COLS.map((c) => {
          const n = (by[c.label] || []).length;
          return `<span class="acol ${n ? "on" : "off"}"><span class="acol-name">${esc(c.label)}</span><span class="acol-n">${n}</span></span>`;
        }).join("")}
        </div>
        <a class="acard-cta" href="#/archive/${p.code}">查看归档 <span>→</span></a>
      </div>`).join("")}</div>`;
}

async function viewArchiveClass(code) {
  setCrumb(`年终汇总 / <b>${esc(code)}</b>`);
  $("#view").innerHTML = `<div class="skeleton" style="height:200px"></div>`;
  const p = (await api("/api/projects")).find((x) => x.code === code) || { code, name: code, start_date: "", end_date: "" };
  const files = await archiveFiles(code);
  const by = groupArchive(files);
  const order = ARCHIVE_COLS.map((c) => c.label).concat(["其他归档材料"]);
  const cols = order.filter((k) => (by[k] || []).length).map((label) => ({ label, files: by[label] }));
  const submitted = ARCHIVE_COLS.filter((c) => (by[c.label] || []).length > 0).length;
  $("#view").innerHTML = `
    <div class="page-head">
      <div><h2>${esc(p.name)}</h2>
        <p>${p.code} ｜ 办班日期 ${p.start_date || "—"} ~ ${p.end_date || "—"} ｜ 已归集栏目 ${submitted}/${ARCHIVE_COLS.length} ｜ 归档文件 ${files.length} 个</p></div>
      <div class="right"><a class="btn btn-sm" href="#/archive">← 返回年终汇总</a></div>
    </div>
    <div class="card arch-sign-card">
      <div class="arch-sign">
        <span class="arch-sign-item">移交人签字：<u>　　　　　　　　</u></span>
        <span class="arch-sign-item">接收人签字：<u>　　　　　　　　</u></span>
        <span class="arch-sign-item">移交日期：<u>　　　　　　　　</u></span>
      </div>
    </div>
    <div class="grid archive-cols">${cols.map((c, i) => {
      const def = ARCHIVE_COLS.find((x) => x.label === c.label);
      return `
      <div class="card arch-cat">
        <div class="card-head">
          <div class="arch-cat-no">${i + 1}</div>
          <div class="arch-cat-title">
            <h3>${esc(c.label)}</h3>
            ${def ? `<span class="sub">${esc(def.desc)}</span>` : ""}
          </div>
          <div class="right"><span class="arch-cat-n">${c.files.length} 个</span></div>
        </div>
        <div class="card-body">
          ${c.files.map((f) => `
            <div class="file-item">
              <span class="file-ext">${esc(fileExt(f.filename))}</span>
              <div class="file-name"><b>${esc(f.filename)}</b>
                <span>${fileSize(f.size)} · ${(f.created_at || "").slice(0, 16).replace("T", " ")}</span></div>
              <div class="file-actions">
                <button class="btn btn-xs btn-soft file-print" data-print="${f.id}" data-name="${esc(f.filename)}" data-mime="${esc(f.mime)}" title="直接打印，无需下载">${icon("print")}打印</button>
                <button class="btn btn-xs file-view" data-open="${f.id}" data-name="${esc(f.filename)}" data-mime="${esc(f.mime)}">查看</button>
              </div>
            </div>`).join("")}
        </div>
      </div>`;
    }).join("")}</div>`;
  $$("[data-open]", $("#view")).forEach((x) => x.addEventListener("click", () => previewAttachment(x.dataset.open, x.dataset.name, x.dataset.mime)));
  $$("[data-print]", $("#view")).forEach((x) => x.addEventListener("click", () => printAttachment(x.dataset.print, x.dataset.name, x.dataset.mime)));
}

/* ---------------- 首页 ---------------- */
const PROC = () => (META?.manual?.process || []);
const PROC_STAGE = { plan: "budget", approve: "budget", procure: "prepare", prepare: "prepare", execute: "execute", settle: "settle", archive: "archive" };
/* 旧链接（#/manual/apply 等）统一跳到合并后的全流程视图 */
const MANUAL_STAGE_MAP = { apply: "budget", plan: "budget", approve: "budget", procure: "prepare", prepare: "prepare", execute: "execute", settle: "settle", archive: "archive" };

/* 报销口径：用户维护值优先，未维护时回落到 META 默认 */
const policyList = () => (POLICY?.standards?.length ? POLICY.standards : (META?.standards || []));
function policyFind(name) {
  return policyList().find((s) => s.item === name) || policyList().find((s) => s.item.includes(name));
}
function policyRate(name, fallback) {
  const s = policyFind(name);
  const m = String(s?.standard || "").match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) / 100 : fallback;
}
const policyUpdated = () => {
  if (POLICY?.source === "custom" && POLICY.updated_at) {
    return `${POLICY.updated_at.slice(0, 10)} ${POLICY.updated_at.slice(11, 16)}`;
  }
  return "";
};
const calNote = (s) => [s.group === s.item ? "" : s.group, s.note].filter(Boolean).join(" · ");

function tlNav(nodes, activeKey) {
  return `<div class="tl-h">${nodes.map((n, i) => `
    <a class="tn ${activeKey === n.key ? "active" : ""} ${n.progress >= 100 ? "done" : ""}" href="${n.href}" title="${esc((n.title || "") + " " + (n.window || ""))}">
      <span class="dot"></span>
      <div class="no">${n.no || String(i + 1).padStart(2, "0")}</div>
      <div class="tt">${esc(n.title)}</div>
      <div class="tw">${esc(n.window || "")}</div>
      ${n.progress != null ? `<div class="tp">${n.progress}%</div>` : ""}
    </a>`).join("")}</div>`;
}

/* 阶段进度条（比通用条形图更直白：左侧名称、中间进度、右侧计数） */

async function viewHome() {
  setCrumb("援外工作台 / <b>总览</b>");
  $("#view").innerHTML = `
    <div class="hero"><div class="hero-txt">
      <div class="skeleton" style="height:12px;width:160px"></div>
      <div class="skeleton mt12" style="height:36px;width:62%"></div>
      <div class="skeleton mt12" style="height:14px;width:46%"></div>
    </div></div>
    <div class="grid g4 mt16">${[1, 2, 3, 4].map(() => `<div class="card kpi"><div class="skeleton" style="height:84px"></div></div>`).join("")}</div>`;
  const stats = await api("/api/stats");
  state.projects = stats.projects;
  const monthCount = stats.months.find((m) => m.month === META.today.slice(0, 7))?.count || 0;
  const archived = stats.status_count["已归档"] || 0;
  const running = (stats.status_count["办班中"] || 0) + (stats.status_count["结算中"] || 0) + (stats.status_count["待结算"] || 0);
  const stageP = Object.fromEntries(stats.stage_stat.map((s) => [s.key, s.progress]));
  const procNodes = PROC().map((p) => ({
    key: p.key, title: p.name, window: p.time, href: `#/manual/${p.key}`,
    progress: PROC_STAGE[p.key] ? stageP[PROC_STAGE[p.key]] : null,
  }));
  const kpis = [
    { label: "2026 年项目", value: stats.project_total, unit: "期", foot: `已归档 ${archived} 期 · 待报送 ${stats.status_count["待报送"] || 0} 期`, icon: "grid" },
    { label: "需跟进班级", value: running, unit: "期", foot: `本月开班 ${monthCount} 期`, icon: "clock" },
    { label: "必备材料缺口", value: stats.missing_total, unit: "项", foot: "含未开始与需补正", icon: "alert", risk: true },
    { label: "结算合计（已录入）", value: money0(stats.total_settle), unit: "元", foot: `预算合计 ${money0(stats.total_budget)} 元`, icon: "money" },
  ];

  const calKeys = ["培训费", "正餐费", "住宿费", "零用钱", "保险费", "境外中转费", "承办管理费", "税费"];
  const calList = [];
  for (const k of calKeys) {
    const hit = policyList().find((s) => s.item === k) || policyList().find((s) => s.item.includes(k) && !calList.includes(s));
    if (hit && !calList.includes(hit)) calList.push(hit);
  }
  for (const s of policyList()) { if (calList.length >= 8) break; if (!calList.includes(s)) calList.push(s); }

  $("#view").innerHTML = `
    <div class="hero">
      <div class="hero-txt">
        <div class="eyebrow">2026 年度 · 商务部短期援外培训</div>
        <h2>援外工作台</h2>
        <p>招生、带班、财务三角色协同：名单护照行程、日程翻译影像、预算费用结算，按五阶段一条主线推进；每一笔支出先看口径，再动手。班级进度与材料缺口实时同步。</p>
        <div class="hero-meta">
          <div><span>项目总期</span><b>${stats.project_total} 期</b></div>
          <div><span>本月开班</span><b>${monthCount} 期</b></div>
          <div><span>已录入预算</span><b>¥ ${money0(stats.total_budget)}</b></div>
          <div><span>已录入结算</span><b>¥ ${money0(stats.total_settle)}</b></div>
        </div>
      </div>
      <div class="hero-act">
        <a class="btn btn-gold" href="#/flow">${icon("clock")}看全流程</a>
        <a class="btn" href="#/projects">${icon("list")}进入班级</a>
      </div>
    </div>

    ${alertBanner(stats.projects)}

    <div class="flow-strip mt16">
      ${META.stages.map((s, i) => `
        <a class="fs-item" href="#/flow/${s.key}">
          <div class="fs-no">STAGE ${String(i + 1).padStart(2, "0")}</div>
          <div class="fs-name">${esc(s.name)}</div>
          <div class="fs-win">${esc(s.window)}</div>
          <div class="fs-bot"><div class="bar"><i style="width:${stageP[s.key] || 0}%"></i></div>
            <span><b>${stageP[s.key] || 0}%</b></span></div>
        </a>`).join("")}
    </div>

    <div class="grid g4 mt16">${kpis.map((k) => `
      <div class="card kpi${k.risk ? " risk" : ""}">
        <div class="label">${k.label}</div>
        <div class="value">${k.value}<small>${k.unit}</small></div>
        <div class="foot">${k.foot}</div>
        <div class="accent">${icon(k.icon, "")}</div>
      </div>`).join("")}
    </div>

    <div class="grid g-2-1 mt16">
      <div class="card">
        <div class="card-head"><h3>优先处理</h3><span class="sub">按结算—归档顺序排出的缺口 · 先做这一列</span>
          <div class="right"><a class="btn btn-sm" href="#/projects">全部班级</a></div></div>
        <div class="card-body" style="padding:0 0 4px">
          <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>班级</th><th>缺件</th><th>阶段</th><th></th></tr></thead>
            <tbody>${buildTodoRows(stats.missing)}</tbody>
          </table></div>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>材料状态</h3><span class="sub">全部 ${stats.project_total} 期</span></div>
        <div class="card-body"><div id="matDonut"></div></div>
      </div>
    </div>

    <div class="card mt16">
      <div class="card-head">
        <h3>八节点全流程</h3>
        <span class="sub">从项目申报到财务卷归档 · 点击任一节点，查看动作、责任方与交付物</span>
        <div class="right"><a class="btn btn-sm" href="#/flow">展开完整版</a></div>
      </div>
      <div class="card-body" style="padding-top:10px">
        ${tlNav(procNodes, "")}
      </div>
    </div>

    <div class="card caliber-card mt16">
      <div class="caliber-head">
        <div>
          <h3>报销口径速查</h3>
          <span class="sub">8 项核心标准 · 预算编制、签收发放、结算审核共用一套口径</span>
        </div>
        <div class="right">
          <span class="src">${POLICY?.source === "custom" ? `已维护 · ${policyUpdated()}` : "默认口径 · 财行〔2021〕16号"}</span>
          <a class="btn btn-sm btn-soft" href="#/tax">劳务税费测算</a>
          <a class="btn btn-sm btn-soft" href="#/policy">${icon("edit")}维护口径</a>
        </div>
      </div>
      <div class="caliber-grid">
        ${calList.map((s) => `
          <div class="cal-tile">
            <div class="cal-label">${esc(s.item)}</div>
            <div class="cal-main">${esc(s.standard)}</div>
            <div class="cal-note">${esc(calNote(s))}</div>
          </div>`).join("")}
      </div>
    </div>

    <div class="card mt16">
      <div class="card-head"><h3>近期班级</h3><span class="sub">按开班时间排列 · 点击进入班级</span>
        <div class="right"><a class="btn btn-sm" href="#/projects">全部班级</a></div></div>
      <div class="card-body" style="padding:12px 16px 16px">
        <div class="recent-grid">
          ${stats.projects.slice(-9).reverse().map((p) => `
            <a class="recent-item" href="#/class/${p.code}/overview">
              <div class="ri-top"><b>${p.code.replace("YY26-", "")}<small> 期</small></b>${badge(p.status)}</div>
              <div class="ri-name">${esc(p.name)}</div>
              <div class="ri-bot"><span>${p.start_date.slice(5)} ~ ${p.end_date.slice(5)}</span><span>${p.progress}%</span></div>
              <div class="bar"><i style="width:${p.progress}%"></i></div>
            </a>`).join("")}
        </div>
      </div>
    </div>`;

  const ms = stats.material_status;
  donut($("#matDonut"), [
    { label: "已通过", value: ms["已通过"] || 0, color: "#24795d" },
    { label: "已提交", value: ms["已提交"] || 0, color: "#2e5c93" },
    { label: "填报中", value: ms["填报中"] || 0, color: "#a8834a" },
    { label: "需补正", value: ms["需补正"] || 0, color: "#b8433a" },
    { label: "未开始", value: ms["未开始"] || 0, color: "#c9c2b4" },
  ], { center: stats.missing_total, centerLabel: "缺口项", unit: " 项" });

  const ab = $("#abDetail");
  if (ab) ab.addEventListener("click", () => alertsSheet(stats.projects));
  const ah = $("#abHealth");
  if (ah) ah.addEventListener("click", () => healthCheck());
}

function buildTodoRows(missing) {
  const order = ["settle", "archive", "execute", "prepare", "budget"];
  const sorted = [...missing].sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage));
  const seen = new Set();
  const rows = [];
  for (const m of sorted) {
    const key = m.project + m.stage;
    if (seen.has(key)) continue;
    seen.add(key);
    const count = sorted.filter((x) => x.project === m.project && x.stage === m.stage).length;
    rows.push(`<tr>
      <td><a class="link" href="#/class/${m.project}/overview"><b>${m.project}</b> ${esc(m.name.slice(0, 14))}</a></td>
      <td><span class="badge b-amber">${count} 项</span> <span class="muted" style="font-size:12px">${esc(m.material)}</span></td>
      <td class="muted">${stageName(m.stage)}</td>
      <td class="right"><a class="btn btn-sm" href="#/class/${m.project}/${m.stage}">处理</a></td>
    </tr>`);
    if (rows.length >= 7) break;
  }
  return rows.join("") || `<tr><td colspan="4"><div class="empty">暂无缺口，全部材料已就绪</div></td></tr>`;
}

const stageName = (k) => (META?.stages.find((s) => s.key === k)?.name) || k;

/* ---------------- 班级列表 ---------------- */
async function viewProjects() {
  setCrumb("援外工作台 / <b>全部班级</b>");
  const list = await api("/api/projects");
  state.projects = list;
  const statuses = ["", "待启动", "预算中", "办班中", "结算中", "待结算", "待报送", "已归档"];
  $("#view").innerHTML = `
    <div class="page-head">
      <div><h2>全部班级</h2><p>2026 年短期援外项目共 ${list.length} 期，点击进入班级办理页</p></div>
      <div class="right"><input id="q" class="field" placeholder="搜索班级名称 / 编号" style="width:240px;padding:8px 12px;border:1px solid var(--line);border-radius:9px">
        <button class="btn" onclick="WBX.batchAll()">${icon("down")}批量导出</button></div>
    </div>
    <div class="flex wrap" style="gap:8px;margin-bottom:14px" id="chips">
      ${statuses.map((s) => `<button class="btn btn-sm ${s === "" ? "btn-primary" : ""}" data-st="${s}">${s || "全部"}</button>`).join("")}
    </div>
    <div class="card"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>编号</th><th>班级名称</th><th>类别</th><th>举办时间</th><th>进度</th><th>状态</th><th>缺件</th><th></th></tr></thead>
      <tbody id="rows"></tbody></table></div></div>`;
  const draw = () => {
    const q = ($("#q").value || "").trim().toLowerCase();
    const st = $("#chips .btn-primary")?.dataset.st || "";
    const rows = list.filter((p) => (!st || p.status === st) &&
      (!q || (p.name + p.code + p.name_en).toLowerCase().includes(q)));
    $("#rows").innerHTML = rows.map((p) => `<tr>
      <td><b>${p.code}</b></td>
      <td><a class="link" href="#/class/${p.code}/overview">${esc(p.name)}</a></td>
      <td><span class="badge b-navy">${p.type}</span></td>
      <td class="muted" style="white-space:nowrap">${p.start_date.slice(5)} ~ ${p.end_date.slice(5)}</td>
      <td style="min-width:120px"><div class="flex"><div class="bar" style="flex:1"><i style="width:${p.progress}%"></i></div><span class="mono" style="font-size:11.5px;color:var(--ink-3)">${p.progress}%</span></div></td>
      <td>${badge(p.status)}</td>
      <td class="mono">${p.todo || "—"}</td>
      <td class="right"><a class="btn btn-sm" href="#/class/${p.code}/overview">进入</a></td>
    </tr>`).join("") || `<tr><td colspan="8"><div class="empty">没有匹配的班级</div></td></tr>`;
  };
  $("#q").addEventListener("input", draw);
  $$("#chips .btn").forEach((b) => b.addEventListener("click", () => {
    $$("#chips .btn").forEach((x) => { x.classList.remove("btn-primary"); });
    b.classList.add("btn-primary"); draw();
  }));
  draw();
}

/* ---------------- 班级工作台 ---------------- */
async function openClass(code, tab) {
  setCrumb(`援外工作台 / <a href="#/projects" class="link">全部班级</a> / <b>${code}</b>`);
  const p = await api(`/api/projects/${code}`);
  state.current = p;
  state.tab = tab;
  renderSidebar();
  const tabs = [{ k: "overview", n: "概览", w: "" }].concat(
    META.stages.map((s, i) => {
      const st = p.stages.find((x) => x.key === s.key);
      const mats = p.materials.filter((m) => m.stage === s.key && m.required);
      const pend = mats.filter((m) => ["已提交", "填报中", "需补正"].includes(m.status)).length;
      return { k: s.key, n: s.name, w: s.window, p: st, pend };
    }),
    [{ k: "settlement", n: "结算表", w: "附件18/19" }]);
  $("#view").innerHTML = `
    <div class="hero" style="align-items:flex-start;padding:26px 28px">
      <div class="hero-txt">
        <div class="flex wrap" style="gap:10px">
          <span class="badge b-navy">${p.code}</span>${badge(p.status)}
          <span class="muted" style="font-size:11.5px;letter-spacing:.04em">${p.start_date} — ${p.end_date} · ${p.days} 天 · ${p.actual_ppl || p.plan_ppl} 人 · ${p.level}</span>
        </div>
        <h2 style="font-size:26px;margin-top:14px">${esc(p.name)}</h2>
        ${p.name_en ? `<p style="font-size:11.5px;letter-spacing:.02em">${esc(p.name_en)}</p>` : ""}
        <div class="hero-meta">
          <div><span>项目编号</span><b>${p.mofcom_no || "待填"}</b></div>
          <div><span>培训班编码</span><b>${p.training_no || "待填"}</b></div>
          <div><span>预算编码</span><b>${p.budget_code || "待填"}</b></div>
          <div><span>京外考察</span><b>${p.province || "—"}</b></div>
          <div><span>附件</span><b>${(p.files || []).length} 份</b></div>
          <div><span>报销状态</span><b>${esc(p.claim?.meta?.status || "待报销")}</b></div>
          <div><span>结算合计</span><b>¥ ${money(p.settlement.total)}</b></div>
        </div>
      </div>
      <div class="hero-act" style="flex-direction:column;align-items:stretch;gap:8px">
        ${ring(p.progress, 76, "材料进度")}
        <button class="btn" onclick="WBX.packClass('${p.code}')">${icon("down")}导出本班材料包</button>
        <a class="btn btn-primary" href="#/class/${p.code}/settle">${icon("money")}去结算</a>
      </div>
    </div>
    <div class="steps mt16">
      ${tabs.map((t) => `<a class="step ${t.k === tab ? "active" : ""}" href="#/class/${p.code}/${t.k}">
        <div class="n">${t.k === "overview" ? "Overview" : t.k === "settlement" ? "Statement" : "0" + (META.stages.findIndex((s) => s.key === t.k) + 1)}</div>
        <div class="t">${t.n}</div>
        <div class="w">${t.w}</div>
        ${t.p ? `<div class="p"><span class="bar"><i style="width:${t.p.progress}%"></i></span>${t.p.done}/${t.p.total} ${t.pend ? `· ${t.pend} 待审` : "已通过"}</div>` : ""}
      </a>`).join("")}
    </div>
    <div id="panel" class="mt16"></div>`;
  if (tab === "overview") renderOverview(p);
  else if (tab === "settlement") renderSettlement(p);
  else renderStage(p, tab);
}

function renderOverview(p) {
  const todo = p.materials.filter((m) => m.required && ["未开始", "需补正"].includes(m.status));
  const stage = META.stages.find((s) => s.key === p.stages.find((x) => x.progress < 100)?.key) || META.stages[0];
  const pass = rolePass(p);
  $("#panel").innerHTML = `
    <div class="card mb16">
      <div class="card-head"><h3>三角色通关总览</h3><span class="sub">绿＝已通过　灰＝待办　蓝黄＝办理中；点击角色进入对应阶段</span></div>
      <div class="card-body">
        <div class="role-pass-row">
          ${pass.map((r) => `
            <a class="role-pass ${r.pct === 100 ? "is-done" : ""}" href="#/class/${p.code}/${stageKeyByRole(p, r.role)}">
              <div class="rp-ring">${ring(r.pct, 72, r.done + "/" + r.total)}</div>
              <div class="rp-txt">
                <div class="rp-name">${roleBadge(r.role)}</div>
                <div class="rp-desc">${r.meta.desc}</div>
                <div class="rp-state">${r.busy ? `<span class="badge b-amber">${r.busy} 办理中</span>` : ""}${!r.busy && r.pct < 100 ? `<span class="badge b-gray">待办 ${r.total - r.done}</span>` : ""}${r.pct === 100 ? `<span class="badge b-green">已通关</span>` : ""}</div>
              </div>
            </a>`).join("")}
        </div>
      </div>
    </div>
    <div class="grid g-2-1" style="align-items:start">
      <div class="card">
        <div class="card-head"><h3>本期待办</h3><span class="sub">${todo.length} 项必备材料待处理</span>
          <div class="right">${todo.length
            ? `<a class="btn btn-sm btn-soft" href="#/class/${p.code}/${stage.key}">开始处理</a>`
            : `<span class="badge b-green">已全部完成</span>`}</div></div>
        <div class="card-body" style="padding:${todo.length ? "0" : "0"}">
          ${todo.length ? `<div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>编号</th><th>材料</th><th>阶段</th><th>状态</th><th></th></tr></thead>
            <tbody>${todo.slice(0, 10).map((m) => `<tr>
              <td><b>${m.def_code}</b></td><td>${esc(m.name)}</td><td class="muted">${stageName(m.stage)}</td>
              <td>${badge(m.status)}</td>
              <td class="right"><a class="btn btn-sm" href="#/class/${p.code}/${m.stage}">填报</a></td></tr>`).join("")}</tbody></table></div>`
            : `<div class="empty">${icon("check")}
                本期必备材料已全部提交，材料进度 ${p.progress}%。
                <div class="mt12"><a class="btn btn-sm btn-soft" href="#/class/${p.code}/archive">去报送与归档 →</a></div>
              </div>`}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>费用概览</h3></div>
        <div class="card-body">
          <div style="font-size:12.5px">
            ${[["培训费", p.settlement.rows[0].amount], ["接待费小计", p.settlement.reception],
               ["国际旅费小计", p.settlement.intl], ["承办管理费", p.settlement.management], ["税费", p.settlement.tax]]
            .map(([k, v]) => `<div class="flex" style="padding:7px 0;border-bottom:1px dashed var(--line-2)">
                <span class="muted">${k}</span><b class="mono" style="margin-left:auto">${money(v)}</b></div>`).join("")}
            <div class="flex" style="padding:12px 0 4px">
              <span style="font-weight:700">结算合计</span>
              <b class="mono" style="margin-left:auto;font-size:18px;color:var(--ink)">¥ ${money(p.settlement.total)}</b>
            </div>
            <div class="muted" style="font-size:11.5px">${p.settlement.upper}</div>
            <div class="flex" style="padding:10px 0 0;gap:8px;align-items:center">
              <span class="muted" style="font-size:11.5px">报销状态</span>${claimBadge(p.claim?.meta?.status)}
              <a class="link" style="margin-left:auto;font-size:11.5px" href="#/ledger/${p.code}">台账与制单 →</a>
            </div>
          </div>
          <a class="btn btn-soft mt12" style="width:100%" href="#/class/${p.code}/settlement">编辑结算数据</a>
        </div>
      </div>
    </div>
    <div class="card mt16">
      <div class="card-head"><h3>阶段进度</h3></div>
      <div class="card-body"><div id="ovStages"></div></div>
    </div>
    <div class="card mt16">
      <div class="card-head"><h3>文件与凭证</h3><span class="sub">共 ${(p.files || []).length} 份附件 · 点阶段进入查看或上传</span></div>
      <div class="card-body">
        <div class="file-stage-grid">
          ${META.stages.map((s, i) => {
            const n = p.materials.filter((m) => m.stage === s.key).reduce((sum, m) => sum + (m.files || 0), 0);
            return `<a class="fs-stage ${n ? "has-file" : ""}" href="#/class/${p.code}/${s.key}">
              <span class="fs-no">0${i + 1}</span>
              <b>${s.name}</b>
              <span class="fs-count">${n ? `${n} 份附件` : "待上传"}</span>
              <small>${n ? "查看 / 补充文件" : "上传审批或凭证"}</small>
            </a>`;
          }).join("")}
        </div>
      </div>
    </div>
    ${p.budget.length ? `<div class="card mt16"><div class="card-head"><h3>预算对照</h3><span class="sub">校内预算表（含测算说明）</span>
      <div class="right"><button class="btn btn-sm" onclick="WBX.budgetClass('${p.code}')">${icon("down")}导出预算表</button></div></div>
      <div class="card-body" style="padding:0"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th style="width:34%">预算科目</th><th style="width:16%;text-align:right">金额（元）</th><th>测算说明</th></tr></thead><tbody>
      ${p.budget.map((b) => `<tr><td>${esc(b.grp)} · ${esc(b.item)}</td><td class="num">${money(b.amount)}</td><td class="muted">${esc(b.note)}</td></tr>`).join("")}
      <tr><td><b>预算合计</b></td><td class="num"><b>${money(p.budget.reduce((s, b) => s + (b.amount || 0), 0))}</b></td><td></td></tr>
      </tbody></table></div></div></div>` : ""}
    ${(() => { const tc = traineeChecks(p); const itin = p.itinerary || []; return `
    <div class="card mt16"><div class="card-head"><h3>学员名单 / 行程单与保险</h3>
      <span class="sub">名单 ${p.trainees.length} 人 · 行程单 ${itin.length} 人 · 投保 ${tc.insured} 人 · 应列保险费 ¥ ${money(tc.expect)}</span>
      <div class="right">
        <button class="btn btn-sm" id="trEdit">${icon("edit")}编辑名单</button>
        <button class="btn btn-sm btn-soft" id="itEdit">${icon("people")}行程单清单</button>
        <button class="btn btn-sm btn-soft" id="trPeek">${state.revealPassport ? "隐藏护照号" : "显示护照号"}</button>
      </div></div>
      ${tc.issues.length ? `<div class="card-body" style="padding:12px 24px 0"><div class="point" style="margin:0;background:#fdf3f2;border-color:#e8c7c3">
        <b>校验提示</b>　${tc.issues.map(esc).join("；")}</div></div>` : ""}
      ${tc.people.length ? `<div class="card-body" style="padding:12px 24px 0"><div class="people-check" style="margin:0">
        <b>人员比对</b>　${tc.people.map((x) => `<span class="badge ${x.cls}">${esc(x.text)}</span>`).join("")}</div></div>` : ""}
      ${!p.trainees.length ? `<div class="card-body"><div class="empty">尚未导入学员名单。
        <div class="mt12"><button class="btn btn-sm btn-soft" id="trEdit2">导入或录入名单</button></div></div></div>` : ""}
      <div class="card-body" style="padding:0;max-height:380px;overflow:auto"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>#</th><th>姓名</th><th>国家</th><th>级别</th><th>护照号</th><th>抵华</th><th>离华</th><th>天数</th><th>投保</th></tr></thead>
        <tbody>${p.trainees.map((t) => `<tr><td class="muted">${t.seq}</td>
          <td>${esc(t.surname)} ${esc(t.given_name)}</td><td>${esc(t.country)}</td>
          <td class="muted">${esc(t.level)}</td><td class="mono" style="font-size:11.5px">${esc(maskPassport(t.passport))}</td>
          <td class="muted">${(t.arrival || "").slice(5)}</td><td class="muted">${(t.departure || "").slice(5)}</td>
          <td class="num">${t.days}</td>
          <td>${t.insured === 0 ? `<span class="badge b-gray">未投</span>` : `<span class="badge b-green">已投</span>`}</td></tr>`).join("")}</tbody></table></div></div></div>`; })()}`;
  barRows($("#ovStages"), p.stages.map((s) => {
    const pend = p.materials.filter((m) => m.stage === s.key && m.required && ["已提交", "填报中", "需补正"].includes(m.status)).length;
    return { label: s.name, pct: s.progress, note: `${s.done}/${s.total} 已通过${pend ? ` · ${pend} 待审` : ""}` };
  }));
  const trBtn = $("#trEdit") || $("#trEdit2");
  if (trBtn) trBtn.addEventListener("click", () => traineeSheet(p));
  const peek = $("#trPeek");
  if (peek) peek.addEventListener("click", () => { state.revealPassport = !state.revealPassport; renderOverview(p); });
  const itBtn = $("#itEdit");
  if (itBtn) itBtn.addEventListener("click", () => itinerarySheet(p));
}

/* ---------------- 阶段材料 ---------------- */
function renderStage(p, stageKey) {
  const s = META.stages.find((x) => x.key === stageKey);
  const g = META.guide[stageKey];
  const mats = p.materials.filter((m) => m.stage === stageKey);
  const req = mats.filter((m) => m.required), opt = mats.filter((m) => !m.required);
  const stageFiles = mats.reduce((s, m) => s + (m.files || 0), 0);
  $("#panel").innerHTML = `
    <div class="grid g-2-1">
      <div>
        <div class="card" style="margin-bottom:14px">
          <div class="card-body">
            <div class="flex" style="gap:10px"><b style="font-size:15px">${s.name}</b>
              <span class="badge b-gold">${s.window}</span>
              <span class="file-tag">${stageFiles ? `${stageFiles} 份附件` : "暂无附件"}</span>
              <span class="muted" style="margin-left:auto;font-size:12px">必备 ${req.filter((m) => m.status === "已通过").length}/${req.length}</span></div>
            <p class="muted" style="margin:6px 0 0">${s.desc}　点开材料卡片可查看或上传审批、签字、盖章后的文件。</p>
          </div>
        </div>
        ${flowNodeBlock(p, stageKey)}
        ${stageKey === "archive" ? `<div class="invoice-cta">
          <div><span class="eyebrow">Invoice · 后续环节</span>
            <b>材料报送后，进入开票</b>
            <p>${p.invoice?.status === "已开票" ? `已开票 · ${esc(p.invoice.invoice_no || "发票号待补")}` : "登记发票号码、开票日期与价税合计，并上传发票文件归档。"}</p></div>
          <a class="btn ${p.invoice?.status === "已开票" ? "" : "btn-primary"}" href="#/class/${p.code}/invoice">${p.invoice?.status === "已开票" ? "查看发票" : "去开票"} →</a>
        </div>` : ""}
        <div id="matList">${req.map(matCard).join("")}</div>
        ${opt.length ? `<div class="mt16">
          <div class="flex" style="margin-bottom:8px"><b style="font-size:13px">条件适用材料</b>
            <span class="muted" style="font-size:12px">${opt.length} 项，视本期实际情况填报；不适用可标记“不适用”</span></div>
          <div id="optList">${opt.map(matCard).join("")}</div></div>` : ""}
      </div>
      <div>
        <div class="card" style="position:sticky;top:80px">
          <div class="card-head"><h3>阶段指引</h3></div>
          <div class="card-body">
            <p style="font-size:13px;color:var(--ink-2);margin-top:0">${g.goal}</p>
            <div class="divider"></div>
            <b style="font-size:12.5px">操作步骤</b>
            <ol style="padding-left:18px;margin:8px 0 0;font-size:12.5px;color:var(--ink-2)">${g.steps.map((x) => `<li style="margin-bottom:5px">${esc(x)}</li>`).join("")}</ol>
            <div class="divider"></div>
            <b style="font-size:12.5px">依据</b>
            <p class="muted" style="font-size:12px;margin:6px 0 0">${esc(g.basis)}</p>
            <div class="risk"><h5>易错点</h5><ul style="padding-left:16px;margin:0">${g.risks.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>
          </div>
        </div>
      </div>
    </div>`;
  bindMaterials(p);
  bindHow();
}

function matCard(m) {
  return `<div class="mat" data-id="${m.id ?? ""}" data-def="${m.def_code}">
    <div class="mat-head" data-toggle>
      <div class="mat-code">${m.def_code}</div>
      <div style="min-width:0">
        <div class="mat-title">${esc(m.name)}
          ${roleBadge(m.role)}
          ${m.required ? `<span class="badge b-gold">必备</span>` : `<span class="badge b-gray">条件</span>`}</div>
        <div class="mat-sub">${esc(m.condition)}　${m.owner ? "｜责任人：" + esc(m.owner) : ""}</div>
      </div>
      <div class="mat-right">
        ${m.amount ? `<b class="mono" style="font-size:12.5px">¥ ${money(m.amount)}</b>` : ""}
        <span class="file-tag ${m.files ? "" : "is-empty"}" data-count>${m.files ? `${m.files} 份附件` : "＋ 附件"}</span>
        ${badge(m.status)}
        <svg class="chev" viewBox="0 0 24 24" width="16" height="16"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </div>
    </div>
    <div class="mat-body">
      ${tplLinks(m.def_code)}
      <div class="point"><b>填报要点：</b>${esc(m.points)}<br><b>产出物：</b>${esc(m.deliverable)}</div>
      ${howBlock(m.def_code)}
      <div class="form-row">
        <div class="field"><label>状态</label>
          <select data-f="status">${META.statuses.map((s) => `<option ${s === m.status ? "selected" : ""}>${s}</option>`).join("")}</select>
        </div>
        <div class="field"><label>责任人</label><input data-f="owner" value="${esc(m.owner)}" placeholder="如：常敬雅"></div>
        <div class="field"><label>金额（元）</label><input data-f="amount" type="number" step="0.01" value="${m.amount ?? ""}" placeholder="可留空"></div>
      </div>
      <div class="field"><label>备注 / 缺件说明</label><textarea data-f="note" rows="2" placeholder="记录票据编号、缺失原因、与经办沟通结果等">${esc(m.note)}</textarea></div>
      <div class="attach-box">
        <div class="attach-head">
          <div>
            <b>附件与凭证</b>
            <div class="attach-hint">上传${esc(m.deliverable)}；审批、签字、盖章后扫描上传</div>
          </div>
          <label class="btn btn-sm btn-soft attach-up">${icon("up")}上传文件
            <input type="file" multiple data-upload accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.zip,.txt,.csv">
          </label>
        </div>
        <div class="file-list" data-files><span class="attach-empty">展开本卡片后加载附件</span></div>
        <div class="attach-hint">支持 PDF、图片、Word、Excel，单个文件不超过 8MB</div>
      </div>
      <div class="flex wrap" style="margin-top:12px">
        <button class="btn btn-sm btn-primary" data-save>保存</button>
        <span class="muted" style="font-size:11.5px">材料状态、责任人、金额与附件均线上保存，所有操作记入日志。</span>
      </div>
    </div>
  </div>`;
}

function bindMaterials(p) {
  $$(".mat").forEach((card) => {
    const ensureRow = async () => {
      if (card.dataset.id) return card.dataset.id;
      const created = await api("/api/materials", { method: "POST", body: JSON.stringify({ project_code: p.code, def_code: card.dataset.def }) });
      card.dataset.id = created.id;
      return created.id;
    };
    const head = $("[data-toggle]", card);
    head.addEventListener("click", async () => {
      card.classList.toggle("open");
      const box = $("[data-files]", card);
      if (box && card.classList.contains("open")) {
        const id = await ensureRow().catch(() => null);
        if (id) loadFiles(id, box, card);
      }
    });
    $("[data-save]", card).addEventListener("click", async () => {
      const payload = {};
      $$("[data-f]", card).forEach((el) => { payload[el.dataset.f] = el.value; });
      const id = await ensureRow();
      await api(`/api/materials/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
      toast("已保存", "ok");
      const p2 = await api(`/api/projects/${p.code}`);
      state.current = p2;
      route();
    });
    const up = $("[data-upload]", card);
    if (up) up.addEventListener("change", async () => {
      if (!up.files || !up.files.length) return;
      const box = $("[data-files]", card);
      const picked = Array.from(up.files);
      let saved = 0;
      up.closest(".attach-up").classList.add("is-busy");
      try {
        const id = await ensureRow();
        for (const f of picked) {
          if (f.size > 8 * 1024 * 1024) { toast(`「${f.name}」超过 8MB，未上传`, "err"); continue; }
          const fd = new FormData(); fd.append("file", f);
          await api(`/api/materials/${id}/upload`, { method: "POST", body: fd });
          saved++;
        }
        if (saved) toast(`已上传 ${saved} 个附件`, "ok");
        await loadFiles(id, box, card);
      } catch (e) {
        toast(`上传失败：${e.message}`, "err");
      } finally {
        up.closest(".attach-up").classList.remove("is-busy");
        up.value = "";
      }
    });
  });
}

function syncFileCount(card, n) {
  const tag = $("[data-count]", card);
  if (!tag) return;
  tag.textContent = n ? `${n} 份附件` : "＋ 附件";
  tag.classList.toggle("is-empty", !n);
}

async function loadFiles(id, box, card) {
  const files = await api(`/api/materials/${id}/files`);
  if (card) syncFileCount(card, files.length);
  if (!files.length) {
    box.innerHTML = `<span class="attach-empty">尚未上传附件。审批、签字或盖章后，从这里上传扫描件。</span>`;
    return;
  }
  box.innerHTML = files.map((f) => `<div class="file-item">
      <span class="file-ext">${esc(fileExt(f.filename))}</span>
      <div class="file-name"><b>${esc(f.filename)}</b>
        <span>${fileSize(f.size)} · ${f.created_at.slice(0, 16).replace("T", " ")} · ${esc(f.uploaded_by)}</span></div>
      <button class="btn btn-xs file-view" data-open="${f.id}" data-name="${esc(f.filename)}" data-mime="${esc(f.mime)}">查看</button>
      <button class="file-x" data-del="${f.id}" data-name="${esc(f.filename)}" title="删除附件">×</button>
    </div>`).join("");
  $$("[data-open]", box).forEach((x) => x.addEventListener("click", (e) => {
    e.stopPropagation();
    previewAttachment(x.dataset.open, x.dataset.name, x.dataset.mime);
  }));
  $$("[data-del]", box).forEach((x) => x.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (!confirm(`删除附件「${x.dataset.name}」？删除后不可恢复。`)) return;
    await api(`/api/files/${x.dataset.del}`, { method: "DELETE" });
    await loadFiles(id, box, card);
    toast("附件已删除");
  }));
}

function fileExt(name) {
  const m = String(name).match(/\.([a-z0-9]{1,8})$/i);
  return m ? m[1].toUpperCase() : "FILE";
}

async function previewAttachment(id, name, mime) {
  const canPreview = mime === "application/pdf" || String(mime || "").startsWith("image/");
  const win = canPreview ? window.open("", "_blank") : null;
  try {
    const res = await api(`/api/files/${id}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    if (win) { win.location.href = url; } else { downloadBlob(url, name); }
    setTimeout(() => URL.revokeObjectURL(url), 300000);
  } catch (e) {
    if (win) win.close();
    toast(`无法打开附件：${e.message}`, "err");
  }
}

function downloadBlob(url, name) {
  const a = document.createElement("a");
  a.href = url; a.download = name || "附件";
  document.body.appendChild(a); a.click(); a.remove();
}

/* 可直接在浏览器内打印的类型：PDF 与图片；其余（Word/Excel/压缩包等）回退下载 */
function printableKind(mime, name) {
  const m = String(mime || "").toLowerCase();
  const ext = String(name || "").split(".").pop().toLowerCase();
  if (m === "application/pdf" || ext === "pdf") return "pdf";
  if (m.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) return "image";
  return "other";
}

async function printAttachment(id, name, mime) {
  const kind = printableKind(mime, name);
  let blob;
  try {
    const res = await api(`/api/files/${id}`);
    blob = await res.blob();
  } catch (e) {
    toast(`无法读取附件：${e.message}`, "err");
    return;
  }
  const url = URL.createObjectURL(blob);

  if (kind === "other") {
    downloadBlob(url, name);
    setTimeout(() => URL.revokeObjectURL(url), 300000);
    toast("该格式不支持直接打印，已下载后可打印");
    return;
  }

  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;left:-9999px;top:0;width:800px;height:600px;border:0;";
  document.body.appendChild(frame);
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 15000);
  };
  let fired = false;
  const fire = () => {
    if (fired) return;
    fired = true;
    setTimeout(() => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch (e) {
        toast("当前浏览器未能直接打印，请点「查看」后打印", "err");
      }
      cleanup();
    }, kind === "pdf" ? 700 : 200);
  };
  frame.onload = fire;
  frame.onerror = () => { toast("打印预览加载失败", "err"); cleanup(); };
  frame.src = url;
  /* PDF 内置阅读器 onload 可能不触发，兜底延时打印 */
  setTimeout(fire, kind === "pdf" ? 1200 : 400);
}

/* ---------------- 结算表 ---------------- */
function renderSettlement(p) {
  const defMgmt = policyRate("承办管理费", 0.06);
  const defTax = policyRate("税费", 0.03);
  const f = p.finance || { participants: p.actual_ppl || p.plan_ppl, staff: 2, days: p.days, management_rate: defMgmt, tax_rate: defTax };
  const paid = {};
  for (const r of (p.settlement.rows || [])) paid[r.key] = !!r.reimbursed;
  const PAID_KEY = { training_fee: "training", intercity_student: "intercity" };
  const isPaid = (k) => !!paid[PAID_KEY[k] || k];
  $("#panel").innerHTML = `
    <div class="grid g-2-1">
      <div class="card">
        <div class="card-head"><h3>附件18 费用结算明细表</h3><span class="sub">金额可直接修改，管理费与税费按公式自动生成</span>
          <div class="right">
            <button class="btn btn-sm" onclick="WBX.sign5('${p.code}')">附件5 签收单</button>
            <button class="btn btn-sm" onclick="WBX.sign9('${p.code}')">附件9 中转费</button>
            <a class="btn btn-sm btn-soft" href="#/class/${p.code}/settle">${icon("up")}结算附件 / 上传</a></div></div>
        <div class="card-body">
          <div class="form-row" style="grid-template-columns:repeat(4,1fr)">
            <div class="field"><label>实际人数</label><input id="f-participants" type="number" value="${f.participants ?? ""}"></div>
            <div class="field"><label>中方管理人员</label><input id="f-staff" type="number" value="${f.staff ?? ""}"></div>
            <div class="field"><label>培训天数</label><input id="f-days" type="number" value="${f.days ?? ""}"></div>
            <div class="field"><label>管理费率</label><input id="f-management_rate" type="number" step="0.01" value="${f.management_rate ?? defMgmt}"></div>
          </div>
          <div class="claim-bar">
            <div><b>报销勾选</b><span>逐项勾选“已报销”，只做状态记录，不改变金额与合计；票据与报销凭证请到 <a class="claim-link" href="#/class/${p.code}/execute">03 实施与记账 · 票据归集</a> 上传。</span></div>
            <div class="claim-right"><b id="claimCount">已报销 0/0 · ¥ 0.00</b>
              <button type="button" class="btn btn-xs" id="claimAll">全部标记已报销</button></div>
          </div>
          ${FIN_GROUPS.map((g) => `
            <div style="margin:18px 0 8px"><b style="font-size:13px">${g.title}</b>
              ${g.derived ? `<span class="muted" style="font-size:11.5px">（自动生成）</span>` : ""}</div>
            ${(g.keys || []).map((k) => `<div class="form-row fin-row" style="grid-template-columns:1.2fr 1fr 1.35fr 108px;align-items:center;margin-bottom:8px">
              <div style="font-size:12.5px">${k.label}</div>
              <input class="fin-input" data-k="${k.k}" type="number" step="0.01" value="${Number(f[k.k] || 0)}"
                style="border:1px solid var(--line);border-radius:8px;padding:7px 10px;width:100%;text-align:right;font-variant-numeric:tabular-nums">
              <div class="muted" style="font-size:11.5px">${k.hint || ""}</div>
              <label class="pay-check" title="勾选表示该科目已完成报销">
                <input type="checkbox" data-paid="${k.k}" ${isPaid(k.k) ? "checked" : ""}><i></i><span>已报销</span>
              </label>
            </div>`).join("")}
            ${g.derived ? `<div class="form-row fin-row" style="grid-template-columns:1.2fr 1fr 1.35fr 108px;align-items:center;margin-bottom:8px">
              <div style="font-size:12.5px">1. 承办管理费</div><input id="f-mgmt" disabled style="text-align:right;background:#f7f9fc;border:1px solid var(--line);border-radius:8px;padding:7px 10px">
              <div class="muted" style="font-size:11.5px">（培训费＋接待费）× 管理费率</div>
              <label class="pay-check" title="勾选表示该科目已完成报销"><input type="checkbox" data-paid="mgmt" ${isPaid("mgmt") ? "checked" : ""}><i></i><span>已报销</span></label></div>
              <div class="form-row fin-row" style="grid-template-columns:1.2fr 1fr 1.35fr 108px;align-items:center;margin-bottom:8px">
              <div style="font-size:12.5px">4. 税费</div><input id="f-tax" disabled style="text-align:right;background:#f7f9fc;border:1px solid var(--line);border-radius:8px;padding:7px 10px">
              <div class="muted" style="font-size:11.5px">按 3% 简易征收</div>
              <label class="pay-check" title="勾选表示该科目已完成报销"><input type="checkbox" data-paid="tax" ${isPaid("tax") ? "checked" : ""}><i></i><span>已报销</span></label></div>` : ""}
          `).join("")}
          <div class="flex" style="margin-top:18px;padding-top:16px;border-top:1px solid var(--line)">
            <div><div class="muted" style="font-size:12px">结算合计</div>
              <b id="f-total" class="mono" style="font-size:22px;color:var(--ink)">¥ 0.00</b>
              <div id="f-upper" class="muted" style="font-size:12px"></div></div>
            <button class="btn btn-primary right" style="margin-left:auto" id="saveFin">${icon("check")}保存结算数据</button>
          </div>
        </div>
      </div>
      <div>
        <div class="card"><div class="card-head"><h3>口径校验</h3></div>
          <div class="card-body" id="checks"></div></div>
        <div class="card mt16"><div class="card-head"><h3>导出</h3></div>
          <div class="card-body">
            <p class="muted" style="font-size:12.5px;margin-top:0">导出内容包含附件18/19/13/1、材料清单、班级财务数据与已上传附件。<br>
              不做的表：在材料清单里把该项标为<b>不适用</b>，导出包自动跳过，也不再计入缺件。</p>
            <button class="btn btn-gold" style="width:100%" onclick="WBX.packClass('${p.code}')">${icon("down")}导出本班材料包（ZIP）</button>
            <button class="btn mt12" style="width:100%" onclick="WBX.finalXlsx('${p.code}')">${icon("down")}导出校内决算表</button>
          </div></div>
      </div>
    </div>`;
  const readForm = () => {
    const o = {};
    $$("[data-k]").forEach((el) => { o[el.dataset.k] = Number(el.value || 0); });
    ["participants", "staff", "days", "management_rate"].forEach((k) => {
      const el = $(`#f-${k}`); if (el) o[k] = Number(el.value || 0);
    });
    let base = {};
    try { base = typeof f.notes === "string" ? JSON.parse(f.notes || "{}") : (f.notes || {}); } catch (e) { base = {}; }
    const reimbursed = {};
    $$("[data-paid]").forEach((el) => { reimbursed[PAID_KEY[el.dataset.paid] || el.dataset.paid] = el.checked; });
    o.notes = { ...base, reimbursed };
    return o;
  };
  const FIELD_OF_PAID = {
    training: "training_fee", meal: "meal", lodging: "lodging", intercity: "intercity_student",
    banquet: "banquet", pocket: "pocket", gift: "gift", insurance: "insurance", medical: "medical",
    vip: "vip", intl_travel: "intl_travel", transit_overseas: "transit_overseas",
    transit_domestic: "transit_domestic", baggage: "baggage", staff_lodging: "staff_lodging",
    staff_intercity: "staff_intercity", other: "other", mgmt: null, tax: null,
  };
  const update = () => {
    const o = readForm();
    const c = calcLines({ ...f, ...o });
    $("#f-mgmt").value = c.mgmt.toFixed(2);
    $("#f-tax").value = c.tax.toFixed(2);
    $("#f-total").textContent = "¥ " + money(c.total);
    $("#f-upper").textContent = rmbUpper(c.total);
    let paidCount = 0, paidSum = 0;
    $$("[data-paid]").forEach((el) => {
      if (!el.checked) return;
      const k = el.dataset.paid;
      const amt = k === "mgmt" ? c.mgmt : k === "tax" ? c.tax : Number(o[FIELD_OF_PAID[k]] || 0);
      paidCount++; paidSum += amt;
    });
    const totalRows = $$("[data-paid]").length;
    $("#claimCount").textContent = `已报销 ${paidCount}/${totalRows} 项 · ¥ ${money(paidSum)}`;
    $("#claimAll").textContent = paidCount === totalRows && totalRows ? "全部取消勾选" : "全部标记已报销";
    // 校验：有学员明细时按抵离日期还原人天，否则按人数×天数测算
    const ppl = o.participants || 0, days = o.days || 0;
    const tr = p.trainees || [];
    let mealDays = ppl * days, pocketDays = ppl * days, lodgeIn = null, lodgeOut = null, basis = "按 人数×天数 测算";
    if (tr.length) {
      mealDays = 0; pocketDays = 0; lodgeIn = 0; lodgeOut = 0;
      tr.forEach((t) => {
        const d = Number(t.days) || 0;
        mealDays += Math.max(d - 1, 0);
        pocketDays += (t.arrival && t.arrival < p.start_date) ? Math.min(days, Math.max(d - 1, 0)) : Math.max(d - 2, 0);
        lodgeIn += Math.max(d - 7, 0);
        lodgeOut += 6;
      });
      basis = "按学员抵离日期测算";
    }
    const checks = [
      { label: "培训费", v: o.training_fee, std: 450 * ppl * days, how: `450 × ${ppl} 人 × ${days} 天` },
      { label: "伙食费", v: o.meal, std: 190 * mealDays, how: `190 × ${mealDays} 人天` },
      { label: "住宿费", v: o.lodging, std: lodgeIn === null ? null : 500 * lodgeIn + 350 * lodgeOut,
        how: lodgeIn === null ? "按实际间夜填列" : `北京 500×${lodgeIn} 人天 + 京外 350×${lodgeOut} 人天` },
      { label: "零用费", v: o.pocket, std: 150 * pocketDays, how: `150 × ${pocketDays} 人天` },
      { label: "小礼品费", v: o.gift, std: 200 * ppl, how: `200 × ${ppl} 人` },
      { label: "保险费", v: o.insurance, std: 150 * ppl, how: `150 × ${ppl} 人` },
    ];
    $("#checks").innerHTML = `<div class="muted" style="font-size:11.5px;margin-bottom:8px">测算口径：${basis}</div>` +
      checks.map(({ label, v, std, how }) => {
        const diff = (v || 0) - (std || 0);
        const ok = std !== null && Math.abs(diff) <= Math.max(std * 0.005, 1);
        const tag = std === null ? `<span class="badge b-gray">待核</span>`
          : ok ? `<span class="badge b-green">符合</span>`
            : `<span class="badge b-amber">${diff > 0 ? "超" : "低"} ${money(Math.abs(diff))}</span>`;
        return `<div style="padding:7px 0;border-bottom:1px dashed var(--line-2);font-size:12.5px">
          <div class="flex"><span>${label}</span>${tag}<b class="mono" style="margin-left:auto">${money(v)}</b></div>
          <div class="muted" style="font-size:11px">标准测算：${how}${std === null ? "" : " = " + money(std)}</div>
        </div>`;
      }).join("") + `<div class="risk" style="margin-top:12px"><h5>提示</h5>
      <ul style="padding-left:16px;margin:0"><li>附件18 合计须与附件19 总计、附件13 拨款金额、费用核定表一致。</li>
      <li>培训费如扣证书费 20 元/人，四张表须统一口径。</li>
      <li>平行班共同支出须有书面分摊依据。</li></ul></div>`;
  };
  $$(".fin-input, #f-participants, #f-staff, #f-days, #f-management_rate, [data-paid]").forEach((el) => {
    el.addEventListener("input", update);
    if (el.type === "checkbox") el.addEventListener("change", update);
  });
  $("#claimAll").addEventListener("click", () => {
    const boxes = $$("[data-paid]");
    const all = boxes.every((b) => b.checked);
    boxes.forEach((b) => { b.checked = !all; });
    update();
  });
  update();
  $("#saveFin").addEventListener("click", async () => {
    const o = readForm();
    const res = await api(`/api/projects/${p.code}/finance`, { method: "POST", body: JSON.stringify(o) });
    toast(`已保存，合计 ¥ ${money(res.total)}`, "ok");
    const p2 = await api(`/api/projects/${p.code}`);
    state.current = p2; route();
  });
}

/* ---------------- 开票 ---------------- */
function renderInvoice(p) {
  const inv = p.invoice || {};
  const st = inv.status === "已开票" ? "已开票" : "待开票";
  const tax = Number.isFinite(Number(inv.tax_rate)) ? Number(inv.tax_rate) : policyRate("税费", 0.03);
  const amount = inv.amount ?? p.settlement.total;
  const a2 = (p.materials || []).find((m) => m.def_code === "A2");
  const reported = a2 && a2.status === "已通过";
  const invGroups = {
    INV: (p.files || []).filter((f) => f.def_code === "INV"),
    INV_MAIL: (p.files || []).filter((f) => f.def_code === "INV_MAIL"),
    INV_FORM: (p.files || []).filter((f) => f.def_code === "INV_FORM"),
  };
  $("#panel").innerHTML = `
    <div class="invoice-hero">
      <div>
        <div class="flex wrap" style="gap:9px"><span class="eyebrow">Invoice · 发票开具</span>
          ${st === "已开票" ? `<span class="badge b-green">已开票</span>` : `<span class="badge b-amber">待开票</span>`}
          ${reported ? `<span class="badge b-blue">报送已完成</span>` : `<span class="badge b-gray">报送未完成</span>`}</div>
        <h2>开票与归档</h2>
        <p>整套结算材料报送商务部后，按 3% 简易征收开具发票；在此登记发票号码、金额与开票日期，并上传发票文件。开票操作独立于结算金额，不会改动已保存的结算表。</p>
      </div>
      <div class="invoice-amount">
        <span>应开票价税合计</span>
        <b>¥ ${money(p.settlement.total)}</b>
        <small>${p.settlement.upper}</small>
      </div>
    </div>
    <div class="grid g-2-1 mt16" style="align-items:start">
      <div class="card">
        <div class="card-head"><h3>发票信息</h3><span class="sub">先存草稿，确认开出后再切换为“已开票”</span></div>
        <div class="card-body">
          <div class="inv-state">
            <label class="inv-state-opt ${st === "待开票" ? "on" : ""}">
              <input type="radio" name="invStatus" value="待开票" ${st === "待开票" ? "checked" : ""}>
              <div><b>待开票</b><span>材料已报送，等待开具或录入中</span></div>
            </label>
            <label class="inv-state-opt ${st === "已开票" ? "on" : ""}">
              <input type="radio" name="invStatus" value="已开票" ${st === "已开票" ? "checked" : ""}>
              <div><b>已开票</b><span>发票已开出，号码、日期与文件齐全</span></div>
            </label>
          </div>
          <div class="form-row" style="grid-template-columns:1.4fr 1fr">
            <div class="field"><label>发票号码</label><input id="inv-no" maxlength="60" value="${esc(inv.invoice_no || "")}" placeholder="如：24442000000123456789"></div>
            <div class="field"><label>开票日期</label><input id="inv-date" type="date" value="${esc(inv.invoice_date || "")}"></div>
          </div>
          <div class="form-row" style="grid-template-columns:1.2fr .7fr 1.3fr">
            <div class="field"><label>价税合计（元）</label><input id="inv-amount" type="number" step="0.01" value="${Number(amount) || 0}"></div>
            <div class="field"><label>税率</label><input id="inv-tax" type="text" value="${(tax * 100).toFixed(2).replace(/\.00$/, "")}%" readonly></div>
            <div class="field"><label>发票类型</label><select id="inv-type">
              ${["电子发票（普通发票）", "电子发票（专用发票）", "纸质发票（普通发票）", "纸质发票（专用发票）"].map((x) => `<option ${x === (inv.invoice_type || "电子发票（普通发票）") ? "selected" : ""}>${x}</option>`).join("")}
            </select></div>
          </div>
          <div class="form-row" style="grid-template-columns:1.4fr 1fr">
            <div class="field"><label>购方名称</label><input id="inv-buyer" value="${esc(inv.buyer || "商务部国际商务官员研修学院")}"></div>
            <div class="field"><label>销方名称</label><input id="inv-seller" value="${esc(inv.seller || "中华女子学院")}" readonly></div>
          </div>
          <div class="form-row" style="grid-template-columns:1fr 1.6fr">
            <div class="field"><label>开票人</label><input id="inv-by" maxlength="40" value="${esc(inv.issued_by || "财务老师")}"></div>
            <div class="field"><label>备注</label><input id="inv-note" maxlength="240" value="${esc(inv.note || "")}" placeholder="如：合同编号、项目名称、收款说明"></div>
          </div>
          <div id="invCheck" class="inv-check"></div>
          <div class="flex" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line)">
            <span class="muted" style="font-size:11.5px">保存后立即写入线上，并记入操作日志。</span>
            <button class="btn btn-primary" id="saveInvoice" style="margin-left:auto">${icon("check")}保存开票信息</button>
          </div>
        </div>
      </div>
      <div>
        <div class="card" style="margin-bottom:16px">
          <div class="card-head"><h3>票据领用申请表</h3><span class="sub">财务处模板</span></div>
          <div class="card-body">
            <p style="margin:0;font-size:12px;line-height:1.75;color:var(--ink-2)">领取发票时填写票据领用人、电话、到账时间与到账金额。打印后经部门负责人、财务部门审批并盖章。</p>
            <div class="form-dl">
              <a class="btn btn-primary btn-sm" href="assets/forms/票据领用申请表.docx" download>${icon("down")}下载 Word 模板</a>
              <a class="btn btn-sm" href="assets/forms/票据领用申请表.pdf" target="_blank" rel="noopener">打印 / 查看 PDF</a>
            </div>
            <div class="attach-hint" style="margin-top:8px">模板为空白表，不含填写内容；下载后手写或打印填写。</div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>开票前置</h3></div>
          <div class="card-body">
            <div class="inv-step ${reported ? "done" : ""}"><span>1</span><div><b>报送材料</b><p>${reported ? "盖章报送已完成" : "先在“05 报送与归档”完成 A2 盖章报送"}</p></div></div>
            <div class="inv-step"><span>2</span><div><b>核对结算</b><p>价税合计应与附件18 结算合计一致，当前 ¥ ${money(p.settlement.total)}</p></div></div>
            <div class="inv-step ${st === "已开票" ? "done" : ""}"><span>3</span><div><b>开具并归档</b><p>登记发票号、日期，下载并填写领用申请表，审批盖章后上传</p></div></div>
            ${reported ? "" : `<div class="risk" style="margin-top:12px"><h5>提醒</h5><ul style="padding-left:16px;margin:0"><li>A2“盖章报送”尚未标记为已通过。可以先保存发票草稿，但建议在确认已开票前完成报送。</li></ul></div>`}
          </div>
        </div>
        <div class="card mt16">
          <div class="card-head"><h3>领用与盖章材料</h3><span class="sub" data-inv-total>0 / 3 已上传</span></div>
          <div class="card-body">
            <div class="inv-doc-group">
              <div class="inv-doc-head"><div><b>发票文件</b><span>发票 PDF / OFD / XML 或扫描件</span></div>
                <label class="btn btn-xs btn-soft attach-up">上传<input type="file" multiple data-invup="INV" accept=".pdf,.ofd,.xml,.jpg,.jpeg,.png,.webp,.zip"></label></div>
              <div class="file-list" data-invf="INV"></div>
            </div>
            <div class="inv-doc-group">
              <div class="inv-doc-head"><div><b>邮件审核结果（盖章）</b><span>审核通过邮件截图或 PDF，需加盖公章</span></div>
                <label class="btn btn-xs btn-soft attach-up">上传<input type="file" multiple data-invup="INV_MAIL" accept=".pdf,.jpg,.jpeg,.png,.webp,.eml,.zip"></label></div>
              <div class="file-list" data-invf="INV_MAIL"></div>
            </div>
            <div class="inv-doc-group">
              <div class="inv-doc-head"><div><b>票据领用申请表（盖章）</b><span>审批签字并盖章后的扫描件</span></div>
                <label class="btn btn-xs btn-soft attach-up">上传<input type="file" multiple data-invup="INV_FORM" accept=".pdf,.jpg,.jpeg,.png,.webp,.zip"></label></div>
              <div class="file-list" data-invf="INV_FORM"></div>
            </div>
            <div class="attach-hint">三类材料分别归档，随本班材料包导出；单个文件不超过 8MB。</div>
          </div>
        </div>
      </div>
    </div>`;
  const sel = () => $("input[name=invStatus]:checked")?.value || "待开票";
  const updateInvCheck = () => {
    const amt = Number($("#inv-amount").value || 0);
    const diff = round2(amt - p.settlement.total);
    const no = $("#inv-no").value.trim(), date = $("#inv-date").value;
    $("#invCheck").innerHTML = `
      <div class="inv-check-row"><span>价税合计与结算合计</span>${Math.abs(diff) < 0.01
        ? `<b class="ok">一致 · ¥ ${money(amt)}</b>`
        : `<b class="warn">差 ¥ ${money(Math.abs(diff))}</b>`}</div>
      <div class="inv-check-row"><span>金额大写</span><b>${rmbUpper(amt)}</b></div>
      <div class="inv-check-row"><span>开票要素</span>${no && date ? `<b class="ok">发票号、日期已填</b>` : `<b class="warn">发票号或日期未填</b>`}</div>`;
  };
  $$("input[name=invStatus]").forEach((el) => el.addEventListener("change", () => {
    $$(".inv-state-opt").forEach((x) => x.classList.toggle("on", x.querySelector("input").checked));
  }));
  ["#inv-amount", "#inv-no", "#inv-date"].forEach((s) => $(s).addEventListener("input", updateInvCheck));
  updateInvCheck();
  $("#saveInvoice").addEventListener("click", async () => {
    const status = sel();
    const no = $("#inv-no").value.trim(), date = $("#inv-date").value;
    if (status === "已开票" && (!no || !date)) return toast("已开票必须填写发票号码与开票日期", "err");
    const payload = {
      status, invoice_no: no, invoice_date: date,
      amount: Number($("#inv-amount").value || 0),
      buyer: $("#inv-buyer").value.trim(), seller: $("#inv-seller").value.trim(),
      tax_rate: Number(String($("#inv-tax").value).replace("%", "")) / 100,
      invoice_type: $("#inv-type").value, issued_by: $("#inv-by").value.trim(),
      note: $("#inv-note").value.trim(),
    };
    try {
      await api(`/api/projects/${p.code}/invoice`, { method: "POST", body: JSON.stringify(payload) });
      toast(status === "已开票" ? "已确认开票" : "开票信息已保存", "ok");
      const p2 = await api(`/api/projects/${p.code}`);
      state.current = p2; route();
    } catch (e) { toast(`保存失败：${e.message}`, "err"); }
  });
  const invGroupName = { INV: "发票文件", INV_MAIL: "邮件审核结果", INV_FORM: "票据领用申请表" };
  const drawInvGroup = (code) => {
    const box = $(`[data-invf="${code}"]`);
    if (!box) return;
    const files = invGroups[code] || [];
    box.innerHTML = files.length ? files.map((f) => `<div class="file-item">
        <span class="file-ext">${esc(fileExt(f.filename))}</span>
        <div class="file-name"><b>${esc(f.filename)}</b><span>${fileSize(f.size)} · ${f.created_at.slice(0, 16).replace("T", " ")}</span></div>
        <button class="btn btn-xs file-view" data-invopen="${f.id}" data-name="${esc(f.filename)}" data-mime="${esc(f.mime)}">查看</button>
        <button class="file-x" data-invdel="${f.id}" data-name="${esc(f.filename)}">×</button>
      </div>`).join("") : `<span class="attach-empty">尚未上传。</span>`;
    $$("[data-invopen]", box).forEach((x) => x.addEventListener("click", () => previewAttachment(x.dataset.invopen, x.dataset.name, x.dataset.mime)));
    $$("[data-invdel]", box).forEach((x) => x.addEventListener("click", async () => {
      if (!confirm(`删除「${x.dataset.name}」？`)) return;
      await api(`/api/files/${x.dataset.invdel}`, { method: "DELETE" });
      invGroups[code] = invGroups[code].filter((f) => f.id !== x.dataset.invdel);
      drawAllInv();
      toast(`${invGroupName[code]}已删除`);
    }));
  };
  const drawAllInv = () => {
    Object.keys(invGroups).forEach(drawInvGroup);
    const ready = Object.values(invGroups).filter((list) => list.length).length;
    const tag = $("[data-inv-total]");
    if (tag) tag.textContent = `${ready} / 3 类已上传`;
  };
  drawAllInv();
  $$("[data-invup]").forEach((up) => {
    up.addEventListener("change", async () => {
      if (!up.files || !up.files.length) return;
      const code = up.dataset.invup;
      const picked = Array.from(up.files);
      let saved = 0;
      up.closest(".attach-up").classList.add("is-busy");
      try {
        for (const f of picked) {
          if (f.size > 8 * 1024 * 1024) { toast(`「${f.name}」超过 8MB`, "err"); continue; }
          const fd = new FormData();
          fd.append("file", f); fd.append("stage", "invoice"); fd.append("def_code", code);
          const meta = await api(`/api/projects/${p.code}/files`, { method: "POST", body: fd });
          invGroups[code].unshift(meta); saved++;
        }
        if (saved) toast(`已上传 ${saved} 个${invGroupName[code]}`, "ok");
        drawAllInv();
      } catch (e) { toast(`上传失败：${e.message}`, "err"); }
      finally { up.closest(".attach-up").classList.remove("is-busy"); up.value = ""; }
    });
  });
}


function viewGuide(key) {
  const active = META.stages.some((s) => s.key === key) ? key : META.stages[0].key;
  const idx = META.stages.findIndex((x) => x.key === active);
  const s = META.stages[idx];
  const g = META.guide[active];
  const defs = META.defs.filter((d) => d.stage === active);
  setCrumb("援外工作台 / <b>五阶段指引</b>");
  const nodes = META.stages.map((x, i) => ({
    key: x.key, no: String(i + 1).padStart(2, "0"), title: x.name, window: x.window,
    href: `#/guide/${x.key}`,
  }));
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Financial Process</div>
        <h2>五个阶段，一条主线</h2>
        <p>${esc(g.goal)}</p></div>
      <div class="right"><a class="btn" href="#/flow">八节点全流程 →</a></div>
    </div>
    <div class="card">
      <div class="card-body" style="padding:16px 24px 6px">${tlNav(nodes, active)}</div>
      <div class="tl-detail">
        <div class="tl-main">
          <div class="tl-title"><span class="no">STAGE ${String(META.stages.findIndex((x) => x.key === active) + 1).padStart(2, "0")}</span><span class="big">${esc(s.name)}</span></div>
          <div class="tl-meta"><span>时间窗口 <b>${esc(s.window)}</b></span><span>本阶段材料 <b>${defs.length} 项</b></span><span>必备 <b>${defs.filter((d) => d.required).length} 项</b></span></div>
          <div class="tl-goal"><b>目标</b><br>${esc(g.goal)}</div>
          <div class="step-flow">
            ${g.steps.map((x, i) => `<div class="step-row simple">
              <div class="tm">${String(i + 1).padStart(2, "0")}</div>
              <div class="tx">${esc(x)}</div></div>`).join("")}
          </div>
          <div class="tl-foot">
            ${idx > 0 ? `<a class="btn btn-sm" href="#/flow/${META.stages[idx - 1].key}">← 上一阶段</a>` : ""}
            <span class="sp"></span>
            ${idx < META.stages.length - 1
              ? `<a class="btn btn-sm btn-soft" href="#/flow/${META.stages[idx + 1].key}">下一阶段：${esc(META.stages[idx + 1].name)} →</a>`
              : `<a class="btn btn-sm btn-soft" href="#/flow">对照八节点全流程 →</a>`}
          </div>
        </div>
        <div class="tl-side">
          <div class="side-block"><h4>本阶段交付材料</h4>
            ${defs.map((d) => `<span class="chip ${d.required ? "gold" : ""}">${esc(d.code)} · ${esc(d.name)}</span>`).join("")}
          </div>
          <div class="side-block"><h4>依据</h4><div class="basis">${esc(g.basis)}</div></div>
          <div class="side-block"><h4>易错点</h4>
            <ul class="risk-list" style="margin:0;padding-left:16px;color:#7c6236;font-size:12px;line-height:1.85">
              ${g.risks.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
          </div>
        </div>
      </div>
    </div>`;
}

function viewStandards() {
  setCrumb("援外工作台 / <b>报销口径</b>");
  const list = policyList();
  const groups = [...new Set(list.map((s) => s.group))];
  const src = POLICY?.source === "custom" ? `现行口径 · 最近维护 ${policyUpdated()}` : "默认口径 · 财行〔2021〕16号及学校规定";
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Reimbursement Standards</div>
        <h2>报销口径</h2>
        <p>预算、签收、结算共用一套标准；口径改了，这里和首页速查同步更新。</p></div>
      <div class="right">
        <a class="btn" href="#/tax">${icon("tax")}劳务费税费测算</a>
        <a class="btn" href="#/manual/calibers">口径对照</a>
        <a class="btn btn-gold" href="#/policy">${icon("edit")}维护口径</a>
      </div>
    </div>
    <div class="policy-bar">
      <span class="meta">${src}</span>
      <span class="badge ${POLICY?.source === "custom" ? "b-green" : "b-gold"}">${POLICY?.source === "custom" ? "已维护" : "系统默认"}</span>
      <div class="right"><a class="btn btn-sm" href="#/manual/policies">制度依据 →</a></div>
    </div>
    <div class="point" style="margin:0 0 14px">
      <b>修改边界</b>　口径修改会立即同步到本页与首页速查，并作为新建结算时管理费、税费的默认费率；<b>已保存的班次结算金额不会被追溯改写</b>，需要调整请到对应班级的结算表内修改。
    </div>
    <div class="standards-wrap">
    ${groups.map((g) => `<div class="card" style="margin-bottom:14px">
      <div class="card-head"><h3>${esc(g)}</h3><span class="sub">${list.filter((s) => s.group === g).length} 项</span></div>
      <div class="card-body" style="padding:0"><table class="tbl">
        <thead><tr><th style="width:170px">项目</th><th style="width:40%">标准</th><th>说明</th></tr></thead>
        <tbody>${list.filter((s) => s.group === g).map((s) => `<tr>
          <td><b>${esc(s.item)}</b></td><td class="std-val">${esc(s.standard)}</td><td class="muted">${esc(s.note)}</td></tr>`).join("")}
        </tbody></table></div></div>`).join("")}
    ${lodgingBlock()}
    ${metaTables()}
    ${evidenceBlock()}
    </div>
    ${calcBlock()}`;
  bindStandards();
}

/* 财行〔2021〕16号分档表 */
function metaTables() {
  const t = META?.tables;
  if (!t) return "";
  const card = (tb) => `<div class="card meta-tbl-card">
    <div class="card-head"><h3>${esc(tb.title)}</h3></div>
    <div class="card-body" style="padding:0"><table class="tbl">
      <thead><tr>${tb.cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${tb.rows.map((r) => `<tr>${r.map((c, i) => `<td${i === 0 ? '><b>' : ">"}${esc(c)}${i === 0 ? "</b>" : ""}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div></div>`;
  return [t.trainingFee, t.lodgingRatio].filter(Boolean).map(card).join("");
}

/* 结算材料证据要求（按附件） */
function evidenceBlock() {
  const ev = META?.evidence || [];
  if (!ev.length) return "";
  return `<div class="card" style="margin-bottom:14px">
    <div class="card-head"><h3>结算材料证据要求（按附件）</h3><span class="sub">缺件或口径不符将被退回补正</span></div>
    <div class="card-body">
      <div class="ev-grid">
        ${ev.map((e) => `<div class="ev-item">
          <div class="ev-head"><span class="ev-att">${esc(e.att)}</span><b>${esc(e.title)}</b></div>
          <ul>${e.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        </div>`).join("")}
      </div>
    </div></div>`;
}

/* ---------------- 住宿费标准查询 ---------------- */
const LODGING_ROWS = () => ((window.WB_LODGING || {}).rows || []);
const LOD_DEFAULT = ["北京", "上海", "广州", "深圳", "昆明", "郑州", "安阳", "开封", "洛阳", "景德镇", "婺源", "西安", "杭州", "南京", "成都", "桂林", "张家界"];
/* 常用考察城市 → 所属省份（明细表只到省与省辖市，县级市需回落到省份） */
const LOD_ALIAS = {
  景德镇: "江西", 婺源: "江西", 上饶: "江西", 南昌: "江西", 井冈山: "江西",
  安阳: "河南", 开封: "河南", 洛阳: "河南", 郑州: "河南", 林州: "河南",
  昆明: "云南", 大理: "云南", 丽江: "云南", 西双版纳: "云南",
  桂林: "广西", 南宁: "广西", 阳朔: "广西", 张家界: "湖南", 长沙: "湖南", 韶山: "湖南",
  西安: "陕西", 延安: "陕西", 杭州: "浙江", 嘉兴: "浙江", 义乌: "浙江",
  南京: "江苏", 苏州: "江苏", 扬州: "江苏", 成都: "四川", 都江堰: "四川",
  三亚: "海南", 海口: "海南", 广州: "广东", 中山: "广东", 珠海: "广东",
  厦门: "福建", 福州: "福建", 泉州: "福建", 青岛: "山东", 济南: "山东", 曲阜: "山东",
  大连: "大连", 沈阳: "辽宁", 延吉: "吉林", 哈尔滨: "黑龙江", 大庆: "黑龙江",
  乌鲁木齐: "新疆", 喀什: "新疆", 拉萨: "西藏", 呼和浩特: "内蒙古",
  银川: "宁夏", 西宁: "青海", 兰州: "甘肃", 敦煌: "甘肃", 贵阳: "贵州", 遵义: "贵州",
  武汉: "湖北", 宜昌: "湖北", 合肥: "安徽", 黄山: "安徽", 太原: "山西", 大同: "山西",
  石家庄: "河北", 承德: "河北", 张家口: "河北", 天津: "天津", 重庆: "重庆",
};

function lodgingBlock() {
  const rows = LODGING_ROWS();
  if (!rows.length) return "";
  return `<div class="card" style="margin-bottom:14px" id="lodging-card">
    <div class="card-head"><h3>住宿费标准查询（赴地方·差旅限额）</h3>
      <span class="sub">${rows.length} 条 · 中央和国家机关标准</span>
      <div class="right"><a class="btn btn-sm" href="${libHref("form/差旅住宿费标准明细表（含旺季浮动）.xls")}" download>${icon("down")}标准明细表</a></div></div>
    <div class="card-body">
      <p class="muted" style="margin:0 0 10px">单位：元/人·天。<b>学员一般按「其他人员」</b>限额执行，部级研修班按「部级」；旺季价格按上浮档，须在合同中锁定。京内班次按北京标准（部级 1100 / 司局级 650 / 其他 500）。</p>
      <input id="lod-q" placeholder="输入省份或城市，如：云南 / 三亚 / 景德镇" style="width:100%;max-width:340px;padding:9px 12px;border:1px solid #d8d3c8;border-radius:8px;font-size:14px">
      <div id="lod-out" style="margin-top:12px"></div>
    </div></div>`;
}

function lodRender(q) {
  const box = $("#lod-out");
  if (!box) return;
  const rows = LODGING_ROWS();
  const key = String(q || "").trim();
  let hit;
  if (key) {
    const prov = LOD_ALIAS[key] || (rows.some((r) => r.province === key) ? key : "");
    hit = rows.filter((r) => (r.province + r.area + (r.peakArea || "")).includes(key) || (prov && r.province === prov));
  } else {
    hit = rows.filter((r) => LOD_DEFAULT.some((c) => r.area.includes(c) || r.province === c || LOD_ALIAS[c] === r.province));
  }
  if (!hit.length) { box.innerHTML = `<div class="muted">没有匹配「${esc(key)}」，换个省份或城市名试试。</div>`; return; }
  const shown = hit.slice(0, 40);
  const tip = key && LOD_ALIAS[key] && !hit.some((r) => r.area.includes(key))
    ? `<div class="muted" style="margin-bottom:8px">明细表到省级 / 省辖市，已按「${esc(LOD_ALIAS[key])}」给出适用限额。</div>` : "";
  box.innerHTML = `${tip}<table class="tbl"><thead><tr><th style="width:80px">省份</th><th>城市 / 区域</th>
      <th style="width:80px">部级</th><th style="width:80px">司局级</th><th style="width:90px">其他人员</th><th style="width:150px">旺季与上浮</th></tr></thead>
    <tbody>${shown.map((r) => `<tr>
      <td>${esc(r.province)}</td><td>${esc(r.area)}</td>
      <td>${r.min || "—"}</td><td>${r.bureau || "—"}</td><td><b>${r.other || "—"}</b></td>
      <td class="muted">${r.peakWhen ? `${esc(r.peakArea || "")} ${esc(r.peakWhen)}：${r.peakOther || "—"}` : "—"}</td></tr>`).join("")}
    </tbody></table>${hit.length > shown.length ? `<div class="muted" style="margin-top:8px">共 ${hit.length} 条，仅显示前 ${shown.length} 条，缩小关键词可更精确。</div>` : ""}`;
}

/* ---------------- 零用费 / 中转费 测算 ---------------- */
function calcBlock() {
  const rate = policyRate("零用费", 150);
  return `<div class="card" style="margin-bottom:14px" id="calc-card">
    <div class="card-head"><h3>零用费 / 境外中转费测算</h3><span class="sub">算完直接填借款单与签收单</span></div>
    <div class="card-body">
      <div class="calc-grid">
        <div class="calc-box">
          <b>零用费</b>
          <label>人数 <input id="c-n" type="number" min="0" value="19"></label>
          <label>天数（批准培训天数） <input id="c-d" type="number" min="0" value="14"></label>
          <label>每日标准 <input id="c-r" type="number" min="0" value="${rate}"></label>
          <div class="calc-out" id="c-out"></div>
          <p class="muted">口径：${rate} 元/人/天 × 天数（抵华当日一般不计）。金额须与借款单、附件5、附件18 一致。</p>
        </div>
        <div class="calc-box">
          <b>境外中转费</b>
          <label>人数 <input id="t-n" type="number" min="0" value="5"></label>
          <label>中转时长（小时，可填小数） <input id="t-h" type="number" min="0" step="0.5" value="7"></label>
          <div class="calc-out" id="t-out"></div>
          <p class="muted">规则：单程中转 >6 小时或累计 >8 小时才发，1,400 元/人；未达时长记 0（39 期 4 小时 40 分记 0 元）。同一人多次中转按一次计。</p>
        </div>
      </div>
    </div></div>`;
}

function calcRender() {
  const n = Math.max(0, Number($("#c-n")?.value || 0));
  const d = Math.max(0, Number($("#c-d")?.value || 0));
  const r = Math.max(0, Number($("#c-r")?.value || 0));
  const cn = Math.max(0, Number($("#t-n")?.value || 0));
  const th = Number($("#t-h")?.value || 0);
  const f = (x) => x.toLocaleString("zh-CN");
  if ($("#c-out")) $("#c-out").innerHTML = `<b>${f(r)} × ${f(n)} 人 × ${f(d)} 天 = ${f(r * n * d)} 元</b><span class="muted">（人均 ${f(r * d)} 元）</span>`;
  if ($("#t-out")) {
    const ok = th > 6;
    const amt = ok ? 1400 * cn : 0;
    $("#t-out").innerHTML = ok
      ? `<b>${f(cn)} 人 × 1,400 元 = ${f(amt)} 元</b><span class="muted">（${th} 小时，已达发放条件）</span>`
      : `<b>0 元</b><span class="muted">（${th} 小时未超 6 小时，不予发放）</span>`;
  }
}

function bindStandards() {
  const q = $("#lod-q");
  if (q) { lodRender(""); q.addEventListener("input", () => lodRender(q.value)); }
  ["c-n", "c-d", "c-r", "t-n", "t-h"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", calcRender);
  });
  if (document.getElementById("c-out")) calcRender();
}

/* ---------------- 劳务报酬税费测算 ----------------
   口径母本：《劳务报酬税费测算表（2026-11 版）》。
   正向：约定含税（开票 / 入账）金额 → 到手；反向：约定到手 → 应开票金额。
   算法与母本逐格一致：先剥离增值税，再算城建与附加，然后
   「先减费用、再减附加」得应纳税所得额，最后套三级预扣率。 */
const TAX_DEFAULT = { v: 0.01, city: 0.07, half: 0.5, thr: 1000, exemp: 100000, ded: 1, pay: 1 };
const TAX_AMTS = [800, 1000, 2000, 3000, 4000, 6000, 8000, 12000, 20000, 50000];
const TAX_CHIPS = [
  ["中文正高 · 半天", 4000], ["中文副高 · 半天", 2000], ["英文授课 · 半天", 4000],
  ["翻译 · 半天", 1125], ["讲座 · 2 学时", 2000],
];

function taxP() {
  const num = (id, d) => {
    const el = document.getElementById(id);
    const v = el ? Number(el.value) : NaN;
    return Number.isFinite(v) ? v : d;
  };
  return {
    v: num("tx-v", TAX_DEFAULT.v), city: num("tx-city", TAX_DEFAULT.city), half: num("tx-half", TAX_DEFAULT.half),
    thr: num("tx-thr", TAX_DEFAULT.thr), exemp: num("tx-exemp", TAX_DEFAULT.exemp),
    ded: num("tx-ded", TAX_DEFAULT.ded), pay: num("tx-pay", TAX_DEFAULT.pay),
  };
}
const taxRateOf = (X) => (X <= 20000 ? 0.2 : X <= 50000 ? 0.3 : 0.4);
const taxQuickOf = (X) => (X <= 20000 ? 0 : X <= 50000 ? 2000 : 7000);

/* 正向：给定含税金额 */
function taxFwd(T, P) {
  if (!(T > 0)) return null;
  const nominal = round2(T / (1 + P.v));
  const B = nominal >= P.thr ? nominal : T;          // 未达起征点：不剥离增值税
  const V = round2(T - B);
  const cityDue = round2(V * P.city);
  const cityCut = round2(cityDue * (1 - P.half));
  const cityPaid = round2(cityDue - cityCut);
  const edu = B > P.exemp ? round2(V * 0.03 * (1 - P.half)) : 0;
  const ledu = B > P.exemp ? round2(V * 0.02 * (1 - P.half)) : 0;
  const sur = round2(V + cityPaid + edu + ledu);
  const dedSur = P.ded ? round2(cityPaid + edu + ledu) : 0;
  const fee = B > 4000 ? round2(B * 0.2) : 800;
  const income = round2(B - fee);
  const X = Math.max(0, round2(income - dedSur));
  const rate = taxRateOf(X), quick = taxQuickOf(X);
  const it = Math.max(0, round2(X * rate - quick));
  const net = round2(T - sur - it);
  const cash = P.pay === 1 ? net : round2(net + sur);
  return { T, B, V, cityDue, cityCut, cityPaid, edu, ledu, sur, dedSur, fee, income, X, rate, quick, it, net, cash };
}

/* 反向：给定到手金额，反解应开票金额（代数解，与母本辅助区同式） */
function taxRev(N, P) {
  if (!(N > 0)) return null;
  const e1 = P.city * (1 - P.half);
  const e2 = e1 + 0.05 * (1 - P.half);
  const critB = (1 - 0.2) * (4000 - 4000 * P.v * e1) + 800 * 0.2;
  const critC = 20000 / (0.8 - P.v * e1) * (1 - P.v * e1) - 20000 * 0.2;
  const critD = 50000 / (0.8 - P.v * e1) * (1 - P.v * e1) - (50000 * 0.3 - 2000);
  const n = N <= 800 ? 1 : N <= critB ? 2 : N <= critC ? 3 : N <= critD ? 4 : 5;
  const b1 = (N - 800 * 0.2) / ((1 - 0.2) * (1 - P.v * e1));
  const b2 = (N - 800 * 0.2) / (1 - 0.2);
  const rate = n <= 3 ? 0.2 : n === 4 ? 0.3 : 0.4;
  const quick = n === 3 ? 0 : n === 4 ? 2000 : n === 5 ? 7000 : 0;
  const b3 = (N - quick) / (1 - 0.8 * rate - P.v * e1 * (1 - rate));
  const b4 = (N - quick) / (1 - 0.8 * rate - P.v * e2 * (1 - rate));
  const B = round2(n === 1 ? N : n === 2 ? (b1 >= P.thr ? b1 : b2) : (b3 > P.exemp ? b4 : b3));
  const V0 = B >= P.thr ? round2(B * P.v) : 0;
  const T0 = round2(B + V0);
  /* 代数解只到分位，个别金额会差 1 分；用正向公式在 ±0.04 元内回代校准，
     保证「应开票金额」与「到手验算」两栏自洽（也保证正反向互换不漂移）。 */
  let picked = null;
  for (let k = -4; k <= 4; k++) {
    const T = round2(T0 + k * 0.01);
    if (!(T > 0)) continue;
    const c = taxFwd(T, P);
    const d = Math.abs(c.net - N);
    if (!picked || d < picked.d - 1e-9) picked = { d, c };
    if (d < 0.005) break;
  }
  return { ...picked.c, N, n };
}

function taxSelect(v, text, cur) {
  return `<option value="${v}"${Number(cur) === Number(v) ? " selected" : ""}>${text}</option>`;
}

function viewTax() {
  setCrumb("援外工作台 / <b>劳务费税费测算</b>");
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("wb_tax") || "{}") || {}; } catch (e) { saved = {}; }
  const p = { ...TAX_DEFAULT, ...saved };
  const pct = (x) => (x * 100).toFixed(2) + "%";
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Labor Remuneration · Tax</div>
        <h2>劳务费税费测算</h2>
        <p>授课费、翻译费、评审费、咨询费等按“劳务报酬所得”代扣时，一算三清：<b>应开票金额、个人到手、企业实付现金</b>。正向算到手，反向由到手反解开票额。</p></div>
      <div class="right">
        <a class="btn" href="${libHref("form/劳务报酬税费测算表（2026-11版）.xlsx")}" download>${icon("down")}同名 Excel 测算表</a>
        <button class="btn btn-ghost" id="taxReset">恢复默认参数</button>
      </div>
    </div>
    <div class="point" style="margin:0 0 14px">
      <b>母本口径</b>　依据财政部·税务总局公告 2026 年第 28 号（2026-11-01 起施行）：增值税小规模纳税人减按 1%、按次起征点 1,000 元；
      城建税 7%/5%/1% 并享“六税两费”减半；单笔不含税 ≤10 万元，教育费附加 3%、地方教育附加 2% 免征；
      个税按劳务报酬预扣率三级（20%/30%/40%，速算扣除 0/2,000/7,000）。
    </div>

    <div class="card" style="margin-bottom:14px">
      <div class="card-head"><h3>参数设置</h3><span class="sub">只影响本页测算，自动记住；与全站「报销口径」互不覆盖</span>
        <div class="right"><span class="badge b-gray">现行组合：增值税 ${pct(p.v)} · 城建 ${pct(p.city)} · 附加${p.half === 0.5 ? "减半" : "全额"}</span></div></div>
      <div class="card-body">
        <div class="form-row" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          <div class="field"><label>增值税征收率</label><select class="txp" id="tx-v">
            ${taxSelect(0.01, "1% · 小规模减征（推荐）", p.v)}${taxSelect(0.03, "3% · 放弃减征", p.v)}</select></div>
          <div class="field"><label>城建税税率</label><select class="txp" id="tx-city">
            ${taxSelect(0.07, "7% · 市区", p.city)}${taxSelect(0.05, "5% · 县城、镇", p.city)}${taxSelect(0.01, "1% · 其他", p.city)}</select></div>
          <div class="field"><label>“六税两费”</label><select class="txp" id="tx-half">
            ${taxSelect(0.5, "减半 50%（自然人可享）", p.half)}${taxSelect(1, "不减 100%", p.half)}</select></div>
          <div class="field"><label>增值税按次起征点（元）</label><input class="txp" id="tx-thr" type="number" value="${p.thr}"></div>
          <div class="field"><label>附加税费免征额（元）</label><input class="txp" id="tx-exemp" type="number" value="${p.exemp}"></div>
          <div class="field"><label>个税中扣减附加</label><select class="txp" id="tx-ded">
            ${taxSelect(1, "是 · 收入额再减已缴附加", p.ded)}${taxSelect(0, "否 · 仅减除费用", p.ded)}</select></div>
          <div class="field"><label>增值税及附加谁缴</label><select class="txp" id="tx-pay">
            ${taxSelect(1, "企业代扣代缴", p.pay)}${taxSelect(2, "自然人已自行缴纳", p.pay)}</select></div>
        </div>
        <p class="muted" style="margin:0;font-size:11.5px">起征点按“不含税销售额”判断：含税 ÷(1+征收率) 后仍不足 1,000 元的，整笔免增值税。附加免征额按单笔不含税收入判断。</p>
      </div>
    </div>

    <div class="grid" style="grid-template-columns:1fr 1fr;margin-bottom:14px" id="taxGrid">
      <div class="card">
        <div class="card-head"><h3>① 约定税前（开票 / 入账金额）</h3><span class="sub">合同或发票写的是含税总额</span></div>
        <div class="card-body">
          <div class="tax-in">
            <div class="field"><label>含税劳务报酬（元）</label><input id="tx-in" type="number" min="0" step="0.01" value="4000"></div>
          </div>
          <div class="tax-chips">${TAX_CHIPS.map(([t, v]) => `<button class="tax-chip" data-txamt="${v}">${t} · ${money0(v)}</button>`).join("")}</div>
          <div id="tx-fwd-kpi"></div>
          <div class="tbl-wrap"><table class="tbl tax-tbl">
            <thead><tr><th>项目</th><th style="width:120px">金额（元）</th><th>计算说明</th></tr></thead>
            <tbody id="tx-fwd-tbl"></tbody></table></div>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>② 约定税后（个人到手）</h3><span class="sub">只谈“老师拿多少”，反解应开票额</span></div>
        <div class="card-body">
          <div class="tax-in">
            <div class="field"><label>个人到手金额（元）</label><input id="tx-net" type="number" min="0" step="0.01" value="3000"></div>
          </div>
          <div class="tax-chips">${[800, 2000, 3000, 5000, 10000, 20000].map((v) => `<button class="tax-chip" data-txnet="${v}">到手 ${money0(v)}</button>`).join("")}</div>
          <div id="tx-rev-kpi"></div>
          <div class="tbl-wrap"><table class="tbl tax-tbl">
            <thead><tr><th>项目</th><th style="width:120px">金额（元）</th><th>计算说明</th></tr></thead>
            <tbody id="tx-rev-tbl"></tbody></table></div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px">
      <div class="card-head"><h3>③ 金额速查（按当前参数）</h3><span class="sub">同一人同月多次支付须合并为一次预扣，别按每笔分开算</span></div>
      <div class="card-body" style="padding:0">
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>含税金额</th><th class="num">不含税收入</th><th class="num">增值税及附加</th>
            <th class="num">个人所得税</th><th class="num">个人到手</th><th class="num">综合税负</th></tr></thead>
          <tbody id="tx-quick"></tbody></table></div>
      </div>
    </div>

    <div class="grid" style="grid-template-columns:1fr 1fr">
      <div class="card">
        <div class="card-head"><h3>怎么用 · 填写说明</h3><span class="sub">照着做就不会错</span></div>
        <div class="card-body"><ol class="tax-note">
          <li><b>先定场景</b>：合同、发票或入账写的是<b>含税总额</b> → 用左栏①；只跟老师谈定<b>到手多少</b> → 用右栏②，反解出应开票金额再走代开。</li>
          <li><b>金额性质</b>：这里的“劳务报酬”指校外个人（专家、译员、评委、咨询人）提供劳务的所得，不含本校在职人员工资、也不含按“工资薪金”申报的部分。</li>
          <li><b>增值税</b>：自然人代开，按次（日）不含税销售额 ≥1,000 元才征；享受小规模 1% 减征的选 1%，放弃减征按 3%。</li>
          <li><b>附加税费</b>：城建税随增值税附征，市区 7%、县城与镇 5%、其他 1%，并享“六税两费”减半；单笔不含税 ≤10 万元时，教育费附加与地方教育附加免征。</li>
          <li><b>个税顺序</b>：以不含税收入为计税基础 → 收入 ≤4,000 元减 800 元、＞4,000 元减 20% 费用 → 再减可扣除的附加税费 → 查三级预扣率（X≤2 万 20%、2–5 万 30% 速算 2,000、＞5 万 40% 速算 7,000）。<b>顺序反了，税额必错。</b></li>
          <li><b>两种缴税方式</b>：企业代扣代缴、或自然人代开时自缴，只改变现金由谁经手，<b>个人净到手完全相同</b>；填报销单时按实际方式选。</li>
          <li><b>与费用标准分开看</b>：课时费标准（中文正高 1,000 元/学时、副高 500 元/学时、英文副高及以上 1,000 元/学时，每半天按 4 学时）解决“付多少”，本页解决“扣多少、到手多少”，两者不能互相替代。</li>
          <li><b>预扣不等于最终税负</b>：年度汇算时劳务报酬并入综合所得，多退少补；本页结果用于付款当时做账与告知本人。</li>
        </ol></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>常见退回 · 口径要点</h3><span class="sub">财务审核最常卡住的几处</span></div>
        <div class="card-body"><ul class="tax-note">
          <li><b>把含税额直接当应纳税所得额</b>：未先剥离增值税，个税会算高；反过来只扣增值税不扣附加，会算低。</li>
          <li><b>起征点用含税金额判断</b>：应按 “含税 ÷(1+征收率)” 后的不含税额判断，临界值附近最容易出错。</li>
          <li><b>同一人同月多笔</b>：劳务报酬按“每次”预扣，同一项目连续性收入以一个月为一次，须合并计算，不能拆单规避。</li>
          <li><b>发票备注</b>：代开发票环节不征个税，发票备注栏须注明“个人所得税由支付方依法代扣代缴”，否则结算时会被要求补充说明。</li>
          <li><b>签字与附件</b>：劳务费发放表须本人签字（或电子签），附身份证号、银行卡号、开票信息；与课时统计表、翻译工作量表一一对应。</li>
          <li><b>外币或境外个人</b>：涉及税收协定、外币折算的，不适用本页简化口径，须先与学校财务处确认。</li>
          <li><b>本页不含</b>：学校内部劳务审批流程、政府采购与合同签订、以及“工资薪金”口径的个税计算。</li>
        </ul></div>
      </div>
    </div>`;

  const bindTax = () => {
    $$(".txp").forEach((el) => {
      el.addEventListener("input", () => { taxSave(); taxRender(); });
      el.addEventListener("change", () => { taxSave(); taxRender(); });
    });
    const inEl = $("#tx-in");
    if (inEl) inEl.addEventListener("input", taxRender);
    const netEl = $("#tx-net");
    if (netEl) netEl.addEventListener("input", taxRender);
    $$("[data-txamt]").forEach((b) => b.addEventListener("click", () => {
      if (inEl) { inEl.value = b.dataset.txamt; taxRender(); }
    }));
    $$("[data-txnet]").forEach((b) => b.addEventListener("click", () => {
      if (netEl) { netEl.value = b.dataset.txnet; taxRender(); }
    }));
    const rs = $("#taxReset");
    if (rs) rs.addEventListener("click", () => {
      try { localStorage.removeItem("wb_tax"); } catch (e) {}
      viewTax();
    });
    taxRender();
  };
  bindTax();
}

function taxSave() {
  try { localStorage.setItem("wb_tax", JSON.stringify(taxP())); } catch (e) {}
}

function taxRender() {
  const P = taxP();
  const pct = (x) => (x * 100).toFixed(2) + "%";
  const fT = Math.max(0, Number($("#tx-in")?.value || 0));
  const fN = Math.max(0, Number($("#tx-net")?.value || 0));
  const f = taxFwd(fT, P);
  const r = taxRev(fN, P);
  const row = (k, v, note, cls = "") => `<tr class="${cls}"><td>${k}</td><td class="num">${v}</td><td class="muted">${note}</td></tr>`;
  const kpi = (cells) => `<div class="tax-kpi">${cells.map(([k, v, n]) => `<div><div class="k">${k}</div><div class="v">${v}</div><div class="n">${n}</div></div>`).join("")}</div>`;

  const k1 = $("#tx-fwd-kpi");
  if (k1) {
    if (!f) k1.innerHTML = `<div class="empty" style="padding:18px 0">输入含税金额后自动测算</div>`;
    else k1.innerHTML = kpi([
      ["个人到手", money(f.net), `综合税负 ${pct((f.T - f.net) / f.T)}`],
      ["增值税及附加", money(f.sur), `增值税 ${money(f.V)}`],
      ["企业实付现金", money(f.cash), P.pay === 1 ? "代扣后付给本人" : "个人自缴附加后余额"],
    ]);
  }
  const t1 = $("#tx-fwd-tbl");
  if (t1) {
    if (!f) t1.innerHTML = `<tr><td colspan="3" class="muted">等待输入</td></tr>`;
    else t1.innerHTML = [
      row("不含增值税收入 B", money(f.B), `含税 ${money(f.T)} ÷ (1+${pct(P.v)})；未达起征点则不剥离增值税`),
      row("增值税 V", money(f.V), `含税 − 不含税；按次不含税 < ${money0(P.thr)} 元免征`),
      row("城建税 · 应纳", money(f.cityDue), `增值税 × ${pct(P.city)}`),
      row("城建税 · 减免", money(f.cityCut), `“六税两费”减 ${pct(1 - P.half)}`),
      row("城建税 · 实缴", money(f.cityPaid), "应纳 − 减免（分步取整后相减）"),
      row("教育费附加", money(f.edu), f.B > P.exemp ? `增值税 × 3% × ${pct(1 - P.half)}` : `不含税收入未超 ${money0(P.exemp)} 元，免征`),
      row("地方教育附加", money(f.ledu), f.B > P.exemp ? `增值税 × 2% × ${pct(1 - P.half)}` : `不含税收入未超 ${money0(P.exemp)} 元，免征`),
      row("增值税及附加合计", money(f.sur), "增值税 + 城建实缴 + 教育费附加 + 地方教育附加", "tot"),
      row("其中：可抵减个税的附加", money(f.dedSur), P.ded ? "已缴附加在收入额中扣除" : "按本地口径选择不扣减，本项记 0"),
      row("减除费用", money(f.fee), f.B > 4000 ? "不含税收入 > 4,000 元，按 20% 减除" : "不含税收入 ≤ 4,000 元，定额减 800 元"),
      row("应纳税所得额 X", money(f.X), "收入额 − 可抵减附加；负数按 0 计", "tot"),
      row("预扣率 / 速算扣除", `${pct(f.rate)} / ${money0(f.quick)}`, "X ≤ 2 万 20%；2–5 万 30% 速算 2,000；> 5 万 40% 速算 7,000"),
      row("个人所得税", money(f.it), "X × 预扣率 − 速算扣除数", "tot"),
      row("个人实际到手", money(f.net), "含税 − 增值税及附加 − 个人所得税", "hi"),
      row("企业实际支付现金", money(f.cash), P.pay === 1 ? "企业代扣代缴：等于个人到手" : "自然人自缴：到手 + 增值税及附加"),
    ].join("");
  }

  const k2 = $("#tx-rev-kpi");
  if (k2) {
    if (!r) k2.innerHTML = `<div class="empty" style="padding:18px 0">输入到手金额后自动反解</div>`;
    else k2.innerHTML = kpi([
      ["应开票 / 入账金额", money(r.T), `含税价，对应第 ${r.n} 档`],
      ["增值税及附加", money(r.sur), `增值税 ${money(r.V)}`],
      ["个人所得税", money(r.it), `预扣率 ${pct(r.rate)}`],
    ]);
  }
  const t2 = $("#tx-rev-tbl");
  if (t2) {
    if (!r) t2.innerHTML = `<tr><td colspan="3" class="muted">等待输入</td></tr>`;
    else {
      const diff = round2(r.net - r.N);
      t2.innerHTML = [
        row("应开票 / 入账金额（含税）", money(r.T), "不含税收入 + 增值税（反解结果）", "hi"),
        row("不含增值税收入 B", money(r.B), "由到手额代数反解，已按档位与起征点校核"),
        row("增值税", money(r.V), r.B >= P.thr ? `不含税 × ${pct(P.v)}` : `未达 ${money0(P.thr)} 元起征点，免征`),
        row("城建税 · 实缴", money(r.cityPaid), `应纳 ${money(r.cityDue)} − 减免 ${money(r.cityCut)}`),
        row("教育费附加 + 地方教育附加", money(round2(r.edu + r.ledu)), r.B > P.exemp ? "两项合计 5% × 减征系数" : "未超免征额，免征"),
        row("增值税及附加合计", money(r.sur), "增值税 + 城建实缴 + 教育费附加 + 地方教育附加", "tot"),
        row("减除费用", money(r.fee), r.B > 4000 ? "不含税收入 > 4,000 元，按 20% 减除" : "定额减 800 元"),
        row("应纳税所得额 X", money(r.X), "收入额 − 可抵减附加", "tot"),
        row("个人所得税", money(r.it), `X × ${pct(r.rate)} − ${money0(r.quick)}`, "tot"),
        row("到手验算", money(r.net), diff === 0 ? "与输入一致 ✓" : `与输入相差 ${money(diff)} 元，请核对参数`),
        row("企业实际支付现金", money(r.cash), P.pay === 1 ? "企业代扣代缴：等于个人到手" : "自然人自缴：到手 + 增值税及附加"),
      ].join("");
    }
  }

  const q = $("#tx-quick");
  if (q) {
    q.innerHTML = TAX_AMTS.map((amt) => {
      const x = taxFwd(amt, P);
      return `<tr><td><b>${money(amt)}</b></td><td class="num">${money(x.B)}</td><td class="num">${money(x.sur)}</td>
        <td class="num">${money(x.it)}</td><td class="num"><b>${money(x.net)}</b></td>
        <td class="num">${((amt - x.net) / amt * 100).toFixed(2)}%</td></tr>`;
    }).join("");
  }
}

/* ---------------- 口径维护 ---------------- */
let POLICY_DRAFT = [];

function collectPolicyDraft() {
  return $$(".pol-row[data-i]").map((row) => ({
    group: row.dataset.group,
    item: row.querySelector(".pol-input.item")?.value.trim() || "",
    standard: row.querySelector(".pol-input.std")?.value.trim() || "",
    note: row.querySelector(".pol-input.note")?.value.trim() || "",
  })).filter((r) => r.item || r.standard);
}

function viewPolicy() {
  setCrumb("援外工作台 / <b>维护报销口径</b>");
  if (POLICY_DRAFT.length === 0) {
    POLICY_DRAFT = policyList().map((s) => ({ group: s.group, item: s.item, standard: s.standard, note: s.note || "" }));
  }
  const groups = [...new Set([...POLICY_DRAFT.map((s) => s.group), ...(META.standards || []).map((s) => s.group)])];
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Policy Maintenance</div>
        <h2>维护报销口径</h2>
        <p>点击文字即可修改，按现行文件更新标准与说明，保存后立即对全站生效。</p></div>
      <div class="right">
        <a class="btn" href="#/standards">取消</a>
        <button class="btn btn-gold" id="savePolicy">${icon("check")}保存并发布</button>
      </div>
    </div>
    <div class="policy-bar">
      <span class="meta">${POLICY?.source === "custom" ? `最近维护 <b>${policyUpdated()}</b> · ${esc(POLICY.updated_by || "财务老师")}` : "当前使用系统默认口径，尚未维护"}</span>
      <div class="right">
        <button class="btn btn-sm" id="loadDefault">载入默认值</button>
      </div>
    </div>
    <div class="point" style="margin:0 0 14px">
      <b>发布前请核对</b>　① 金额单位与计算基数（元/人/天、元/学时、%）；② 说明栏写清适用条件；③ 修改仅影响展示与新建结算的默认费率，已保存金额不变。
    </div>
    ${groups.map((g) => `<div class="card pol-card">
      <div class="card-head"><h3>${esc(g)}</h3><span class="sub">${POLICY_DRAFT.filter((s) => s.group === g).length} 条</span>
        <div class="right"><button class="btn btn-sm" data-add="${esc(g)}">＋ 增加一条</button></div></div>
      <div class="pol-rows">
        <div class="pol-row head"><span>项目</span><span>标准 / 口径</span><span>说明</span><span></span></div>
        ${POLICY_DRAFT.filter((s) => s.group === g).map((s) => {
          const i = POLICY_DRAFT.indexOf(s);
          return `<div class="pol-row" data-i="${i}" data-group="${esc(s.group)}">
            <input class="pol-input item" value="${esc(s.item)}" placeholder="项目名称">
            <input class="pol-input std" value="${esc(s.standard)}" placeholder="如 450 元/人/天">
            <input class="pol-input note" value="${esc(s.note)}" placeholder="适用条件 / 备注">
            <button class="pol-del" data-del="${i}" title="删除这一条">×</button>
          </div>`;
        }).join("")}
      </div>
    </div>`).join("")}`;

  $$("[data-add]").forEach((b) => b.addEventListener("click", () => {
    POLICY_DRAFT = collectPolicyDraft();
    POLICY_DRAFT.push({ group: b.dataset.add, item: "", standard: "", note: "" });
    viewPolicy();
  }));
  $$("[data-del]").forEach((b) => b.addEventListener("click", () => {
    POLICY_DRAFT = collectPolicyDraft();
    POLICY_DRAFT.splice(Number(b.dataset.del), 1);
    viewPolicy();
  }));
  $("#loadDefault").addEventListener("click", () => {
    POLICY_DRAFT = (META.standards || []).map((s) => ({ ...s, note: s.note || "" }));
    viewPolicy();
    toast("已载入默认口径，保存后生效");
  });
  $("#savePolicy").addEventListener("click", async () => {
    const rows = collectPolicyDraft().filter((r) => r.item && r.standard);
    if (!rows.length) return toast("至少保留一条有效口径", "err");
    const btn = $("#savePolicy");
    btn.disabled = true;
    try {
      const saved = await api("/api/policy", { method: "PUT", body: JSON.stringify({ standards: rows }) });
      POLICY = saved;
      POLICY_DRAFT = [];
      toast("口径已发布", "ok");
      location.hash = "#/standards";
    } catch (e) {
      toast("保存失败：" + e.message, "err");
      btn.disabled = false;
    }
  });
}

/* ---------------- 全流程时间轴 ---------------- */
const MANUAL_SUB = [
  { k: "budget", n: "预算怎么做" },
  { k: "declare", n: "预算怎么报" },
  { k: "forms", n: "表单与勾稽" },
  { k: "calibers", n: "口径对照" },
  { k: "timeline", n: "时间节点" },
  { k: "rejects", n: "退回原因" },
  { k: "policies", n: "制度依据" },
];

function viewManual(tab) {
  const M = META.manual;
  const procs = M.process;
  const isProc = !tab || procs.some((p) => p.key === tab);
  const active = procs.some((p) => p.key === tab) ? tab : procs[0].key;
  setCrumb("援外工作台 / <b>全流程时间轴</b>");
  const nodes = procs.map((p, i) => ({
    key: p.key, no: String(i + 1).padStart(2, "0"), title: p.name, window: p.time, href: `#/manual/${p.key}`,
  }));
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Annual Cycle</div>
        <h2>从项目批复到财务卷归档</h2>
        <p>8 个节点 · 点任一节点看：什么时候做、谁主责、按什么步骤做、交什么、哪里容易错</p></div>
      <div class="right"><a class="btn btn-gold" href="#/budget">${icon("money")}预算测算</a></div>
    </div>
    <div class="flex wrap" style="gap:7px;margin-bottom:18px">
      <a class="btn btn-sm ${isProc ? "btn-soft" : ""}" href="#/flow">八节点全流程</a>
      ${MANUAL_SUB.map((t) => `<a class="btn btn-sm ${t.k === tab ? "btn-soft" : ""}" href="#/manual/${t.k}">${t.n}</a>`).join("")}
    </div>
    ${isProc ? manualProcCard(active) : `<div id="mbody">${renderManualBody(tab, M)}</div>`}`;
}

function renderManualBody(tab, M) {
  if (tab === "budget") return manualBudget(M);
  if (tab === "declare") return manualDeclare(M);
  if (tab === "forms") return manualForms(M);
  if (tab === "calibers") return manualCalibers(M);
  if (tab === "timeline") return manualTimeline(M);
  if (tab === "rejects") return manualRejects(M);
  if (tab === "policies") return manualPolicies(M);
  return manualProcCard(M.process[0].key);
}

function manualProcCard(activeKey) {
  const M = META.manual;
  const idx = Math.max(0, M.process.findIndex((p) => p.key === activeKey));
  const p = M.process[idx];
  const nodes = M.process.map((x, i) => ({
    key: x.key, no: String(i + 1).padStart(2, "0"), title: x.name, window: x.time, href: `#/manual/${x.key}`,
  }));
  return `
    <div class="card">
      <div class="card-body" style="padding:16px 24px 4px">${tlNav(nodes, p.key)}</div>
      <div class="tl-detail">
        <div class="tl-main">
          <div class="tl-title"><span class="no">STEP ${String(idx + 1).padStart(2, "0")} / ${String(M.process.length).padStart(2, "0")}</span><span class="big">${esc(p.name)}</span></div>
          <div class="tl-meta"><span>时间窗口 <b>${esc(p.time)}</b></span></div>
          <div class="flex wrap" style="gap:6px;margin-top:10px;font-size:11.5px;color:var(--ink-3)">
            <span style="letter-spacing:.06em">责任分工</span>
            ${p.owner.split("｜").map((o) => `<span class="chip" style="margin:0">${esc(o)}</span>`).join("")}
          </div>
          <div class="tl-goal"><b>目标</b><br>${esc(p.goal)}</div>
          <div class="step-flow">
            ${p.steps.map((s, i) => `<div class="step-row">
              <div class="tm">${String(i + 1).padStart(2, "0")}</div>
              <div class="tx"><b>${esc(s.t)}</b>${esc(s.d)}</div></div>`).join("")}
          </div>
          <div class="tl-foot">
            ${idx > 0 ? `<a class="btn btn-sm" href="#/manual/${M.process[idx - 1].key}">← ${esc(M.process[idx - 1].name)}</a>` : ""}
            <span class="sp"></span>
            ${idx < M.process.length - 1
              ? `<a class="btn btn-sm btn-soft" href="#/manual/${M.process[idx + 1].key}">下一步：${esc(M.process[idx + 1].name)} →</a>`
              : `<a class="btn btn-sm btn-soft" href="#/flow">回到第 1 个节点</a>`}
          </div>
        </div>
        <div class="tl-side">
          <div class="side-block"><h4>节点速览</h4>
            <div class="stat-line">
              <div><span>关键动作</span><b>${p.steps.length} 步</b></div>
              <div><span>前置输入</span><b>${p.inputs.length} 项</b></div>
              <div><span>交付物</span><b>${p.outputs.length} 项</b></div>
            </div>
          </div>
          <div class="side-block"><h4>前置输入</h4>
            ${p.inputs.map((x) => `<span class="chip">${esc(x)}</span>`).join("")}</div>
          <div class="side-block"><h4>交付物</h4>
            ${p.outputs.map((x) => `<span class="chip blue">${esc(x)}</span>`).join("")}</div>
          <div class="side-block"><h4>依据</h4><div class="basis">${esc(p.basis)}</div></div>
          <div class="side-block"><h4>易错点</h4>
            <ul style="margin:0;padding-left:16px;color:#7c6236;font-size:12px;line-height:1.85">
              ${p.risks.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>
        </div>
      </div>
    </div>
    ${idx === M.process.length - 1 ? archiveCard() : ""}`;
}

function archiveCard() {
  return `<div class="card mt16"><div class="card-head"><h3>按班建档目录</h3>
      <span class="sub">与本地“预算表 / 信息表-保险、酒店、接送机 / 报销 / 套表”实际结构一致</span></div>
    <div class="card-body"><div class="grid g3">
      ${[
        ["01_预算", "预算表（含测算过程）、四签页、平行班分摊说明"],
        ["02_合同采购", "京内酒店、京外酒店、用车、翻译、摄像、物资合同与比价"],
        ["03_学员信息", "学员信息表、护照页、保险保单与投保清单、住宿名单、接送机表"],
        ["04_执行记录", "签收单、记账明细、用车表、日程、变更单与批复"],
        ["05_报销票据", "机票行程单、住宿发票、租车发票、礼品发票、宴请菜单与发票"],
        ["06_结算套表", "附件1/3/4/5/6/9/10/13/17/18/19、费用核定表、校内决算表"],
        ["07_报送归档", "盖章扫描件、报送回执、系统截图、财务卷目录"],
      ].map(([n, d]) => `<div style="border:1px solid var(--line);border-radius:12px;padding:12px 14px">
        <b style="font-size:12px;color:var(--brass);letter-spacing:.06em">${n}</b>
        <div class="muted" style="font-size:11.5px;margin-top:4px;line-height:1.7">${d}</div></div>`).join("")}
    </div></div></div>`;
}

function manualPolicies(M) {
  return `<div class="grid g2">
    ${M.policies.map((p) => `<div class="card"><div class="card-body">
      <div class="eyebrow">Basis</div>
      <h3 style="margin:8px 0 4px;font-size:16px;letter-spacing:-.01em">${esc(p[0])}</h3>
      <div style="font-size:12.5px;color:var(--ink-2)">${esc(p[1])}</div>
      <p class="muted" style="font-size:11.5px;margin:10px 0 0;line-height:1.8">${esc(p[2])}</p>
    </div></div>`).join("")}
  </div>`;
}

function manualBudget(M) {
  const groups = [];
  M.budget_items.forEach((x) => { if (!groups.includes(x[0])) groups.push(x[0]); });
  return `
    <div class="grid g3" style="margin-bottom:16px">
      ${[
        ["① 先定三个参数", "人数（批复参考人数 / 实际到班人数）、天数（培训 / 在京 / 京外）、地点（北京 500、京外 350）"],
        ["② 再按科目测算", "每行必须有“单价×数量×天数”的测算过程，不能只写金额"],
        ["③ 最后校验公式", "管理费=(培训费+接待费)×6%；税费=（培训费+接待费+国际旅费+管理费+中方人员费）×3%"],
      ].map(([t, d]) => `<div class="card"><div class="card-body">
        <b style="font-size:13px;color:var(--ink)">${t}</b>
        <p class="muted" style="font-size:12.5px;margin:6px 0 0">${d}</p></div></div>`).join("")}
    </div>
    ${groups.map((g) => `<div class="card" style="margin-bottom:14px">
      <div class="card-head"><h3>${esc(g)}</h3><span class="sub">${M.budget_items.filter((x) => x[0] === g).length} 个科目</span></div>
      <div class="card-body" style="padding:0"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th style="width:150px">科目</th><th style="width:210px">测算公式</th><th style="width:220px">标准 / 取值</th><th>口径说明</th><th style="width:190px">凭证要求</th></tr></thead>
        <tbody>${M.budget_items.filter((x) => x[0] === g).map((x) => `<tr>
          <td><b>${esc(x[1])}</b></td><td class="muted" style="font-size:12px">${esc(x[2])}</td>
          <td style="font-size:12px">${esc(x[3])}</td><td class="muted" style="font-size:12px">${esc(x[4])}</td>
          <td class="muted" style="font-size:11.5px">${esc(x[5])}</td></tr>`).join("")}
        </tbody></table></div></div></div>`).join("")}
    <div class="card"><div class="card-body" style="font-size:12.5px;color:var(--ink-2)">
      <b>填表顺序建议：</b>①按日程排课程与考察 → ②定住宿地与间夜 → ③定交通方式与票价 → ④排课时与翻译 → ⑤按人数算零用、礼品、保险、餐费 → ⑥套公式算管理费与税费 → ⑦与上年度同类班逐科目对比，偏差超过 20% 要写说明。
      <div class="mt12"><a class="btn btn-gold btn-sm" href="#/budget">打开预算测算器 →</a></div>
    </div></div>`;
}

function manualDeclare(M) {
  return `
    <div class="card" style="margin-bottom:16px"><div class="card-body">
      <b style="font-size:13px">两条申报线，不要混：</b>
      <div style="font-size:12.5px;color:var(--ink-2);margin-top:6px">
        <b>项目线</b>（能不能办）：建议书 → 立项 → 承办申请 → 项目批复与任务书。<br>
        <b>经费线</b>（能不能花）：预算测算 → 校内四签 → 采购立项 → 合同 → 执行 → 结算 → 拨款申请。
      </div>
    </div></div>
    <div class="timeline">
      ${M.declare.map((d) => `<div class="tl-item">
        <h4>${d.no}　${esc(d.name)}</h4>
        <div class="when">${esc(d.time)}　·　提交：${esc(d.to)}</div>
        <div style="font-size:12.5px"><b>材料：</b>${d.materials.map((m) => `<span class="badge b-gray" style="margin:2px 4px 2px 0">${esc(m)}</span>`).join("")}</div>
        <div class="muted" style="font-size:12.5px;margin-top:6px">${esc(d.note)}</div>
      </div>`).join("")}
    </div>`;
}

function manualForms(M) {
  return `<div class="card"><div class="card-head"><h3>表单清单与勾稽关系</h3>
      <span class="sub">报送前逐项核对，任何一张对不上都会退回</span></div>
    <div class="card-body" style="padding:0"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th style="width:80px">编号</th><th style="width:210px">表单</th><th style="width:120px">填报时点</th><th>关键字段</th><th style="width:300px">勾稽关系</th></tr></thead>
      <tbody>${M.forms.map((f) => `<tr>
        <td><b>${esc(f[0])}</b></td><td>${esc(f[1])}</td><td class="muted" style="font-size:12px">${esc(f[2])}</td>
        <td class="muted" style="font-size:12px">${esc(f[3])}</td>
        <td style="font-size:12px">${esc(f[4])}</td></tr>`).join("")}
      </tbody></table></div></div></div>`;
}

function manualCalibers(M) {
  const groups = [];
  M.calibers.forEach((c) => { if (!groups.includes(c[0])) groups.push(c[0]); });
  return groups.map((g) => `<div class="card" style="margin-bottom:14px">
    <div class="card-head"><h3>${esc(g)}</h3></div>
    <div class="card-body" style="padding:0"><table class="tbl">
      <thead><tr><th style="width:150px">项目</th><th style="width:320px">口径</th><th>适用范围 / 说明</th></tr></thead>
      <tbody>${M.calibers.filter((c) => c[0] === g).map((c) => `<tr>
        <td><b>${esc(c[1])}</b></td><td style="font-size:12.5px">${esc(c[2])}</td>
        <td class="muted" style="font-size:12px">${esc(c[3])}</td></tr>`).join("")}
      </tbody></table></div></div>`).join("") +
    `<div class="card"><div class="card-body" style="font-size:12.5px;color:var(--ink-2)">
      <b>一句话记住：</b>“人数看学员信息表、天数看抵离日期、金额看票据、编号看当年批复”。四套口径在结算说明里写清楚，比强行统一更安全。
    </div></div>`;
}

function manualTimeline(M) {
  return `<div class="card"><div class="card-head"><h3>开班前 120 天到结班后 30 天</h3>
      <span class="sub">T 为开班日；工作日口径以学校与研修学院要求为准</span></div>
    <div class="card-body" style="padding:0"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th style="width:110px">节点</th><th>要做的事</th><th style="width:160px">责任方</th><th style="width:280px">产出</th></tr></thead>
      <tbody>${M.timeline.map((t) => `<tr>
        <td><b class="mono">${esc(t[0])}</b></td><td style="font-size:12.5px">${esc(t[1])}</td>
        <td class="muted" style="font-size:12px">${esc(t[2])}</td><td class="muted" style="font-size:12px">${esc(t[3])}</td></tr>`).join("")}
      </tbody></table></div></div></div>`;
}

function manualRejects(M) {
  const groups = [];
  M.rejects.forEach((r) => { if (!groups.includes(r[0])) groups.push(r[0]); });
  return `<div class="grid g2">${groups.map((g) => `<div class="card">
    <div class="card-head"><h3>${esc(g)}</h3><span class="sub">${M.rejects.filter((r) => r[0] === g).length} 条</span></div>
    <div class="card-body">${M.rejects.filter((r) => r[0] === g).map((r) => `
      <div style="padding:8px 0;border-bottom:1px dashed var(--line-2)">
        <div style="font-size:12.8px;color:var(--ink)">✕ ${esc(r[1])}</div>
        <div class="muted" style="font-size:11.5px;margin-top:2px">→ ${esc(r[2])}</div>
      </div>`).join("")}</div></div>`).join("")}</div>`;
}

/* ---------------- 预算测算 ---------------- */
const BUDGET_FIELDS = [
  { k: "ppl", l: "学员人数", v: 25, u: "人" },
  { k: "days", l: "培训天数", v: 14, u: "天" },
  { k: "mealDays", l: "伙食天数", v: 15, u: "天" },
  { k: "inNights", l: "在京住宿", v: 9, u: "晚" },
  { k: "outNights", l: "京外住宿", v: 6, u: "晚" },
  { k: "staff", l: "中方管理人员", v: 2, u: "人" },
  { k: "flight", l: "城际机票单价", v: 2400, u: "元/人" },
  { k: "service", l: "票务服务费", v: 36, u: "元/人" },
  { k: "teachHalf", l: "授课半天数", v: 22, u: "半天" },
  { k: "teachRate", l: "课时费单价", v: 500, u: "元/学时" },
  { k: "transHalf", l: "翻译半天数", v: 22, u: "半天" },
  { k: "venueHalf", l: "场租半天数", v: 14, u: "半天" },
  { k: "cityTrips", l: "市内租车", v: 10, u: "趟" },
  { k: "fieldDays", l: "京外用车", v: 6, u: "天" },
  { k: "transitPpl", l: "境外中转人数", v: 0, u: "人" },
];

function viewBudget() {
  setCrumb("援外工作台 / <b>预算测算</b>");
  $("#view").innerHTML = `
    <div class="page-head">
      <div><h2>培训预算测算</h2><p>按 2026 年标准测算，生成分组预算表；可导出 Excel 或写入班级预算</p></div>
      <div class="right"><span class="badge b-gold">标准：财行〔2021〕16号</span></div>
    </div>
    <div class="grid g-2-1">
      <div class="card">
        <div class="card-head"><h3>基础参数</h3><span class="sub">改动任一项，右侧预算实时重算</span></div>
        <div class="card-body">
          <div class="form-row" style="grid-template-columns:repeat(3,1fr)">
            ${BUDGET_FIELDS.map((f) => `<div class="field"><label>${f.l}（${f.u}）</label>
              <input class="bf" data-k="${f.k}" type="number" value="${f.v}" step="any"></div>`).join("")}
          </div>
          <div class="divider"></div>
          <div class="form-row" style="grid-template-columns:repeat(3,1fr)">
            <div class="field"><label>宴请次数</label><input class="bf" data-k="banquetTimes" type="number" value="2"></div>
            <div class="field"><label>宴请人数系数</label><input class="bf" data-k="banquetFactor" type="number" step="0.1" value="1.3"></div>
            <div class="field"><label>承办管理费率</label><input class="bf" data-k="mgmtRate" type="number" step="0.01" value="0.06"></div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>测算结果</h3></div>
        <div class="card-body">
          <div class="muted" style="font-size:12px">预算合计</div>
          <b id="bt" class="mono" style="font-size:26px;color:var(--ink)">¥ 0.00</b>
          <div id="bper" class="muted" style="font-size:12px;margin-top:2px"></div>
          <div class="divider"></div>
          <div class="field"><label>写入班级</label>
            <select id="bproj"><option value="">选择班级…</option></select></div>
          <div class="flex" style="margin-top:10px">
            <button class="btn btn-sm" id="bexport">${icon("down")}导出预算表</button>
            <button class="btn btn-sm btn-primary" id="bsave">写入该班预算</button>
          </div>
          <div class="muted" style="font-size:11.5px;margin-top:8px">写入后，班级工作台的“预算对照”即显示本表；导出文件按学校会议（培训）预算表格式。</div>
        </div>
      </div>
    </div>
    <div class="card mt16"><div class="card-head"><h3>预算明细</h3><span class="sub">每行含测算过程，可直接抄入预算表</span></div>
      <div class="card-body" style="padding:0"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th style="width:50px">序号</th><th style="width:180px">费用项目</th><th>测算过程</th><th style="width:140px" class="num">金额（元）</th></tr></thead>
        <tbody id="brows"></tbody></table></div></div></div>`;

  const read = () => {
    const o = {};
    $$(".bf").forEach((el) => { o[el.dataset.k] = Number(el.value || 0); });
    return o;
  };
  const rowsOf = (o) => {
    const n = o.ppl, banq = Math.ceil(n * o.banquetFactor);
    const rows = [];
    const add = (g, item, f, amt) => rows.push({ group: g, item, formula: f, amount: round2(amt) });
    add("一、培训费", "摄像", `开班/结业 2 个半天×2700 + 结业视频 2000`, 7400);
    add("一、培训费", "市内租车", `${o.cityTrips} 趟 × 900 元`, o.cityTrips * 900);
    add("一、培训费", "课时费", `${o.teachHalf} 半天 × 4 学时 × ${o.teachRate} 元`, o.teachHalf * 4 * o.teachRate);
    add("一、培训费", "翻译费", `${o.transHalf} 半天 × 1125 元`, o.transHalf * 1125);
    add("一、培训费", "场租费", `${o.venueHalf} 半天 × 6000 元`, o.venueHalf * 6000);
    add("一、培训费", "茶歇", `据实`, 1000);
    add("一、培训费", "文具", `${n} 人 × 29.08 元`, n * 29.08);
    add("一、培训费", "手册制作", `${n} 人 × 30 元`, n * 30);
    add("一、培训费", "邮寄费", `据实`, 200);
    add("一、培训费", "组织考察费", `${o.fieldDays} 天 × 3000 元/天/班`, o.fieldDays * 3000);
    add("一、培训费", "学员活动费", `${n} 人 × 40 元`, n * 40);
    add("一、培训费", "其他（雨具/耳机等）", `据实`, 3000);
    const train = rows.reduce((s, r) => s + r.amount, 0);

    const lodge = n * o.inNights * 500 + n * o.outNights * 350;
    const meal = n * o.mealDays * 190;
    const inter = n * (o.flight + o.service);
    add("二、接待费", "学员住宿费", `${n} 人 ×（${o.inNights} 晚×500 + ${o.outNights} 晚×350）`, lodge);
    add("二、接待费", "学员餐费", `${n} 人 × ${o.mealDays} 天 × 190 元`, meal);
    add("二、接待费", "城际间交通费", `${n} 人 ×（${o.flight}+${o.service}）元`, inter);
    add("二、接待费", "宴请费", `${banq} 人 × 200 元 × ${o.banquetTimes} 次`, banq * 200 * o.banquetTimes);
    add("二、接待费", "零用费", `${n} 人 × ${o.days} 天 × 150 元`, n * o.days * 150);
    add("二、接待费", "礼品费", `${n} 人 × 200 元`, n * 200);
    add("二、接待费", "保险费用", `${n} 人 × 150 + 中方 ${o.staff} 人 × 4.8`, n * 150 + o.staff * 4.8);
    const reception = rows.slice(rows.findIndex((r) => r.item === "学员住宿费")).reduce((s, r) => s + r.amount, 0);

    add("三、国际旅费", "境外中转费", `${o.transitPpl} 人 × 1400 元`, o.transitPpl * 1400);
    const intl = o.transitPpl * 1400;

    const mgmt = round2((train + reception) * o.mgmtRate);
    const staffLodge = o.staff * (o.mealDays * 190 + o.inNights * 500 + o.outNights * 350);
    const staffInter = 3 * (o.flight + o.service);
    add("四、管理费和税费", "承办管理费", `（培训费 ${money0(train)} + 接待费 ${money0(reception)}）× ${(o.mgmtRate * 100).toFixed(0)}%`, mgmt);
    add("四、管理费和税费", "中方人员费", `${o.staff} 人食宿 ${money0(staffLodge)} + 3 人城际 ${money0(staffInter)}`, staffLodge + staffInter);
    const tax = round2((train + reception + intl + mgmt + staffLodge + staffInter) * 0.03);
    add("四、管理费和税费", "税费", `（培训+接待+国际旅费+管理费+中方人员费）× 3%`, tax);
    const total = round2(train + reception + intl + mgmt + staffLodge + staffInter + tax);
    return { rows, train, reception, intl, mgmt, tax, total, staffLodge, staffInter };
  };

  let last = null;
  const update = () => {
    const o = read();
    last = rowsOf(o);
    $("#bt").textContent = "¥ " + money(last.total);
    $("#bper").textContent = `${o.ppl} 人 · 人均 ${money(last.total / (o.ppl || 1))} 元 · 培训费 ${money0(last.train)} / 接待费 ${money0(last.reception)}`;
    $("#brows").innerHTML = last.rows.map((r, i) => `<tr>
      <td class="muted">${i + 1}</td><td>${esc(r.item)}</td>
      <td class="muted" style="font-size:12px">${esc(r.formula)}</td>
      <td class="num"><b>${money(r.amount)}</b></td></tr>`).join("") +
      `<tr><td></td><td><b>预算合计</b></td><td class="muted">管理费 ${money(last.mgmt)} · 税费 ${money(last.tax)}</td>
        <td class="num"><b style="color:var(--ink);font-size:15px">${money(last.total)}</b></td></tr>`;
  };

  $$(".bf").forEach((el) => el.addEventListener("input", update));
  update();

  api("/api/projects").then((ps) => {
    $("#bproj").innerHTML = `<option value="">选择班级…</option>` +
      ps.map((p) => `<option value="${p.code}">${p.code} ${esc(p.name)}</option>`).join("");
  });

  $("#bexport").addEventListener("click", async () => {
    const o = read();
    await WBX.budget({
      title: "举办会议（培训）预算表",
      meta: { name: "援外培训项目（草案）", headcount: o.ppl, dates: `${o.days} 天`, place: "北京 + 京外" },
      rows: last.rows,
    });
    toast("预算表已导出", "ok");
  });

  $("#bsave").addEventListener("click", async () => {
    const code = $("#bproj").value;
    if (!code) return toast("请先选择班级");
    const res = await api(`/api/projects/${code}/budget`, {
      method: "POST",
      body: JSON.stringify({
        rows: last.rows.map((r) => ({ group: r.group.replace(/^[一二三四五]、/, ""), item: r.item, amount: r.amount, note: r.formula })),
      }),
    });
    toast(`已写入 ${code}，预算合计 ¥ ${money(res.total)}`, "ok");
  });
}

/* ============================================================
   2026-12 升级模块：全流程合并视图 / 报销台账 / 模板与合同 / 年度基础信息
   学员名单与保险校验 / 时间节点提醒 / 附件换版
   ============================================================ */

const LIB = "assets/library/";
const CLAIM_CLASS = { "待报销": "b-gray", "已交单": "b-gold", "审核中": "b-blue", "已报销": "b-green", "已退回": "b-red" };
const claimBadge = (s) => `<span class="badge ${CLAIM_CLASS[s] || "b-gray"}">${esc(s || "待报销")}</span>`;
const TODAY = () => (META?.today || new Date().toISOString().slice(0, 10));

function addDays(iso, d) {
  if (!iso) return "";
  const dt = new Date(iso + "T00:00:00");
  if (Number.isNaN(dt.getTime())) return "";
  dt.setDate(dt.getDate() + Number(d) || 0);
  const p = (n) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}
function nodeDate(n, start, end) {
  const base = n.anchor === "end" ? (end || start) : (start || end);
  return addDays(base, n.d || 0);
}
function daysBetween(a, b) {
  const d1 = new Date(a + "T00:00:00"), d2 = new Date(b + "T00:00:00");
  return Math.round((d2 - d1) / 86400000);
}
function nodeState(date, archived) {
  if (!date) return { cls: "", label: "待定" };
  if (archived) return { cls: "done", label: "已完成" };
  const gap = daysBetween(TODAY(), date);
  if (gap < 0) return { cls: "over", label: `逾期 ${-gap} 天` };
  if (gap === 0) return { cls: "now", label: "今天" };
  if (gap <= 7) return { cls: "soon", label: `${gap} 天后` };
  return { cls: "", label: `${gap} 天后` };
}
const flowStage = (key) => (META.flow || []).find((s) => s.key === key);

/* ---------------- 通用弹层 ---------------- */
function openSheet(title, body, width = 720) {
  const old = $("#wbSheet");
  if (old) old.remove();
  const el = document.createElement("div");
  el.id = "wbSheet";
  el.className = "sheet-mask";
  el.innerHTML = `<div class="sheet" style="max-width:${width}px">
    <div class="sheet-head"><b>${esc(title)}</b><button class="sheet-x" data-close>×</button></div>
    <div class="sheet-body">${body}</div></div>`;
  document.body.appendChild(el);
  el.addEventListener("click", (e) => {
    if (e.target === el || e.target.hasAttribute("data-close")) el.remove();
  });
  return el;
}

/* ---------------- 全流程（五阶段 × 时间节点 合并） ---------------- */
/* ---------------- 模板与填写说明 ---------------- */
function libHref(rel) {
  const p = String(rel || "").split("/").map((x) => encodeURIComponent(x)).join("/");
  const k = WB_KEY();
  return `${WB_BASE}/lib/${p}${k ? "?key=" + encodeURIComponent(k) : ""}`;
}
function tplInfo(code) {
  return ((window.WB_TPL || {}).defs || {})[code] || {};
}
function stageTplInfo(k) {
  return ((window.WB_TPL || {}).stage || {})[k] || {};
}
function howBlock(code) {
  const t = tplInfo(code);
  if (!(t.what || t.rule)) return "";
  return `<div class="mat-how" id="how-${esc(code)}" hidden>
      ${t.src ? `<div class="hv"><dt>数据来源</dt><dd>${esc(t.src)}</dd></div>` : ""}
      ${t.rule ? `<div class="hv"><dt>口径与算法</dt><dd>${esc(t.rule)}</dd></div>` : ""}
      ${t.sign ? `<div class="hv"><dt>签字盖章</dt><dd>${esc(t.sign)}</dd></div>` : ""}
      ${(t.bad || []).length ? `<div class="hv"><dt>常见退回</dt><dd><ul class="hv-bad">${t.bad.map((b) => `<li>${esc(b)}</li>`).join("")}</ul></dd></div>` : ""}
      ${t.demo ? `<div class="hv"><dt>填写示例</dt><dd class="hv-demo">${esc(t.demo)}</dd></div>` : ""}
      ${t.sys ? `<div class="hv"><dt>系统入口</dt><dd>${esc(t.sys)}</dd></div>` : ""}
      ${t.prompt ? `<div class="hv"><dt>AI 操作提示词<button class="btn btn-xs btn-soft" data-copy-prompt>复制</button></dt><dd class="hv-prompt">${esc(t.prompt)}</dd></div>` : ""}
    </div>`;
}
function defCard(d) {
  const t = tplInfo(d.code);
  const links = (t.tpl || []).map(([f, n]) =>
    `<a class="btn btn-sm" href="${libHref(f)}" download title="${esc(f)}">${icon("down")}${esc(n || f.split("/").pop())}</a>`).join("");
  const hasHow = !!(t.what || t.rule);
  return `<div class="mat ${d.required ? "req" : ""}">
    <div class="mat-h">
      <span class="mat-code">${esc(d.code)}</span>
      <b>${esc(d.name)}</b>
      ${d.required ? `<span class="badge b-gold">必备</span>` : `<span class="badge b-gray">按需</span>`}
      <span class="mat-cond">${esc(d.condition || "")}</span>
      <div class="mat-act">
        ${links}
        ${t.sys ? `<span class="mat-sys" title="${esc(t.sys)}">系统生成</span>` : ""}
        ${hasHow ? `<button class="btn btn-sm btn-ghost" data-how="${esc(d.code)}">填写说明</button>` : ""}
      </div>
    </div>
    ${t.what ? `<div class="mat-brief">${esc(t.what)}</div>` : ""}
    ${hasHow ? howBlock(d.code) : ""}
  </div>`;
}
function tplLinks(code) {
  const t = tplInfo(code);
  const links = (t.tpl || []).map(([f, n]) =>
    `<a class="btn btn-sm" href="${libHref(f)}" download title="${esc(f)}">${icon("down")}${esc(n || f.split("/").pop())}</a>`).join("");
  if (!links && !t.sys && !t.what) return "";
  return `<div class="mat-tpl">
      ${links ? `<b>模板</b>${links}` : ""}
      ${t.sys ? `<span class="mat-sys">${esc(t.sys)}</span>` : ""}
      ${t.what ? `<button class="btn btn-sm btn-ghost" data-how="${esc(code)}">填写说明</button>` : ""}
    </div>`;
}
function bindHow() {
  $$("[data-how]").forEach((b) => {
    b.addEventListener("click", () => {
      const el = document.getElementById("how-" + b.dataset.how);
      if (!el) return;
      el.hidden = !el.hidden;
      b.classList.toggle("on", !el.hidden);
      b.textContent = el.hidden ? "填写说明" : "收起说明";
    });
  });
  $$("[data-copy-prompt]").forEach((b) => {
    b.addEventListener("click", async () => {
      const txt = b.closest(".hv")?.querySelector(".hv-prompt")?.textContent || "";
      try { await navigator.clipboard.writeText(txt); toast("提示词已复制", "ok"); }
      catch (e) { toast("复制失败，请手动选择复制", "err"); }
    });
  });
}
/* 导出《填报手册》Markdown，便于发给同事或打印 */
function exportHowDoc() {
  const L = [];
  L.push("# 援外工作台 · 填报手册", "", "中华女子学院 · " + new Date().toISOString().slice(0, 10), "");
  L.push("> 按五个阶段排列，每份材料给出：填什么、数据来源、口径与算法、签字盖章、常见退回、填写示例。", "");
  (META.flow || []).forEach((s, i) => {
    const st = stageTplInfo(s.key);
    L.push(`## 0${i + 1} ${s.name}`, "");
    if (st.lead) L.push(`- 谁牵头：${st.lead}`);
    if (st.when) L.push(`- 时间窗口：${st.when}`);
    if (st.out) L.push(`- 本阶段产出：${st.out}`);
    L.push("");
    (st.key || []).forEach((k) => L.push(`- 要点：${k}`));
    if ((st.key || []).length) L.push("");
    META.defs.filter((d) => d.stage === s.key).forEach((d) => {
      const t = tplInfo(d.code);
      L.push(`### ${d.code} · ${d.name}${d.required ? "（必备）" : "（按需）"}`, "");
      if (d.condition) L.push(`适用：${d.condition}`, "");
      if (t.what) L.push(`**填什么**：${t.what}`, "");
      if (t.src) L.push(`**数据来源**：${t.src}`, "");
      if (t.rule) L.push(`**口径与算法**：${t.rule}`, "");
      if (t.sign) L.push(`**签字盖章**：${t.sign}`, "");
      if ((t.bad || []).length) L.push("**常见退回**：" + t.bad.map((b) => "\n- " + b).join(""), "");
      if (t.demo) L.push(`**填写示例**：${t.demo}`, "");
      if ((t.tpl || []).length) L.push("**模板**：" + t.tpl.map(([, n]) => n).join("、"), "");
      if (t.sys) L.push(`**系统入口**：${t.sys}`, "");
    });
  });
  const blob = new Blob([L.join("\n")], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "援外培训填报手册.md";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function viewFlow(key) {
  const stages = META.flow || [];
  const active = stages.some((s) => s.key === key) ? key : stages[0]?.key;
  setCrumb("援外工作台 / <b>全流程</b>");
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Financial Process</div>
        <h2>全流程：五个阶段 · 时间节点 · 交付材料</h2>
        <p>${esc(META.flowNote || "")} 节点日期以开班日 / 结班日为基准自动推算，进入任一班级后显示实际日期与逾期状态。</p></div>
      <div class="right">
        <button class="btn" id="howDocBtn">${icon("down")}导出手册</button>
        <a class="btn" href="#/projects">${icon("list")}按班级看</a>
        <a class="btn btn-gold" href="#/budget">${icon("money")}预算测算</a>
      </div>
    </div>
    <div class="flow-rail">
      ${stages.map((s, i) => `<a class="fr-item ${s.key === active ? "on" : ""}" href="#/flow/${s.key}">
        <span class="fr-no">0${i + 1}</span>
        <b>${esc(s.name)}</b>
        <small>${s.nodes.length} 个节点</small>
      </a>`).join("")}
    </div>
    ${stages.map((s, i) => {
      const g = META.guide[s.key] || {};
      const defs = META.defs.filter((d) => d.stage === s.key);
      return `<div class="card stage-block ${s.key === active ? "open" : ""}" id="flow-${s.key}">
        <div class="sb-head">
          <span class="sb-no">STAGE 0${i + 1}</span>
          <h3>${esc(s.name)}</h3>
          <span class="badge b-gold">${esc(stageWindow(s.key))}</span>
          <span class="muted" style="margin-left:auto;font-size:12px">${s.nodes.length} 节点 · ${defs.length} 份材料（必备 ${defs.filter((d) => d.required).length}）</span>
        </div>
        <div class="sb-grid">
          <div class="sb-nodes">
            ${s.nodes.map((n) => `<div class="fnode">
              <div class="fd"><b>${esc(n.t)}</b><small>${n.anchor === "end" ? "结班后" : "开班前"}</small></div>
              <div class="fx"><b>${esc(n.title)}</b>
                <span class="muted">${esc(n.owner)} ｜ 交付：${esc(n.out)}</span></div>
            </div>`).join("")}
          </div>
          <div class="sb-side">
            ${g.goal ? `<div class="side-block"><h4>阶段目标</h4><div style="font-size:12.5px;color:var(--ink-2);line-height:1.8">${esc(g.goal)}</div></div>` : ""}
            ${g.steps ? `<div class="side-block"><h4>操作步骤</h4>
              <ol class="mini-ol">${g.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></div>` : ""}
            ${g.basis ? `<div class="side-block"><h4>依据</h4><div class="basis">${esc(g.basis)}</div></div>` : ""}
            ${g.risks ? `<div class="side-block"><h4>易错点</h4><ul class="risk-list">${g.risks.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
          </div>
        </div>
        ${(() => {
          const t = stageTplInfo(s.key);
          const hasFile = defs.some((d) => (tplInfo(d.code).tpl || []).length);
          const nTpl = defs.reduce((n, d) => n + (tplInfo(d.code).tpl || []).length, 0);
          return `<div class="stage-mats">
            <div class="sm-head">
              <h4>本阶段材料 · 模板下载 · 填写说明</h4>
              <span class="muted">${defs.length} 项材料，${nTpl} 份可下载模板；点「填写说明」看逐栏口径</span>
              ${hasFile ? `<a class="btn btn-sm btn-gold" href="${libHref(t.pack || "")}" download>${icon("down")}打包下载本阶段模板</a>` : ""}
            </div>
            ${t.lead || t.key ? `<div class="sm-meta">
              ${t.lead ? `<div><span>谁牵头</span><b>${esc(t.lead)}</b></div>` : ""}
              ${t.when ? `<div><span>时间窗口</span><b>${esc(t.when)}</b></div>` : ""}
              ${t.out ? `<div><span>本阶段产出</span><b>${esc(t.out)}</b></div>` : ""}
            </div>` : ""}
            ${(t.key || []).length ? `<div class="sm-key">
              ${t.key.map((x) => `<div class="sm-k"><i>要点</i><span>${esc(x)}</span></div>`).join("")}
            </div>` : ""}
            <div class="mat-list">${defs.map(defCard).join("")}</div>
          </div>`;
        })()}
      </div>`;
    }).join("")}
    <div class="card mt16">
      <div class="card-head"><h3>全流程一览</h3><span class="sub">一条时间轴串起申报、采购、执行、结算、归档</span>
        <div class="right"><a class="btn btn-sm" href="#/library">模板与合同 →</a></div></div>
      <div class="card-body"><div class="axis">
        ${stages.map((s, i) => `<div class="axis-seg">
          <div class="axis-dot"></div>
          <b>0${i + 1} ${esc(s.name)}</b>
          <div class="axis-nodes">${s.nodes.map((n) => `<span class="axis-chip" title="${esc(n.title)}">${esc(n.t)}</span>`).join("")}</div>
        </div>`).join("")}
      </div></div>
    </div>`;
  if (location.hash.includes("#flow-") === false && active) {
    const el = document.getElementById(`flow-${active}`);
    if (el && key && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  bindHow();
  const hd = $("#howDocBtn");
  if (hd) hd.addEventListener("click", exportHowDoc);
}
function stageWindow(key) {
  const s = META.stages.find((x) => x.key === key);
  return s ? s.window : "";
}

/* 班级页：阶段时间节点块 */
function flowNodeBlock(p, stageKey) {
  const st = flowStage(stageKey);
  if (!st) return "";
  const archived = p.status === "已归档";
  return `<div class="card" style="margin-bottom:14px">
    <div class="card-head"><h3>本阶段时间节点</h3>
      <span class="sub">开班 ${p.start_date} · 结班 ${p.end_date} · 按节点自动推算</span></div>
    <div class="card-body" style="padding:12px 24px 16px">
      <div class="fnodes">
        ${st.nodes.map((n) => {
          const date = nodeDate(n, p.start_date, p.end_date);
          const s = nodeState(date, archived);
          return `<div class="fnode ${s.cls}">
            <div class="fd"><b>${date ? date.slice(5) : "—"}</b><small>${esc(n.t)}</small></div>
            <div class="fx"><b>${esc(n.title)}</b><span class="muted">${esc(n.owner)} ｜ ${esc(n.out)}</span></div>
            <div class="fs">${s.label}</div>
          </div>`;
        }).join("")}
      </div>
    </div>
  </div>`;
}

/* ---------------- 报销台账 ---------------- */
let LEDGER = null;
let LEDGER_ALL = true;

async function loadLedger() {
  if (LEDGER) return LEDGER;
  const [seed, db] = await Promise.all([
    fetch(LIB + "ledger-seed.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    api("/api/ledger").catch(() => ({ rows: [], metas: [] })),
  ]);
  const data = {}, notes = {}, meta = {};
  const periods = (seed?.periods || []).slice();
  const cats = (seed?.categories || META.claimCats || []).slice();
  if (seed) {
    for (const c of periods) {
      data[c] = {};
      for (const cat of cats) data[c][cat] = seed.matrix?.[cat]?.[c] ?? null;
      meta[c] = { status: "待报销", submit_date: "", posting_no: "", remit: seed.remit?.[c] ?? null,
        ppl: seed.ppl?.[c] ?? null, site: seed.site?.[c] ?? "", note: "", sourced: true };
    }
  }
  for (const m of db.metas || []) {
    meta[m.project_code] = Object.assign({}, meta[m.project_code] || {}, m);
    if (!periods.includes(m.project_code)) periods.push(m.project_code);
  }
  for (const r of db.rows || []) {
    (data[r.project_code] || (data[r.project_code] = {}))[r.category] = r.amount;
    if (!periods.includes(r.project_code)) periods.push(r.project_code);
    if (r.note) (notes[r.project_code] || (notes[r.project_code] = {}))[r.category] = r.note;
  }
  for (const cat of META.claimCats || []) if (!cats.includes(cat)) cats.push(cat);
  periods.sort();
  LEDGER = { periods, cats, data, notes, meta, seed };
  return LEDGER;
}
const ledgerTotal = (code) => (LEDGER.cats || []).reduce((s, c) => s + (Number(LEDGER.data[code]?.[c]) || 0), 0);
const ledgerFilled = (code) => ledgerTotal(code) >= 50000 || (LEDGER.cats || []).filter((c) => Number(LEDGER.data[code]?.[c]) > 0).length >= 8;

async function viewLedger(code) {
  setCrumb("援外工作台 / <b>报销台账</b>");
  $("#view").innerHTML = `<div class="empty"><div class="skeleton" style="height:90px"></div></div>`;
  if (!state.projects.length) state.projects = await api("/api/projects").catch(() => []);
  await loadLedger();
  const all = state.projects;
  const filledPeriods = LEDGER.periods.filter((c) => ledgerFilled(c));
  const periods = LEDGER_ALL ? LEDGER.periods : filledPeriods;
  const totalAll = filledPeriods.reduce((s, c) => s + ledgerTotal(c), 0);
  const remitAll = filledPeriods.reduce((s, c) => s + (Number(LEDGER.meta[c]?.remit) || 0), 0);
  const submitted = LEDGER.periods.filter((c) => LEDGER.meta[c]?.status && LEDGER.meta[c].status !== "待报销").length;
  const over = filledPeriods.filter((c) => Number(LEDGER.meta[c]?.remit) && ledgerTotal(c) > Number(LEDGER.meta[c].remit));
  const statusCount = META.claimStatus.reduce((o, s) => (o[s] = LEDGER.periods.filter((c) => (LEDGER.meta[c]?.status || "待报销") === s).length, o), {});

  const topCats = (LEDGER.cats || []).map((cat) => ({
    cat, sum: filledPeriods.reduce((s, c) => s + (Number(LEDGER.data[c]?.[cat]) || 0), 0),
  })).filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum).slice(0, 10);
  const maxCat = topCats[0]?.sum || 1;

  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Reimbursement Ledger</div>
        <h2>已制单业务数据 · 报销台账</h2>
        <p>来源：<b>已制单业务数据 2026-11-04</b>。可直接改金额与状态，改动实时入库；报销状态取「已交单 / 审核中 / 已报销」。</p></div>
      <div class="right">
        <button class="btn" id="lgToggle">${LEDGER_ALL ? "只看已制单期" : `显示全部 ${LEDGER.periods.length} 期`}</button>
        <button class="btn" id="lgCheck">${icon("alert")}漏报检查</button>
        <button class="btn btn-gold" id="lgExport">${icon("down")}导出台账</button>
      </div>
    </div>
    <div class="grid g4">
      ${[
        ["制单期数", filledPeriods.length, "期", `全部 ${LEDGER.periods.length} 期已建列`],
        ["支出合计", "¥ " + money0(totalAll), "", "含 27 类费用科目"],
        ["商务部汇款", "¥ " + money0(remitAll), "", remitAll ? `差额 ¥ ${money0(totalAll - remitAll)}` : "待补汇款金额"],
        ["已交单及以上", submitted, "期", `待报销 ${statusCount["待报销"] || 0} 期`],
      ].map(([l, v, u, f]) => `<div class="card kpi"><div class="label">${l}</div>
        <div class="value">${v}<small>${u || ""}</small></div><div class="foot">${f}</div></div>`).join("")}
    </div>
    ${over.length ? `<div class="point" style="margin:14px 0 0;border-color:#e8c7c3;background:#fdf3f2">
      <b>超支提示</b>　支出高于商务部汇款：${over.map((c) => `<a class="link" href="#/ledger/${c}">${c}</a>`).join("、")}。上报前请核对是否有科目串用或未核销预付款。</div>` : ""}
    <div class="card mt16">
      <div class="card-head"><h3>费用分类 × 培训班期号</h3>
        <span class="sub">点列头的期号可维护状态、汇款、人数与考察地；金额格直接修改，失焦即保存</span>
        <div class="right"><span class="badge b-gold">共 ${LEDGER.cats.length} 类</span></div></div>
      <div class="card-body" style="padding:0">
        <div class="lg-wrap"><table class="lg-tbl">
          <thead><tr><th class="lg-cat">费用分类</th>
            ${periods.map((c) => {
              const m = LEDGER.meta[c] || {};
              return `<th class="lg-per ${c === code ? "on" : ""}"><a href="#/ledger/${c}" data-meta="${c}">${c.replace("YY26-", "")}</a>
                <span class="lg-st">${esc((m.status || "待报销").slice(0, 2))}</span></th>`;
            }).join("")}<th class="lg-sum">合计</th></tr></thead>
          <tbody>
            ${LEDGER.cats.map((cat) => `<tr><td class="lg-cat">${esc(cat)}</td>
              ${periods.map((c) => `<td><input class="lg-in" data-c="${c}" data-k="${esc(cat)}"
                value="${LEDGER.data[c]?.[cat] ?? ""}" inputmode="decimal" placeholder="/"></td>`).join("")}
              <td class="lg-sum" data-row="${esc(cat)}">${money0(LEDGER.cats ? periods.reduce((s, c) => s + (Number(LEDGER.data[c]?.[cat]) || 0), 0) : 0)}</td></tr>`).join("")}
          </tbody>
          <tfoot>
            <tr class="lg-foot"><td class="lg-cat">合计</td>
              ${periods.map((c) => `<td data-col="${c}"><b>${money0(ledgerTotal(c))}</b></td>`).join("")}
              <td class="lg-sum"><b>${money0(periods.reduce((s, c) => s + ledgerTotal(c), 0))}</b></td></tr>
            <tr><td class="lg-cat">商务部汇款</td>
              ${periods.map((c) => `<td class="muted">${LEDGER.meta[c]?.remit ? money0(LEDGER.meta[c].remit) : "—"}</td>`).join("")}<td class="lg-sum muted"></td></tr>
            <tr><td class="lg-cat">人数 / 考察地</td>
              ${periods.map((c) => `<td class="muted" style="font-size:11px">${LEDGER.meta[c]?.ppl ?? "—"} 人<br>${esc(LEDGER.meta[c]?.site || "")}</td>`).join("")}<td class="lg-sum muted"></td></tr>
          </tfoot>
        </table></div>
      </div>
    </div>
    <div class="grid g-2-1 mt16">
      <div class="card">
        <div class="card-head"><h3>科目结构</h3><span class="sub">按已制单期汇总，前 10 类</span></div>
        <div class="card-body">
          ${topCats.map((t) => `<div class="catbar">
            <span class="cb-name">${esc(t.cat)}</span>
            <span class="cb-bar"><i style="width:${Math.max(3, (t.sum / maxCat) * 100)}%"></i></span>
            <b class="mono">${money0(t.sum)}</b></div>`).join("")}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>报销状态</h3></div>
        <div class="card-body">
          ${META.claimStatus.map((s) => `<div class="flex" style="padding:7px 0;border-bottom:1px dashed var(--line-2)">
            ${claimBadge(s)}<b class="mono" style="margin-left:auto">${statusCount[s] || 0} 期</b></div>`).join("")}
          <div class="muted" style="font-size:11.5px;margin-top:10px;line-height:1.7">
            录音里提到的「系统显示待报销、实际已交单」，在这里就是 <b>状态 = 已交单</b>；交单日期与制单号一并留痕，丢失时可追溯。</div>
        </div>
      </div>
    </div>
    <div class="grid g2 mt16">
      <div class="card">
        <div class="card-head"><h3>科目趋势</h3>
          <span class="sub">按科目看各期走势，找异常高值与漏报期</span>
          <div class="right"><select id="lgCatSel" class="mini-sel">
            ${(LEDGER.cats || []).filter((cat) => periods.some((c) => Number(LEDGER.data[c]?.[cat]) > 0))
              .map((cat) => `<option>${esc(cat)}</option>`).join("")}
          </select></div></div>
        <div class="card-body"><div id="lgTrend"></div>
          <div class="muted" id="lgTrendNote" style="font-size:11.5px;margin-top:8px"></div></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>每期支出（万元）</h3><span class="sub">柱高为支出，低于汇款的期需说明</span></div>
        <div class="card-body"><div id="lgPeriods"></div></div>
      </div>
    </div>
    ${code ? ledgerPeriodCard(code, all) : ""}`;

  $("#lgToggle").addEventListener("click", () => { LEDGER_ALL = !LEDGER_ALL; viewLedger(code); });
  $("#lgCheck").addEventListener("click", () => ledgerCheckSheet(all));
  $("#lgExport").addEventListener("click", async () => {
    await WBX.ledger({ periods, cats: LEDGER.cats, data: LEDGER.data, meta: LEDGER.meta, total: (c) => ledgerTotal(c) });
    toast("台账已导出", "ok");
  });
  $$("[data-meta]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); ledgerMetaSheet(a.dataset.meta); }));
  $$(".lg-in").forEach((inp) => {
    inp.addEventListener("change", () => ledgerSaveCell(inp.dataset.c, inp.dataset.k, inp.value));
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); });
  });
  const catSel = $("#lgCatSel");
  if (catSel) {
    const draw = (cat) => {
      const data = periods.map((c) => ({ label: c.replace("YY26-", ""), value: Math.round((Number(LEDGER.data[c]?.[cat]) || 0) / 1000) / 10 }));
      lineChart($("#lgTrend"), data, { height: 200 });
      const sum = periods.reduce((s, c) => s + (Number(LEDGER.data[c]?.[cat]) || 0), 0);
      const nz = data.filter((d) => d.value > 0);
      $("#lgTrendNote").innerHTML = `合计 <b>¥ ${money0(sum)}</b> · 有支出 ${nz.length} 期 · 有支出期平均 ¥ ${money0(nz.length ? Math.round(sum / nz.length) : 0)}　（纵轴单位：万元）`;
    };
    draw(catSel.value);
    catSel.addEventListener("change", () => draw(catSel.value));
  }
  const pEl = $("#lgPeriods");
  if (pEl) bars(pEl, periods.map((c) => ({
    label: c.replace("YY26-", ""),
    value: Math.round(ledgerTotal(c) / 1000) / 10,
    color: LEDGER.meta[c]?.remit && ledgerTotal(c) > Number(LEDGER.meta[c].remit) ? "#b8433a" : "",
  })), { height: 200 });
  if (code) {
    const card = $("#lgPeriod");
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "center" });
    $$("[data-set]").forEach((b) => b.addEventListener("click", async () => {
      const c = b.dataset.code, st = b.dataset.set;
      const meta = Object.assign({}, LEDGER.meta[c] || {}, { status: st, submit_date: (LEDGER.meta[c]?.submit_date) || (st === "已交单" ? TODAY() : "") });
      try {
        await api(`/api/ledger/${c}`, { method: "POST", body: JSON.stringify({ rows: [], meta }) });
        LEDGER.meta[c] = meta;
        toast(`${c} → ${st}`, "ok");
        viewLedger(c);
      } catch (e) { toast(e.message, "err"); }
    }));
    const noteSave = $("#lgNoteSave");
    if (noteSave) noteSave.addEventListener("click", async () => {
      const meta = Object.assign({}, LEDGER.meta[code] || {}, { note: $("#lgNote").value.trim() });
      try {
        await api(`/api/ledger/${code}`, { method: "POST", body: JSON.stringify({ rows: [], meta }) });
        LEDGER.meta[code] = meta;
        toast("说明已保存", "ok");
      } catch (e) { toast(e.message, "err"); }
    });
  }
}

function ledgerPeriodCard(code, projects) {
  const m = LEDGER.meta[code] || {};
  const pj = projects.find((p) => p.code === code);
  const total = ledgerTotal(code);
  const diff = m.remit ? total - Number(m.remit) : null;
  return `<div class="card mt16" id="lgPeriod">
    <div class="card-head"><h3>${code} 报销状态</h3>${claimBadge(m.status)}
      <span class="sub" style="margin-left:8px">${esc(pj?.name || "台账期号，未在班级列表")}</span>
      <div class="right">${pj ? `<a class="btn btn-sm" href="#/class/${code}/settlement">进班级结算表</a>` : ""}</div></div>
    <div class="card-body">
      <div class="grid g4" style="gap:14px">
        ${[["支出合计", "¥ " + money0(total)], ["商务部汇款", m.remit ? "¥ " + money0(m.remit) : "—"],
           ["差额（支出－汇款）", diff === null ? "—" : (diff > 0 ? "+" : "") + money0(diff)], ["人数 / 考察地", `${m.ppl ?? "—"} 人 / ${m.site || "—"}`]]
          .map(([k, v]) => `<div><div class="muted" style="font-size:11.5px">${k}</div><b style="font-size:15px">${v}</b></div>`).join("")}
      </div>
      <div class="flex wrap mt12" style="gap:8px;align-items:center">
        <span class="chip">交单日期：${esc(m.submit_date || "未登记")}</span>
        <span class="chip">制单号：${esc(m.posting_no || "未登记")}</span>
        <span class="chip">经办 / 代报：${esc(m.agent || "本人")}</span>
        <button class="btn btn-sm btn-soft" style="margin-left:auto" onclick="ledgerMetaSheet('${code}')">${icon("edit")}维护本期状态</button>
      </div>
      <div class="flex wrap mt12" style="gap:8px;align-items:center">
        <span class="muted" style="font-size:11.5px">一键改状态</span>
        ${META.claimStatus.filter((s) => s !== "待报销").map((s) => `<button class="btn btn-sm" data-set="${s}" data-code="${code}">${s}</button>`).join("")}
      </div>
      <div class="mt12">
        <div class="muted" style="font-size:11.5px;margin-bottom:5px">本期无支出 / 特殊情况说明（如“重庆妇联无法开票，以说明替代”）</div>
        <textarea class="paste" rows="2" id="lgNote" placeholder="写清哪一项没有支出、原因是什么">${esc(m.note || "")}</textarea>
        <div class="flex" style="justify-content:flex-end;margin-top:8px"><button class="btn btn-sm" id="lgNoteSave">保存说明</button></div>
      </div>
    </div>
  </div>`;
}

function ledgerMetaSheet(code) {
  const m = LEDGER.meta[code] || {};
  const el = openSheet(`${code} · 报销状态与制单信息`, `
    <div class="form-grid">
      <label>报销状态<select id="mStatus">${META.claimStatus.map((s) => `<option ${((m.status || "待报销") === s) ? "selected" : ""}>${s}</option>`).join("")}</select></label>
      <label>交单日期<input type="date" id="mDate" value="${esc(m.submit_date || "")}"></label>
      <label>制单号<input id="mNo" value="${esc(m.posting_no || "")}" placeholder="如 20261104001"></label>
      <label>商务部汇款（元）<input id="mRemit" inputmode="decimal" value="${m.remit ?? ""}"></label>
      <label>人数<input id="mPpl" inputmode="numeric" value="${m.ppl ?? ""}"></label>
      <label>考察地<input id="mSite" value="${esc(m.site || "")}" placeholder="如 杭州 / 长春"></label>
      <label>经办人 / 代报人<input id="mAgent" value="${esc(m.agent || "")}" placeholder="本人办理可留空"></label>
      <label class="span2">备注<input id="mNote" value="${esc(m.note || "")}" placeholder="如 重庆妇联无法开票，已用说明替代"></label>
    </div>
    <div class="flex mt16" style="justify-content:flex-end;gap:8px">
      <button class="btn" data-close>取消</button>
      <button class="btn btn-gold" id="mSave">保存</button>
    </div>`, 560);
  el.querySelector("#mSave").addEventListener("click", async () => {
    const meta = {
      status: el.querySelector("#mStatus").value,
      submit_date: el.querySelector("#mDate").value,
      posting_no: el.querySelector("#mNo").value.trim(),
      remit: el.querySelector("#mRemit").value,
      ppl: el.querySelector("#mPpl").value,
      site: el.querySelector("#mSite").value.trim(),
      agent: el.querySelector("#mAgent").value.trim(),
      note: el.querySelector("#mNote").value.trim(),
    };
    await api(`/api/ledger/${code}`, { method: "POST", body: JSON.stringify({ rows: [], meta }) });
    LEDGER.meta[code] = Object.assign({}, LEDGER.meta[code], meta, { remit: meta.remit === "" ? null : Number(meta.remit), ppl: meta.ppl === "" ? null : Number(meta.ppl) });
    el.remove();
    toast(`${code} 状态已更新为「${meta.status}」`, "ok");
    viewLedger(code);
  });
}

async function ledgerSaveCell(code, cat, value) {
  const v = String(value).trim();
  const amt = v === "" || v === "/" ? null : Number(v.replace(/,/g, ""));
  if (amt !== null && !Number.isFinite(amt)) return toast("请输入数字，无此项填 / 或留空", "err");
  LEDGER.data[code] = LEDGER.data[code] || {};
  LEDGER.data[code][cat] = amt;
  const meta = LEDGER.meta[code] || {};
  try {
    await api(`/api/ledger/${code}`, { method: "POST", body: JSON.stringify({ rows: [{ category: cat, amount: amt }], meta }) });
    const td = $(`[data-col="${code}"]`);
    if (td) td.innerHTML = `<b>${money0(ledgerTotal(code))}</b>`;
    $$("[data-row]").forEach((c) => {
      const k = c.dataset.row;
      let s = 0;
      $$(`.lg-in[data-k="${CSS.escape(k)}"]`).forEach((i) => { s += Number(i.value) || 0; });
      c.textContent = money0(s);
    });
  } catch (e) {
    toast(`保存失败：${e.message}`, "err");
  }
}

function ledgerCheckSheet(projects) {
  const filled = LEDGER.periods.filter((c) => ledgerFilled(c));
  const avg = {};
  for (const cat of LEDGER.cats) {
    const vals = filled.map((c) => Number(LEDGER.data[c]?.[cat]) || 0).filter((v) => v > 0);
    avg[cat] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }
  const rows = [];
  for (const c of filled) {
    const missing = LEDGER.cats.filter((cat) => (Number(LEDGER.data[c]?.[cat]) || 0) === 0 && avg[cat] > 3000);
    if (missing.length) rows.push({ code: c, missing });
  }
  const settleDiff = filled.map((c) => {
    const p = projects.find((x) => x.code === c);
    const led = ledgerTotal(c);
    return { code: c, led, settle: p?.settle || 0, diff: led - (p?.settle || 0) };
  }).filter((x) => x.settle && Math.abs(x.diff) > Math.max(2000, x.settle * 0.05));
  openSheet("漏报与差异检查", `
    <div class="point" style="margin:0 0 14px"><b>检查口径</b>　① 同类科目的平均支出 > 3000 元，而本期为 0 或空 → 疑似漏报；
      ② 台账合计与结算表合计相差超过 5% 且 > 2000 元 → 需说明。</div>
    <h4 style="margin:0 0 8px;font-size:13px">① 疑似漏报（${rows.length} 期）</h4>
    ${rows.length ? `<table class="tbl"><thead><tr><th>期号</th><th>空科目</th><th></th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><b>${r.code}</b></td><td class="muted">${r.missing.map(esc).join("、")}</td>
        <td class="right"><a class="btn btn-sm" href="#/ledger/${r.code}">去补录</a></td></tr>`).join("")}</tbody></table>`
      : `<div class="empty">未发现明显漏报</div>`}
    <h4 style="margin:18px 0 8px;font-size:13px">② 台账与结算表差异（${settleDiff.length} 期）</h4>
    ${settleDiff.length ? `<table class="tbl"><thead><tr><th>期号</th><th style="text-align:right">台账合计</th><th style="text-align:right">结算表</th><th style="text-align:right">差额</th></tr></thead><tbody>
      ${settleDiff.map((r) => `<tr><td><b>${r.code}</b></td><td class="num">${money(r.led)}</td><td class="num">${money(r.settle)}</td>
        <td class="num" style="color:${r.diff > 0 ? "#b8433a" : "#24795d"}">${money(r.diff)}</td></tr>`).join("")}</tbody></table>`
      : `<div class="empty">台账与结算表一致或结算表未录入</div>`}
  `, 760);
}

/* ---------------- 模板与合同 ---------------- */
let LIB_MANIFEST = null;
const LIB_SECTIONS = [
  { key: "contract", name: "合同库", desc: "两级：先调 2026 年度总合同，再按单班模板改写逐班签订",
    subs: [
      ["contract", "2026 年度总合同（已盖章）", "京内酒店、培训材料、摄影、翻译、京内用车；审计要材料时直接调取"],
      ["class", "单班合同与模板", "逐班签订：酒店会议、参观考察、用车、翻译、摄像、个人劳务"],
    ] },
  { key: "form", name: "结算套表（空白模板）", desc: "附件1/3/13/17/18/19 空白模板，格式与原表一致，直接填写", subs: [["form", "", ""]] },
  { key: "role", name: "招生 / 带班表单（空白）", desc: "名单、护照、行程单、审批、翻译日程、带班信息、影像票据归集", subs: [["role", "", ""]] },
  { key: "sample", name: "已填样例（可对照）", desc: "YY26-32 非遗班的真实填写结果，金额与算式可照着推", subs: [["sample", "", ""]] },
  { key: "tpl", name: "表单与申请", desc: "签合同、用章、领发票、写说明要用的表", subs: [["tpl", "表单", ""]] },
  { key: "std", name: "费用标准与制度依据", desc: "财行〔2021〕16 号配套口径、住宿限额、税率、结算材料完备性", subs: [["std", "", ""]] },
  { key: "flow", name: "流程与核算范本", desc: "分工、审核要点、资金管理、核算范本、应急预案", subs: [["flow", "", ""]] },
  { key: "plan", name: "日程与年度安排", desc: "A 进 A 出 / A 进 B 出 两套 14 天模板、44 期总表、日程样例", subs: [["plan", "", ""]] },
  { key: "data", name: "原始数据", desc: "已制单业务数据（台账来源）", subs: [["data", "", ""]] },
];

async function viewLibrary() {
  setCrumb("援外工作台 / <b>模板与合同</b>");
  $("#view").innerHTML = `<div class="empty"><div class="skeleton" style="height:90px"></div></div>`;
  if (!LIB_MANIFEST) {
    const res = await api("/api/lib/manifest.json").catch(() => null);
    LIB_MANIFEST = res && res.items ? res : { items: [] };
  }
  const items = LIB_MANIFEST.items || [];
  const link = (f) => `${WB_BASE}/lib/${encodeURI(f.replace("assets/library/", ""))}?key=${encodeURIComponent(WB_KEY())}`;
  const row = (i) => `<a class="lib-row" href="${link(i.file)}" download>
      <span class="lib-ico">${(i.file.split(".").pop() || "").toUpperCase()}</span>
      <span class="lib-name"><b>${esc(i.name)}</b><small>${esc(i.note || "")}</small></span>
      <span class="lib-size">${fileSize(i.size)}</span>
      <span class="lib-dl">${icon("down")}</span></a>`;
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Templates & Contracts</div>
        <h2>模板与合同资料库</h2>
        <p>合同分两级：<b>年度总合同</b>直接调取盖章版；<b>单班合同</b>按模板改写后逐班签订。下载走登录校验。</p></div>
      <div class="right">
        <span class="badge b-gold">${items.length} 份</span>
        <a class="btn btn-sm" href="#/flow">在全流程里看用在哪 →</a>
      </div>
    </div>
    ${LIB_SECTIONS.map((sec) => {
      const total = sec.subs.reduce((s, [k]) => s + items.filter((i) => i.group === k).length, 0);
      if (!total) return "";
      return `<div class="card lib-sec">
        <div class="card-head"><h3>${esc(sec.name)}</h3><span class="sub">${esc(sec.desc)}</span>
          <div class="right"><span class="muted" style="font-size:11.5px">${total} 份</span></div></div>
        <div class="card-body" style="padding:4px 0 6px">
          ${sec.subs.map(([k, subName, subDesc]) => {
            const list = items.filter((i) => i.group === k);
            if (!list.length) return "";
            return `${subName ? `<div class="lib-sub"><b>${esc(subName)}</b><span>${esc(subDesc || "")}</span><i>${list.length}</i></div>` : ""}
              ${list.map(row).join("")}`;
          }).join("")}
        </div>
      </div>`;
    }).join("")}
    <div class="point"><b>盖章提醒</b>　领取发票时须填写《票据领用申请表》（姓名、电话、到账时间、金额）并盖章；
      邮件收到的<b>审核结果</b>与本表一并于报送前盖章归档，扫描件上传到对应班级的「报送与归档」阶段。</div>`;
}

/* ---------------- 师资共享库 ---------------- */
const TITLE_OPTS = ["院士 / 知名专家", "正高", "副高", "中级及以下"];
const LANG_OPTS = ["中文", "英文", "其他"];
function maskId(s) {
  const t = String(s || "");
  if (!t) return "—";
  if (state.revealPassport) return t;
  return t.length <= 4 ? "****" : t.slice(0, 2) + "****" + t.slice(-4);
}
function teacherDefRate(title, lang) {
  if (/院士|知名专家/.test(title)) return 1500;
  if (/正高/.test(title)) return 1000;
  if (/副高/.test(title)) return /英/.test(lang) ? 1000 : 500;
  return 500;
}

async function viewTeachers() {
  setCrumb("援外工作台 / <b>师资库</b>");
  let data = { teachers: [], summary: { count: 0, hours: 0, total: 0, byTitle: [] } };
  try { data = await api("/api/teachers"); } catch (e) { toast(e.message, "err"); }
  const { teachers, summary } = data;
  const n0 = (v) => { const x = parseFloat(v); return isNaN(x) ? 0 : x; };
  const kpi = [
    { label: "教师人数", v: summary.count },
    { label: "累计学时", v: money0(summary.hours) },
    { label: "应发课时费", v: "¥ " + money(summary.total) },
  ];
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Teacher Pool</div><h2>师资共享库</h2>
      <p>按人建档、全年累计课时；标准按职称 / 语种自动带出，应发 = 累计学时 × 标准。结班后在此汇总课时费发放。可下载模板批量导入，按姓名 + 证件号自动去重更新。</p></div>
      <div class="right">
        <button class="btn btn-soft" id="tplDl">${icon("down")}模板下载</button>
        <button class="btn btn-soft" id="tplImp">${icon("upload")}信息导入</button>
        <input type="file" id="tplFile" accept=".csv,.xlsx,.xls" hidden>
        <button class="btn btn-gold" id="tAdd">${icon("edit")}新增教师</button>
      </div>
    </div>
    <div class="grid g3 mt16">${kpi.map((k) => `<div class="kpi"><div class="label">${k.label}</div><div class="value">${k.v}</div></div>`).join("")}</div>
    ${summary.byTitle.length ? `<div class="card mt16"><div class="card-head"><h3>按职称小计</h3></div><div class="card-body" style="padding:0"><table class="tbl">
      <thead><tr><th>职称</th><th class="num">累计学时</th><th class="num">应发课时费（元）</th></tr></thead>
      <tbody>${summary.byTitle.map((b) => `<tr><td><b>${esc(b.title)}</b></td><td class="num">${money0(b.hours)}</td><td class="num">${money(b.pay)}</td></tr>`).join("")}</tbody></table></div></div>` : ""}
    <div class="card mt16">
      <div class="card-head"><h3>教师名册</h3><span class="sub">${teachers.length} 人</span></div>
      <div class="card-body" style="padding:0"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>姓名</th><th>职称</th><th>语种</th><th>证件类型</th><th>证件号</th><th>手机号</th><th>地区</th><th>工作单位</th><th>职业</th><th>银行卡号</th><th>开户行</th><th class="num">学时</th><th class="num">标准</th><th class="num">应发</th><th>备注</th><th></th></tr></thead>
        <tbody>${teachers.map((t) => `<tr>
          <td><b>${esc(t.name)}</b></td><td>${esc(t.title)}</td><td class="muted">${esc(t.lang)}</td>
          <td class="muted">${esc(t.id_type || "—")}</td>
          <td class="mono" style="font-size:11.5px">${maskId(t.id_card)}</td>
          <td class="mono">${esc(t.phone || "—")}</td>
          <td class="muted">${esc(t.region || "—")}</td>
          <td class="muted">${esc(t.org || "—")}</td>
          <td class="muted">${esc(t.profession || "—")}</td>
          <td class="mono" style="font-size:11.5px">${maskId(t.bank_card)}</td><td class="muted">${esc(t.bank)}</td>
          <td class="num">${money0(t.hours)}</td><td class="num">${money0(t.rate)}</td>
          <td class="num"><b>${money(round2(n0(t.hours) * n0(t.rate)))}</b></td><td class="muted">${esc(t.note)}</td>
          <td class="nowrap"><button class="btn btn-xs" data-te="${t.id}">编辑</button> <button class="btn btn-xs btn-soft" data-td="${t.id}">删除</button></td>
        </tr>`).join("")}</tbody>
      </table></div></div>
    </div>`;
  $("#tAdd").addEventListener("click", () => teacherSheet());
  $("#tplDl").addEventListener("click", downloadTeacherTemplate);
  $("#tplImp").addEventListener("click", () => $("#tplFile").click());
  $("#tplFile").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    await importTeachersFile(file);
  });
  $$("[data-te]").forEach((b) => b.addEventListener("click", () => teacherSheet(teachers.find((x) => x.id === Number(b.dataset.te)))));
  $$("[data-td]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("确定删除该教师记录？")) return;
    await api(`/api/teachers/${b.dataset.td}`, { method: "DELETE" });
    toast("已删除", "ok"); viewTeachers();
  }));
}

/* 师资库：模板下载 / 文件导入 */
const TEACHER_TPL_COLS = ["姓名", "职称", "语种", "证件类型", "证件号", "手机号", "地区", "工作单位", "职业", "银行卡号", "开户行", "学时", "标准", "备注"];
const TEACHER_HEADERS = [
  ["name", ["姓名", "开户姓名", "教师姓名"]],
  ["title", ["职称", "职称/职务", "职务"]],
  ["lang", ["语种", "授课语种", "工作语言"]],
  ["id_type", ["证件类型", "证件类别"]],
  ["id_card", ["证件号", "身份证号", "证件号码"]],
  ["phone", ["手机号", "联系电话", "电话"]],
  ["region", ["地区", "城市", "地区/城市"]],
  ["org", ["工作单位", "单位", "所在单位"]],
  ["profession", ["职业", "人员类型", "类别"]],
  ["bank_card", ["银行卡号", "银行帐号", "银行账号", "账号"]],
  ["bank", ["开户行", "开户银行", "开户网点"]],
  ["hours", ["学时", "累计学时", "课时"]],
  ["rate", ["标准", "课时费标准", "课酬标准", "元/学时"]],
  ["note", ["备注", "备注说明"]],
];

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c === "\r") { /* skip */ }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ""));
}

async function loadSheetJS() {
  if (window.XLSX) return window.XLSX;
  const srcs = [
    "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
    "https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js",
  ];
  for (const src of srcs) {
    try {
      await new Promise((res, rej) => {
        const s = document.createElement("script");
        s.src = src; s.onload = res; s.onerror = () => rej(new Error("加载失败"));
        document.head.appendChild(s);
      });
      if (window.XLSX) return window.XLSX;
    } catch (e) { /* 尝试下一个 CDN */ }
  }
  throw new Error("表格解析组件加载失败，请检查网络后重试");
}

function mapTeacherRow(header, cells) {
  const idx = {};
  TEACHER_HEADERS.forEach(([key, aliases]) => {
    const h = header.find((x) => aliases.includes(String(x).trim()));
    if (h !== undefined) idx[key] = header.indexOf(h);
  });
  const get = (k) => (idx[k] !== undefined ? String(cells[idx[k]] ?? "").trim() : "");
  return {
    name: get("name"), title: get("title"), lang: get("lang"), id_type: get("id_type"),
    id_card: get("id_card"), phone: get("phone"), region: get("region"), org: get("org"),
    profession: get("profession"), bank_card: get("bank_card"), bank: get("bank"),
    hours: get("hours"), rate: get("rate"), note: get("note"),
  };
}

async function downloadTeacherTemplate() {
  const example = ["张三", "副高", "英文", "居民身份证", "110101199001011234", "13800000000", "北京市", "中华女子学院", "外聘", "6212260000000000000", "中国工商银行北京支行", "8", "", "示例行，导入前可删除"];
  const csv = [TEACHER_TPL_COLS, example].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "师资库导入模板.csv";
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(a.href);
  toast("模板已下载，按表头填写后导入", "ok");
}

async function importTeachersFile(file) {
  try {
    let rows = [];
    if (/\.xlsx?$/i.test(file.name)) {
      const XLSX = await loadSheetJS();
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
    } else {
      const text = await file.text();
      rows = parseCsv(text.replace(/^﻿/, ""));
    }
    if (rows.length < 2) return toast("文件里没有数据行，请按模板填写", "err");
    const header = rows[0].map((x) => String(x ?? "").trim());
    const records = rows.slice(1).map((cells) => mapTeacherRow(header, cells));
    const res = await api("/api/teachers/import", { method: "POST", body: JSON.stringify({ rows: records }) });
    const msg = `成功导入 ${res.imported} 条` + (res.skipped ? `，跳过 ${res.skipped} 条` : "");
    if (res.errors && res.errors.length) toast(`${msg}；${res.errors.slice(0, 3).join("；")}`, "err");
    else toast(msg, "ok");
    viewTeachers();
  } catch (e) { toast(e.message || "导入失败", "err"); }
}

function teacherSheet(rec) {
  const r = rec || {};
  const ID_TYPE_OPTS = ["居民身份证", "护照", "港澳通行证", "台胞证", "其他"];
  const PROF_OPTS = ["校内", "外聘", "外来", "退休", "其他"];
  const body = `
    <div class="teacher-form">
      <div class="tf-row">
        <label>姓名<input id="tfName" value="${esc(r.name || "")}"></label>
        <label>职称<select id="tfTitle">${TITLE_OPTS.map((o) => `<option ${r.title === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>授课语种<select id="tfLang">${LANG_OPTS.map((o) => `<option ${r.lang === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
      </div>
      <div class="tf-row">
        <label>证件类型<select id="tfIdType">${ID_TYPE_OPTS.map((o) => `<option ${r.id_type === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label>证件号 / 身份证号<input id="tfIdCard" value="${esc(r.id_card || "")}"></label>
        <label>手机号码<input id="tfPhone" value="${esc(r.phone || "")}"></label>
      </div>
      <div class="tf-row">
        <label>地区<input id="tfRegion" value="${esc(r.region || "")}" placeholder="如 北京市 / 南宁市"></label>
        <label>工作单位<input id="tfOrg" value="${esc(r.org || "")}"></label>
        <label>职业 / 人员类型<select id="tfProfession">${PROF_OPTS.map((o) => `<option ${r.profession === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>
      </div>
      <div class="tf-row tf-4">
        <label>银行卡号<input id="tfBankCard" value="${esc(r.bank_card || "")}"></label>
        <label>开户行<input id="tfBank" value="${esc(r.bank || "")}"></label>
        <label>累计学时<input id="tfHours" type="number" min="0" step="0.5" value="${r.hours ?? 0}"></label>
        <label>课时费标准（元/学时）<input id="tfRate" type="number" min="0" value="${r.rate || ""}"></label>
      </div>
      <label>备注<textarea id="tfNote" rows="2">${esc(r.note || "")}</textarea></label>
      <div class="point" style="margin-top:10px">标准默认：院士 / 知名专家 1500、正高 1000、副高（英文）1000 / 副高（中文）500、中级及以下 500；可按实际调整。证件号与手机号用于购票、保险与劳务发放核对。</div>
      <div class="flex mt12" style="justify-content:flex-end"><button class="btn btn-gold" id="tfSave">保存</button></div>
    </div>`;
  const el = openSheet(rec ? "编辑教师" : "新增教师", body, 760);
  const autoRate = () => {
    const t = el.querySelector("#tfTitle").value;
    const l = el.querySelector("#tfLang").value;
    el.querySelector("#tfRate").value = teacherDefRate(t, l);
  };
  el.querySelector("#tfTitle").addEventListener("change", autoRate);
  el.querySelector("#tfLang").addEventListener("change", autoRate);
  if (!r.rate) autoRate();
  el.querySelector("#tfSave").addEventListener("click", async () => {
    const payload = {
      id: r.id || null,
      name: el.querySelector("#tfName").value.trim(),
      title: el.querySelector("#tfTitle").value,
      lang: el.querySelector("#tfLang").value,
      id_type: el.querySelector("#tfIdType").value,
      id_card: el.querySelector("#tfIdCard").value.trim(),
      phone: el.querySelector("#tfPhone").value.trim(),
      region: el.querySelector("#tfRegion").value.trim(),
      org: el.querySelector("#tfOrg").value.trim(),
      profession: el.querySelector("#tfProfession").value,
      bank_card: el.querySelector("#tfBankCard").value.trim(),
      bank: el.querySelector("#tfBank").value.trim(),
      hours: Number(el.querySelector("#tfHours").value) || 0,
      rate: Number(el.querySelector("#tfRate").value) || 0,
      note: el.querySelector("#tfNote").value.trim(),
    };
    if (!payload.name) return toast("请填写姓名", "err");
    try {
      await api("/api/teachers", { method: "POST", body: JSON.stringify(payload) });
      el.remove(); toast("已保存", "ok"); viewTeachers();
    } catch (e) { toast(e.message, "err"); }
  });
}

/* ---------------- 指南库：FAQ / 话术 / 师资 / 年度合同 ---------------- */
function viewGuidebook() {
  setCrumb("援外工作台 / <b>指南库</b>");
  const g = ((window.WB_TPL || {}).guide) || { faq: [], scripts: [], teachers: { fields: [], intro: "", rates: "" }, annualContracts: [], annualNote: "" };
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Guidebook</div>
        <h2>指南库</h2>
        <p>常见问题、对外沟通话术、师资共享字段与年度合同清单；先查口径再办班，减少退回与返工。</p></div>
    </div>
    <div class="grid g-2-1">
      <div>
        <div class="card">
          <div class="card-head"><h3>常见问题（FAQ）</h3><span class="sub">${g.faq.length} 条</span></div>
          <div class="card-body">
            ${g.faq.map((f, i) => `<div class="faq-row">
              <b class="faq-q">${i + 1}. ${esc(f.q)}</b>
              <div class="faq-a">${esc(f.a)}</div></div>`).join("")}
          </div>
        </div>
        <div class="card mt16">
          <div class="card-head"><h3>对外沟通话术</h3><span class="sub">可复制后按本期情况微调</span></div>
          <div class="card-body">
            ${g.scripts.map((s) => `<div class="script-row">
              <div class="flex" style="justify-content:space-between;gap:8px;align-items:center">
                <b>${esc(s.who)}</b>
                <button class="btn btn-xs btn-soft" data-copy-script>复制</button>
              </div>
              <div class="script-txt">${esc(s.text)}</div></div>`).join("")}
          </div>
        </div>
      </div>
      <div>
        <div class="card">
          <div class="card-head"><h3>师资共享库</h3>
            <div class="right"><a class="btn btn-sm" href="#/teachers">${icon("people")}进入师资库</a></div></div>
          <div class="card-body">
            <p class="muted" style="margin-top:0">${esc(g.teachers.intro || "")}</p>
            <div class="chip-row">${(g.teachers.fields || []).map((f) => `<span class="chip">${esc(f)}</span>`).join("")}</div>
            <div class="divider"></div>
            <div class="point"><b>课时费标准：</b>${esc(g.teachers.rates || "")}</div>
          </div>
        </div>
        <div class="card mt16">
          <div class="card-head"><h3>年度合同板块</h3><span class="sub">全年统一签订，不进单班流程</span></div>
          <div class="card-body">
            <ul class="annual-list">${g.annualContracts.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
            <div class="point">${esc(g.annualNote || "")}</div>
          </div>
        </div>
      </div>
    </div>`;
  $$("[data-copy-script]").forEach((b) => {
    b.addEventListener("click", async () => {
      const txt = b.closest(".script-row")?.querySelector(".script-txt")?.textContent || "";
      try { await navigator.clipboard.writeText(txt); toast("话术已复制", "ok"); }
      catch (e) { toast("复制失败，请手动选择复制", "err"); }
    });
  });
}

/* ---------------- 年度基础信息 ---------------- */
async function viewBase() {
  setCrumb("援外工作台 / <b>年度基础信息</b>");
  if (!state.projects.length) state.projects = await api("/api/projects").catch(() => []);
  const saved = await api("/api/base").catch(() => []);
  const map = Object.fromEntries((saved || []).map((r) => [r.project_code, r]));
  const codes = state.projects.map((p) => p.code);
  $("#view").innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">Base Information</div>
        <h2>年度基础信息 · 编码与文号</h2>
        <p>全年培训班编码、任务文书号、合同号一次导入，班级页与结算套表自动带出，避免逐期手填。</p></div>
      <div class="right"><button class="btn btn-gold" id="bImport">${icon("up")}批量导入</button></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>${codes.length} 期</h3><span class="sub">改完失焦即保存；空值不会覆盖已有数据</span></div>
      <div class="card-body" style="padding:0">
        <div class="tbl-wrap"><table class="tbl base-tbl">
          <thead><tr><th>期号</th><th>商务部项目编号</th><th>培训班编码</th><th>预算编码</th><th>任务文书号</th><th>承包合同编号</th></tr></thead>
          <tbody>${codes.map((c) => {
            const r = map[c] || {};
            const p = state.projects.find((x) => x.code === c) || {};
            return `<tr data-code="${c}">
              <td><b>${c}</b><div class="muted" style="font-size:11px">${esc((p.name || "").slice(0, 12))}</div></td>
              ${["mofcom_no", "training_no", "budget_code", "task_no", "contract_no"].map((k) => `<td>
                <input class="base-in" data-k="${k}" value="${esc(r[k] ?? p[k] ?? "")}" placeholder="—"></td>`).join("")}
            </tr>`;
          }).join("")}</tbody>
        </table></div>
      </div>
    </div>
    <div class="point mt16"><b>批量导入格式</b>　每行一期，用 Tab 或逗号分隔：
      期号、商务部项目编号、培训班编码、预算编码、任务文书号、承包合同编号；可从 Excel 直接复制粘贴。</div>`;
  $$(".base-in").forEach((inp) => inp.addEventListener("change", async () => {
    const code = inp.closest("tr").dataset.code;
    const row = { code };
    inp.closest("tr").querySelectorAll(".base-in").forEach((i) => (row[i.dataset.k] = i.value.trim()));
    try {
      await api("/api/base", { method: "POST", body: JSON.stringify({ rows: [row] }) });
      toast(`${code} 已保存`, "ok");
    } catch (e) { toast(e.message, "err"); }
  }));
  $("#bImport").addEventListener("click", () => {
    const el = openSheet("批量导入编码 / 文号 / 合同号", `
      <p class="muted" style="margin-top:0;font-size:12.5px">从 Excel 复制后整段粘贴，第一列期号不可省略；只有表头的行会自动跳过。</p>
      <textarea id="bText" class="paste" rows="12" placeholder="YY26-41	商研修批〔2026〕xxx号	2026P01	128001000000165101-21	商研修批〔2026〕108号	商研援培联〔2026〕第 59 号"></textarea>
      <div class="flex mt12" style="justify-content:flex-end;gap:8px">
        <button class="btn" data-close>取消</button><button class="btn btn-gold" id="bDo">导入</button></div>`, 680);
    el.querySelector("#bDo").addEventListener("click", async () => {
      const txt = el.querySelector("#bText").value.trim();
      if (!txt) return toast("请先粘贴内容", "err");
      const rows = txt.split(/\r?\n/).map((line) => line.split(/\t|,|，|;|；/).map((s) => s.trim()))
        .filter((cells) => cells.length >= 2 && /^YY\d{2}-\d{2}$/i.test(cells[0]))
        .map((cells) => ({ code: cells[0].toUpperCase(), mofcom_no: cells[1] || "", training_no: cells[2] || "",
          budget_code: cells[3] || "", task_no: cells[4] || "", contract_no: cells[5] || "" }));
      if (!rows.length) return toast("没有识别到有效行（期号需为 YY26-01 格式）", "err");
      const res = await api("/api/base", { method: "POST", body: JSON.stringify({ rows }) });
      el.remove();
      toast(`已导入 ${res.count} 期`, "ok");
      viewBase();
    });
  });
}

/* ---------------- 学员名单与保险校验 ---------------- */
function maskPassport(s) {
  const t = String(s || "");
  if (!t) return "—";
  if (state.revealPassport) return t;
  if (t.length <= 4) return "****";
  return t.slice(0, 2) + "****" + t.slice(-3);
}

function normId(s) { return String(s || "").trim().toUpperCase().replace(/\s+/g, ""); }
function fullName(t) { return String((t.surname || "") + " " + (t.given_name || "")).trim(); }

/* 名单 ↔ 行程单人员匹配：先按护照号，再按姓名；返回仅在名单、仅在行程单与冲突项 */
function matchPeople(roster, itin) {
  const r = roster.map((t) => ({ t, pp: normId(t.passport), nm: fullName(t) }));
  const i = itin.map((t) => ({ t, pp: normId(t.passport), nm: fullName(t) }));
  const inR = new Set(), inI = new Set(), conflicts = [];
  for (const a of r) {
    if (!a.pp) continue;
    const b = i.find((x) => x.pp === a.pp);
    if (b) { inR.add(a); inI.add(b); if (a.nm && b.nm && a.nm !== b.nm) conflicts.push({ type: "姓名不一致", a: a.nm, b: b.nm, pp: a.pp }); }
  }
  for (const a of r) {
    if (inR.has(a)) continue;
    const b = i.find((x) => x.nm && x.nm === a.nm && !inI.has(x));
    if (b) { inR.add(a); inI.add(b); if (a.pp && b.pp && a.pp !== b.pp) conflicts.push({ type: "护照不一致", a: a.nm, b: b.nm, pp: a.pp }); }
  }
  const onlyR = r.filter((x) => !inR.has(x)).map((x) => x.t);
  const onlyI = i.filter((x) => !inI.has(x)).map((x) => x.t);
  return { onlyR, onlyI, conflicts };
}

function traineeChecks(p) {
  const list = p.trainees || [];
  const itin = p.itinerary || [];
  const insured = list.filter((t) => t.insured !== 0).length;
  const listDays = list.reduce((s, t) => Math.max(s, Number(t.days) || 0), 0);
  const fee = Number(p.finance?.insurance) || 0;
  const expect = insured * 150;
  const issues = [];
  const people = [];
  const nm = (t) => fullName(t) || "（未填姓名）";
  if (list.length && p.actual_ppl && list.length !== Number(p.actual_ppl)) {
    issues.push(`名单 ${list.length} 人与实到 ${p.actual_ppl} 人不一致，保险按名单人数购买`);
  }
  if (list.length && expect && Math.abs(fee - expect) > 1) {
    issues.push(`结算表保险费 ${money(fee)} 元，与 ${insured} 人 × 150 元（${money(expect)}）不符`);
  }
  if (listDays && p.days && listDays > Number(p.days)) issues.push(`学员最长在华 ${listDays} 天，超过本期 ${p.days} 天，住宿费需按实际天数复核`);

  if (itin.length) {
    const m = matchPeople(list, itin);
    const cap = (arr) => arr.length <= 6 ? arr.map(nm).join("、") : arr.slice(0, 6).map(nm).join("、") + ` 等 ${arr.length} 人`;
    if (m.onlyR.length) people.push({ cls: "b-red", text: `名单有、行程单无：${cap(m.onlyR)}` });
    if (m.onlyI.length) people.push({ cls: "b-amber", text: `行程单有、名单无：${cap(m.onlyI)}` });
    m.conflicts.forEach((c) => people.push({ cls: "b-red", text: `${c.type}：${c.a} ↔ ${c.b}（${c.pp}）` }));
    list.forEach((t) => {
      const key = normId(t.passport) || fullName(t);
      const itx = itin.find((x) => (normId(x.passport) || fullName(x)) === key);
      if (Number(t.transit) > 0 && !itx) people.push({ cls: "b-amber", text: `中转费 ${nm(t)} 已发，但行程单无记录` });
      if (itx && Number(itx.transit_hours) > 6 && Number(t.transit) === 0) people.push({ cls: "b-amber", text: `行程单 ${nm(t)} 中转 ${Number(itx.transit_hours)}h，未发中转费` });
    });
  }

  const seen = {};
  list.forEach((t) => {
    const name = nm(t); const pp = normId(t.passport);
    if (!pp) people.push({ cls: "b-amber", text: `护照缺失：${name}` });
    else if (seen[pp]) people.push({ cls: "b-red", text: `护照重复：${name}（${pp}）` });
    seen[pp] = true;
    if (!Number(t.days)) people.push({ cls: "b-amber", text: `零用天数缺失：${name}` });
    if (t.insured === 0) people.push({ cls: "b-gray", text: `未投保：${name}` });
  });
  return { insured, expect, fee, issues, people };
}

function traineeSheet(p) {
  const rows = (p.trainees || []).map((t) => ({ ...t }));
  while (rows.length < 1) rows.push({ seq: 1, surname: "", given_name: "", country: "", level: "", passport: "", arrival: p.start_date, departure: p.end_date, days: p.days, insured: 1 });
  const el = openSheet(`${p.code} · 学员名单`, `
    <div class="point" style="margin:0 0 12px"><b>联动规则</b>　名单人数变化 → 提示保险人数与实际人数差异；勾选「投保」的人数 × 150 元即为应列保险费；抵离日期换算出在华天数，住宿天数应 ≥ 在华天数。</div>
    <div class="tbl-wrap" style="max-height:52vh;overflow:auto"><table class="tbl trav-tbl">
      <thead><tr><th style="width:38px">#</th><th>姓</th><th>名</th><th>国家</th><th>级别</th><th>护照号</th><th>抵华</th><th>离华</th><th>天数</th><th style="width:52px">投保</th><th></th></tr></thead>
      <tbody id="trBody">${rows.map(travRow).join("")}</tbody>
    </table></div>
    <div class="flex mt12" style="gap:8px">
      <button class="btn btn-sm" id="trAdd">＋ 增加一行</button>
      <span class="muted" style="font-size:11.5px;margin-left:auto" id="trStat">共 ${rows.length} 人</span>
      <button class="btn btn-gold btn-sm" id="trSave">保存名单</button>
    </div>`, 980);
  const body = el.querySelector("#trBody");
  const renumber = () => $$("#trBody tr").forEach((tr, i) => { tr.querySelector(".tr-seq").textContent = i + 1; });
  renumber();
  el.querySelector("#trAdd").addEventListener("click", () => {
    body.insertAdjacentHTML("beforeend", travRow({ seq: body.children.length + 1, arrival: p.start_date, departure: p.end_date, days: p.days, insured: 1 }));
    renumber();
    el.querySelector("#trStat").textContent = `共 ${body.children.length} 人`;
  });
  body.addEventListener("click", (e) => {
    const b = e.target.closest("[data-del]");
    if (!b) return;
    b.closest("tr").remove();
    renumber();
    el.querySelector("#trStat").textContent = `共 ${body.children.length} 人`;
  });
  body.addEventListener("change", (e) => {
    if (!e.target.classList.contains("tr-in")) return;
    const tr = e.target.closest("tr");
    if (e.target.dataset.k === "arrival" || e.target.dataset.k === "departure") {
      const a = tr.querySelector('[data-k="arrival"]').value, d = tr.querySelector('[data-k="departure"]').value;
      if (a && d) {
        const days = daysBetween(a, d) + 1;
        tr.querySelector('[data-k="days"]').value = days > 0 ? days : 0;
        if (days <= 0) toast("离华日期早于抵华日期", "err");
      }
    }
  });
  el.querySelector("#trSave").addEventListener("click", async () => {
    const list = $$("#trBody tr").map((tr, i) => {
      const o = { seq: i + 1 };
      tr.querySelectorAll(".tr-in").forEach((inp) => {
        o[inp.dataset.k] = inp.dataset.k === "insured" ? (inp.checked ? 1 : 0) : inp.value.trim();
      });
      return o;
    }).filter((t) => t.surname || t.given_name);
    if (!list.length) return toast("至少填一位学员", "err");
    try {
      const res = await api(`/api/trainees/${p.code}`, { method: "POST", body: JSON.stringify({ rows: list }) });
      el.remove();
      toast(`已保存 ${res.count} 人，投保 ${res.insured} 人`, "ok");
      openClass(p.code, "overview");
    } catch (e) { toast(e.message, "err"); }
  });
}

function travRow(t) {
  const cell = (k, v, type = "text", w = "") => `<td><input class="tr-in" data-k="${k}" type="${type}" value="${esc(v ?? "")}" style="${w}"></td>`;
  return `<tr>
    <td class="tr-seq muted">${t.seq || ""}</td>
    ${cell("surname", t.surname)}
    ${cell("given_name", t.given_name)}
    ${cell("country", t.country, "text", "width:86px")}
    ${cell("level", t.level, "text", "width:64px")}
    ${cell("passport", t.passport, "text", "width:110px")}
    ${cell("arrival", t.arrival, "date", "width:118px")}
    ${cell("departure", t.departure, "date", "width:118px")}
    ${cell("days", t.days, "number", "width:52px")}
    <td style="text-align:center"><input class="tr-in" data-k="insured" type="checkbox" ${t.insured === 0 || t.insured === "0" ? "" : "checked"}></td>
    <td><button class="x-btn" data-del title="删除">×</button></td>
  </tr>`;
}

function itinerarySheet(p) {
  const rows = (p.itinerary || []).map((t) => ({ ...t }));
  while (rows.length < 1) rows.push({ seq: 1, surname: "", given_name: "", passport: "", flight: "", arrival: p.start_date, transit_hours: "", note: "" });
  const el = openSheet(`${p.code} · 行程单清单`, `
    <div class="point" style="margin:0 0 12px"><b>联动规则</b>　行程单人员与学员名单按护照号（缺失时按姓名）自动比对；中转时长 &gt;6 小时才计发境外中转费。保存后回班级页查看「人员比对」结果。</div>
    <div class="tbl-wrap" style="max-height:52vh;overflow:auto"><table class="tbl trav-tbl">
      <thead><tr><th style="width:38px">#</th><th>姓</th><th>名</th><th>护照号</th><th>抵华航班 / 行程单号</th><th>抵华日期</th><th>中转时长(h)</th><th>备注</th><th></th></tr></thead>
      <tbody id="itBody">${rows.map(itinRow).join("")}</tbody>
    </table></div>
    <div class="flex mt12" style="gap:8px">
      <button class="btn btn-sm" id="itAdd">＋ 增加一行</button>
      <span class="muted" style="font-size:11.5px;margin-left:auto" id="itStat">共 ${rows.length} 人</span>
      <button class="btn btn-gold btn-sm" id="itSave">保存行程单</button>
    </div>`, 980);
  const body = el.querySelector("#itBody");
  const renumber = () => $$("#itBody tr").forEach((tr, i) => { tr.querySelector(".tr-seq").textContent = i + 1; });
  renumber();
  el.querySelector("#itAdd").addEventListener("click", () => {
    body.insertAdjacentHTML("beforeend", itinRow({ seq: body.children.length + 1, arrival: p.start_date }));
    renumber(); el.querySelector("#itStat").textContent = `共 ${body.children.length} 人`;
  });
  body.addEventListener("click", (e) => {
    const b = e.target.closest("[data-del]");
    if (!b) return;
    b.closest("tr").remove(); renumber(); el.querySelector("#itStat").textContent = `共 ${body.children.length} 人`;
  });
  el.querySelector("#itSave").addEventListener("click", async () => {
    const list = $$("#itBody tr").map((tr, i) => {
      const o = { seq: i + 1 };
      tr.querySelectorAll(".tr-in").forEach((inp) => { o[inp.dataset.k] = inp.value.trim(); });
      return o;
    }).filter((t) => t.surname || t.given_name);
    if (!list.length) return toast("至少填一位行程人员", "err");
    try {
      const res = await api(`/api/itinerary/${p.code}`, { method: "POST", body: JSON.stringify({ rows: list }) });
      el.remove(); toast(`已保存 ${res.count} 人行程单`, "ok"); openClass(p.code, "overview");
    } catch (e) { toast(e.message, "err"); }
  });
}

function itinRow(t) {
  const cell = (k, v, type = "text", w = "") => `<td><input class="tr-in" data-k="${k}" type="${type}" value="${esc(v ?? "")}" style="${w}"></td>`;
  return `<tr>
    <td class="tr-seq muted">${t.seq || ""}</td>
    ${cell("surname", t.surname)}
    ${cell("given_name", t.given_name)}
    ${cell("passport", t.passport, "text", "width:110px")}
    ${cell("flight", t.flight, "text", "width:150px")}
    ${cell("arrival", t.arrival, "date", "width:118px")}
    ${cell("transit_hours", t.transit_hours, "number", "width:76px")}
    ${cell("note", t.note, "text", "width:120px")}
    <td><button class="x-btn" data-del title="删除">×</button></td>
  </tr>`;
}

/* ---------------- 首页：节点提醒 + 归档体检 ---------------- */
function nodeAlerts(projects) {
  const out = [];
  for (const p of projects) {
    if (p.status === "已归档") continue;
    for (const st of META.flow || []) {
      for (const n of st.nodes) {
        const date = nodeDate(n, p.start_date, p.end_date);
        if (!date) continue;
        const gap = daysBetween(TODAY(), date);
        if (gap >= -30 && gap <= 10) out.push({ code: p.code, date, gap, title: n.title, stage: st.name, stageKey: st.key, owner: n.owner });
      }
    }
  }
  return out.sort((a, b) => a.gap - b.gap);
}

function alertBanner(projects) {
  const list = nodeAlerts(projects);
  const overdue = list.filter((x) => x.gap < 0);
  const soon = list.filter((x) => x.gap >= 0 && x.gap <= 10);
  if (!list.length) return "";
  return `<div class="alert-bar ${overdue.length ? "is-over" : ""}">
    <div class="ab-ico">${icon(overdue.length ? "alert" : "clock")}</div>
    <div class="ab-tx"><b>${overdue.length ? `${overdue.length} 个节点已逾期` : `${soon.length} 个节点 10 天内到期`}</b>
      <span>${esc((overdue[0] || soon[0])?.code || "")} · ${esc((overdue[0] || soon[0])?.title || "")}</span></div>
    <div class="ab-act">
      <button class="btn btn-sm" id="abDetail">查看全部 ${list.length} 项</button>
      <button class="btn btn-sm btn-soft" id="abHealth">${icon("check")}归档体检</button>
    </div></div>`;
}

function alertsSheet(projects) {
  const list = nodeAlerts(projects);
  openSheet("时间节点提醒", `
    <div class="point" style="margin:0 0 12px"><b>规则</b>　以开班日 / 结班日推算每个节点日期；逾期 30 天内与未来 10 天到期的节点在此集中提醒，点班级名进入处理。</div>
    <table class="tbl"><thead><tr><th>日期</th><th>班级</th><th>节点</th><th>阶段</th><th>状态</th></tr></thead><tbody>
      ${list.map((x) => `<tr><td class="mono">${x.date.slice(5)}</td>
        <td><a class="link" href="#/class/${x.code}/${x.stageKey}">${x.code}</a></td>
        <td>${esc(x.title)}<div class="muted" style="font-size:11px">${esc(x.owner)}</div></td>
        <td class="muted">${esc(x.stage)}</td>
        <td>${x.gap < 0 ? `<span class="badge b-red">逾期 ${-x.gap} 天</span>` : x.gap === 0 ? `<span class="badge b-gold">今天</span>` : `<span class="badge b-blue">${x.gap} 天后</span>`}</td></tr>`).join("")}
    </tbody></table>`, 820);
}

async function healthCheck() {
  const stats = await api("/api/stats");
  const missing = stats.missing || [];
  const byCode = {};
  for (const m of missing) (byCode[m.code] || (byCode[m.code] = [])).push(m);
  const emptyProjects = stats.projects.filter((p) => !(p.files > 0) && p.status !== "已归档");
  openSheet("归档体检", `
    <div class="grid g3" style="margin-bottom:14px">
      ${[["缺件总数", stats.missing_total + " 项"], ["涉及班级", Object.keys(byCode).length + " 期"],
         ["零附件班级", emptyProjects.length + " 期"]].map(([k, v]) => `<div class="card kpi" style="padding:14px">
        <div class="label">${k}</div><div class="value" style="font-size:24px">${v}</div></div>`).join("")}
    </div>
    <table class="tbl"><thead><tr><th>班级</th><th>缺件（按阶段）</th><th>最近缺口</th></tr></thead><tbody>
      ${Object.entries(byCode).map(([code, list]) => `<tr><td><a class="link" href="#/class/${code}/settlement">${code}</a></td>
        <td class="muted" style="font-size:11.5px">${list.slice(0, 6).map((m) => `${esc(m.def_code)} ${esc(m.name)}`).join("；")}${list.length > 6 ? ` …共 ${list.length} 项` : ""}</td>
        <td>${badge(list[0].status)}</td></tr>`).join("")}
    </tbody></table>
    <div class="point mt12"><b>提示</b>　报送前请确认：① 附件 5/9 签收单已签字；② 审核结果与本表已盖章；③ 附件 17 清单与实物一致。</div>`, 900);
}

/* ---------------- 版本替换 ---------------- */
function replaceFile(fileId, code, defCode) {
  const inp = document.createElement("input");
  inp.type = "file";
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    fd.append("def_code", defCode);
    fd.append("replace", fileId);
    fd.append("note", "换版上传");
    try {
      await api(`/api/projects/${code}/files`, { method: "POST", body: fd });
      toast("已换版，旧版本保留为历史", "ok");
      openClass(code, "settlement");
    } catch (e) { toast(e.message, "err"); }
  };
  inp.click();
}
boot();
