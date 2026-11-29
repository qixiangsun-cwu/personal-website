/* 管理端 · 全部班级动态可视化与导出 */
let META = null;
let DATA = null;
const A = { q: "", status: "", type: "", selected: new Set(), view: "overview" };

async function boot() {
  META = await api("/api/meta");
  DATA = await api("/api/stats");
  window.addEventListener("hashchange", route);
  route();
}

function nav(active) {
  const items = [
    { h: "#/overview", i: "chart", t: "总览" },
    { h: "#/classes", i: "grid", t: "班级监控" },
    { h: "#/missing", i: "alert", t: "材料缺口" },
    { h: "#/export", i: "down", t: "导出中心" },
  ];
  $("#nav").innerHTML = `<div class="nav-label">管理端</div>` + items.map((n) =>
    `<a href="${n.h}" class="${active === n.h ? "active" : ""}">${icon(n.i)}<span>${n.t}</span>
      ${n.h === "#/missing" && DATA ? `<span class="count">${DATA.missing_total}</span>` : ""}</a>`).join("");
}

function route() {
  const h = location.hash.slice(1) || "/overview";
  $("#crumb").innerHTML = `管理端 / <b>${{ "/overview": "总览", "/classes": "班级监控", "/missing": "材料缺口", "/export": "导出中心" }[h] || "总览"}</b>`;
  nav(h);
  if (h === "/classes") return viewClasses();
  if (h === "/missing") return viewMissing();
  if (h === "/export") return viewExport();
  return viewOverview();
}

/* ---------------- 总览：班级运行大屏 ---------------- */
const ST_TONE = {
  "办班中": ["#6fa8ff", "rgba(111,168,255,.16)"],
  "结算中": ["#e0b25c", "rgba(224,178,92,.16)"],
  "待结算": ["#c9a66b", "rgba(201,166,107,.16)"],
  "待报送": ["#5ecfa2", "rgba(94,207,162,.16)"],
  "已归档": ["#a99be8", "rgba(169,155,232,.16)"],
  "预算中": ["#78a7e8", "rgba(120,167,232,.15)"],
  "待启动": ["#8ea1b8", "rgba(142,161,184,.14)"],
};
const toneOf = (s) => ST_TONE[s] || ST_TONE["待启动"];
const RANK = { "待结算": 0, "办班中": 1, "结算中": 2, "待报送": 3, "预算中": 4, "待启动": 5, "已归档": 6 };
const dayGap = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

function classAlert(p) {
  const end = p.end_date || "";
  if (p.status === "待结算") {
    const d = dayGap(META.today, end);
    return d > 0 ? `结算超期 ${d} 天` : "";
  }
  if (p.status === "结算中") {
    const d = dayGap(META.today, end) - 15;
    return d > 0 ? `结算超期 ${d} 天` : "";
  }
  if (p.status === "待报送") {
    const d = dayGap(META.today, end) - 21;
    return d > 0 ? `报送超期 ${d} 天` : "";
  }
  return "";
}

