/**
 * save.js — 本地存档（localStorage）
 * 只存"设计状态"：场景、证物、已解谜题、剧情标记、用时；不存档位姿与物理体。
 * 键名沿用 vr-mansion 的 mansion.save.v1，两个项目的存档可以互相读取。
 */
const KEY = 'mansion.save.v1';

export function snapshot(S) {
  return {
    v: 1,
    at: Date.now(),
    scene: S.scene || '01',
    elapsed: Math.round((S.elapsed || 0) * 10) / 10,
    evidence: [...S.evidence],
    puzzles: [...S.puzzles],
    flags: Object.fromEntries(S.flags),
    visits: [...S.visits],
    ending: S.ending || null
  };
}

export function saveGame(S) {
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot(S)));
    return true;
  } catch (e) {
    return false;
  }
}

export function readSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !data.scene) return null;
    return data;
  } catch (e) {
    return null;
  }
}

export function hasSave() {
  return !!readSave();
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* noop */ }
}

/** 把存档写回唯一状态对象（Set/Map 是同一引用，清空再填）。 */
export function applySnapshot(S, data) {
  if (!data) return false;
  S.evidence.clear();
  S.puzzles.clear();
  S.flags.clear();
  S.visits.length = 0;
  (data.evidence || []).forEach((id) => S.evidence.add(id));
  (data.puzzles || []).forEach((id) => S.puzzles.add(id));
  Object.entries(data.flags || {}).forEach(([k, v]) => S.flags.set(k, v));
  (data.visits || []).forEach((id) => S.visits.push(id));
  S.ending = data.ending || null;
  S.elapsed = data.elapsed || 0;
  S.finished = !!data.ending;
  return true;
}
