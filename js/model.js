/* ============================================================
   model.js --- 記録の「意味」を決める層
   ------------------------------------------------------------
   旧形式データの扱い:
     旧 true  = 本人がタップした証拠 → 「実施/あり（旧）」として表示
     旧 false = 未実施か未入力か判別不能 → 「未入力」扱い。変換しない
     旧 0〜10 の体調は保持するが、集計には混ぜない
   ============================================================ */
const Model = (() => {

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const toDate = (s) => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
  const prevDay = (s) => { const d = toDate(s); d.setDate(d.getDate()-1); return ymd(d); };
  const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate()+n); return ymd(d); };
  const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
  const WEEKJP = ['日','月','火','水','木','金','土'];
  const md = (s) => { const d = toDate(s); return `${pad(d.getMonth()+1)}/${pad(d.getDate())}`; };
  const slash = (s) => s.replace(/-/g, '/');

  /* ---------- 3状態 ---------- */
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

  /* ---------- 体調（1〜5。旧0〜10は別扱い） ---------- */
  function condValue(rec, k) {
    const v = rec.cond5 ? rec.cond5[k] : null;
    if (v !== null && v !== undefined) return { v, legacy: false };
    return { v: null, legacy: false };
  }
  /** 旧10段階の値（v0.3 の cond / v0.2以前の condition）。参考表示のみ */
  function oldTen(rec, k) {
    const item = COND_ITEMS.find(c => c.key === k) || {};
    if (item.old10 && rec.cond) {
      const v = rec.cond[item.old10];
      if (v !== null && v !== undefined) return v;
    }
    if (item.oldV1 && rec.condition) {
      const v = rec.condition[item.oldV1];
      if (v !== null && v !== undefined) return v;
    }
    return null;
  }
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
    if (st.legacy) return '実施（旧）';
    const base = (WORKOUT_STATES.find(w => w.v === st.s) || {}).label || '未入力';
    return st.auto ? '休息日' : base;
  }

  /* ---------- 生理（期間） ---------- */
  const activePeriod = (periods) => periods.find(p => !p.end) || null;
  /** その日が生理期間中なら {day, ongoing, p} を返す */
  function periodOn(periods, date) {
    for (const p of periods) {
      if (date < p.start) continue;
      if (!p.end)            return { p, day: diffDays(p.start, date) + 1, ongoing: true };
      if (date <= p.end)     return { p, day: diffDays(p.start, date) + 1, ongoing: false };
    }
    return null;
  }
  /** v0.3以前の「生理開始」単日マーク（期間には変換しない） */
  const legacyPeriodMark = (rec) => otherState(rec, 'period').s === 'yes';

  function periodLabel(periods, date) {
    const on = periodOn(periods, date);
    if (!on) return null;
    return on.ongoing ? `生理中 ${on.day}日目` : `生理 ${on.day}日目`;
  }
  function periodsInRange(periods, from, to) {
    return periods.filter(p => {
      const end = p.end || to;
      return !(end < from || p.start > to);
    });
  }
  function periodText(p, today) {
    const len = p.end ? diffDays(p.start, p.end) + 1 : diffDays(p.start, today) + 1;
    return p.end ? `${md(p.start)}〜${md(p.end)}（${len}日間）`
                 : `${md(p.start)}〜継続中（${len}日目）`;
  }

  /* ---------- グループ集計（今日画面用） ---------- */
  function basicSummary(rec) {
    let done = 0; const missing = [];
    for (const s of TIME_SLOTS) { if (rec.times[s.key]) done++; else missing.push(s.label); }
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
     深夜0〜4時の就寝は前日の記録に入るため、就寝時刻が4時未満なら
     「D日の未明」、4時以上なら「D−1日の夜」と確定できる。 */
  function sleepMinutes(date, rec, prevRec) {
    const wake = rec && rec.times ? rec.times.wake : null;
    const bed  = prevRec && prevRec.times ? prevRec.times.sleep : null;
    if (!wake || !bed) return { min: null, reason: '未入力' };
    const bedHour = Number(bed.slice(0, 2));
    const bedDate = bedHour < CONFIG.DAY_ROLLOVER_HOUR ? date : prevDay(date);
    const at = (d, hm) => { const dd = toDate(d); dd.setHours(+hm.slice(0,2), +hm.slice(3,5), 0, 0); return dd; };
    const min = Math.round((at(date, wake) - at(bedDate, bed)) / 60000);
    if (min <= 0 || min > CONFIG.SLEEP_MAX_HOURS * 60) return { min: null, reason: '要確認' };
    return { min, reason: null };
  }
  const fmtDur = (m) => `${Math.floor(m / 60)}時間${pad(m % 60)}分`;
  function fmtSleep(res) {
    if (!res || res.min === null) return (res && res.reason) ? res.reason : '未入力';
    return fmtDur(res.min);
  }

  /* ---------- 週の筋トレ ---------- */
  function weekRange(date) {
    const d = toDate(date);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const days = [];
    for (let i = 0; i < 7; i++) { days.push(ymd(d)); d.setDate(d.getDate() + 1); }
    return days;
  }
  function weekWorkout(date, recsByDate) {
    const days = weekRange(date);
    let done = 0;
    for (const d of days) { const r = recsByDate[d]; if (r && workoutDone(r)) done++; }
    return { done, planned: days.filter(isWorkoutDay).length };
  }

  /* ============================================================
     AI共有テキストの生成
     opts = { preset, from, to, fields:[key], includeDaily,
              byDate:{date:rec}, periods, restartDate, today }
     ============================================================ */
  function buildShare(o) {
    const L = [];
    const reqDays = diffDays(o.from, o.to) + 1;
    const effFrom = (o.restartDate && o.restartDate > o.from) ? o.restartDate : o.from;
    const clamped = effFrom !== o.from;

    const dates = [];
    for (let d = effFrom; d <= o.to; d = addDays(d, 1)) dates.push(d);
    const recs = dates.map(d => o.byDate[d]).filter(Boolean);

    L.push('■ 期間');
    L.push(`${slash(o.from)}〜${slash(o.to)}（${reqDays}日間）`);
    if (clamped) L.push(`※${slash(o.restartDate)}より前は集計対象外（記録方式を変更したため）`);
    L.push(`集計範囲：${slash(effFrom)}〜${slash(o.to)}（${dates.length}日間）`);
    L.push(`記録がある日：${recs.length}日`);
    if (o.preset) L.push(`テーマ：${o.preset}`);

    if (dates.length === 0) {
      L.push(''); L.push('集計できるデータがありません。');
      return L.join('\n');
    }

    const F = (k) => SHARE_FIELDS.find(f => f.k === k);
    const sel = o.fields.map(F).filter(Boolean);

    /* ---------- 集計 ---------- */
    L.push(''); L.push('■ 集計');
    let wrote = false;
    for (const f of sel) {
      const line = aggregate(f, dates, o);
      if (line) { L.push(line); wrote = true; }
    }
    if (!wrote) L.push('（集計対象の項目がありません）');

    /* ---------- 日別 ---------- */
    if (o.includeDaily) {
      const daily = sel.filter(f => f.kind !== 'period');
      L.push(''); L.push('■ 日別（古い順）');
      let any = false;
      for (const d of dates) {
        const rec = o.byDate[d];
        if (!rec) continue;
        any = true;
        const dd = toDate(d);
        L.push(`${md(d)}（${WEEKJP[dd.getDay()]}）`);
        for (const f of daily) L.push('  ' + dayValue(f, d, o));
      }
      if (!any) L.push('（記録のある日がありません）');
    }
    return L.join('\n');
  }

  /* --- 項目ごとの集計行 --- */
  function aggregate(f, dates, o) {
    const recs = dates.map(d => o.byDate[d]).filter(Boolean);

    if (f.kind === 'time') {
      const vals = [];
      for (const r of recs) { const t = r.times[f.src]; if (t) vals.push(t); }
      if (!vals.length) return `${f.label} 記録なし（0日）`;
      const base = f.src === 'sleep' ? 4 : 0;
      const mins = vals.map(t => {
        let m = (+t.slice(0,2)) * 60 + (+t.slice(3,5));
        if (base && (+t.slice(0,2)) < base) m += 1440;
        return m;
      });
      const avg = Math.round(mins.reduce((a,b) => a+b, 0) / mins.length) % 1440;
      return `${f.label} 平均 ${pad(Math.floor(avg/60))}:${pad(avg%60)}（記録${vals.length}日）`;
    }

    if (f.kind === 'sleep') {
      const ms = [];
      for (const d of dates) {
        const r = o.byDate[d]; if (!r) continue;
        const s = sleepMinutes(d, r, o.byDate[prevDay(d)] || null);
        if (s.min !== null) ms.push(s.min);
      }
      if (!ms.length) return '睡眠時間 算出できた日なし';
      const avg = Math.round(ms.reduce((a,b) => a+b, 0) / ms.length);
      return `睡眠時間 平均 ${fmtDur(avg)}（算出${ms.length}日／最短${fmtDur(Math.min(...ms))}・最長${fmtDur(Math.max(...ms))}）`;
    }

    if (f.kind === 'nutri') {
      let y = 0, n = 0, u = 0;
      for (const d of dates) {
        const r = o.byDate[d];
        for (const m of MEALS) {
          if (!r) { u++; continue; }
          const s = nutriState(r, m.key, f.src).s;
          if (s === 'yes') y++; else if (s === 'no') n++; else u++;
        }
      }
      return `${f.label} あり${y}食・なし${n}食・未入力${u}食（全${dates.length * MEALS.length}食）`;
    }

    if (f.kind === 'care') {
      let y = 0, n = 0, u = 0;
      for (const d of dates) {
        const r = o.byDate[d];
        const s = r ? careState(r, f.src).s : null;
        if (s === 'yes') y++; else if (s === 'no') n++; else u++;
      }
      return `${f.label} 実施${y}日・未実施${n}日・未入力${u}日`;
    }

    if (f.kind === 'tri') {
      let y = 0, n = 0, u = 0;
      for (const d of dates) {
        const r = o.byDate[d];
        const s = r ? otherState(r, f.src).s : null;
        if (s === 'yes') y++; else if (s === 'no') n++; else u++;
      }
      return `${f.label} あり${y}日・なし${n}日・未入力${u}日`;
    }

    if (f.kind === 'workout') {
      let r1 = 0, r2 = 0, no = 0, rest = 0, un = 0, planned = 0;
      for (const d of dates) {
        if (isWorkoutDay(d)) planned++;
        const r = o.byDate[d];
        const s = r ? workoutState(r).s : (isWorkoutDay(d) ? null : 'rest');
        if (s === 'r1') r1++; else if (s === 'r2') r2++;
        else if (s === 'no') no++; else if (s === 'rest') rest++; else un++;
      }
      return `筋トレ 実施${r1 + r2}回（1周${r1}・2周${r2}）／未実施${no}日・休息日${rest}日・未入力${un}日`
           + `　※予定日は${planned}日（${CONFIG.WORKOUT_DAYS.map(i => WEEKJP[i]).join('・')}曜）`;
    }

    if (f.kind === 'cond') {
      const vs = [];
      for (const d of dates) {
        const r = o.byDate[d]; if (!r) continue;
        const v = condValue(r, f.src).v;
        if (v !== null && v !== undefined) vs.push(v);
      }
      if (!vs.length) return `${f.label} 記録なし（0日／${CONFIG.COND_MAX}段階）`;
      const avg = vs.reduce((a,b) => a+b, 0) / vs.length;
      return `${f.label} 平均 ${avg.toFixed(1)}/${CONFIG.COND_MAX}（記録${vs.length}日）`;
    }

    if (f.kind === 'num') {
      const pts = [];
      for (const d of dates) {
        const r = o.byDate[d]; if (!r) continue;
        const v = r[f.src];
        if (v !== null && v !== undefined) pts.push([d, v]);
      }
      if (!pts.length) return `${f.label} 記録なし（0件）`;
      const a = pts[0], b = pts[pts.length - 1];
      const diff = (b[1] - a[1]).toFixed(1).replace(/^(?!-)/, '+');
      return pts.length === 1
        ? `${f.label} ${a[1]}${f.unit}（${md(a[0])}・記録1件）`
        : `${f.label} ${a[1]}${f.unit}（${md(a[0])}）→ ${b[1]}${f.unit}（${md(b[0])}）　${diff}${f.unit}・記録${pts.length}件`;
    }

    if (f.kind === 'period') {
      const ps = periodsInRange(o.periods || [], effRange(dates)[0], effRange(dates)[1]);
      if (!ps.length) return '生理 期間内の記録なし';
      const lines = ['生理 ' + ps.map(p => periodText(p, o.today)).join('／')];
      if (ps.length >= 2) {
        const gaps = [];
        for (let i = 1; i < ps.length; i++) gaps.push(diffDays(ps[i-1].start, ps[i].start) + '日');
        lines.push('　開始日の間隔：' + gaps.join('、'));
      }
      return lines.join('\n');
    }

    if (f.kind === 'mealtext') {
      let n = 0;
      for (const d of dates) {
        const r = o.byDate[d]; if (!r) continue;
        if (MEALS.some(m => mealText(r, m.key))) n++;
      }
      return `食事内容 記入のある日 ${n}日`;
    }

    if (f.kind === 'text') {
      let n = 0;
      for (const d of dates) {
        const r = o.byDate[d]; if (!r) continue;
        if ((r.memo || '').trim()) n++;
      }
      return `自由メモ 記入のある日 ${n}日`;
    }
    return null;
  }
  const effRange = (dates) => [dates[0], dates[dates.length - 1]];

  /* --- 日別1行 --- */
  function dayValue(f, d, o) {
    const r = o.byDate[d];
    if (f.kind === 'time')  return `${f.label} ${(r && r.times[f.src]) || '未記録'}`;
    if (f.kind === 'sleep') return `睡眠時間 ${fmtSleep(sleepMinutes(d, r, o.byDate[prevDay(d)] || null))}`;
    if (f.kind === 'nutri') {
      const parts = MEALS.map(m => {
        const s = r ? nutriState(r, m.key, f.src).s : null;
        return `${m.label[0]}:${s === 'yes' ? 'あり' : s === 'no' ? 'なし' : '未入力'}`;
      });
      return `${f.label} ${parts.join(' ')}`;
    }
    if (f.kind === 'care') {
      const s = r ? careState(r, f.src).s : null;
      return `${f.label} ${s === 'yes' ? '実施' : s === 'no' ? '未実施' : '未入力'}`;
    }
    if (f.kind === 'tri') {
      const s = r ? otherState(r, f.src).s : null;
      return `${f.label} ${s === 'yes' ? 'あり' : s === 'no' ? 'なし' : '未入力'}`;
    }
    if (f.kind === 'workout') return `筋トレ ${r ? workoutLabel(r) : (isWorkoutDay(d) ? '未入力' : '休息日')}`;
    if (f.kind === 'cond') {
      const v = r ? condValue(r, f.src).v : null;
      return `${f.label} ${v === null || v === undefined ? '未入力' : v + '/' + CONFIG.COND_MAX}`;
    }
    if (f.kind === 'num') {
      const v = r ? r[f.src] : null;
      return `${f.label} ${v === null || v === undefined ? '未入力' : v + f.unit}`;
    }
    if (f.kind === 'mealtext') {
      const t = r ? MEALS.map(m => mealText(r, m.key)).filter(Boolean).join('／') : '';
      return `食事内容 ${t || '未入力'}`;
    }
    if (f.kind === 'text') return `メモ ${(r && (r.memo || '').trim()) || '未入力'}`;
    return '';
  }

  return {
    pad, ymd, toDate, prevDay, addDays, diffDays, md, slash, WEEKJP,
    careState, nutriState, otherState, bowelState, mealText,
    condValue, oldTen, legacyFatigue,
    isWorkoutDay, workoutState, workoutDone, workoutLabel,
    activePeriod, periodOn, periodLabel, periodsInRange, periodText, legacyPeriodMark,
    basicSummary, nutriSummary, careSummary,
    sleepMinutes, fmtSleep, fmtDur, weekRange, weekWorkout,
    buildShare,
  };
})();
