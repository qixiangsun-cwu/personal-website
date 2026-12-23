// 援外培训财务工作台 · Cloudflare Pages Function 后端
//
// 路径：/private/workbench/api/*
// 鉴权：请求头 X-WB-Key（或 ?key=），服务端比对 sha256Hex(key) 与 env.WB_KEY_HASH
// 存储：D1（复用 wrangler.toml 的 DB 绑定），表名统一 wb_ 前缀
//   wb_meta / wb_projects / wb_materials / wb_budget / wb_finance / wb_trainees / wb_logs
// 首次请求自动建表并从 _seed.js 导入 2026-11-29 的数据快照。
//
// 所有响应 Cache-Control: no-store；未配置口令哈希时一律拒绝（fail closed）。

import { META } from './_meta.js';

const STATUS_WEIGHT = {
  已通过: 1.0, 已提交: 0.8, 填报中: 0.45, 需补正: 0.15, 未开始: 0.0, 不适用: null,
};
const STAGE_ORDER = META.stages.map((s) => s.key);
const DEF_MAP = Object.fromEntries(META.defs.map((d) => [d.code, d]));

/* ---------------- 基础工具 ---------------- */
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
const fail = (error, status = 400) => json({ ok: false, error }, status);

function today() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10); // 北京时间日期
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// 与 Python 版一致的两位小数：第三位为 5 时按 halfDown 决定舍或入
function round2(v, halfDown = false) {
  const fixed = Number(v).toFixed(6);
  const neg = fixed.startsWith('-');
  const [i, d = '000'] = (neg ? fixed.slice(1) : fixed).split('.');
  let cents = Number(i) * 100 + Number(d.slice(0, 2));
  const third = Number(d[2]);
  if (third > 5 || (third === 5 && !halfDown)) cents += 1;
  return (neg ? -1 : 1) * (cents / 100);
}

const CN_NUM = '零壹贰叁肆伍陆柒捌玖';
const CN_UNIT = ['', '拾', '佰', '仟'];
const CN_BIG = ['', '万', '亿', '万亿'];

function groupStr(g) {
  let s = '';
  for (let i = 3; i >= 0; i--) {
    const d = Math.floor(g / 10 ** i) % 10;
    if (d) s += CN_NUM[d] + CN_UNIT[i];
    else if (s && !s.endsWith('零')) s += '零';
  }
  return s.replace(/零+$/, '');
}

function rmbUpper(amount) {
  let v = round2(amount);
  if (!v) return '零元整';
  const neg = v < 0;
  v = Math.abs(v);
  let integer = Math.floor(v + 1e-9);
  let dec = Math.round((v - integer) * 100);
  if (dec === 100) { integer += 1; dec = 0; }
  const jiao = Math.floor(dec / 10);
  const fen = dec % 10;
  const groups = [];
  let n = integer;
  while (n > 0) { groups.push(n % 10000); n = Math.floor(n / 10000); }
  let ip = '';
  for (let idx = groups.length - 1; idx >= 0; idx--) {
    const g = groups[idx];
    const s = groupStr(g);
    if (s) {
      if (ip && String(g).length < 4 && !ip.endsWith('零')) ip += '零';
      ip += s + (CN_BIG[idx] || '');
    } else if (ip && !ip.endsWith('零')) ip += '零';
  }
  ip = ip.replace(/零+$/, '') || '零';
  let res = ip + '元';
  if (!jiao && !fen) res += '整';
  else {
    if (jiao) res += CN_NUM[jiao] + '角';
    else if (integer) res += '零';
    if (fen) res += CN_NUM[fen] + '分';
  }
  return (neg ? '负' : '') + res;
}

