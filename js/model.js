/* ============================================================
   model.js --- 記録の「意味」を決める層。画面もstorageも関与しない
   ------------------------------------------------------------
   旧形式データの扱い:
     旧 true  = 本人がタップした証拠 → 「実施/あり（旧）」として表示
     旧 false = 未実施か未入力か判別不能 → 「未入力」扱い。変換しない
   ============================================================ */
const Model = (() => {

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const toDate = (s) => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
  const prevDay = (s) => { const d = toDate(s); d.setDate(d.getDate()-1); return ymd(d); };

  /* ---------- 3状態の読み取り ---------- */
  const tri = (v) => (v === 'yes' || v === 'no') ? v : null;

  function careState(rec, k) {
    const v = tri(rec.care && rec.care[k]);
    if (v) return { s: v, legacy: false };
    const item = CARE_ITEMS.find(c => c.key === k);
    if (item && rec.checks && rec.checks[item.legacy] === true) return { s: 'yes', legacy: true };
    return { s: null, legacy: false };
  }

  function nutriState(rec, meal, k) {
    const v = tri(rec.nutri && rec.nutri[meal] && rec.nutri[meal][k]);
    if (v) return { s: v, legacy: false };
    if (rec.meals && rec.meals[meal] && rec.meals[meal][k] === true) return { s: 'yes', legacy: true };
    return { s: null, legacy: false };
  }

  /** 便通・生理開始などの3状態 */
  function otherState(rec, k) {
    const v = tri(rec[k]);
    if (v) return { s: v, legacy: false };
    if (rec.checks && rec.checks[k] === true) return { s: 'yes', legacy: true };
    return { s: null, legacy: false };
  }
  const bowelState = (rec) => otherState(rec, 'bowel');

  function mealText(rec, meal) {
    if (rec.mealText && rec.mealText[meal]) return rec.mealText[meal];
    if (rec.meals && rec.meals[meal] && rec.meals[meal].text) return rec.meals[meal].text;
    return '';
  }

  /* ---------- 体調 ---------- */
  function condValue(rec, k) {
    const v = rec.cond ? rec.cond[k] : null;
    if (v !== null && v !== undefined) return { v, legacy: false };
    const item = COND_ITEMS.find(c => c.key === k);
    if (item && item.legacy && rec.condition) {
      const o = rec.condition[item.legacy];
      if (o !== null && o !== undefined) return { v: o, legacy: true };
    }
    return { v: null, legacy: false };
  }
  /** 旧「疲労感」。元気度とは別指標なので混ぜない */
  function legacyFatigue(rec) {
    const v = rec.condition ? rec.condition.fatigue : null;
    return (v === null || v === undefined) ? null : v;
  }

  /* ---------- 運動 ---------- */
  const isWorkoutDay = (date) => CONFIG.WORKOUT_DAYS.includes(toDate(date).getDay());

  function workoutState(rec) {
    if (rec.workout) return { s: rec.workout, legacy: false, auto: false };
    if (rec.checks && rec.checks.workout === true) return { s: 'r1', legacy: true, auto: false };
    if (!isWorkoutDay(rec.date)) return { s: 'rest', legacy: false, auto: true };
    return { s: null, legacy: false, auto: false };
  }
  const workoutDone = (rec) => ['r1','r2'].includes(workoutState(rec).s);
  function workoutLabel(rec) {
    const st = workoutState(rec);
    if (!st.s) return '未入力';
    const base = (WORKOUT_STATES.find(w => w.v === st.s) || {}).label || '未入力';
    if (st.legacy) return '実施（旧）';
    if (st.auto)   return '休息日（予定外）';
    return base;
  }

  /* ---------- グループ集計 ---------- */
  function basicSummary(rec) {
    let done = 0;
    const missing = [];
    for (const s of TIME_SLOTS) {
      if (rec.times[s.key]) done++; else missing.push(s.label);
    }
    return { done, missing, total: TIME_SLOTS.length };
  }

  function nutriSummary(rec, k) {
    let yes = 0, no = 0, un = 0;
    for (const m of MEALS) {
      const s = nutriState(rec, m.key, k).s;
      if (s === 'yes') yes++; else if (s === 'no') no++; else un++;
    }
    return { yes, no, un, total: MEALS.length };
  }

  function careSummary(rec) {
    let yes = 0, no = 0, un = 0;
    for (const c of CARE_ITEMS) {
      const s = careState(rec, c.key).s;
      if (s === 'yes') yes++; else if (s === 'no') no++; else un++;
    }
    return { yes, no, un, total: CARE_ITEMS.length };
  }

  /* ---------- 睡眠時間 ----------
     D日の睡眠 = D日の起床 −（D−1日の記録にある就寝）
     深夜0〜4時の就寝は、アプリが前日の記録に入れているため、
     就寝時刻が4時未満なら「D日の未明」、4時以上なら「D−1日の夜」と確定できる。 */
  function sleepMinutes(date, rec, prevRec) {
    const wake = rec && rec.times ? rec.times.wake : null;
    const bed  = prevRec && prevRec.times ? prevRec.times.sleep : null;
    if (!wake || !bed) return { min: null, reason: '未入力' };

    const bedHour = Number(bed.slice(0, 2));
    const bedDate = bedHour < CONFIG.DAY_ROLLOVER_HOUR ? date : prevDay(date);
    const at = (d, hm) => {
      const dd = toDate(d);
      dd.setHours(Number(hm.slice(0,2)), Number(hm.slice(3,5)), 0, 0);
      return dd;
    };
    const min = Math.round((at(date, wake) - at(bedDate, bed)) / 60000);
    if (min <= 0 || min > CONFIG.SLEEP_MAX_HOURS * 60) return { min: null, reason: '要確認' };
    return { min, reason: null };
  }
  function fmtSleep(res) {
    if (!res || res.min === null) return res && res.reason ? res.reason : '未入力';
    return `${Math.floor(res.min / 60)}時間${pad(res.min % 60)}分`;
  }

  /* ---------- 週の筋トレ（月曜はじまり） ---------- */
  function weekRange(date) {
    const d = toDate(date);
    const back = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - back);
    const days = [];
    for (let i = 0; i < 7; i++) { days.push(ymd(d)); d.setDate(d.getDate() + 1); }
    return days;
  }
  function weekWorkout(date, recsByDate) {
    const days = weekRange(date);
    let done = 0;
    const planned = days.filter(isWorkoutDay).length;
    for (const d of days) {
      const r = recsByDate[d];
      if (r && workoutDone(r)) done++;
    }
    return { done, planned };
  }

  /* ---------- 報告文 ---------- */
  function buildReport(rec, sleepRes, week) {
    const WEEK = ['日','月','火','水','木','金','土'];
    const d = toDate(rec.date);
    const L = [];
    const t = (k) => rec.times[k] || '未記録';
    const sym = (st, dict) => {
      if (st.s === 'yes') return dict.yes + (st.legacy ? '（旧）' : '');
      if (st.s === 'no')  return dict.no;
      return '未入力';
    };

    L.push(`${d.getFullYear()}/${pad(d.getMonth()+1)}/${pad(d.getDate())}（${WEEK[d.getDay()]}）`);
    if (rec.v !== 2) L.push('※ 旧形式の記録を含みます');
    L.push('');

    L.push('［基本生活］');
    L.push(`起床 ${t('wake')}・朝食 ${t('breakfast')}・昼食 ${t('lunch')}`);
    L.push(`夕食 ${t('dinner')}・入浴 ${t('bath')}・就寝 ${t('sleep')}`);
    L.push(`睡眠 ${fmtSleep(sleepRes)}`);
    L.push('');

    L.push('［食事の質］');
    for (const n of NUTRI_ITEMS) {
      const s = nutriSummary(rec, n.key);
      L.push(`${n.short} あり${s.yes}食・なし${s.no}食・未入力${s.un}食`);
    }
    L.push('');

    L.push('［セルフケア］');
    L.push(CARE_ITEMS.map(c => `${c.label} ${sym(careState(rec, c.key), TRI.care)}`).join('・'));
    L.push('');

    L.push('［運動］');
    L.push(`筋トレ ${workoutLabel(rec)}` + (week ? `（今週 ${week.done}/${week.planned}回）` : ''));
    L.push('');

    L.push('［体調・その他］');
    for (const o of OTHER_ITEMS) {
      const st = otherState(rec, o.key);
      if (o.marker && st.s !== 'yes') continue;   // 生理開始は「あり」のときだけ出す
      L.push(`${o.label} ${sym(st, TRI[o.dict])}`);
    }
    for (const c of COND_ITEMS) {
      const r = condValue(rec, c.key);
      L.push(`${c.short} ${r.v === null ? '未入力' : r.v + '/10'}${r.legacy ? '（旧）' : ''}`);
    }
    const lf = legacyFatigue(rec);
    if (lf !== null) L.push(`旧疲労感 ${lf}/10 ※旧指標`);

    const opt = [];
    if (rec.weight != null) opt.push(`体重 ${rec.weight}kg`);
    if (rec.waist  != null) opt.push(`ウエスト ${rec.waist}cm`);
    const memo = (rec.memo || '').trim();
    if (opt.length || memo) {
      L.push('');
      L.push('［任意記録］');
      if (opt.length) L.push(opt.join('・'));
      if (memo) L.push(`メモ ${memo}`);
    }
    return L.join('\n');
  }

  return {
    pad, ymd, toDate, prevDay,
    careState, nutriState, bowelState, otherState, mealText,
    condValue, legacyFatigue,
    isWorkoutDay, workoutState, workoutDone, workoutLabel,
    basicSummary, nutriSummary, careSummary,
    sleepMinutes, fmtSleep, weekRange, weekWorkout,
    buildReport,
  };
})();
