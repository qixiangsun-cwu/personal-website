/* 援外培训财务工作台 · 浏览器端 Excel / ZIP 导出
   版式对齐本地 Python 版（openpyxl），用 ExcelJS + JSZip 在浏览器生成。
   数据全部来自线上 API，导出时按需拉取班级详情。 */

(function () {
  const CN = "宋体";
  const HEAD = "FFEDF1F7";
  const TOT = "FFFBF6E9";
  const BORDER = {
    top: { style: "thin", color: { argb: "FF000000" } },
    left: { style: "thin", color: { argb: "FF000000" } },
    right: { style: "thin", color: { argb: "FF000000" } },
    bottom: { style: "thin", color: { argb: "FF000000" } },
  };
  const F = (size = 10.5, bold = false) => ({ name: CN, size, bold });
  const AL = (h = "center", wrap = true) => ({ horizontal: h, vertical: "middle", wrapText: wrap });

  let libsReady = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error("加载失败 " + src));
      document.head.appendChild(s);
    });
  }

  async function ensureLibs() {
    if (libsReady) return libsReady;
    libsReady = (async () => {
      if (!window.ExcelJS) {
        await loadScript("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js").catch(async () => {
          await loadScript("https://unpkg.com/exceljs@4.4.0/dist/exceljs.min.js");
        });
      }
      if (!window.JSZip) {
        await loadScript("https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js").catch(async () => {
          await loadScript("https://unpkg.com/jszip@3.10.1/dist/jszip.min.js");
        });
      }
      if (!window.ExcelJS || !window.JSZip) throw new Error("导出组件未能加载，请检查网络后重试");
    })();
    return libsReady;
  }

  const today = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const todayCN = () => {
    const d = new Date();
    return `${d.getFullYear()}年${String(d.getMonth() + 1).padStart(2, "0")}月${String(d.getDate()).padStart(2, "0")}日`;
  };
  const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
  const safe = (name) => String(name).replace(/[\\/:*?"<>|]/g, "_");
  const money2 = (n) => (Number.isFinite(Number(n)) ? Number(n).toFixed(2) : "0.00");

  function newBook(sheet, widths) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "中华女子学院";
    const ws = wb.addWorksheet(sheet);
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    return { wb, ws };
  }

  function styleRange(ws, r1, c1, r2, c2, o = {}) {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = ws.getCell(r, c);
        if (cell.isMerged && cell.master !== cell) continue; // 合并区域只作用于左上角单元格
        if (o.border !== false) cell.border = BORDER;
        if (o.font) cell.font = o.font;
        if (o.align) cell.alignment = o.align;
        if (o.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fill } };
        if (o.numFmt) cell.numFmt = o.numFmt;
      }
    }
  }

  function merged(ws, r1, c1, r2, c2, v, o = {}) {
    styleRange(ws, r1, c1, r2, c2, o);
    if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2);
    const cell = ws.getCell(r1, c1);
    cell.value = v;
    if (o.font) cell.font = o.font;
    if (o.align) cell.alignment = o.align;
    if (o.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fill } };
    if (o.numFmt) cell.numFmt = o.numFmt;
    return cell;
  }

  function title(ws, text, ncol, row = 1, size = 16) {
    merged(ws, row, 1, row, ncol, text, { font: F(size, true), align: AL("center"), border: false });
    ws.getRow(row).height = 30;
  }

  function kv(ws, row, pairs) {
    let col = 1;
    for (const [k, v] of pairs) {
      ws.getCell(row, col).value = k;
      ws.getCell(row, col).font = F(10.5);
      ws.getCell(row, col).alignment = AL("left");
      ws.getCell(row, col + 1).value = v;
      ws.getCell(row, col + 1).font = F(10.5);
      ws.getCell(row, col + 1).alignment = AL("left");
      col += 2;
    }
  }

  /* --------- 附件18 --------- */
  function book18(p) {
    const L = p.settlement;
    const { wb, ws } = newBook("18费用结算明细表", [22, 10, 46, 8, 16, 14, 30]);
    title(ws, "援外培训项目费用结算明细表", 7, 1);
    title(ws, "（附件18）", 7, 2, 10.5);
    kv(ws, 4, [["项目名称", "来华中短期培训"], ["项目预算编码", p.budget_code || "—"]]);
    kv(ws, 5, [["培训班名称", p.name], ["培训班编码", p.training_no || p.code]]);
    kv(ws, 6, [["任务文书号", "商研修批[2026]108号"], ["承包合同编号", "商研援培联(2026)第59号"]]);
    kv(ws, 7, [["项目编号", p.mofcom_no || "—"], ["填报日期", today()]]);

    merged(ws, 9, 1, 9, 2, "费用项目", { font: F(10.5, true), align: AL(), fill: HEAD });
    merged(ws, 9, 3, 9, 4, "结算标准 / 说明", { font: F(10.5, true), align: AL(), fill: HEAD });
    merged(ws, 9, 5, 9, 6, "结算金额（元）", { font: F(10.5, true), align: AL(), fill: HEAD });
    ws.getCell(9, 7).value = "备注";
    ws.getCell(9, 7).font = F(10.5, true);
    ws.getCell(9, 7).alignment = AL();

    let r = 10;
    for (const row of L.rows) {
      const hasGroup = !!row.group;
      if (hasGroup) {
        ws.getCell(r, 1).value = row.group;
        ws.getCell(r, 2).value = row.item === row.group ? "" : row.item;
      } else {
        merged(ws, r, 1, r, 2, row.item, { font: F(10.5), align: AL("left") });
      }
      merged(ws, r, 3, r, 4, row.note || "", { font: F(10.5), align: AL("left") });
      merged(ws, r, 5, r, 6, r2(row.amount), { font: F(10.5), align: AL("right", false), numFmt: "#,##0.00" });
      ws.getCell(r, 7).value = row.derived ? "公式生成" : "";
      ws.getCell(r, 7).font = F(10.5);
      styleRange(ws, r, 1, r, 7, { font: F(10.5) });
      ws.getCell(r, 1).alignment = AL("left");
      ws.getCell(r, 2).alignment = AL("left");
      ws.getCell(r, 7).alignment = AL("left");
      r += 1;
    }

    merged(ws, r, 1, r, 4, "结算费用合计（人民币）", { font: F(11, true), align: AL(), fill: TOT });
    merged(ws, r, 5, r, 6, r2(L.total), { font: F(11, true), align: AL("right", false), fill: TOT, numFmt: "#,##0.00" });
    ws.getCell(r, 7).value = "";
    styleRange(ws, r, 1, r, 7, { border: true });
    r += 1;
    merged(ws, r, 1, r, 4, "大写金额", { font: F(10.5), align: AL() });
    merged(ws, r, 5, r, 7, L.upper, { font: F(11, true), align: AL() });
    r += 2;

    ws.getCell(r, 1).value = "收款单位：中华女子学院";
    ws.getCell(r, 5).value = "经办：（签字）";
    ws.getCell(r + 1, 5).value = "负责人：（签字）";
    ws.getCell(r + 2, 1).value = "开户银行：中国银行股份有限公司北京亚运村支行";
    ws.getCell(r + 2, 5).value = "（加盖承办单位公章）";
    ws.getCell(r + 3, 1).value = "银行账号：328556034498";
    ws.getCell(r + 3, 5).value = `${new Date().getFullYear()}年${String(new Date().getMonth() + 1).padStart(2, "0")}月${String(new Date().getDate()).padStart(2, "0")}日`;
    for (const [rr, cc] of [[r, 1], [r, 5], [r + 1, 5], [r + 2, 1], [r + 2, 5], [r + 3, 1], [r + 3, 5]]) {
      ws.getCell(rr, cc).font = F(10.5);
    }
    ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    return wb;
  }

  /* --------- 附件19 --------- */
  function book19(p) {
    const L = p.settlement;
    const amt = {};
    for (const row of L.rows) amt[row.key] = r2(row.amount);
    const { wb, ws } = newBook("19收支情况表", [26, 8, 18, 18, 14, 24]);
    title(ws, "援外培训项目收支情况表", 6, 1);
    title(ws, "（附件19）", 6, 2, 10.5);
    ws.getCell(4, 1).value = `项目名称：${p.name}`;
    ws.getCell(4, 1).font = F(10.5);
    ws.getCell(5, 1).value = "承办单位名称（加盖公章）：中华女子学院";
    ws.getCell(5, 1).font = F(10.5);
    ws.getCell(5, 5).value = "金额单位：元人民币";
    ws.getCell(5, 5).font = F(9);

    merged(ws, 7, 1, 7, 2, "费用项目", { font: F(10.5, true), align: AL(), fill: HEAD });
    for (let c = 3; c <= 6; c++) {
      ws.getCell(7, c).value = ["收入", "支出", "结余", "备注"][c - 3];
      ws.getCell(7, c).font = F(10.5, true);
      ws.getCell(7, c).alignment = AL();
      ws.getCell(7, c).border = BORDER;
      ws.getCell(7, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    }

    const items = [
      ["一、培训费", amt.training],
      ["二、经批准的特殊培训费", 0],
      ["三、接待费", null],
      ["1.住宿费", amt.lodging],
      ["2.伙食费", amt.meal],
      ["3.城市间交通费", amt.intercity],
      ["4.宴请费", amt.banquet],
      ["5.零用费", amt.pocket],
      ["6.小礼品费", amt.gift],
      ["7.保险费", amt.insurance],
      ["8.医疗救治费", amt.medical],
      ["9.贵宾室接待费", amt.vip],
      ["四、国际旅费", null],
      ["1.交通费", amt.intl_travel],
      ["2.境外中转费", amt.transit_overseas],
      ["3.境内中转费", amt.transit_domestic],
      ["4.行李托运接续费", amt.baggage],
      ["五、管理费和税费", null],
      ["1.中方人员费", r2((amt.staff_lodging || 0) + (amt.staff_intercity || 0))],
      ["2.项目管理费", amt.mgmt],
      ["3.税费", amt.tax],
      ["六、经批准的其他开支", amt.other],
    ];

    let r = 8;
    for (const [name, value] of items) {
      merged(ws, r, 1, r, 2, name, { font: F(10.5), align: AL("left") });
      if (value !== null) {
        for (const c of [3, 4]) {
          ws.getCell(r, c).value = value;
          ws.getCell(r, c).numFmt = "#,##0.00";
          ws.getCell(r, c).alignment = AL("right", false);
        }
        ws.getCell(r, 5).value = 0;
        ws.getCell(r, 5).numFmt = "#,##0.00";
        ws.getCell(r, 5).alignment = AL("right", false);
      }
      styleRange(ws, r, 1, r, 6, { font: F(10.5) });
      ws.getCell(r, 1).alignment = AL("left");
      r += 1;
    }

    merged(ws, r, 1, r, 2, "总计", { font: F(11, true), align: AL(), fill: TOT });
    for (const c of [3, 4]) {
      ws.getCell(r, c).value = r2(L.total);
      ws.getCell(r, c).numFmt = "#,##0.00";
      ws.getCell(r, c).font = F(11, true);
      ws.getCell(r, c).alignment = AL("right", false);
      ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
      ws.getCell(r, c).border = BORDER;
    }
    ws.getCell(r, 5).value = 0;
    ws.getCell(r, 5).numFmt = "#,##0.00";
    ws.getCell(r, 5).alignment = AL("right", false);
    styleRange(ws, r, 1, r, 6, {});
    ws.getCell(r, 5).fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
    r += 2;

    const notes = [
      "注：1.培训费、住宿费、伙食费收入填列包干收入；其他费用项目填列申报结算金额",
      "2.自有设施、自有师资、自有餐厅等内部支出应提供分摊或计价依据。",
      "3.经批准的特殊培训费及其他开支指经过财政部核批的相关费用项目。",
      "4.结余=收入-支出",
    ];
    for (const n of notes) {
      ws.getCell(r, 1).value = n;
      ws.getCell(r, 1).font = F(9);
      r += 1;
    }
    return wb;
  }

  /* --------- 附件13 --------- */
  function book13(p) {
    const L = p.settlement;
    const { wb, ws } = newBook("13拨款申请表", [24, 34, 22, 30]);
    title(ws, "援外培训项目拨款申请表", 4, 1);
    title(ws, "（附件13）", 4, 2, 10.5);
    const rows = [
      ["项目名称", "来华中短期培训", "项目预算编码", p.budget_code || ""],
      ["培训班名称", p.name, "培训班编码", p.training_no || p.code],
      ["项目编号", p.mofcom_no || "", "培训班类别", p.level === "司处级" ? "司处级官员班" : p.level],
      ["任务书文号", "商研修批[2026]108号", "承包合同编号", "商研援培联(2026)第59号"],
      ["举办时间", `${p.start_date} 至 ${p.end_date}`, "培训天数", p.days],
      ["学员人数", p.actual_ppl || p.plan_ppl, "承办单位", "中华女子学院"],
    ];
    let r = 4;
    for (const row of rows) {
      for (let i = 0; i < 4; i++) {
        const cell = ws.getCell(r, i + 1);
        cell.value = row[i];
        cell.font = F(10.5);
        cell.alignment = AL("left");
        cell.border = BORDER;
      }
      ws.getCell(r, 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
      ws.getCell(r, 3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
      r += 1;
    }
    merged(ws, r + 1, 1, r + 1, 2, "申请拨款金额（小写）", { font: F(11, true), align: AL("left"), fill: TOT });
    ws.getCell(r + 1, 3).value = r2(L.total);
    ws.getCell(r + 1, 3).numFmt = "#,##0.00";
    ws.getCell(r + 1, 3).font = F(11, true);
    ws.getCell(r + 1, 3).border = BORDER;
    merged(ws, r + 2, 1, r + 2, 2, "金额（大写）", { font: F(10.5), align: AL("left") });
    merged(ws, r + 2, 3, r + 2, 4, L.upper, { font: F(10.5), align: AL("left") });
    r += 4;
    for (const label of ["经办：（签字）", "负责人：（签字）", "（加盖承办单位公章）"]) {
      ws.getCell(r, 1).value = label;
      ws.getCell(r, 1).font = F(10.5);
      r += 1;
    }
    return wb;
  }

  /* --------- 附件1 --------- */
  function book1(p) {
    const heads = ["序号", "姓（英文）", "名（英文）", "国家", "级别", "护照号码", "抵华时间", "离华时间", "在华天数",
      "伙食计算", "伙食合计", "北京住宿计算", "北京小计", "京外住宿计算", "京外小计", "住宿合计"];
    const { wb, ws } = newBook("1食宿明细表", [6, 16, 26, 10, 16, 14, 12, 12, 8, 20, 10, 22, 10, 22, 10, 10]);
    title(ws, `${p.name}（附件1）`, 16, 1, 14);
    ws.getCell(2, 1).value = "（一）学员食宿费明细表　　承办单位：中华女子学院";
    ws.getCell(2, 1).font = F(10.5);
    heads.forEach((h, i) => {
      const c = ws.getCell(4, i + 1);
      c.value = h;
      c.font = F(9, true);
      c.alignment = AL();
      c.border = BORDER;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    });
    let r = 5, tm = 0, tin = 0, tout = 0;
    for (const t of p.trainees || []) {
      const days = t.days || 0;
      const meal = days * 190;
      const inDays = Math.max(days - 7, 0);
      const inAmt = inDays * 500;
      const outAmt = days >= 6 ? 6 * 350 : days * 350;
      const vals = [t.seq, t.surname, t.given_name, t.country, t.level, t.passport, t.arrival, t.departure, days,
        `${days}天×190元`, meal, `500元/天×${inDays}天`, inAmt, `350元/天×${days >= 6 ? 6 : days}天`, outAmt, inAmt + outAmt];
      vals.forEach((v, i) => {
        const c = ws.getCell(r, i + 1);
        c.value = v;
        c.font = F(9);
        c.border = BORDER;
        c.alignment = AL(i === 1 || i === 2 ? "left" : "center");
      });
      tm += meal; tin += inAmt; tout += outAmt;
      r += 1;
    }
    merged(ws, r, 1, r, 10, "学员合计", { font: F(10, true), align: AL() });
    for (const [c, v] of [[11, tm], [13, tin], [15, tout], [16, tin + tout]]) {
      const cell = ws.getCell(r, c);
      cell.value = v;
      cell.font = F(10, true);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
      cell.alignment = AL("right", false);
    }
    styleRange(ws, r, 1, r, 16, {});
    return wb;
  }

  /* --------- 材料清单 --------- */
  function bookMaterials(p) {
    const { wb, ws } = newBook("材料清单", [8, 40, 12, 12, 14, 12, 40]);
    title(ws, `${p.code} ${p.name} — 财务材料清单`, 7, 1, 13);
    ws.getCell(2, 1).value = `导出日期：${today()}　承办单位：中华女子学院`;
    ws.getCell(2, 1).font = F(9);
    ["编号", "材料名称", "所属阶段", "是否必备", "状态", "附件数", "填报要点"].forEach((h, i) => {
      const c = ws.getCell(4, i + 1);
      c.value = h;
      c.font = F(10, true);
      c.alignment = AL();
      c.border = BORDER;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    });
    const shortMap = {};
    const stages = (typeof META !== "undefined" && META.stages) ? META.stages : [];
    for (const s of stages) shortMap[s.key] = s.short;
    let r = 5;
    for (const m of p.materials || []) {
      const vals = [m.def_code, m.name, shortMap[m.stage] || m.stage, m.required ? "必备" : "条件适用", m.status, m.files || 0, m.points];
      vals.forEach((v, i) => {
        const c = ws.getCell(r, i + 1);
        c.value = v;
        c.font = F(9);
        c.border = BORDER;
        c.alignment = AL(i === 1 || i === 6 ? "left" : "center");
      });
      r += 1;
    }
    ws.views = [{ state: "frozen", ySplit: 4 }];
    return wb;
  }

  /* --------- 决算表 --------- */
  const TRAIN_ITEMS = ["摄像", "市内租车", "课时费", "翻译费", "场租费", "茶歇", "文具", "手册制作", "教学材料", "研修班教学", "邮寄费", "组织考察费", "学员活动费", "其他"];
  const RECEPTION_ITEMS = ["学员住宿费", "学员餐费", "城际间交通费", "宴请费", "零用费", "礼品费", "保险费用", "医疗费", "贵宾室费"];
  const INTL_ITEMS = ["境外中转费", "京外中转费", "过关费", "出境国内交通费"];

  function bookFinal(p) {
    const L = p.settlement;
    const amt = {};
    for (const row of L.rows) amt[row.key] = row.amount;
    const bud = {};
    for (const b of p.budget || []) bud[b.item] = (bud[b.item] || 0) + (b.amount || 0);
    const hasFin = !!p.finance;
    const actualMap = {
      "学员住宿费": amt.lodging, "学员餐费": amt.meal, "城际间交通费": amt.intercity,
      "宴请费": amt.banquet, "零用费": amt.pocket, "礼品费": amt.gift, "保险费用": amt.insurance,
      "医疗费": amt.medical, "贵宾室费": amt.vip,
      "境外中转费": amt.transit_overseas, "京外中转费": amt.transit_domestic,
      "过关费": 0, "出境国内交通费": r2((amt.intl_travel || 0) + (amt.baggage || 0)),
      "管理费": L.management,
      "工作人员差旅费": r2((p.finance?.staff_lodging || 0) + (p.finance?.staff_intercity || 0)),
      "税费": L.tax,
    };

    const { wb, ws } = newBook("决算表", [6, 26, 16, 16, 14, 36]);
    title(ws, "中华女子学院（全国妇联干部培训学院）举办会议（培训）决算表", 6, 1, 14);
    merged(ws, 3, 1, 3, 2, "会议名称", { font: F(10.5), align: AL("left"), border: false });
    merged(ws, 3, 3, 3, 4, `${p.name}（${p.code}）`, { font: F(10.5), align: AL("left"), border: false });
    ws.getCell(3, 5).value = "经费名称及编号"; ws.getCell(3, 5).font = F(10.5); ws.getCell(3, 5).alignment = AL("left");
    ws.getCell(3, 6).value = "11000926 短期援外项目"; ws.getCell(3, 6).font = F(10.5); ws.getCell(3, 6).alignment = AL("left");

    merged(ws, 4, 1, 4, 2, "举办部门", { font: F(10.5), align: AL("left"), border: false });
    ws.getCell(4, 3).value = "中华女子学院"; ws.getCell(4, 3).font = F(10.5); ws.getCell(4, 3).alignment = AL("left");
    ws.getCell(4, 5).value = "计划参会人数"; ws.getCell(4, 5).font = F(10.5); ws.getCell(4, 5).alignment = AL("left");
    ws.getCell(4, 6).value = p.plan_ppl || p.actual_ppl; ws.getCell(4, 6).font = F(10.5); ws.getCell(4, 6).alignment = AL("left");

    merged(ws, 5, 1, 5, 2, "会议时间", { font: F(10.5), align: AL("left"), border: false });
    merged(ws, 5, 3, 5, 4, `${p.start_date} 至 ${p.end_date}（${p.days} 天）`, { font: F(10.5), align: AL("left"), border: false });
    ws.getCell(5, 5).value = "决算日期"; ws.getCell(5, 5).font = F(10.5); ws.getCell(5, 5).alignment = AL("left");
    ws.getCell(5, 6).value = today(); ws.getCell(5, 6).font = F(10.5); ws.getCell(5, 6).alignment = AL("left");

    let r = 7;
    ["序号", "费用项目", "预算金额（元）", "决算金额（元）", "差异", "说明"].forEach((h, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = h;
      c.font = F(10.5, true);
      c.alignment = AL();
      c.border = BORDER;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    });
    r += 1;
    let idx = 0, totalBud = 0, totalAct = 0;

    const section = (name) => {
      merged(ws, r, 1, r, 6, name, { font: F(10.5, true), align: AL("left"), fill: TOT });
      r += 1;
    };
    const line = (item, budget, actual, note = "", blankActual = false, countBudget = true) => {
      idx += 1;
      ws.getCell(r, 1).value = idx;
      ws.getCell(r, 1).alignment = AL();
      ws.getCell(r, 2).value = item;
      ws.getCell(r, 2).alignment = AL("left");
      ws.getCell(r, 3).value = r2(budget);
      ws.getCell(r, 3).numFmt = "#,##0.00";
      ws.getCell(r, 3).alignment = AL("right", false);
      if (countBudget) totalBud += Number(budget) || 0;
      if (blankActual) {
        ws.getCell(r, 4).value = "—";
        ws.getCell(r, 4).alignment = AL();
      } else {
        ws.getCell(r, 4).value = r2(actual);
        ws.getCell(r, 4).numFmt = "#,##0.00";
        ws.getCell(r, 4).alignment = AL("right", false);
        ws.getCell(r, 5).value = r2((actual || 0) - (budget || 0));
        ws.getCell(r, 5).numFmt = "#,##0.00;[Red]-#,##0.00";
        ws.getCell(r, 5).alignment = AL("right", false);
        totalAct += Number(actual) || 0;
      }
      ws.getCell(r, 6).value = note;
      ws.getCell(r, 6).alignment = AL("left");
      styleRange(ws, r, 1, r, 6, { font: F(9) });
      r += 1;
    };

    section("一、会议（培训）费");
    const trainBud = TRAIN_ITEMS.reduce((s, x) => s + (bud[x] || 0), 0);
    for (const it of TRAIN_ITEMS) line(it, bud[it] || 0, null, hasFin ? "决算明细按记账表拆分" : "", true);
    line("培训费合计", trainBud, amt.training, "18 表培训费", !hasFin, false);

    section("二、接待费");
    for (const it of RECEPTION_ITEMS) line(it, bud[it] || 0, actualMap[it], "", !hasFin);

    section("三、国际旅费");
    for (const it of INTL_ITEMS) line(it, bud[it] || 0, actualMap[it], "", !hasFin);

    merged(ws, r, 1, r, 2, "合计及人均费用", { font: F(10.5, true), align: AL() });
    for (const [c, v] of [[3, r2(totalBud)], [4, hasFin ? r2(totalAct) : "—"]]) {
      const cell = ws.getCell(r, c);
      cell.value = v;
      if (typeof v === "number") cell.numFmt = "#,##0.00";
      cell.alignment = AL(typeof v === "number" ? "right" : "center", false);
      cell.font = F(10.5, true);
      cell.border = BORDER;
    }
    const d5 = ws.getCell(r, 5);
    d5.value = hasFin ? r2(totalAct - totalBud) : "—";
    if (hasFin) d5.numFmt = "#,##0.00;[Red]-#,##0.00";
    d5.alignment = AL(hasFin ? "right" : "center", false);
    d5.border = BORDER;
    const ppl = p.plan_ppl || p.actual_ppl || 1;
    ws.getCell(r, 6).value = hasFin ? `人均 ${(totalAct / ppl).toFixed(2)} 元` : "尚未录入结算数据";
    ws.getCell(r, 6).font = F(9);
    ws.getCell(r, 6).border = BORDER;
    r += 1;

    section("四、其他费用");
    for (const it of ["管理费", "工作人员差旅费", "税费"]) {
      const b = (bud[it] || 0) + (it === "工作人员差旅费" ? (bud["中方人员费"] || 0) : 0);
      line(it, b, actualMap[it], "", !hasFin);
    }

    merged(ws, r, 1, r, 2, "培训（会议）支出总合计", { font: F(11, true), align: AL(), fill: TOT });
    for (const [c, v] of [[3, r2(totalBud)], [4, hasFin ? r2(totalAct) : "—"]]) {
      const cell = ws.getCell(r, c);
      cell.value = v;
      if (typeof v === "number") cell.numFmt = "#,##0.00";
      cell.alignment = AL(typeof v === "number" ? "right" : "center", false);
      cell.font = F(11, true);
      cell.border = BORDER;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
    }
    const c5 = ws.getCell(r, 5);
    c5.value = hasFin ? r2(totalAct - totalBud) : "—";
    if (hasFin) c5.numFmt = "#,##0.00;[Red]-#,##0.00";
    c5.alignment = AL(hasFin ? "right" : "center", false);
    c5.border = BORDER;
    c5.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
    ws.getCell(r, 6).value = hasFin ? L.upper : "尚未录入结算数据";
    ws.getCell(r, 6).font = F(9);
    ws.getCell(r, 6).border = BORDER;
    ws.getCell(r, 1).border = BORDER;
    r += 2;

    for (const label of ["部门（项目）负责人签字：", "财资处签字：", "分管校领导审批：", "财务校领导审批："]) {
      ws.getCell(r, 1).value = label;
      ws.getCell(r, 1).font = F(10.5);
      r += 1;
    }
    ws.getCell(r, 1).value = "注：不做决算的班级不导出本表；需做时，培训费分项按记账明细拆分，不适用的科目标“—”。本表为系统版式，正式报送请套用学校模板并签字盖章。";
    ws.getCell(r, 1).font = F(9);
    return wb;
  }

  /* --------- 预算表 --------- */
  function bookBudget(payload) {
    const { wb, ws } = newBook("培训预算表", [6, 26, 52, 16]);
    title(ws, payload.title || "举办会议（培训）预算表", 4, 1, 16);
    const meta = payload.meta || {};
    const rowsMeta = [
      ["会议（培训）名称", meta.name || "", "举办部门", meta.dept || "中华女子学院"],
      ["经费名称及编号", meta.fund || "11000926 短期援外项目", "计划人数", meta.headcount ?? ""],
      ["会议（培训）时间", meta.dates || "", "会议地点", meta.place || "北京"],
    ];
    let r = 3;
    for (const row of rowsMeta) {
      for (let i = 0; i < 4; i++) {
        const cell = ws.getCell(r, i + 1);
        cell.value = row[i];
        cell.font = F(10.5);
        cell.alignment = AL("left");
        cell.border = BORDER;
      }
      r += 1;
    }
    ["序号", "费用项目", "测算过程", "金额（元）"].forEach((h, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = h;
      c.font = F(10.5, true);
      c.alignment = AL();
      c.border = BORDER;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    });
    r += 1;

    const rows = payload.rows || [];
    const groups = [];
    for (const row of rows) {
      if (row.group && !groups.includes(row.group)) groups.push(row.group);
    }
    let idx = 0, total = 0;
    for (const g of groups) {
      const items = rows.filter((x) => x.group === g);
      const sub = items.reduce((s, x) => s + Number(x.amount || 0), 0);
      merged(ws, r, 1, r, 4, g, { font: F(10.5, true), align: AL("left"), fill: TOT });
      r += 1;
      for (const x of items) {
        idx += 1;
        ws.getCell(r, 1).value = idx;
        ws.getCell(r, 1).font = F(9);
        ws.getCell(r, 1).alignment = AL();
        ws.getCell(r, 2).value = x.item || "";
        ws.getCell(r, 2).font = F(9);
        ws.getCell(r, 2).alignment = AL("left");
        ws.getCell(r, 3).value = x.formula || "";
        ws.getCell(r, 3).font = F(9);
        ws.getCell(r, 3).alignment = AL("left");
        ws.getCell(r, 4).value = r2(x.amount);
        ws.getCell(r, 4).font = F(9);
        ws.getCell(r, 4).numFmt = "#,##0.00";
        ws.getCell(r, 4).alignment = AL("right", false);
        styleRange(ws, r, 1, r, 4, {});
        r += 1;
      }
      merged(ws, r, 2, r, 3, `${g} 小计`, { font: F(10, true), align: AL("right") });
      ws.getCell(r, 4).value = r2(sub);
      ws.getCell(r, 4).numFmt = "#,##0.00";
      ws.getCell(r, 4).font = F(10, true);
      ws.getCell(r, 4).alignment = AL("right", false);
      ws.getCell(r, 1).border = BORDER;
      r += 1;
      total += sub;
    }
    merged(ws, r, 1, r, 3, "预算合计", { font: F(11, true), align: AL(), fill: TOT });
    ws.getCell(r, 4).value = r2(total);
    ws.getCell(r, 4).numFmt = "#,##0.00";
    ws.getCell(r, 4).font = F(11, true);
    ws.getCell(r, 4).alignment = AL("right", false);
    ws.getCell(r, 4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
    ws.getCell(r, 4).border = BORDER;
    r += 1;
    const hc = Number(meta.headcount) || 0;
    merged(ws, r, 1, r, 3, "人均", { font: F(10.5), align: AL() });
    ws.getCell(r, 4).value = hc ? r2(total / hc) : 0;
    ws.getCell(r, 4).numFmt = "#,##0.00";
    ws.getCell(r, 4).alignment = AL("right", false);
    ws.getCell(r, 4).border = BORDER;
    r += 2;
    for (const label of ["部门负责人（签字）：", "财资处（签字）：", "分管校领导（签字）：", "财务校领导（签字）："]) {
      ws.getCell(r, 1).value = label;
      ws.getCell(r, 1).font = F(10.5);
      r += 1;
    }
    return wb;
  }

  /* --------- 汇总表 --------- */
  function bookSummary(projects) {
    const { wb, ws } = newBook("班级财务汇总", [10, 46, 10, 8, 10, 13, 13, 12, 12, 12, 14]);
    title(ws, "2026 年短期援外培训项目财务汇总表", 11, 1, 15);
    ws.getCell(2, 1).value = `导出日期：${today()}`;
    ws.getCell(2, 1).font = F(9);
    ["班级编号", "班级名称", "类别", "天数", "人数", "举办时间", "阶段", "完成度", "预算(元)", "结算(元)", "缺件数"].forEach((h, i) => {
      const c = ws.getCell(4, i + 1);
      c.value = h;
      c.font = F(10, true);
      c.alignment = AL();
      c.border = BORDER;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    });
    let r = 5, tb = 0, ts = 0;
    for (const p of projects) {
      const bud = (p.budget || []).reduce((s, b) => s + (b.amount || 0), 0);
      const st = p.settlement ? p.settlement.total : 0;
      tb += bud; ts += st;
      const vals = [p.code, p.name, p.type, p.days, p.actual_ppl || p.plan_ppl, `${p.start_date}~${p.end_date}`, p.status, `${p.progress}%`, r2(bud), r2(st), p.todo];
      vals.forEach((v, i) => {
        const c = ws.getCell(r, i + 1);
        c.value = v;
        c.font = F(9);
        c.border = BORDER;
        c.alignment = AL(i === 1 ? "left" : "center");
      });
      r += 1;
    }
    merged(ws, r, 1, r, 8, "合计", { font: F(10, true), align: AL("left") });
    for (const [c, v] of [[9, r2(tb)], [10, r2(ts)]]) {
      const cell = ws.getCell(r, c);
      cell.value = v;
      cell.numFmt = "#,##0.00";
      cell.font = F(10, true);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
    }
    styleRange(ws, r, 1, r, 11, {});
    for (const c of [9, 10]) ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
    ws.views = [{ state: "frozen", ySplit: 4 }];
    return wb;
  }

  /* --------- 打包与下载 --------- */
  const buf = async (wb) => new Uint8Array(await wb.xlsx.writeBuffer());

  function save(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function classFiles(p, meta) {
    const files = {};
    const status = {};
    const shortStage = { budget: "01预算立项", prepare: "02开班准备", execute: "03实施记账", settle: "04结班结算", archive: "05报送归档" };
    for (const m of p.materials || []) status[m.def_code] = m.status;
    const skip = (c) => status[c] === "不适用";
    const hasFin = !!p.finance;
    if (hasFin) {
      if (!skip("18")) files["附件18_费用结算明细表.xlsx"] = book18(p);
      if (!skip("19")) files["附件19_收支情况表.xlsx"] = book19(p);
      if (!skip("13")) files["附件13_拨款申请表.xlsx"] = book13(p);
    }
    if (p.trainees && p.trainees.length && !skip("1")) files["附件1_食宿费明细表.xlsx"] = book1(p);
    if (p.trainees && p.trainees.length) {
      if (!skip("5")) files["附件5_零用费签收单.xlsx"] = book5(p);
      if (!skip("9")) files["附件9_中转费签收单.xlsx"] = book9(p);
    }
    files["材料清单与完成情况.xlsx"] = bookMaterials(p);
    if (p.budget && p.budget.length) {
      files["预算表.xlsx"] = bookBudget({
        title: "举办会议（培训）预算表",
        meta: {
          name: `${p.name}（${p.code}）`,
          headcount: p.actual_ppl || p.plan_ppl,
          dates: `${p.start_date} 至 ${p.end_date}`,
          place: "北京 + 京外",
        },
        rows: p.budget.map((b) => ({ group: b.grp, item: b.item, formula: b.note, amount: b.amount })),
      });
    }
    if (hasFin) files["校内决算表.xlsx"] = bookFinal(p);
    if (!hasFin) {
      files["未生成结算表的说明.txt"] =
        `${p.code} ${p.name}\n本班尚未录入费用结算数据，本次未生成附件18、19、13与校内决算表。\n请先在“结算表”页填全金额并保存，再重新导出。\n导出日期：${today()}\n`;
    }
    const fileList = p.files || [];
    if (fileList.length) {
      const used = {};
      for (const f of fileList) {
        const stage = shortStage[f.stage] || "00其他";
        let name = `附件材料/${stage}/${f.def_code || "材料"}_${safe(f.filename)}`;
        if (used[name]) name = name.replace(/(\.[^.]*)?$/, `_${String(f.id).slice(0, 4)}$1`);
        used[name] = true;
        try {
          const res = await api(`/api/files/${f.id}`);
          files[name] = new Uint8Array(await res.arrayBuffer());
        } catch (e) { /* 单个附件失败不阻断整包 */ }
      }
      files["附件清单.json"] = JSON.stringify(fileList.map((f) => ({
        文件名: f.filename, 材料编号: f.def_code, 阶段: f.stage, 大小: f.size, 上传时间: f.created_at,
      })), null, 2);
    }
    const data = {
      班级编号: p.code, 班级名称: p.name, 英文名称: p.name_en,
      商务部项目编号: p.mofcom_no, 培训班编码: p.training_no, 预算编码: p.budget_code,
      举办时间: `${p.start_date} ~ ${p.end_date}`, 天数: p.days,
      计划人数: p.plan_ppl, 实际人数: p.actual_ppl, 京外考察地: p.province,
      阶段: p.status, 完成度: `${p.progress}%`,
      结算合计: p.settlement.total, 大写: p.settlement.upper,
      结算明细: p.settlement.rows.map((r) => ({ 项目: r.item, 金额: r.amount, 说明: r.note, 已报销: !!r.reimbursed })),
      附件数: fileList.length,
    };
    files["班级财务数据.json"] = JSON.stringify(data, null, 2);
    return files;
  }

  async function zipFromMap(map, root) {
    const zip = new JSZip();
    const folder = zip.folder(root);
    for (const [name, val] of Object.entries(map)) {
      if (val && val.xlsx) folder.file(name, await buf(val));
      else if (typeof val === "string") folder.file(name, val);
      else if (val instanceof Uint8Array) folder.file(name, val);
    }
    return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
  }

  async function getProject(code) {
    return await api(`/api/projects/${code}`);
  }

  const WBX = {
    async packClass(code) {
      try {
        toast("正在生成材料包…");
        await ensureLibs();
        const p = await getProject(code);
        const root = safe(`${p.code} ${p.name}`);
        const blob = await zipFromMap(await classFiles(p), root);
        save(blob, `${root}.zip`);
        toast("材料包已导出", "ok");
      } catch (e) { toast("导出失败：" + e.message, "bad"); }
    },

    async finalXlsx(code) {
      try {
        await ensureLibs();
        const p = await getProject(code);
        if (!p.finance) return toast("该班尚未录入结算数据，不能出决算表");
        save(new Blob([await buf(bookFinal(p))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `校内决算表_${p.code}.xlsx`);
        toast("决算表已导出", "ok");
      } catch (e) { toast("导出失败：" + e.message, "bad"); }
    },

    async budgetClass(code) {
      try {
        await ensureLibs();
        const p = await getProject(code);
        if (!p.budget || !p.budget.length) return toast("该班还没有预算数据");
        const wb = bookBudget({
          title: "举办会议（培训）预算表",
          meta: {
            name: `${p.name}（${p.code}）`,
            headcount: p.actual_ppl || p.plan_ppl,
            dates: `${p.start_date} 至 ${p.end_date}`,
            place: "北京 + 京外",
          },
          rows: p.budget.map((b) => ({ group: b.grp, item: b.item, formula: b.note, amount: b.amount })),
        });
        save(new Blob([await buf(wb)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `预算表_${p.code}.xlsx`);
        toast("预算表已导出", "ok");
      } catch (e) { toast("导出失败：" + e.message, "bad"); }
    },

    async budget(payload) {
      try {
        await ensureLibs();
        const wb = bookBudget(payload);
        save(new Blob([await buf(wb)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "培训预算表.xlsx");
        toast("预算表已导出", "ok");
      } catch (e) { toast("导出失败：" + e.message, "bad"); }
    },

    async batchCodes(codes) {
      try {
        if (!codes || !codes.length) return toast("请先勾选班级");
        await ensureLibs();
        toast(`正在打包 ${codes.length} 期…`);
        const zip = new JSZip();
        const root = zip.folder("分班材料");
        const projects = [];
        for (const code of codes) {
          const p = await getProject(code);
          projects.push(p);
          const sub = root.folder(safe(`${p.code} ${p.name}`));
          const files = await classFiles(p);
          for (const [name, val] of Object.entries(files)) {
            if (val && val.xlsx) sub.file(name, await buf(val));
            else if (typeof val === "string") sub.file(name, val);
            else if (val instanceof Uint8Array) sub.file(name, val);
          }
        }
        root.file("财务汇总表.xlsx", await buf(bookSummary(projects)));
        const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
        save(blob, `分班材料_${codes.length}期_${today()}.zip`);
        toast("批量导出完成", "ok");
      } catch (e) { toast("导出失败：" + e.message, "bad"); }
    },

    async batchAll() {
      const list = await api("/api/projects");
      return this.batchCodes(list.map((p) => p.code));
    },

    async batchQuery(params) {
      const qs = params instanceof URLSearchParams ? params : new URLSearchParams(params || {});
      const list = await api("/api/projects?" + qs.toString());
      if (!list.length) return toast("该条件下没有班级");
      return this.batchCodes(list.map((p) => p.code));
    },
  };

/* --------- 附件5 学员零用费签收单 --------- */
  function book5(p) {
    const list = p.trainees || [];
    const total = r2(p.finance?.pocket || 0);
    const per = list.length ? r2(total / list.length) : 0;
    const { wb, ws } = newBook("5零用费签收单", [7, 16, 24, 11, 15, 14, 13, 16, 18]);
    title(ws, "援外培训项目学员零用费签收单", 9, 1, 15);
    title(ws, "（附件5）", 9, 2, 10.5);
    kv(ws, 4, [["培训班名称", p.name], ["培训班编码", p.training_no || p.code]]);
    kv(ws, 5, [["举办时间", `${p.start_date} 至 ${p.end_date}`], ["发放日期", today()]]);
    kv(ws, 6, [["发放标准", "150 元/人/天（副部级及以上 200 元/人/天）"], ["金额合计（元）", money2(total)]]);
    const heads = ["序号", "姓（英文）", "名（英文）", "国家", "护照号码", "在华天数", "发放金额（元）", "签收人签字", "备注"];
    heads.forEach((h, i) => {
      const c = ws.getCell(8, i + 1);
      c.value = h; c.font = F(9.5, true); c.alignment = AL(); c.border = BORDER;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    });
    let r = 9;
    for (const t of list) {
      const amt = per || r2((t.days || 0) * 150);
      const vals = [t.seq, t.surname, t.given_name, t.country, t.passport, t.days, amt, "", ""];
      vals.forEach((v, i) => {
        const c = ws.getCell(r, i + 1);
        c.value = v; c.font = F(9); c.border = BORDER;
        c.alignment = AL(i === 1 || i === 2 ? "left" : "center");
        if (i === 6) c.numFmt = "#,##0.00";
      });
      ws.getRow(r).height = 26;
      r += 1;
    }
    merged(ws, r, 1, r, 6, `合计 ${list.length} 人`, { font: F(10, true), align: AL("center") });
    const tc = ws.getCell(r, 7);
    tc.value = total || r2(per * list.length);
    tc.font = F(10, true); tc.numFmt = "#,##0.00"; tc.alignment = AL("right", false);
    tc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
    styleRange(ws, r, 1, r, 9, {});
    r += 2;
    kv(ws, r, [["经办人", ""], ["财务审核", ""], ["部门负责人", ""]]);
    kv(ws, r + 1, [["承办单位（盖章）", "中华女子学院"], ["日期", ""]]);
    return wb;
  }

  /* --------- 附件9 学员境外中转费签收单 --------- */
  function book9(p) {
    const list = (p.trainees || []);
    const total = r2(p.finance?.transit_overseas || 0);
    const per = list.length ? r2(total / list.length) : 0;
    const { wb, ws } = newBook("9中转费签收单", [7, 16, 24, 11, 15, 16, 14, 14, 16, 18]);
    title(ws, "援外培训项目学员境外中转费签收单", 10, 1, 15);
    title(ws, "（附件9）", 10, 2, 10.5);
    kv(ws, 4, [["培训班名称", p.name], ["培训班编码", p.training_no || p.code]]);
    kv(ws, 5, [["举办时间", `${p.start_date} 至 ${p.end_date}`], ["金额合计（元）", money2(total)]]);
    kv(ws, 6, [["发放标准", "1400 元/人（副部级及以上 2100 元/人）；单程中转超 6 小时或累计超 8 小时"], ["发放日期", today()]]);
    const heads = ["序号", "姓（英文）", "名（英文）", "国家", "护照号码", "中转路线", "中转时长", "发放金额（元）", "签收人签字", "备注"];
    heads.forEach((h, i) => {
      const c = ws.getCell(8, i + 1);
      c.value = h; c.font = F(9.5, true); c.alignment = AL(); c.border = BORDER;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    });
    let r = 9;
    for (const t of list) {
      const amt = Number(t.transit) || per || 1400;
      const vals = [t.seq, t.surname, t.given_name, t.country, t.passport, "", t.transit ? `${t.transit} 小时` : "", amt, "", t.note || ""];
      vals.forEach((v, i) => {
        const c = ws.getCell(r, i + 1);
        c.value = v; c.font = F(9); c.border = BORDER;
        c.alignment = AL(i === 1 || i === 2 || i === 9 ? "left" : "center");
        if (i === 7) c.numFmt = "#,##0.00";
      });
      ws.getRow(r).height = 26;
      r += 1;
    }
    merged(ws, r, 1, r, 7, `合计 ${list.length} 人`, { font: F(10, true), align: AL("center") });
    const tc = ws.getCell(r, 8);
    tc.value = total || r2(per * list.length);
    tc.font = F(10, true); tc.numFmt = "#,##0.00"; tc.alignment = AL("right", false);
    tc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
    styleRange(ws, r, 1, r, 10, {});
    r += 2;
    kv(ws, r, [["经办人", ""], ["财务审核", ""], ["部门负责人", ""]]);
    kv(ws, r + 1, [["承办单位（盖章）", "中华女子学院"], ["日期", ""]]);
    return wb;
  }

  /* --------- 报销台账 --------- */
  function bookLedger(payload) {
    const { periods, cats, data, meta } = payload;
    const ncol = periods.length + 2;
    const { wb, ws } = newBook("支出台账", [26].concat(periods.map(() => 11), [12]));
    title(ws, "各期培训班支出明细汇总（费用分类 × 培训班期号）", ncol, 1, 14);
    ws.getCell(2, 1).value = `数据来源：已制单业务数据 · 导出日期 ${today()}　承办单位：中华女子学院`;
    ws.getCell(2, 1).font = F(9);
    const hd = ["费用分类"].concat(periods.map((c) => c.replace("YY26-", "")), ["合计"]);
    hd.forEach((h, i) => {
      const c = ws.getCell(4, i + 1);
      c.value = h; c.font = F(9.5, true); c.alignment = AL(); c.border = BORDER;
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
    });
    let r = 5;
    for (const cat of cats) {
      const vals = [cat].concat(periods.map((c) => {
        const v = data[c]?.[cat];
        return v === null || v === undefined ? "/" : Number(v);
      }));
      let sum = 0;
      vals.forEach((v, i) => {
        const c = ws.getCell(r, i + 1);
        c.value = v; c.font = F(9); c.border = BORDER;
        c.alignment = AL(i === 0 ? "left" : "center");
        if (i > 0 && typeof v === "number") { c.numFmt = "#,##0.00"; sum += v; }
      });
      const tc = ws.getCell(r, ncol);
      tc.value = r2(sum); tc.font = F(9, true); tc.numFmt = "#,##0.00"; tc.border = BORDER;
      tc.alignment = AL("right", false); tc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
      r += 1;
    }
    const rowsDef = [
      ["合计", (c) => cats.reduce((s, cat) => s + (Number(data[c]?.[cat]) || 0), 0), true],
      ["商务部汇款", (c) => (meta[c]?.remit ? Number(meta[c].remit) : "/"), false],
      ["差额（支出－汇款）", (c) => (meta[c]?.remit ? r2(cats.reduce((s, cat) => s + (Number(data[c]?.[cat]) || 0), 0) - Number(meta[c].remit)) : "/"), false],
      ["人数", (c) => (meta[c]?.ppl || "/"), false],
      ["考察地", (c) => (meta[c]?.site || "/"), false],
      ["报销状态", (c) => (meta[c]?.status || "待报销"), false],
      ["交单日期", (c) => (meta[c]?.submit_date || "/"), false],
      ["制单号", (c) => (meta[c]?.posting_no || "/"), false],
    ];
    for (const [label, fn, bold] of rowsDef) {
      const c0 = ws.getCell(r, 1);
      c0.value = label; c0.font = F(9.5, !!bold); c0.border = BORDER; c0.alignment = AL("left");
      c0.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
      periods.forEach((c, i) => {
        const cell = ws.getCell(r, i + 2);
        cell.value = fn(c);
        cell.font = F(9, !!bold);
        cell.border = BORDER;
        cell.alignment = AL(typeof cell.value === "number" ? "right" : "center", false);
        if (typeof cell.value === "number") cell.numFmt = "#,##0.00";
      });
      ws.getCell(r, ncol).border = BORDER;
      r += 1;
    }
    return wb;
  }

  WBX.sign5 = async (code) => {
    await ensureLibs();
    const p = await api(`/api/projects/${code}`);
    save(new Blob([await buf(book5(p))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `附件5_零用费签收单_${code}.xlsx`);
  };
  WBX.sign9 = async (code) => {
    await ensureLibs();
    const p = await api(`/api/projects/${code}`);
    save(new Blob([await buf(book9(p))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `附件9_中转费签收单_${code}.xlsx`);
  };
  WBX.ledger = async (payload) => {
    await ensureLibs();
    save(new Blob([await buf(bookLedger(payload))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      `援外培训支出台账_${today()}.xlsx`);
  };
  WBX._books5 = { book5, book9, bookLedger };
  window.WBX = WBX;
  // 供本地联调脚本调用（浏览器端不依赖）
  WBX._books = { book18, book19, book13, book1, bookMaterials, bookFinal, bookBudget, bookSummary };
})();
