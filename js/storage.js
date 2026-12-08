/* ============================================================
   storage.js --- 保存と読み出し。画面側は localStorage を知らない
   ------------------------------------------------------------
   【重要】旧形式(v0.2以前)のデータは絶対に変換・削除しない。
   新しい項目は別のキーに書き、旧キーはそのまま残す。
   ============================================================ */
const Storage = (() => {

  const key = (date) => CONFIG.STORAGE_PREFIX + date;
  const IDX = CONFIG.STORAGE_PREFIX + 'index';

  /* 新形式(v2)の空データ。null = 未入力 */
  function emptyRecord(date) {
    const rec = {
      date,
      v: 2,
      times:    {},   // { wake:"06:10" } null=未記録
      care:     {},   // 'yes' | 'no' | null
      nutri:    {},   // { breakfast:{protein:'yes'|'no'|null, veggie:...} }
      mealText: {},   // { breakfast:"食べたもの" }
      workout:  null, // 'r1'|'r2'|'no'|'rest'|null
      bowel:    null, // 'yes'|'no'|null
      period:   null, // 'yes'|'no'|null
      cond:     {},   // 0〜10 または null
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
    COND_ITEMS.forEach(c => { rec.cond[c.key] = null; });
    return rec;
  }

  /* 保存されていたデータを、欠けている項目だけ補って返す。
     旧形式のキー(checks / meals / condition)はそのまま持ち越す。 */
  function normalize(raw, date) {
    const base = emptyRecord(date);
    if (!raw || typeof raw !== 'object') return base;

    const out = { ...base, ...raw, date };
    out.v = (raw.v === 2) ? 2 : 1;                 // v が無ければ旧形式
    out.times    = { ...base.times,    ...(raw.times    || {}) };
    out.care     = { ...base.care,     ...(raw.care     || {}) };
    out.cond     = { ...base.cond,     ...(raw.cond     || {}) };
    out.mealText = { ...base.mealText, ...(raw.mealText || {}) };
    out.nutri = Object.fromEntries(MEALS.map(m =>
      [m.key, { ...base.nutri[m.key], ...((raw.nutri || {})[m.key] || {}) }]));
    if (raw.workout === undefined) out.workout = null;
    if (raw.bowel   === undefined) out.bowel   = null;
    if (raw.period  === undefined) out.period  = null;
    return out;   // raw.checks / raw.meals / raw.condition は展開で保持済み
  }

  function readIndex() {
    try { return JSON.parse(localStorage.getItem(IDX)) || []; } catch { return []; }
  }
  function writeIndex(list) {
    localStorage.setItem(IDX, JSON.stringify([...new Set(list)].sort()));
  }

  return {
    emptyRecord,

    async getDay(date) {
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(key(date))); } catch { raw = null; }
      return normalize(raw, date);
    },

    async saveDay(date, rec) {
      const data = { ...rec, date, updatedAt: new Date().toISOString() };
      localStorage.setItem(key(date), JSON.stringify(data));
      const idx = readIndex();
      if (!idx.includes(date)) writeIndex([...idx, date]);
      return data;
    },

    async listDates() { return readIndex().slice().reverse(); },

    async listDays(limit = 400) {
      const dates = (await this.listDates()).slice(0, limit);
      return Promise.all(dates.map(d => this.getDay(d)));
    },

    async deleteDay(date) {
      localStorage.removeItem(key(date));
      writeIndex(readIndex().filter(d => d !== date));
    },

    /** バックアップ用。保存されている生データをそのまま書き出す */
    async exportAll() {
      const dates = readIndex().slice().sort();
      const days = dates.map(d => {
        try { return JSON.parse(localStorage.getItem(key(d))); } catch { return null; }
      }).filter(Boolean);
      return JSON.stringify({
        app: CONFIG.APP_NAME, version: CONFIG.VERSION,
        exportedAt: new Date().toISOString(), days,
      }, null, 2);
    },
  };
})();