function viewOverview() {
  const d = DATA;
  const st = d.status_count;
  const avg = Math.round(d.projects.reduce((s, p) => s + p.progress, 0) / (d.projects.length || 1));
  const settled = (d.total_settle / (d.total_budget || 1) * 100).toFixed(1);
  const missMap = {};
  d.missing.forEach((m) => { missMap[m.project] = (missMap[m.project] || 0) + 1; });
  const inSettle = (st["待结算"] || 0) + (st["结算中"] || 0) + (st["待报送"] || 0);
  const wall = [...d.projects].sort((a, b) => {
    const ra = RANK[a.status] ?? 9, rb = RANK[b.status] ?? 9;
    if (ra !== rb) return ra - rb;
    return String(a.end_date || "").localeCompare(String(b.end_date || ""));
  });
  const lateList = wall.map((p) => {
    const msg = classAlert(p);
    return { p, msg, n: Number((msg.match(/\d+/) || [0])[0]) };
  }).filter((x) => x.msg);
  const maxLate = lateList.reduce((m, x) => Math.max(m, x.n), 0);

  $("#view").innerHTML = `
    <div class="page-head" style="margin-bottom:14px">
      <div><h2>班级运行大屏</h2><p>${d.project_total} 期短期援外培训 · 一屏看全班级所处阶段、材料缺口与结算进度</p></div>
      <div class="right"><a class="btn btn-gold" href="#/export">${icon("down")}导出中心</a></div>
    </div>

    <div class="screen">
      <div class="screen-head">
        <div>
          <div class="screen-kicker">2026 CWU · MOFCOM Training</div>
          <div class="screen-title">班级运行状态</div>
        </div>
        <div class="screen-live"><i></i>数据实时</div>
        <div class="screen-date">截至 ${META.today} · 共 ${d.project_total} 期</div>
      </div>
      <div class="screen-sum">
        <div class="ss"><b>${d.project_total}</b><span>在管班级</span></div>
        <div class="ss"><b>${st["办班中"] || 0}</b><span>办班中</span></div>
        <div class="ss"><b>${inSettle}</b><span>结算 / 报送阶段</span></div>
        <div class="ss"><b>${lateList.length}</b><span>超期未结算</span></div>
        <div class="ss"><b>${maxLate}</b><span>最长逾期</span><em>天</em></div>
        <div class="ss"><b>${d.missing_total}</b><span>必备材料缺口</span><em>项</em></div>
        <div class="ss"><b>${avg}</b><span>平均完成度</span><em>%</em></div>
      </div>
      <div class="wall-legend">
        ${["办班中", "结算中", "待结算", "待报送", "已归档", "预算中", "待启动"].map((s) =>
          `<span><i style="background:${toneOf(s)[0]}"></i>${s} ${st[s] || 0}</span>`).join("")}
      </div>
      <div class="wall">
        ${wall.map((p) => {
          const [tone, bg] = toneOf(p.status);
          const miss = missMap[p.code] || 0;
          const alert = classAlert(p);
          const state = p.status;
          return `<a class="tile ${alert ? "hot" : ""}" style="--tone:${tone};--tone-bg:${bg}"
            href="index.html#/class/${p.code}/overview" target="_blank"
            title="${esc(p.code)} ${esc(p.name)}｜${p.status}｜完成 ${p.progress}%｜缺 ${miss} 项${alert ? "｜" + alert : ""}">
            <div class="t-head">
              <span class="t-code">${p.code.replace("YY26-", "")}<small>期</small></span>
              <span class="t-state">${esc(state)}</span>
            </div>
            <div class="t-name">${esc(p.name)}</div>
            <div class="t-prog"><div class="bar"><i style="width:${p.progress}%"></i></div><span>${p.progress}%</span></div>
            <div class="t-foot">
              <span>${(p.start_date || "").slice(5)} – ${(p.end_date || "").slice(5)}</span>
              <span class="${miss ? "warn" : ""}">${miss ? `缺 ${miss} 项` : "材料齐"}</span>
            </div>
          </a>`;
        }).join("") || `<div class="screen-empty">暂无班级数据</div>`}
        ${[
          { h: "#/missing", k: "材料缺口", v: `${d.missing_total} 项`, s: "按班级查看缺件" },
          { h: "#/classes", k: "超期未结算", v: `${lateList.length} 期`, s: `最久 ${maxLate} 天` },
          { h: "#/export", k: "导出中心", v: "班级材料包", s: "Excel / ZIP" },
          { h: "index.html", k: "财务端", v: "流程与口径", s: "返回工作台", blank: true },
        ].map((a) => `<a class="tile action" href="${a.h}" ${a.blank ? 'target="_blank"' : ""}>
          <div class="a-kicker">${a.k}</div>
          <div class="a-main">${a.v}</div>
          <div class="a-sub">${a.s} →</div>
        </a>`).join("")}
      </div>
    </div>

    <div class="grid g4">
      ${[
        ["项目总数", d.project_total, "期", `已归档 ${st["已归档"] || 0} 期`, "#2e5c93", "grid"],
        ["待结算 / 结算中", (st["待结算"] || 0) + (st["结算中"] || 0), "期", `待报送 ${st["待报送"] || 0} 期 · 已归档 ${st["已归档"] || 0} 期`, "#a8834a", "clock"],
        ["平均材料完成度", avg, "%", `必备缺口 ${d.missing_total} 项`, "#6b5bd2", "check"],
        ["结算合计", money0(d.total_settle), "元", `预算合计 ${money0(d.total_budget)} 元（${settled}%）`, "#24795d", "money"],
      ].map(([l, v, u, f, c, ic]) => `<div class="card kpi">
        <div class="label">${icon(ic, "")}${l}</div>
        <div class="value">${v}<small>${u}</small></div>
        <div class="foot">${f}</div>
        <div class="accent" style="background:${c}14;color:${c}">${icon(ic, "")}</div></div>`).join("")}
    </div>
    <div class="grid g-2-1 mt20">
      <div class="card"><div class="card-head"><h3>月度开班分布</h3><span class="sub">按开班月份统计</span></div>
        <div class="card-body"><div id="cMonth"></div></div></div>
      <div class="card"><div class="card-head"><h3>班级状态</h3></div>
        <div class="card-body"><div id="cStatus"></div></div></div>
    </div>
    <div class="grid g-2-1 mt20">
      <div class="card"><div class="card-head"><h3>全年开班甘特</h3><span class="sub">颜色表示财务阶段</span>
        <div class="right legend" style="margin:0;font-size:11px">
          ${[["办班中", "#6fa8ff"], ["结算中", "#e0b25c"], ["待结算", "#c9a66b"], ["待报送", "#5ecfa2"], ["已归档", "#a99be8"], ["待启动", "#8ea1b8"]]
            .map(([t, c]) => `<span><i style="background:${c}"></i>${t}</span>`).join("")}
        </div></div>
        <div class="card-body" style="max-height:560px;overflow:auto"><div id="cGantt"></div></div></div>
      <div>
        <div class="card"><div class="card-head"><h3>阶段完成度</h3></div>
          <div class="card-body"><div id="cStage"></div></div></div>
        <div class="card mt16"><div class="card-head"><h3>结算金额 TOP</h3></div>
          <div class="card-body" style="padding:0"><table class="tbl">
            <tbody>${[...d.projects].sort((a, b) => b.settle - a.settle).slice(0, 6).map((p) => `
              <tr><td><a class="link" href="#/classes">${esc(p.code)}</a></td>
                <td style="font-size:12px">${esc(p.name.slice(0, 16))}</td>
                <td class="num"><b>${money0(p.settle)}</b></td></tr>`).join("")}
            </tbody></table></div></div>
      </div>
    </div>`;
  const months = ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
  const mmap = Object.fromEntries(d.months.map((m) => [m.month, m.count]));
  bars($("#cMonth"), months.map((m) => ({ label: m.slice(5) + "月", value: mmap[m] || 0 })), { gold: true });
  donut($("#cStatus"), [
    { label: "已归档", value: st["已归档"] || 0, color: "#a99be8" },
    { label: "待报送", value: st["待报送"] || 0, color: "#5ecfa2" },
    { label: "结算中", value: st["结算中"] || 0, color: "#e0b25c" },
    { label: "待结算", value: st["待结算"] || 0, color: "#c9a66b" },
    { label: "办班中", value: st["办班中"] || 0, color: "#6fa8ff" },
    { label: "待启动", value: (st["待启动"] || 0) + (st["预算中"] || 0), color: "#8ea1b8" },
  ], { center: d.project_total, centerLabel: "期", unit: " 期" });
  barRows($("#cStage"), d.stage_stat.map((s) => ({ label: s.name, pct: s.progress })));
  gantt($("#cGantt"), d.projects);
}

