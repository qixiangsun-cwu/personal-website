/* 轻量 SVG 图表（离线可用，无外部依赖） */
const PALETTE = ["#16243a", "#2e5c93", "#a8834a", "#24795d", "#7d8896", "#ac7417", "#b8433a", "#c9c2b4"];

function donut(el, items, opts = {}) {
  const size = opts.size || 190, r = size * 0.34, cx = size / 2, cy = size / 2;
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  let a0 = -Math.PI / 2, paths = "";
  items.forEach((it, idx) => {
    if (it.value <= 0) return;
    const a1 = a0 + (it.value / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const [x0, y0] = p(r, a0), [x1, y1] = p(r, a1);
    const [x2, y2] = p(r * 0.62, a1), [x3, y3] = p(r * 0.62, a0);
    paths += `<path d="M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r * .62},${r * .62} 0 ${large} 0 ${x3},${y3} Z"
      fill="${it.color || PALETTE[idx % PALETTE.length]}" opacity=".92">
      <title>${esc(it.label)}：${it.value}</title></path>`;
    a0 = a1;
  });
  el.innerHTML = `<div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${paths}
      <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="22" font-weight="700" fill="#101b2b">${opts.center || total}</text>
      <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="10" fill="#7d8896">${esc(opts.centerLabel || "合计")}</text>
    </svg>
    <div style="flex:1;min-width:120px">${items.map((it, idx) => `
      <div style="display:flex;align-items:center;font-size:12px;margin-bottom:6px">
        <i style="width:9px;height:9px;border-radius:3px;background:${it.color || PALETTE[idx % PALETTE.length]};display:inline-block;margin-right:7px"></i>
        <span style="color:#414f5e">${esc(it.label)}</span>
        <b style="margin-left:auto;font-variant-numeric:tabular-nums">${it.value}${opts.unit || ""}</b>
      </div>`).join("")}</div>
  </div>`;
}

function bars(el, data, opts = {}) {
  const W = 560, H = opts.height || 190, padL = 34, padB = 26, padT = 14;
  const max = Math.max(...data.map((d) => d.value), 1);
  const bw = (W - padL - 10) / data.length;
  let g = "";
  for (let i = 0; i <= 3; i++) {
    const y = padT + (H - padT - padB) * (i / 3);
    const v = Math.round(max * (1 - i / 3));
    g += `<line x1="${padL}" y1="${y}" x2="${W - 6}" y2="${y}" stroke="#f1ece3"/>
          <text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-size="9" fill="#a7b0ba">${v}</text>`;
  }
  data.forEach((d, i) => {
    const h = (d.value / max) * (H - padT - padB);
    const x = padL + i * bw + bw * 0.24, y = H - padB - h;
    g += `<rect x="${x}" y="${y}" width="${bw * .52}" height="${Math.max(h, 1)}" rx="3"
      fill="${d.color || (opts.gold ? "#a8834a" : "#2e5c93")}" opacity=".88"><title>${esc(d.label)}：${d.value}</title></rect>
      <text x="${x + bw * .26}" y="${H - padB + 14}" text-anchor="middle" font-size="9.5" fill="#7d8896">${esc(d.label)}</text>`;
    if (d.value) g += `<text x="${x + bw * .26}" y="${y - 4}" text-anchor="middle" font-size="9.5" fill="#414f5e">${d.value}</text>`;
  });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">${g}</svg>`;
}

function hbars(el, data, opts = {}) {
  el.innerHTML = data.map((d, i) => `
    <div style="margin-bottom:11px">
      <div style="display:flex;font-size:12px;margin-bottom:4px">
        <span style="color:#414f5e">${esc(d.label)}</span>
        <b style="margin-left:auto;font-variant-numeric:tabular-nums">${d.value}%</b>
      </div>
      <div class="bar ${opts.gold ? "gold" : ""}"><i style="width:${Math.min(d.value, 100)}%;background:${d.color || ""}"></i></div>
    </div>`).join("");
}

/* 阶段完成度：名称 / 进度条 / 百分比与计数 */
function barRows(el, rows) {
  el.innerHTML = rows.map((r) => `
    <div class="bar-row">
      <div class="lb">${esc(r.label)}</div>
      <div class="bar"><i style="width:${Math.min(r.pct || 0, 100)}%;${(r.pct || 0) >= 100 ? "background:var(--green)" : ""}"></i></div>
      <div class="vl"><b>${r.pct || 0}%</b>${r.note ? ` · ${esc(r.note)}` : ""}</div>
    </div>`).join("");
}

function gantt(el, projects, opts = {}) {
  const start = new Date("2026-04-25"), end = new Date("2026-12-10");
  const span = end - start;
  const pos = (d) => ((new Date(d) - start) / span) * 100;
  const months = [];
  for (let m = 4; m <= 11; m++) months.push(m);
  const head = months.map((m) => {
    const left = pos(`2026-${String(m).padStart(2, "0")}-01`);
    return `<span style="position:absolute;left:${left}%;font-size:9px;color:#a7b0ba;transform:translateX(-1px)">${m}月</span>`;
  }).join("");
  const grid = months.map((m) => {
    const left = pos(`2026-${String(m).padStart(2, "0")}-01`);
    return `<i style="position:absolute;left:${left}%;top:0;bottom:0;width:1px;background:#f1ece3"></i>`;
  }).join("");
  const color = (s) => ({ "已归档": "#6b5bd2", "已报送": "#1f9d74", "待报送": "#1f9d74", "结算中": "#a8834a", "待结算": "#c9821a", "办班中": "#2e5c93", "预算中": "#2e5c93", "待启动": "#b9c4d4" }[s] || "#b9c4d4");
  el.innerHTML = `<div style="position:relative;height:16px;margin-left:126px">${head}</div>
    <div style="position:relative">
      ${projects.map((p) => {
        const l = pos(p.start_date), w = Math.max(pos(p.end_date) - l, 0.8);
        return `<div class="gantt-row" style="height:22px">
          <div class="gantt-label" title="${esc(p.name)}">${esc(p.code)} ${esc(p.name.slice(0, 12))}</div>
          <div class="gantt-track" style="position:relative">${grid}
            <div class="gantt-bar" style="left:${l}%;width:${w}%;background:${color(p.status)}" title="${esc(p.code)} ${esc(p.name)}｜${p.start_date}~${p.end_date}｜${p.status}｜完成 ${p.progress}%"></div>
          </div></div>`;
      }).join("")}
    </div>`;
}

function lineChart(el, data, opts = {}) {
  const W = 560, H = opts.height || 180, padL = 40, padB = 24, padT = 12;
  if (!data.length) { el.innerHTML = `<div class="empty">暂无数据</div>`; return; }
  const max = Math.max(...data.map((d) => d.value), 1);
  const step = (W - padL - 10) / Math.max(data.length - 1, 1);
  const pts = data.map((d, i) => [padL + i * step, H - padB - (d.value / max) * (H - padT - padB)]);
  const path = pts.map((p, i) => (i ? "L" : "M") + p[0] + "," + p[1]).join(" ");
  const area = `${path} L${pts[pts.length - 1][0]},${H - padB} L${pts[0][0]},${H - padB} Z`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">
    ${[0, 1, 2, 3].map((i) => { const y = padT + (H - padT - padB) * i / 3; return `<line x1="${padL}" y1="${y}" x2="${W - 6}" y2="${y}" stroke="#f1ece3"/>
      <text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-size="9" fill="#a7b0ba">${Math.round(max * (1 - i / 3))}</text>`; }).join("")}
    <path d="${area}" fill="rgba(47,111,237,.08)"/>
    <path d="${path}" fill="none" stroke="#2e5c93" stroke-width="2"/>
    ${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="#fff" stroke="#2e5c93" stroke-width="2"><title>${esc(data[i].label)}：${data[i].value}</title></circle>
      <text x="${p[0]}" y="${H - padB + 14}" text-anchor="middle" font-size="9" fill="#7d8896">${esc(data[i].label)}</text>`).join("")}
  </svg>`;
}