/* ---------------- 建表与种子 ---------------- */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS wb_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS wb_projects (
     code TEXT PRIMARY KEY, seq INTEGER, name TEXT, name_en TEXT, mofcom_no TEXT DEFAULT '',
     training_no TEXT DEFAULT '', budget_code TEXT DEFAULT '', type TEXT, region TEXT, level TEXT,
     language TEXT DEFAULT '英语', days INTEGER, plan_ppl INTEGER, actual_ppl INTEGER,
     start_date TEXT, end_date TEXT, province TEXT DEFAULT '', note TEXT DEFAULT '', updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_materials (
     id INTEGER PRIMARY KEY, project_code TEXT NOT NULL, def_code TEXT NOT NULL, status TEXT DEFAULT '未开始',
     owner TEXT DEFAULT '', amount REAL, note TEXT DEFAULT '', updated_at TEXT,
     UNIQUE(project_code, def_code))`,
  `CREATE TABLE IF NOT EXISTS wb_budget (
     id INTEGER PRIMARY KEY AUTOINCREMENT, project_code TEXT NOT NULL, grp TEXT, item TEXT,
     amount REAL, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_finance (
     project_code TEXT PRIMARY KEY, participants INTEGER, staff INTEGER, days INTEGER,
     training_fee REAL DEFAULT 0, meal REAL DEFAULT 0, lodging REAL DEFAULT 0, intercity_student REAL DEFAULT 0,
     banquet REAL DEFAULT 0, pocket REAL DEFAULT 0, gift REAL DEFAULT 0, insurance REAL DEFAULT 0,
     medical REAL DEFAULT 0, vip REAL DEFAULT 0, intl_travel REAL DEFAULT 0, transit_overseas REAL DEFAULT 0,
     transit_domestic REAL DEFAULT 0, baggage REAL DEFAULT 0, staff_lodging REAL DEFAULT 0,
     staff_intercity REAL DEFAULT 0, other REAL DEFAULT 0, management_rate REAL DEFAULT 0.06,
     tax_rate REAL DEFAULT 0.03, notes TEXT DEFAULT '{}', updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_trainees (
     id INTEGER PRIMARY KEY AUTOINCREMENT, project_code TEXT, seq INTEGER, surname TEXT, given_name TEXT,
     country TEXT, level TEXT, passport TEXT, arrival TEXT, departure TEXT, days INTEGER)`,
  `CREATE TABLE IF NOT EXISTS wb_logs (
     id INTEGER PRIMARY KEY AUTOINCREMENT, project_code TEXT, actor TEXT, action TEXT, detail TEXT, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_files (
     id TEXT PRIMARY KEY, project_code TEXT NOT NULL, stage TEXT DEFAULT '', def_code TEXT DEFAULT '',
     filename TEXT NOT NULL, mime TEXT DEFAULT '', size INTEGER DEFAULT 0, chunks INTEGER DEFAULT 0,
     note TEXT DEFAULT '', uploaded_by TEXT DEFAULT '财务老师', created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_file_chunks (
     file_id TEXT NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(file_id, idx))`,
  `CREATE INDEX IF NOT EXISTS idx_files_project ON wb_files(project_code, def_code)`,
  `CREATE TABLE IF NOT EXISTS wb_invoice (
     project_code TEXT PRIMARY KEY, status TEXT DEFAULT '待开票', invoice_no TEXT DEFAULT '',
     invoice_date TEXT DEFAULT '', amount REAL DEFAULT 0, buyer TEXT DEFAULT '',
     seller TEXT DEFAULT '中华女子学院', tax_rate REAL DEFAULT 0.03, invoice_type TEXT DEFAULT '电子发票（普通发票）',
     issued_by TEXT DEFAULT '', note TEXT DEFAULT '', updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_claims (
     project_code TEXT NOT NULL, category TEXT NOT NULL, amount REAL, note TEXT DEFAULT '',
     updated_at TEXT, PRIMARY KEY(project_code, category))`,
  `CREATE TABLE IF NOT EXISTS wb_claim_meta (
     project_code TEXT PRIMARY KEY, status TEXT DEFAULT '待报销', submit_date TEXT DEFAULT '',
     posting_no TEXT DEFAULT '', remit REAL, ppl INTEGER, site TEXT DEFAULT '',
     note TEXT DEFAULT '', agent TEXT DEFAULT '', updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_base (
     project_code TEXT PRIMARY KEY, mofcom_no TEXT DEFAULT '', training_no TEXT DEFAULT '',
     budget_code TEXT DEFAULT '', task_no TEXT DEFAULT '', contract_no TEXT DEFAULT '',
     updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_teachers (
     id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, title TEXT, lang TEXT, phone TEXT,
     id_type TEXT DEFAULT '', id_card TEXT, region TEXT DEFAULT '', org TEXT DEFAULT '', profession TEXT DEFAULT '',
     bank_card TEXT, bank TEXT, hours REAL DEFAULT 0, rate REAL, note TEXT DEFAULT '',
     updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS wb_itinerary (
     id INTEGER PRIMARY KEY AUTOINCREMENT, project_code TEXT, seq INTEGER,
     surname TEXT, given_name TEXT, passport TEXT, flight TEXT, arrival TEXT,
     transit_hours REAL DEFAULT 0, note TEXT DEFAULT '',
     UNIQUE(project_code, passport))`,
];

/* 兼容旧库：后加的列用 ALTER 兜底，失败即视为已存在 */
const ALTERS = [
  'ALTER TABLE wb_files ADD COLUMN ver INTEGER DEFAULT 1',
  'ALTER TABLE wb_files ADD COLUMN active INTEGER DEFAULT 1',
  'ALTER TABLE wb_trainees ADD COLUMN insured INTEGER DEFAULT 1',
  'ALTER TABLE wb_trainees ADD COLUMN transit REAL DEFAULT 0',
  'ALTER TABLE wb_trainees ADD COLUMN note TEXT DEFAULT \'\'',
  'ALTER TABLE wb_claim_meta ADD COLUMN agent TEXT DEFAULT \'\'',
  'ALTER TABLE wb_teachers ADD COLUMN id_type TEXT DEFAULT \'\'',
  'ALTER TABLE wb_teachers ADD COLUMN region TEXT DEFAULT \'\'',
  'ALTER TABLE wb_teachers ADD COLUMN org TEXT DEFAULT \'\'',
  'ALTER TABLE wb_teachers ADD COLUMN profession TEXT DEFAULT \'\'',
];

let readyPromise = null;

function d1(env) {
  if (!env.DB) throw new Error('D1 未绑定');
  return env.DB;
}

async function ensureReady(env) {
  const db = d1(env);
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    // 只建表；业务数据由 wrangler d1 execute 单独导入，不进公开仓库
    await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
    for (const sql of ALTERS) {
      try { await db.prepare(sql).run(); } catch (e) { /* 列已存在 */ }
    }
  })();
  try { await readyPromise; } catch (e) { readyPromise = null; throw e; }
  return readyPromise;
}

/* ---------------- 业务计算 ---------------- */
function parseNotes(f) {
  let n = f.notes;
  if (typeof n === 'string') { try { n = JSON.parse(n); } catch { n = {}; } }
  return n || {};
}

function settleLines(f) {
  f = f || {};
  const g = (k) => num(f[k]);
  const training = g('training_fee');
  const reception = g('meal') + g('lodging') + g('intercity_student') + g('banquet') +
    g('pocket') + g('gift') + g('insurance') + g('medical') + g('vip');
  const intl = g('intl_travel') + g('transit_overseas') + g('transit_domestic') + g('baggage');
  const mrate = g('management_rate') || 0;
  const trate = g('tax_rate') || 0;
  const mgmt = round2((training + reception) * mrate);
  const taxBase = training + reception + intl + mgmt + g('staff_lodging') + g('staff_intercity') + g('other');
  const tax = round2(taxBase * trate, true);
  const total = round2(training + reception + intl + mgmt + g('staff_lodging') + g('staff_intercity') + tax + g('other'));
  const notes = parseNotes(f);
  const paid = notes.reimbursed || {};
  const rows = [
    { key: 'training', group: '一、培训费', item: '培训费', amount: round2(training), note: notes.training || '' },
    { key: 'meal', group: '二、接待费', item: '1.伙食费', amount: round2(g('meal')), note: notes.meal || '' },
    { key: 'lodging', group: '', item: '2.住宿费', amount: round2(g('lodging')), note: notes.lodging || '' },
    { key: 'intercity', group: '', item: '3.城市间交通费', amount: round2(g('intercity_student')), note: notes.intercity || '' },
    { key: 'banquet', group: '', item: '4.宴请费', amount: round2(g('banquet')), note: notes.banquet || '' },
    { key: 'pocket', group: '', item: '5.零用费', amount: round2(g('pocket')), note: notes.pocket || '' },
    { key: 'gift', group: '', item: '6.小礼品费', amount: round2(g('gift')), note: notes.gift || '' },
    { key: 'insurance', group: '', item: '7.保险费', amount: round2(g('insurance')), note: notes.insurance || '' },
    { key: 'medical', group: '', item: '8.医疗费', amount: round2(g('medical')), note: notes.medical || '' },
    { key: 'vip', group: '', item: '9.贵宾室费', amount: round2(g('vip')), note: notes.vip || '' },
    { key: 'intl_travel', group: '三、国际旅费', item: '1.国际旅费（交通费）', amount: round2(g('intl_travel')), note: notes.intl_travel || '' },
    { key: 'transit_overseas', group: '', item: '2.境外中转费', amount: round2(g('transit_overseas')), note: notes.transit_overseas || '' },
    { key: 'transit_domestic', group: '', item: '3.境内中转费', amount: round2(g('transit_domestic')), note: notes.transit_domestic || '' },
    { key: 'baggage', group: '', item: '4.行李托运接续费', amount: round2(g('baggage')), note: notes.baggage || '' },
    { key: 'mgmt', group: '四、管理费和税费', item: '1.承办管理费', amount: mgmt, note: `（培训费+接待费）×${(mrate * 100).toFixed(0)}%`, derived: true },
    { key: 'staff_lodging', group: '', item: '2.管理人员食宿费', amount: round2(g('staff_lodging')), note: notes.staff_lodging || '' },
    { key: 'staff_intercity', group: '', item: '3.管理人员城市间交通费', amount: round2(g('staff_intercity')), note: notes.staff_intercity || '' },
    { key: 'tax', group: '', item: '4.税费', amount: tax, note: `按${(trate * 100).toFixed(0)}%简易征收`, derived: true },
    { key: 'other', group: '五、其它', item: '其它', amount: round2(g('other')), note: notes.other || '' },
  ].map((r) => ({ ...r, reimbursed: !!paid[r.key] }));
  return { rows, reception: round2(reception), intl: round2(intl), management: mgmt, tax, total };
}

function projectStatus(p, mats) {
  const t = today();
  const req = mats.filter((m) => DEF_MAP[m.def_code] && DEF_MAP[m.def_code].required);
  const byStage = {};
  for (const stage of STAGE_ORDER) {
    const items = req.filter((m) => DEF_MAP[m.def_code].stage === stage);
    const vals = items.map((m) => STATUS_WEIGHT[m.status]).filter((v) => v !== null && v !== undefined);
    byStage[stage] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }
  const progress = STAGE_ORDER.length ? Object.values(byStage).reduce((a, b) => a + b, 0) / STAGE_ORDER.length : 0;
  let label;
  if (byStage.archive >= 1) label = '已归档';
  else if (byStage.settle >= 0.95 || byStage.archive > 0) label = '待报送';
  else if ((p.end_date || '') < t) label = progress > 0 ? '结算中' : '待结算';
  else if ((p.start_date || '') <= t && t <= (p.end_date || '')) label = '办班中';
  else if (progress > 0) label = '预算中';
  else label = '待启动';
  return { label, progress: Math.round(progress * 100) };
}

function withDefs(m) {
  const d = DEF_MAP[m.def_code] || {};
  return {
    ...m,
    name: d.name || m.def_code,
    stage: d.stage || '',
    required: d.required || 0,
    condition: d.condition || '',
    points: d.points || '',
    deliverable: d.deliverable || '',
    role: d.role || '财务',
    files: 0,
  };
}

/* 节点无历史行时，按需补建一条“未开始”默认行（招生/带班新节点） */
async function ensureMaterial(db, code, defCode) {
  const existing = await db.prepare('SELECT * FROM wb_materials WHERE project_code = ? AND def_code = ?').bind(code, defCode).first();
  if (existing) return existing;
  await db.prepare(`INSERT OR IGNORE INTO wb_materials(project_code,def_code,status,owner,amount,note,updated_at)
    VALUES(?,?,?,?,?,?,?)`).bind(code, defCode, '未开始', '', null, '', new Date().toISOString()).run();
  return await db.prepare('SELECT * FROM wb_materials WHERE project_code = ? AND def_code = ?').bind(code, defCode).first();
}

const NOTE_COLS = ['participants', 'staff', 'days', 'training_fee', 'meal', 'lodging', 'intercity_student',
  'banquet', 'pocket', 'gift', 'insurance', 'medical', 'vip', 'intl_travel', 'transit_overseas',
  'transit_domestic', 'baggage', 'staff_lodging', 'staff_intercity', 'other', 'management_rate', 'tax_rate'];

/* ---------------- 附件 ---------------- */
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const CHUNK_BYTES = 150000;
const MIME_OK = new Set([
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip', 'application/x-zip-compressed', 'text/plain', 'text/csv',
]);

function bytesToBase64(u8) {
  let bin = '';
  const step = 8192;
  for (let i = 0; i < u8.length; i += step) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + step));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

function cleanFilename(name) {
  return String(name || '附件').replace(/[\\/:*?"<>|\r\n]/g, '_').trim().slice(0, 120) || '附件';
}

function cleanMime(m) {
  const v = String(m || '').toLowerCase().split(';')[0].trim().slice(0, 80);
  return MIME_OK.has(v) ? v : 'application/octet-stream';
}

function fileMeta(f) {
  return {
    id: f.id, stage: f.stage || '', def_code: f.def_code || '', filename: f.filename,
    mime: f.mime || '', size: f.size || 0, note: f.note || '',
    ver: Number(f.ver) || 1, active: f.active === 0 || f.active === '0' ? 0 : 1,
    uploaded_by: f.uploaded_by || '', created_at: f.created_at,
  };
}

async function listFiles(db, code, defCode, all = false) {
  const live = all ? '' : ' AND COALESCE(active,1) = 1';
  const sql = defCode
    ? `SELECT * FROM wb_files WHERE project_code = ? AND def_code = ?${live} ORDER BY created_at DESC`
    : `SELECT * FROM wb_files WHERE project_code = ?${live} ORDER BY created_at DESC`;
  const rows = defCode
    ? await db.prepare(sql).bind(code, defCode).all()
    : await db.prepare(sql).bind(code).all();
  return (rows.results || []).map(fileMeta);
}

async function storeFile(db, { projectCode, stage, defCode, file, note, replace }) {
  const filename = cleanFilename(file.name);
  const size = Number(file.size) || 0;
  if (!size) throw new Error('文件为空');
  if (size > MAX_FILE_BYTES) throw new Error('单个文件不能超过 8MB');
  const mime = cleanMime(file.type);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const id = crypto.randomUUID();
  let ver = 1;
  if (replace) {
    // 同一定义下换版：旧的置为历史版本，不物理删除，便于追溯
    const old = await db.prepare('SELECT * FROM wb_files WHERE id = ?').bind(replace).first();
    if (old && old.project_code === projectCode) {
      ver = (Number(old.ver) || 1) + 1;
      await db.prepare('UPDATE wb_files SET active = 0 WHERE project_code = ? AND def_code = ?').bind(projectCode, defCode || old.def_code).run();
    }
  }
  const chunkRows = [];
  for (let i = 0; i < bytes.length; i += CHUNK_BYTES) {
    chunkRows.push(bytesToBase64(bytes.subarray(i, i + CHUNK_BYTES)));
  }
  try {
    for (let i = 0; i < chunkRows.length; i += 4) {
      await db.batch(chunkRows.slice(i, i + 4).map((data, j) =>
        db.prepare('INSERT INTO wb_file_chunks(file_id,idx,data) VALUES(?,?,?)').bind(id, i + j, data)));
    }
    const now = new Date().toISOString();
    await db.prepare(`INSERT INTO wb_files(id,project_code,stage,def_code,filename,mime,size,chunks,note,uploaded_by,created_at,ver,active)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1)`)
      .bind(id, projectCode, stage || '', defCode || '', filename, mime, size, chunkRows.length,
        String(note || '').slice(0, 240), '财务老师', now, ver).run();
    await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
      .bind(projectCode, '财务老师', replace ? '附件换版' : '附件上传', `${defCode || stage || '班级'} · ${filename}${ver > 1 ? ` · 第 ${ver} 版` : ''}`, now).run();
    return { id, stage: stage || '', def_code: defCode || '', filename, mime, size, ver, active: 1, note: String(note || '').slice(0, 240), uploaded_by: '财务老师', created_at: now };
  } catch (e) {
    try { await db.prepare('DELETE FROM wb_file_chunks WHERE file_id = ?').bind(id).run(); } catch (e2) { /* 清理失败不覆盖原错误 */ }
    throw e;
  }
}

async function serveFile(db, id) {
  const meta = await db.prepare('SELECT * FROM wb_files WHERE id = ?').bind(id).first();
  if (!meta) return null;
  const chunks = (await db.prepare('SELECT data FROM wb_file_chunks WHERE file_id = ? ORDER BY idx').bind(id).all()).results || [];
  const parts = chunks.map((c) => base64ToBytes(c.data));
  const total = parts.reduce((s, p) => s + p.length, 0);
  const bytes = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { bytes.set(p, off); off += p.length; }
  const ascii = meta.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'file';
  const headers = {
    'Content-Type': cleanMime(meta.mime),
    'Content-Length': String(bytes.length),
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(meta.filename).replace(/'/g, '%27')}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  };
  return { meta, body: bytes, headers };
}

/* ---------------- 路由 ---------------- */
async function handle(request, env, path) {
  const db = d1(env);
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const seg = path.split('/').filter(Boolean);

  await ensureReady(env);

  // 鉴权后的接口
  if (method === 'GET' && (seg[0] === 'auth' || seg[0] === 'meta')) {
    if (seg[0] === 'auth') return json({ ok: true, today: today() });
    return json({
      stages: META.stages, defs: META.defs, standards: META.standards, guide: META.guide,
      manual: META.manual, today: today(), statuses: META.statuses,
      flow: META.flow, flowNote: META.flowNote, claimCats: META.claimCats, claimStatus: META.claimStatus,
      tables: META.tables || null, evidence: META.evidence || [],
    });
  }

  if (method === 'GET' && seg[0] === 'stats') {
    return json(await buildStats(db));
  }

  /* 报销台账：全量读出（含未制单期），前端与静态种子做覆盖合并 */
  if (seg[0] === 'ledger' && seg.length === 1) {
    if (method === 'GET') return json(await loadLedger(db));
    return fail('不支持的接口', 404);
  }

  if (seg[0] === 'ledger' && seg.length === 2) {
    const code = decodeURIComponent(seg[1]);
    if (method === 'GET') {
      const rows = (await db.prepare('SELECT * FROM wb_claims WHERE project_code = ?').bind(code).all()).results || [];
      const meta = await db.prepare('SELECT * FROM wb_claim_meta WHERE project_code = ?').bind(code).first();
      return json({ code, rows, meta: meta || null });
    }
    if (method === 'POST') {
      const body = await request.json().catch(() => null);
      if (!body) return fail('请求体不是合法 JSON');
      try {
        const saved = await saveLedger(db, code, body);
        return json(saved);
      } catch (e) {
        return fail(e.message);
      }
    }
    return fail('不支持的接口', 404);
  }

  /* 年度基础信息：编码 / 文号 / 合同号 批量导入 */
  if (seg[0] === 'base') {
    if (method === 'GET' && seg.length === 1) {
      const rows = (await db.prepare('SELECT * FROM wb_base ORDER BY project_code').all()).results || [];
      return json(rows);
    }
    if (method === 'POST' && seg.length === 1) {
      const body = await request.json().catch(() => null);
      const list = body && Array.isArray(body.rows) ? body.rows : null;
      if (!list) return fail('请提交 rows 数组');
      if (list.length > 200) return fail('一次最多导入 200 条');
      const now = new Date().toISOString();
      let n = 0;
      for (const r of list) {
        const code = String(r.code || r.project_code || '').trim().toUpperCase();
        if (!/^YY\d{2}-\d{2}$/.test(code)) continue;
        await db.prepare(`INSERT INTO wb_base(project_code,mofcom_no,training_no,budget_code,task_no,contract_no,updated_at)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(project_code) DO UPDATE SET
          mofcom_no=excluded.mofcom_no, training_no=excluded.training_no, budget_code=excluded.budget_code,
          task_no=excluded.task_no, contract_no=excluded.contract_no, updated_at=excluded.updated_at`)
          .bind(code, String(r.mofcom_no || '').slice(0, 60), String(r.training_no || '').slice(0, 60),
            String(r.budget_code || '').slice(0, 60), String(r.task_no || '').slice(0, 60),
            String(r.contract_no || '').slice(0, 60), now).run();
        // 同步回班级主表，避免两处不一致
        await db.prepare(`UPDATE wb_projects SET mofcom_no = COALESCE(NULLIF(?,''), mofcom_no),
          training_no = COALESCE(NULLIF(?,''), training_no), budget_code = COALESCE(NULLIF(?,''), budget_code),
          updated_at = ? WHERE code = ?`)
          .bind(String(r.mofcom_no || ''), String(r.training_no || ''), String(r.budget_code || ''), now, code).run();
        n += 1;
      }
      await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
        .bind('', '财务老师', '基础信息导入', `批量导入 ${n} 期编码/文号/合同号`, now).run();
      return json({ ok: true, count: n });
    }
    return fail('不支持的接口', 404);
  }

  /* 学员名单：整表保存（支持增删改），返回保险人数与差异 */
  if (seg[0] === 'trainees' && seg.length === 2) {
    const code = decodeURIComponent(seg[1]);
    if (method === 'GET') {
      const rows = (await db.prepare('SELECT * FROM wb_trainees WHERE project_code = ? ORDER BY seq').bind(code).all()).results || [];
      return json(rows);
    }
    if (method === 'POST') {
      const body = await request.json().catch(() => null);
      const list = body && Array.isArray(body.rows) ? body.rows : null;
      if (!list) return fail('请提交 rows 数组');
      if (list.length > 300) return fail('单期学员不超过 300 人');
      try {
        const saved = await saveTrainees(db, code, list);
        return json(saved);
      } catch (e) {
        return fail(e.message);
      }
    }
    return fail('不支持的接口', 404);
  }

  /* 师资共享库：列表 / 新建 / 更新 / 删除 */
  if (seg[0] === 'teachers') {
    if (method === 'GET') {
      const rows = (await db.prepare('SELECT * FROM wb_teachers ORDER BY id').all()).results || [];
      const teachers = rows.map((r) => ({ ...r, rate: r.rate || teacherRate(r.title, r.lang) }));
      let hours = 0; let total = 0; const byTitle = {};
      for (const t of teachers) {
        const h = num(t.hours); const r = num(t.rate);
        hours += h; const pay = round2(h * r); total += pay;
        const k = t.title || '未填';
        if (!byTitle[k]) byTitle[k] = { hours: 0, pay: 0 };
        byTitle[k].hours += h; byTitle[k].pay += pay;
      }
      const summary = {
        count: teachers.length,
        hours: round2(hours),
        total: round2(total),
        byTitle: Object.entries(byTitle).map(([title, v]) => ({ title, hours: round2(v.hours), pay: round2(v.pay) })),
      };
      return json({ teachers, summary });
    }
    if (seg[1] === 'import' && method === 'POST') {
      const body = await request.json().catch(() => null) || {};
      const list = Array.isArray(body.rows) ? body.rows : [];
      if (!list.length) return fail('没有可导入的行');
      if (list.length > 500) return fail('单次导入不超过 500 条');
      let imported = 0; let skipped = 0; const errors = [];
      const upd = `UPDATE wb_teachers SET name=?,title=?,lang=?,phone=?,id_type=?,id_card=?,region=?,org=?,profession=?,bank_card=?,bank=?,hours=?,rate=?,note=?,updated_at=? WHERE id=?`;
      const ins = `INSERT INTO wb_teachers(name,title,lang,phone,id_type,id_card,region,org,profession,bank_card,bank,hours,rate,note,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
      for (let i = 0; i < list.length; i++) {
        const rec = normalizeTeacher(list[i] || {});
        if (!rec.name) { skipped++; errors.push(`第 ${i + 1} 行：缺少姓名`); continue; }
        const match = await db.prepare('SELECT id FROM wb_teachers WHERE (name=? AND id_card=?) OR (name=? AND phone=?) LIMIT 1')
          .bind(rec.name, rec.id_card, rec.name, rec.phone).first();
        if (match) {
          await db.prepare(upd).bind(...Object.values(rec), today(), match.id).run();
        } else {
          await db.prepare(ins).bind(...Object.values(rec), today()).run();
        }
        imported++;
      }
      return json({ ok: true, imported, skipped, errors });
    }
    if (seg.length === 2 && (method === 'PATCH' || method === 'DELETE')) {
      const id = Number(seg[1]);
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM wb_teachers WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
      const b = await request.json().catch(() => null) || {};
      const rec = normalizeTeacher(b);
      await db.prepare(`UPDATE wb_teachers SET name=?,title=?,lang=?,phone=?,id_type=?,id_card=?,region=?,org=?,profession=?,bank_card=?,bank=?,hours=?,rate=?,note=?,updated_at=? WHERE id=?`)
        .bind(...Object.values(rec), today(), id).run();
      return json({ ok: true });
    }
    if (method === 'POST') {
      const b = await request.json().catch(() => null) || {};
      const id = Number(b.id) || null;
      const rec = normalizeTeacher(b);
      if (!rec.name) return fail('请填写教师姓名');
      if (id) {
        const ex = await db.prepare('SELECT id FROM wb_teachers WHERE id = ?').bind(id).first();
        if (!ex) return fail('记录不存在', 404);
        await db.prepare(`UPDATE wb_teachers SET name=?,title=?,lang=?,phone=?,id_type=?,id_card=?,region=?,org=?,profession=?,bank_card=?,bank=?,hours=?,rate=?,note=?,updated_at=? WHERE id=?`)
          .bind(...Object.values(rec), today(), id).run();
        return json({ ok: true, id });
      }
      const ins = await db.prepare(`INSERT INTO wb_teachers(name,title,lang,phone,id_type,id_card,region,org,profession,bank_card,bank,hours,rate,note,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(...Object.values(rec), today()).run();
      return json({ ok: true, id: ins.meta.last_row_id }, 201);
    }
    return fail('不支持的接口', 404);
  }

  /* 行程单人员清单（与名单比对用） */
  if (seg[0] === 'itinerary' && seg.length === 2) {
    const code = decodeURIComponent(seg[1]);
    if (method === 'GET') {
      const rows = (await db.prepare('SELECT * FROM wb_itinerary WHERE project_code = ? ORDER BY seq').bind(code).all()).results || [];
      return json(rows);
    }
    if (method === 'POST') {
      const body = await request.json().catch(() => null);
      const list = body && Array.isArray(body.rows) ? body.rows : null;
      if (!list) return fail('请提交 rows 数组');
      if (list.length > 300) return fail('单期不超过 300 人');
      await saveItinerary(db, code, list);
      return json({ ok: true, count: list.length });
    }
    return fail('不支持的接口', 404);
  }

  /* 资料库下载：走鉴权代理，避免模板与合同被直链抓取 */
  if (seg[0] === 'lib' && seg.length >= 2 && method === 'GET') {
    const rel = decodeURIComponent(seg.slice(1).join('/'));
    if (rel !== 'manifest.json' && !/^[a-z]+\/[^/\\]{1,120}$/.test(rel)) return fail('路径不合法');
    if (!env.ASSETS) return fail('静态资源绑定缺失', 500);
    const target = new URL(`/private/workbench/assets/library/${rel}`, url.origin);
    const asset = await env.ASSETS.fetch(new Request(target.toString(), { method: 'GET' }));
    if (!asset.ok) return fail('文件不存在', 404);
    const filename = rel.split('/').pop();
    const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'file';
    const headers = new Headers(asset.headers);
    headers.set('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename).replace(/'/g, '%27')}`);
    headers.set('Cache-Control', 'private, max-age=600');
    return new Response(asset.body, { status: 200, headers });
  }

  /* 报销口径：wb_meta 中存一份覆盖值，未维护时回落到 _meta.js 默认 */
  if (seg[0] === 'policy' && seg.length === 1) {
    if (method === 'GET') return json(await loadPolicy(db));
    if (method === 'PUT') {
      const body = await request.json().catch(() => null);
      if (!body || !Array.isArray(body.standards)) return fail('口径数据格式不正确');
      const list = body.standards.map((s) => ({
        group: String(s && s.group || '').slice(0, 40),
        item: String(s && s.item || '').slice(0, 80),
        standard: String(s && s.standard || '').slice(0, 120),
        note: String(s && s.note || '').slice(0, 240),
      })).filter((s) => s.item && s.standard);
      if (!list.length || list.length > 60) return fail('口径条目数量异常');
      const payload = { standards: list, updated_at: new Date().toISOString(), updated_by: '财务老师' };
      await db.prepare('INSERT OR REPLACE INTO wb_meta(k, v) VALUES(?, ?)').bind('policy', JSON.stringify(payload)).run();
      await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
        .bind('', '财务老师', '报销口径更新', `更新 ${list.length} 条费用口径`, payload.updated_at).run();
      return json({ ...payload, source: 'custom' });
    }
    return fail('不支持的接口', 404);
  }

  /* 附件下载 / 删除 */
  if (seg[0] === 'files' && seg.length === 2) {
    const id = decodeURIComponent(seg[1]);
    if (method === 'GET') {
      const out = await serveFile(db, id);
      if (!out) return fail('文件不存在', 404);
      return new Response(out.body, { status: 200, headers: out.headers });
    }
    if (method === 'DELETE') {
      const meta = await db.prepare('SELECT * FROM wb_files WHERE id = ?').bind(id).first();
      if (!meta) return fail('文件不存在', 404);
      await db.prepare('DELETE FROM wb_file_chunks WHERE file_id = ?').bind(id).run();
      await db.prepare('DELETE FROM wb_files WHERE id = ?').bind(id).run();
      await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
        .bind(meta.project_code, '财务老师', '附件删除', `${meta.def_code || meta.stage || '班级'} · ${meta.filename}`, new Date().toISOString()).run();
      return json({ ok: true });
    }
    return fail('不支持的接口', 404);
  }

  if (method === 'GET' && seg[0] === 'projects' && seg.length === 1) {
    const q = url.searchParams.get('q') || '';
    const type = url.searchParams.get('type') || '';
    const status = url.searchParams.get('status') || '';
    return json(await listProjects(db, { q, type, status }));
  }

  if (seg[0] === 'projects' && seg.length >= 2) {
    const code = decodeURIComponent(seg[1]);
    const sub = seg[2] || '';
    const project = await getProject(db, code);
    if (!project) return fail('班级不存在', 404);
    if (method === 'GET' && !sub) return json(project);
    if (method === 'GET' && sub === 'calc') {
      const lines = settleLines(project.finance);
      return json({ ...lines, upper: rmbUpper(lines.total) });
    }
    if (method === 'POST' && sub === 'finance') {
      const body = await request.json().catch(() => null);
      if (!body) return fail('请求体不是合法 JSON');
      await saveFinance(db, code, body);
      const p2 = await getProject(db, code);
      const lines = settleLines(p2.finance);
      return json({ ...lines, upper: rmbUpper(lines.total) });
    }
    if (method === 'POST' && sub === 'budget') {
      const body = await request.json().catch(() => null);
      if (!body) return fail('请求体不是合法 JSON');
      const rows = Array.isArray(body.rows) ? body.rows : [];
      await saveBudget(db, code, rows);
      return json({ ok: true, count: rows.length, total: round2(rows.reduce((s, r) => s + num(r.amount), 0)) });
    }
    if (method === 'POST' && sub === 'invoice') {
      const body = await request.json().catch(() => null);
      if (!body) return fail('请求体不是合法 JSON');
      try {
        const saved = await saveInvoice(db, code, body);
        return json(saved);
      } catch (e) {
        return fail(e.message);
      }
    }
    if (method === 'GET' && sub === 'files') return json(await listFiles(db, code, '', url.searchParams.get('all') === '1'));
    if (method === 'POST' && sub === 'files') {
      const form = await request.formData().catch(() => null);
      const file = form && form.get('file');
      if (!file || typeof file.arrayBuffer !== 'function') return fail('请选择要上传的文件');
      const stage = String(form.get('stage') || '').slice(0, 20);
      const defCode = String(form.get('def_code') || '').slice(0, 20);
      const note = String(form.get('note') || '').slice(0, 240);
      const replace = String(form.get('replace') || '').slice(0, 60);
      const saved = await storeFile(db, { projectCode: code, stage, defCode, file, note, replace });
      return json(saved, 201);
    }
    return fail('不支持的接口', 404);
  }

  if (seg[0] === 'materials' && seg.length === 1 && method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!body || !body.project_code || !body.def_code) return fail('缺少项目或材料节点');
    if (!DEF_MAP[body.def_code]) return fail('未知材料节点');
    const row = await ensureMaterial(db, body.project_code, body.def_code);
    return json({ id: row.id });
  }
  if (seg[0] === 'materials' && seg.length === 2 && method === 'PATCH') {
    const id = Number(seg[1]);
    const body = await request.json().catch(() => null);
    if (!body) return fail('请求体不是合法 JSON');
    const ok = await updateMaterial(db, id, body);
    if (!ok) return fail('材料不存在', 404);
    return json({ ok: true });
  }
  if (seg[0] === 'materials' && seg.length === 3) {
    const id = Number(seg[1]);
    const mat = await db.prepare('SELECT * FROM wb_materials WHERE id = ?').bind(id).first();
    if (!mat) return fail('材料不存在', 404);
    if (method === 'GET' && seg[2] === 'files') {
      return json(await listFiles(db, mat.project_code, mat.def_code));
    }
    if (method === 'POST' && seg[2] === 'upload') {
      const form = await request.formData().catch(() => null);
      const file = form && form.get('file');
      if (!file || typeof file.arrayBuffer !== 'function') return fail('请选择要上传的文件');
      const def = DEF_MAP[mat.def_code] || {};
      const saved = await storeFile(db, {
        projectCode: mat.project_code,
        stage: def.stage || '',
        defCode: mat.def_code,
        file,
        note: form.get('note') || '',
      });
      return json(saved, 201);
    }
    return fail('不支持的接口', 404);
  }

  return fail('不支持的接口', 404);
}

/* ---------------- 查询与写入 ---------------- */
async function listProjects(db, { q = '', type = '', status = '' }) {
  let sql = 'SELECT * FROM wb_projects';
  const args = [];
  const cond = [];
  if (q) { cond.push('(name LIKE ? OR name_en LIKE ? OR code LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (type) { cond.push('type = ?'); args.push(type); }
  if (cond.length) sql += ' WHERE ' + cond.join(' AND ');
  sql += ' ORDER BY seq';

  const rows = await db.prepare(sql).bind(...args).all();
  const matsAll = await db.prepare('SELECT project_code, def_code, status FROM wb_materials').all();
  const byProject = {};
  for (const m of matsAll.results || []) {
    (byProject[m.project_code] ||= []).push(m);
  }

  const out = [];
  for (const p of rows.results || []) {
    const mats = byProject[p.code] || [];
    const { label, progress } = projectStatus(p, mats);
    if (status && label !== status) continue;
    const counts = {};
    for (const m of mats) counts[m.status] = (counts[m.status] || 0) + 1;
    const req = mats.filter((m) => DEF_MAP[m.def_code] && DEF_MAP[m.def_code].required);
    out.push({
      ...p, status: label, progress, counts,
      done: mats.filter((m) => m.status === '已通过').length,
      total: req.length,
      todo: req.filter((m) => m.status === '未开始' || m.status === '需补正').length,
    });
  }
  return out;
}

async function getProject(db, code) {
  const p = await db.prepare('SELECT * FROM wb_projects WHERE code = ?').bind(code).first();
  if (!p) return null;
  const mats = (await db.prepare('SELECT * FROM wb_materials WHERE project_code = ?').bind(code).all()).results || [];
  const matList = mats.filter((m) => DEF_MAP[m.def_code]).map(withDefs);
  const haveDefs = new Set(matList.map((m) => m.def_code));
  for (const d of META.defs) {
    if (!haveDefs.has(d.code)) {
      matList.push(withDefs({ id: null, project_code: code, def_code: d.code, status: '未开始', owner: '', amount: null, note: '' }));
    }
  }
  const files = await listFiles(db, code);
  const fcount = {};
  for (const f of files) fcount[f.def_code] = (fcount[f.def_code] || 0) + 1;
  for (const m of matList) m.files = fcount[m.def_code] || 0;
  const { label, progress } = projectStatus(p, matList);

  const stages = META.stages.map((s) => {
    const req = matList.filter((m) => m.stage === s.key && m.required);
    const vals = req.map((m) => STATUS_WEIGHT[m.status]).filter((v) => v !== null && v !== undefined);
    return {
      ...s,
      progress: Math.round(vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length) * 100 : 0),
      total: req.length,
      done: req.filter((m) => m.status === '已通过').length,
    };
  });

  const fin = await db.prepare('SELECT * FROM wb_finance WHERE project_code = ?').bind(code).first();
  const budget = (await db.prepare('SELECT * FROM wb_budget WHERE project_code = ? ORDER BY id').bind(code).all()).results || [];
  const trainees = (await db.prepare('SELECT * FROM wb_trainees WHERE project_code = ? ORDER BY seq').bind(code).all()).results || [];
  const itinerary = (await db.prepare('SELECT * FROM wb_itinerary WHERE project_code = ? ORDER BY seq').bind(code).all()).results || [];
  const logs = (await db.prepare('SELECT * FROM wb_logs WHERE project_code = ? ORDER BY id DESC LIMIT 20').bind(code).all()).results || [];
  const invoice = await db.prepare('SELECT * FROM wb_invoice WHERE project_code = ?').bind(code).first();
  const claimMeta = await db.prepare('SELECT * FROM wb_claim_meta WHERE project_code = ?').bind(code).first();
  const claimRows = (await db.prepare('SELECT * FROM wb_claims WHERE project_code = ?').bind(code).all()).results || [];
  const base = await db.prepare('SELECT * FROM wb_base WHERE project_code = ?').bind(code).first();

  const required = matList.filter((m) => m.required);
  const lines = settleLines(fin);
  return {
    ...p, status: label, progress, stages, materials: matList,
    total: required.length,
    done: required.filter((m) => m.status === '已通过').length,
    todo: required.filter((m) => m.status === '未开始' || m.status === '需补正').length,
    finance: fin || null, budget, trainees, itinerary, logs, files, invoice: invoice || null,
    base: base || null,
    claim: { meta: claimMeta || null, rows: claimRows },
    insured_ppl: trainees.filter((t) => t.insured === 1 || t.insured === '1' || t.insured === null).length,
    settlement: { ...lines, upper: rmbUpper(lines.total) },
  };
}

async function loadLedger(db) {
  const rows = (await db.prepare('SELECT * FROM wb_claims').all()).results || [];
  const metas = (await db.prepare('SELECT * FROM wb_claim_meta').all()).results || [];
  return { rows, metas, updated_at: new Date().toISOString() };
}

async function saveLedger(db, code, body) {
  const now = new Date().toISOString();
  const rows = Array.isArray(body.rows) ? body.rows.slice(0, 80) : [];
  let n = 0;
  for (const r of rows) {
    const cat = String(r.category || '').slice(0, 40);
    if (!cat) continue;
    const amt = r.amount === null || r.amount === '' ? null : round2(num(r.amount));
    if (amt !== null && (amt < 0 || amt > 1e9)) throw new Error(`「${cat}」金额超出合理范围`);
    await db.prepare(`INSERT INTO wb_claims(project_code,category,amount,note,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(project_code,category) DO UPDATE SET amount=excluded.amount, note=excluded.note, updated_at=excluded.updated_at`)
      .bind(code, cat, amt, String(r.note || '').slice(0, 160), now).run();
    n += 1;
  }
  const m = body.meta || {};
  const meta = {
    status: String(m.status || '待报销').slice(0, 20),
    submit_date: String(m.submit_date || '').slice(0, 10),
    posting_no: String(m.posting_no || '').slice(0, 40),
    remit: m.remit === null || m.remit === '' || m.remit === undefined ? null : round2(num(m.remit)),
    ppl: m.ppl === null || m.ppl === '' || m.ppl === undefined ? null : Math.round(num(m.ppl)),
    site: String(m.site || '').slice(0, 60),
    note: String(m.note || '').slice(0, 240),
    agent: String(m.agent || '').slice(0, 40),
  };
  await db.prepare(`INSERT INTO wb_claim_meta(project_code,status,submit_date,posting_no,remit,ppl,site,note,agent,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(project_code) DO UPDATE SET status=excluded.status, submit_date=excluded.submit_date,
    posting_no=excluded.posting_no, remit=excluded.remit, ppl=excluded.ppl, site=excluded.site,
    note=excluded.note, agent=excluded.agent, updated_at=excluded.updated_at`)
    .bind(code, meta.status, meta.submit_date, meta.posting_no, meta.remit, meta.ppl, meta.site, meta.note, meta.agent, now).run();
  await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
    .bind(code, '财务老师', '报销台账更新', `${n} 个费用科目 · 状态「${meta.status}」`, now).run();
  const total = round2(rows.reduce((s, r) => s + (r.amount === null || r.amount === '' ? 0 : num(r.amount)), 0));
  return { ok: true, code, count: n, total, meta, updated_at: now };
}

async function saveTrainees(db, code, list) {
  const now = new Date().toISOString();
  const rows = list.map((t, i) => ({
    seq: Number(t.seq) || i + 1,
    surname: String(t.surname || '').slice(0, 40),
    given_name: String(t.given_name || '').slice(0, 40),
    country: String(t.country || '').slice(0, 40),
    level: String(t.level || '').slice(0, 20),
    passport: String(t.passport || '').slice(0, 40),
    arrival: String(t.arrival || '').slice(0, 10),
    departure: String(t.departure || '').slice(0, 10),
    days: Math.max(0, Math.round(num(t.days))),
    insured: t.insured === 0 || t.insured === '0' || t.insured === false ? 0 : 1,
    transit: round2(num(t.transit)),
    note: String(t.note || '').slice(0, 120),
  })).filter((t) => t.surname || t.given_name);
  for (const t of rows) {
    if (t.arrival && t.departure && t.departure < t.arrival) {
      throw new Error(`第 ${t.seq} 位学员离华日期早于抵华日期，请检查`);
    }
  }
  await db.prepare('DELETE FROM wb_trainees WHERE project_code = ?').bind(code).run();
  for (const t of rows) {
    await db.prepare(`INSERT INTO wb_trainees(project_code,seq,surname,given_name,country,level,passport,arrival,departure,days,insured,transit,note)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(code, t.seq, t.surname, t.given_name, t.country, t.level, t.passport, t.arrival, t.departure, t.days, t.insured, t.transit, t.note).run();
  }
  const insured = rows.filter((t) => t.insured).length;
  await db.prepare(`UPDATE wb_finance SET participants = ? WHERE project_code = ?`).bind(rows.length, code).run();
  await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
    .bind(code, '财务老师', '学员名单保存', `${rows.length} 人 · 投保 ${insured} 人`, now).run();
  return { ok: true, count: rows.length, insured, rows: rows.map((t) => ({ ...t, project_code: code })) };
}

/* ---------------- 师资共享库 ---------------- */
function teacherRate(title, lang) {
  const t = String(title || "");
  const l = String(lang || "");
  if (/院士|知名专家/.test(t)) return 1500;
  if (/正高|教授/.test(t)) return 1000;
  if (/副高|副教授/.test(t)) return /英/.test(l) ? 1000 : 500;
  return 500;
}

function normalizeTeacher(b) {
  const name = String(b.name || "").slice(0, 40);
  const title = String(b.title || "").slice(0, 20);
  const lang = String(b.lang || "").slice(0, 20);
  const phone = String(b.phone || "").slice(0, 30);
  const idType = String(b.id_type || "").slice(0, 20);
  const idCard = String(b.id_card || "").slice(0, 40);
  const region = String(b.region || "").slice(0, 30);
  const org = String(b.org || "").slice(0, 60);
  const profession = String(b.profession || "").slice(0, 20);
  const bankCard = String(b.bank_card || "").slice(0, 40);
  const bank = String(b.bank || "").slice(0, 40);
  const hours = Math.max(0, round2(num(b.hours)));
  let rate = num(b.rate);
  if (!rate) rate = teacherRate(title, lang);
  const note = String(b.note || "").slice(0, 120);
  return { name, title, lang, phone, id_type: idType, id_card: idCard, region, org, profession, bank_card: bankCard, bank, hours, rate: round2(rate), note };
}

async function saveItinerary(db, code, list) {
  const rows = list.map((t, i) => ({
    seq: Number(t.seq) || i + 1,
    surname: String(t.surname || "").slice(0, 40),
    given_name: String(t.given_name || "").slice(0, 40),
    passport: String(t.passport || "").slice(0, 40),
    flight: String(t.flight || "").slice(0, 60),
    arrival: String(t.arrival || "").slice(0, 10),
    transit_hours: round2(num(t.transit_hours)),
    note: String(t.note || "").slice(0, 120),
  })).filter((t) => t.surname || t.given_name);
  await db.prepare('DELETE FROM wb_itinerary WHERE project_code = ?').bind(code).run();
  for (const t of rows) {
    await db.prepare(`INSERT INTO wb_itinerary(project_code,seq,surname,given_name,passport,flight,arrival,transit_hours,note)
      VALUES(?,?,?,?,?,?,?,?,?)`)
      .bind(code, t.seq, t.surname, t.given_name, t.passport, t.flight, t.arrival, t.transit_hours, t.note).run();
  }
  return rows.length;
}

async function loadPolicy(db) {
  const row = await db.prepare("SELECT v FROM wb_meta WHERE k = 'policy'").first();
  if (row && row.v) {
    try {
      const parsed = JSON.parse(row.v);
      if (Array.isArray(parsed.standards) && parsed.standards.length) {
        return { ...parsed, source: 'custom' };
      }
    } catch (e) { /* 损坏则回落 */ }
  }
  return { standards: META.standards, updated_at: null, updated_by: null, source: 'default' };
}

async function buildStats(db) {
  const projects = await listProjects(db, {});
  const fin = (await db.prepare('SELECT * FROM wb_finance').all()).results || [];
  const bsum = (await db.prepare('SELECT project_code, SUM(amount) s FROM wb_budget GROUP BY project_code').all()).results || [];
  const fmap = {}, bmap = {};
  for (const f of fin) fmap[f.project_code] = settleLines(f).total;
  for (const b of bsum) bmap[b.project_code] = round2(num(b.s));

  let totalBudget = 0, totalSettle = 0;
  for (const p of projects) {
    p.settle = round2(fmap[p.code] || 0);
    p.budget = round2(bmap[p.code] || 0);
    totalBudget += p.budget;
    totalSettle += p.settle;
  }

  const mats = (await db.prepare('SELECT project_code, def_code, status FROM wb_materials').all()).results || [];
  const req = mats.filter((m) => DEF_MAP[m.def_code] && DEF_MAP[m.def_code].required);
  const byStatus = {};
  for (const m of req) byStatus[m.status] = (byStatus[m.status] || 0) + 1;

  const statusCount = {};
  for (const p of projects) statusCount[p.status] = (statusCount[p.status] || 0) + 1;

  const stageStat = META.stages.map((s) => {
    const items = req.filter((m) => DEF_MAP[m.def_code].stage === s.key);
    const vals = items.map((m) => STATUS_WEIGHT[m.status]).filter((v) => v !== null && v !== undefined);
    return { key: s.key, name: s.name, progress: Math.round(vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length) * 100 : 0) };
  });

  const months = {};
  for (const p of projects) {
    const m = (p.start_date || '').slice(0, 7);
    months[m] = (months[m] || 0) + 1;
  }

  const missing = [];
  for (const p of projects) {
    for (const m of mats.filter((x) => x.project_code === p.code)) {
      const d = DEF_MAP[m.def_code];
      if (d && d.required && (m.status === '未开始' || m.status === '需补正')) {
        missing.push({ project: p.code, name: p.name, def_code: m.def_code, material: d.name, stage: d.stage, status: m.status });
      }
    }
  }

  return {
    project_total: projects.length,
    status_count: statusCount,
    material_status: byStatus,
    stage_stat: stageStat,
    months: Object.keys(months).sort().map((k) => ({ month: k, count: months[k] })),
    missing,
    missing_total: missing.length,
    total_budget: round2(totalBudget),
    total_settle: round2(totalSettle),
    projects,
  };
}

async function saveFinance(db, code, payload) {
  const sets = [], vals = [];
  for (const k of NOTE_COLS) {
    if (k in payload) { sets.push(`${k} = ?`); vals.push(num(payload[k])); }
  }
  if ('notes' in payload) {
    sets.push('notes = ?');
    vals.push(JSON.stringify(payload.notes || {}));
  }
  const has = await db.prepare('SELECT project_code FROM wb_finance WHERE project_code = ?').bind(code).first();
  if (!sets.length) return;
  if (!has) {
    const base = { project_code: code };
    for (let i = 0; i < sets.length; i++) base[sets[i].split(' ')[0]] = vals[i];
    base.updated_at = new Date().toISOString();
    const cols = Object.keys(base);
    await db.prepare(`INSERT INTO wb_finance(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`)
      .bind(...cols.map((c) => base[c])).run();
  } else {
    sets.push('updated_at = ?'); vals.push(new Date().toISOString());
    await db.prepare(`UPDATE wb_finance SET ${sets.join(', ')} WHERE project_code = ?`).bind(...vals, code).run();
  }
  await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
    .bind(code, '财务老师', '结算数据保存', '更新费用结算明细', new Date().toISOString()).run();
}

async function saveBudget(db, code, rows) {
  await db.prepare('DELETE FROM wb_budget WHERE project_code = ?').bind(code).run();
  const stmts = rows.map((r) => db.prepare(
    'INSERT INTO wb_budget(project_code,grp,item,amount,note) VALUES(?,?,?,?,?)'
  ).bind(code, r.group || r.grp || '', r.item || '', num(r.amount), r.note || r.formula || ''));
  for (let i = 0; i < stmts.length; i += 40) await db.batch(stmts.slice(i, i + 40));
  await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
    .bind(code, '财务老师', '预算保存', `写入 ${rows.length} 个预算科目`, new Date().toISOString()).run();
}

async function updateMaterial(db, id, payload) {
  const m = await db.prepare('SELECT * FROM wb_materials WHERE id = ?').bind(id).first();
  if (!m) return false;
  const sets = [], vals = [];
  for (const k of ['status', 'owner', 'note']) if (k in payload) { sets.push(`${k} = ?`); vals.push(String(payload[k] ?? '')); }
  if ('amount' in payload) {
    const v = Number(payload.amount);
    sets.push('amount = ?');
    vals.push(Number.isFinite(v) ? v : null);
  }
  if (!sets.length) return true;
  sets.push('updated_at = ?'); vals.push(new Date().toISOString());
  await db.prepare(`UPDATE wb_materials SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, id).run();
  await db.prepare('INSERT INTO wb_logs(project_code,actor,action,detail,created_at) VALUES(?,?,?,?,?)')
    .bind(m.project_code, '财务老师', '材料更新', `${m.def_code} → ${payload.status || m.status}`, new Date().toISOString()).run();
  return true;
}

/* ---------------- 入口 ---------------- */
export async function onRequest(context) {
  const { request, env, params } = context;
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }

  if (!env.WB_KEY_HASH) {
    return fail('线上版尚未配置访问口令（WB_KEY_HASH）', 503);
  }
  const key = request.headers.get('X-WB-Key') || new URL(request.url).searchParams.get('key') || '';
  const ok = key && (await sha256Hex(key)) === env.WB_KEY_HASH;
  if (!ok) return fail('口令不正确', 401);

  const path = Array.isArray(params.path) ? params.path.join('/') : (params.path || '');
  try {
    return await handle(request, env, path);
  } catch (e) {
    return fail(`服务异常：${e.message}`, 500);
  }
}