/* ---------------- 班级监控 ---------------- */
function viewClasses() {
  const d = DATA;
  const statuses = ["", "待启动", "预算中", "办班中", "结算中", "待结算", "待报送", "已归档"];
  $("#view").innerHTML = `
    <div class="page-head">
      <div><h2>班级监控</h2><p>按阶段、类别、状态筛选，支持勾选后批量导出</p></div>
      <div class="right">
        <input id="q" placeholder="搜索班级" style="padding:8px 12px;border:1px solid var(--line);border-radius:9px;width:200px">
        <select id="type" class="btn" style="padding:8px 12px"><option value="">全部类别</option><option>多边</option><option>双边</option></select>
        <button class="btn btn-gold" id="exportSel">${icon("down")}导出所选</button>
      </div>
    </div>
    <div class="flex wrap" style="gap:8px;margin-bottom:14px" id="chips">
      ${statuses.map((s) => `<button class="btn btn-sm ${s === "" ? "btn-primary" : ""}" data-st="${s}">${s || "全部"}</button>`).join("")}
    </div>
    <div class="card"><div class="tbl-wrap"><table class="tbl">
      <thead><tr>
        <th style="width:34px"><input type="checkbox" id="all"></th>
        <th>编号</th><th>班级名称</th><th>类别</th><th>举办时间</th><th>人数</th>
        <th>阶段</th><th style="min-width:130px">材料完成度</th><th>结算金额</th><th></th>
      </tr></thead><tbody id="rows"></tbody></table></div></div>`;
  const draw = () => {
    const q = ($("#q").value || "").toLowerCase();
    const st = $("#chips .btn-primary")?.dataset.st || "";
    const tp = $("#type").value;
    const rows = d.projects.filter((p) => (!st || p.status === st) && (!tp || p.type === tp) &&
      (!q || (p.name + p.code).toLowerCase().includes(q)));
    $("#rows").innerHTML = rows.map((p) => `<tr>
      <td><input type="checkbox" data-code="${p.code}" ${A.selected.has(p.code) ? "checked" : ""}></td>
      <td><b>${p.code}</b></td>
      <td><a class="link" href="index.html#/class/${p.code}/overview" target="_blank">${esc(p.name)}</a></td>
      <td><span class="badge b-navy">${p.type}</span></td>
      <td class="muted" style="white-space:nowrap">${p.start_date.slice(5)} ~ ${p.end_date.slice(5)}</td>
      <td class="num">${p.actual_ppl || p.plan_ppl}</td>
      <td>${badge(p.status)}</td>
      <td><div class="flex"><div class="bar" style="flex:1"><i style="width:${p.progress}%"></i></div>
        <span class="mono" style="font-size:11.5px;color:var(--ink-3)">${p.progress}%</span></div></td>
      <td class="num">${p.settle ? money0(p.settle) : "—"}</td>
      <td class="right"><button class="btn btn-sm" data-one="${p.code}">导出</button></td>
    </tr>`).join("") || `<tr><td colspan="10"><div class="empty">没有匹配的班级</div></td></tr>`;
    $$("[data-code]").forEach((c) => c.addEventListener("change", () => {
      c.checked ? A.selected.add(c.dataset.code) : A.selected.delete(c.dataset.code);
    }));
    $$("[data-one]").forEach((b) => b.addEventListener("click", () => WBX.packClass(b.dataset.one)));
  };
  $("#q").addEventListener("input", draw);
  $("#type").addEventListener("change", draw);
  $("#all").addEventListener("change", (e) => {
    $$("[data-code]").forEach((c) => { c.checked = e.target.checked; c.dispatchEvent(new Event("change")); });
  });
  $("#chips").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-st]");
    if (!b) return;
    $$("#chips .btn").forEach((x) => x.classList.remove("btn-primary"));
    b.classList.add("btn-primary"); draw();
  });
  $("#exportSel").addEventListener("click", () => {
    if (!A.selected.size) return toast("请先勾选班级");
    WBX.batchCodes(Array.from(A.selected));
  });
  draw();
}

