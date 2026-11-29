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

/* ---------------- 总览 ---------------- */
function viewOverview() {
  const d = DATA;
  const st = d.status_count;
  const avg = Math.round(d.projects.reduce((s, p) => s + p.progress, 0) / (d.projects.length || 1));
  const settled = (d.total_settle / (d.total_budget || 1) * 100).toFixed(1);
  $("#view").innerHTML = `
    <div class="page-head">
      <div><h2>全部班级动态</h2><p>2026 年短期援外培训项目 · ${d.project_total} 期 · 数据截至 ${META.today}</p></div>
      <div class="right"><a class="btn btn-gold" href="#/export">${icon("down")}导出中心</a></div>
    </div>
    <div class="grid g4">
      ${[
        ["项目总数", d.project_total, "期", `已归档 ${st["已归档"] || 0} 期`, "#2f6fed", "grid"],
        ["待结算 / 结算中", (st["待结算"] || 0) + (st["结算中"] || 0), "期", `待报送 ${st["待报送"] || 0} 期 · 已归档 ${st["已归档"] || 0} 期`, "#c9821a", "clock"],
        ["平均材料完成度", avg, "%", `必备缺口 ${d.missing_total} 项`, "#6b5bd2", "check"],
        ["结算合计", money0(d.total_settle), "元", `预算合计 ${money0(d.total_budget)} 元（${settled}%）`, "#1f9d74", "money"],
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
          ${[["办班中", "#2f6fed"], ["结算中", "#c19a3d"], ["待结算", "#c9821a"], ["待报送", "#1f9d74"], ["已归档", "#6b5bd2"], ["待启动", "#b9c4d4"]]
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
    { label: "已归档", value: st["已归档"] || 0, color: "#6b5bd2" },
    { label: "待报送", value: st["待报送"] || 0, color: "#1f9d74" },
    { label: "结算中", value: st["结算中"] || 0, color: "#c19a3d" },
    { label: "待结算", value: st["待结算"] || 0, color: "#c9821a" },
    { label: "办班中", value: st["办班中"] || 0, color: "#2f6fed" },
    { label: "待启动", value: (st["待启动"] || 0) + (st["预算中"] || 0), color: "#c3cbd8" },
  ], { center: d.project_total, centerLabel: "期", unit: " 期" });
  hbars($("#cStage"), d.stage_stat.map((s) => ({ label: s.name, value: s.progress })), { gold: true });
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
