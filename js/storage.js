/* ============================================================
   storage.js --- 保存と読み出し。画面側は localStorage を知らない
   ------------------------------------------------------------
   【重要】旧形式のデータは絶対に変換・削除しない。
   新しい項目は別のキーに書き、旧キーはそのまま残す。
     condition … v0.2以前（0〜10）
     cond      … v0.3（0〜10）
     cond5     … v0.4（1〜5）← 新しい入力はここへ
   ============================================================ */
const Storage = (() => {

  const key  = (date) => CONFIG.STORAGE_PREFIX + date;
  const IDX  = CONFIG.STORAGE_PREFIX + 'index';
  const PRD  = CONFIG.STORAGE_PREFIX + 'periods';
  const META = CONFIG.STORAGE_PREFIX + 'meta';

  function emptyRecord(date) {
    const rec = {
      date, v: 2,
      times: {}, care: {}, nutri: {}, mealText: {},
      workout: null, bowel: null,
      cond: {},      // v0.3 の0〜10（読み取り専用として残す）
      cond5: {},     // v0.4 の1〜5
      weight: null, waist: null, memo: '',
      updatedAt: null,
    };
    TIME_SLOTS.forEach(s => { rec.times[s.key] = null; });
    CARE_ITEMS.forEach(c => { rec.care[c.key] = null; });
    MEALS.forEach(m => {
      rec.nutri[m.key] = {};
      NUTRI_ITEMS.forEach(n => { rec.nutri[m.key][n.key] = null; });
      rec.mealText[m.key] = '';
    });
    COND_ITEMS.forEach(c => { rec.cond5[c.key] = null; });
    return rec;
  }

  function normalize(raw, date) {
    const base = emptyRecord(date);
    if (!raw || typeof raw !== 'object') return base;
    const out = { ...base, ...raw, date };
    out.v = (raw.v === 2) ? 2 : 1;
    out.times    = { ...base.times,    ...(raw.times    || {}) };
    out.care     = { ...base.care,     ...(raw.care     || {}) };
    out.cond5    = { ...base.cond5,    ...(raw.cond5    || {}) };
    out.cond     = { ...(raw.cond || {}) };
    out.mealText = { ...base.mealText, ...(raw.mealText || {}) };
    out.nutri = Object.fromEntries(MEALS.map(m =>
      [m.key, { ...base.nutri[m.key], ...((raw.nutri || {})[m.key] || {}) }]));
    if (raw.workout === undefined) out.workout = null;
    if (raw.bowel   === undefined) out.bowel   = null;
    return out;   // raw.checks / raw.meals / raw.condition は展開で保持済み
  }

  /** 中身が1つでも入っているか（空の日を保存しないための判定） */
  function hasContent(rec) {
    if (!rec) return false;
    if (Object.values(rec.times).some(Boolean)) return true;
    if (Object.values(rec.care).some(v => v)) return true;
    if (MEALS.some(m => NUTRI_ITEMS.some(n => rec.nutri[m.key][n.key]) || rec.mealText[m.key])) return true;
    if (rec.workout || rec.bowel) return true;
    if (COND_ITEMS.some(c => rec.cond5[c.key] !== null && rec.cond5[c.key] !== undefined)) return true;
    if (rec.weight != null || rec.waist != null) return true;
    if ((rec.memo || '').trim()) return true;
    return false;
  }

  const readJSON = (k, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? fallback : v; }
    catch { return fallback; }
  };
  const readIndex  = () => readJSON(IDX, []) || [];
  const writeIndex = (list) => localStorage.setItem(IDX, JSON.stringify([...new Set(list)].sort()));

  return {
    emptyRecord, hasContent,

    async getDay(date) { return normalize(readJSON(key(date), null), date); },

    /** 中身が無ければ保存しない（空の記録で履歴を汚さない） */
    async saveDay(date, rec) {
      if (!hasContent(rec) && !readIndex().includes(date)) return null;
      const data = { ...rec, date, updatedAt: new Date().toISOString() };
      localStorage.setItem(key(date), JSON.stringify(data));
      const idx = readIndex();
      if (!idx.includes(date)) writeIndex([...idx, date]);
      return data;
    },

    async listDates() { return readIndex().slice().reverse(); },

    async listDays(limit = 1000) {
      const dates = (await this.listDates()).slice(0, limit);
      return Promise.all(dates.map(d => this.getDay(d)));
    },

    async deleteDay(date) {
      localStorage.removeItem(key(date));
      writeIndex(readIndex().filter(d => d !== date));
    },

    /* ---------- 生理の期間 ---------- */
    /** [{start:'YYYY-MM-DD', end:'YYYY-MM-DD'|null}] を古い順で返す */
    async getPeriods() {
      const list = readJSON(PRD, []) || [];
      return list.filter(p => p && p.start).sort((a, b) => a.start < b.start ? -1 : 1);
    },
    async savePeriods(list) {
      localStorage.setItem(PRD, JSON.stringify(list.filter(p => p && p.start)));
    },

    /* ---------- メタ情報（リスタート日など） ---------- */
    async getMeta() { return readJSON(META, {}) || {}; },
    async setMeta(patch) {
      const m = { ...(readJSON(META, {}) || {}), ...patch };
      localStorage.setItem(META, JSON.stringify(m));
      return m;
    },
    /** 新バージョンを初めて起動した日。履歴の連続表示と集計の起点になる */
    async ensureRestartDate(today) {
      const m = await this.getMeta();
      if (!m.restartDate) return (await this.setMeta({ restartDate: today })).restartDate;
      return m.restartDate;
    },

    /* ---------- バックアップ ---------- */
    async exportAll() {
      const dates = readIndex().slice().sort();
      const days = dates.map(d => readJSON(key(d), null)).filter(Boolean);
      return JSON.stringify({
        app: CONFIG.APP_NAME, version: CONFIG.VERSION,
        exportedAt: new Date().toISOString(),
        meta: await this.getMeta(),
        periods: await this.getPeriods(),
        days,
      }, null, 2);
    },
  };
})();