/* ---------------- 材料缺口 ---------------- */
function viewMissing() {
  const d = DATA;
  const byProject = {};
  d.missing.forEach((m) => {
    (byProject[m.project] = byProject[m.project] || { name: m.name, items: [] }).items.push(m);
  });
  const rows = Object.entries(byProject).sort((a, b) => b[1].items.length - a[1].items.length);
  $("#view").innerHTML = `
    <div class="page-head">
      <div><h2>材料缺口</h2><p>全部班级必备材料中“未开始 / 需补正”共 ${d.missing_total} 项，按班级汇总</p></div>
      <div class="right"><a class="btn" href="#" onclick="WBX.batchAll();return false;">${icon("down")}导出全部班级材料</a></div>
    </div>
    <div class="card"><div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>班级</th><th>缺口</th><th>涉及阶段</th><th>明细</th><th></th></tr></thead>
      <tbody>${rows.map(([code, g]) => {
        const stages = [...new Set(g.items.map((i) => i.stage))];
        return `<tr>
          <td><b>${code}</b><div class="muted" style="font-size:11.5px">${esc(g.name.slice(0, 18))}</div></td>
          <td><span class="badge b-amber">${g.items.length} 项</span></td>
          <td>${stages.map((s) => `<span class="badge b-gray">${META.stages.find((x) => x.key === s)?.short || s}</span>`).join(" ")}</td>
          <td class="muted" style="font-size:12px">${g.items.slice(0, 3).map((i) => esc(i.material)).join("、")}${g.items.length > 3 ? " 等" : ""}</td>
          <td class="right"><a class="btn btn-sm" href="index.html#/class/${code}/${stages[0]}" target="_blank">去处理</a></td>
        </tr>`;
      }).join("") || `<tr><td colspan="5"><div class="empty">暂无缺口</div></td></tr>`}
      </tbody></table></div></div>`;
}

/* ---------------- 导出中心 ---------------- */
function viewExport() {
  $("#view").innerHTML = `
    <div class="page-head"><div><h2>导出中心</h2><p>按班级导出材料包，或按方案条件批量导出汇总</p></div></div>
    <div class="grid g2">
      <div class="card">
        <div class="card-head"><h3>按班级导出</h3><span class="sub">单班材料包</span></div>
        <div class="card-body">
          <div class="field"><label>选择班级</label>
            <select id="one">${DATA.projects.map((p) => `<option value="${p.code}">${p.code} ${esc(p.name)}（${p.status}）</option>`).join("")}</select>
          </div>
          <p class="muted" style="font-size:12.5px">包含：附件18 结算明细表、附件19 收支表、附件13 拨款申请表、附件1 食宿明细（有学员数据时）、材料清单、班级财务数据 JSON、已上传的全部附件。</p>
          <button class="btn btn-primary" id="doOne">${icon("down")}导出该班材料包</button>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>按方案批量导出</h3><span class="sub">按阶段 / 类别 / 状态</span></div>
        <div class="card-body">
          <div class="form-row" style="grid-template-columns:1fr 1fr">
            <div class="field"><label>财务阶段</label>
              <select id="x-status"><option value="">全部阶段</option>
                ${["待启动", "预算中", "办班中", "结算中", "待结算", "待报送", "已归档"].map((s) => `<option>${s}</option>`).join("")}</select></div>
            <div class="field"><label>项目类别</label>
              <select id="x-type"><option value="">全部类别</option><option>多边</option><option>双边</option></select></div>
          </div>
          <div class="field"><label>关键字（可选）</label><input id="x-q" placeholder="如：江西 / 数字 / 东盟"></div>
          <p class="muted" style="font-size:12.5px;margin-top:12px">批量包内含《财务汇总表》与每个班级的完整材料包，可直接按文件夹归档。</p>
          <button class="btn btn-gold" id="doBatch">${icon("down")}按条件导出</button>
          <button class="btn" id="doAll" style="margin-left:8px">导出全年</button>
        </div>
      </div>
    </div>
    <div class="card mt16">
      <div class="card-head"><h3>导出说明</h3></div>
      <div class="card-body" style="font-size:12.8px;color:var(--ink-2)">
        <ul style="margin:0;padding-left:18px">
          <li>导出内容取自工作台当前数据；请确认班级的结算明细已保存、材料状态已更新。</li>
          <li>附件 1/13/18/19 为系统生成版式，正式报送仍需按原模板打印、签字、盖章、装订并回填页码。</li>
          <li>按方案导出用于留档与汇总，不替代商务部系统内的逐班报送。</li>
        </ul>
      </div>
    </div>`;
  $("#doOne").addEventListener("click", () => WBX.packClass($("#one").value));
  $("#doBatch").addEventListener("click", () => {
    const qs = new URLSearchParams();
    if ($("#x-status").value) qs.set("status", $("#x-status").value);
    if ($("#x-type").value) qs.set("type", $("#x-type").value);
    if ($("#x-q").value) qs.set("q", $("#x-q").value);
    WBX.batchQuery(qs);
  });
  $("#doAll").addEventListener("click", () => WBX.batchAll());
}

boot();
