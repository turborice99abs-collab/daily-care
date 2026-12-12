/* ============================================================
   app.js --- 画面の組み立てと操作
   ============================================================ */
(() => {
'use strict';

const $ = (id) => document.getElementById(id);
const { pad, ymd, toDate, prevDay, addDays, diffDays, md, WEEKJP } = Model;

function logicalToday() {
  const d = new Date();
  if (d.getHours() < CONFIG.DAY_ROLLOVER_HOUR) d.setDate(d.getDate() - 1);
  return ymd(d);
}
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 1600);
}

/* ---------- 状態 ---------- */
const state = {
  date: logicalToday(), rec: null, prev: null, week: {}, periods: [], restart: null,
  view: 'today', slot: null, slotDate: null, meal: null,
  share: { preset: null, days: 30, from: null, to: null, fields: new Set(), daily: true },
};
let saveTimer = null;
let noticeHidden = false;

async function load(date) {
  state.date = date;
  state.rec  = await Storage.getDay(date);
  state.prev = await Storage.getDay(prevDay(date));
  state.periods = await Storage.getPeriods();
  state.week = {};
  for (const d of Model.weekRange(date)) {
    state.week[d] = (d === date) ? state.rec : await Storage.getDay(d);
  }
  paint();
  await updateNotices();
}

function mutate(fn, { immediate = true } = {}) {
  fn(state.rec);
  clearTimeout(saveTimer);
  if (immediate) Storage.saveDay(state.date, state.rec);
  else saveTimer = setTimeout(() => Storage.saveDay(state.date, state.rec), 500);
  paint();
}
function flush() { clearTimeout(saveTimer); Storage.saveDay(state.date, state.rec); }
async function mutateOther(date, fn) {
  const rec = await Storage.getDay(date);
  fn(rec);
  await Storage.saveDay(date, rec);
}
const nextTri = (s) => s === null ? 'yes' : s === 'yes' ? 'no' : null;

/* ============================================================
   組み立て（最初に1度）
   ============================================================ */
function buildTimeList() {
  const w = $('timeList'); w.innerHTML = '';
  for (const s of TIME_SLOTS) {
    const el = document.createElement('div');
    el.className = 'slot'; el.dataset.slot = s.key;
    el.innerHTML = `<button type="button" class="tapbtn" data-act="tap" aria-label="${s.label}">
      <span class="lbl">${s.label}</span><span class="val">未記録</span></button>`;
    w.appendChild(el);
  }
}
function buildNutri() {
  const w = $('nutriList'); w.innerHTML = '';
  for (const m of MEALS) {
    const row = document.createElement('div');
    row.className = 'meal'; row.dataset.meal = m.key;
    row.innerHTML = `
      <div class="mname">${m.label}<small class="mtime">--:--</small></div>
      ${NUTRI_ITEMS.map(n => `<button type="button" class="tri" data-n="${n.key}">
          <span>${n.label}</span><span class="st">未入力</span></button>`).join('')}
      <button type="button" class="memo" data-act="memo" aria-label="${m.label}のメモ">＋</button>`;
    w.appendChild(row);
  }
}
function buildCare() {
  const w = $('careList'); w.innerHTML = '';
  for (const c of CARE_ITEMS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tri'; b.dataset.care = c.key;
    b.innerHTML = `<span>${c.label}</span><span class="st">未入力</span>`;
    w.appendChild(b);
  }
}
function buildOther() {
  const w = $('bowelBox'); w.innerHTML = '';
  for (const o of OTHER_ITEMS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tri'; b.dataset.other = o.key;
    b.innerHTML = `<span>${o.label}</span><span class="st">未入力</span>`;
    w.appendChild(b);
  }
}
function buildWorkout() {
  const g = $('wkGrid'); g.innerHTML = '';
  for (const s of WORKOUT_STATES) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'wk ' + s.v; b.dataset.wk = s.v;
    b.textContent = s.label;
    g.appendChild(b);
  }
}
function buildCond() {
  const w = $('condList'); w.innerHTML = '';
  const N = CONFIG.COND_MAX;
  for (const c of COND_ITEMS) {
    const el = document.createElement('div');
    el.className = 'cond'; el.dataset.cond = c.key;
    el.innerHTML = `
      <div class="cond-head"><span class="name">${c.label}</span>
        <span class="right"><span class="now">未入力</span>
          <button type="button" class="clear" data-v="">消す</button></span></div>
      <div class="anchor"><span>1 ${c.low}</span><span>${c.high} ${N}</span></div>
      <div class="scale">${Array.from({length:N},(_,i)=>`<button type="button" class="sc" data-v="${i+1}">${i+1}</button>`).join('')}</div>`;
    w.appendChild(el);
  }
}

/* ============================================================
   描画
   ============================================================ */
function triPaint(btn, st, dict) {
  btn.classList.toggle('yes', st.s === 'yes');
  btn.classList.toggle('no',  st.s === 'no');
  btn.classList.toggle('lg',  !!st.legacy);
  btn.querySelector('.st').textContent =
    (st.s === null ? dict.null : dict[st.s]) + (st.legacy ? '（旧）' : '');
}

function paint() {
  const rec = state.rec; if (!rec) return;
  const d = toDate(state.date);

  $('hDate').textContent = `${d.getFullYear()}/${pad(d.getMonth()+1)}/${pad(d.getDate())}（${WEEKJP[d.getDay()]}）`;
  const sleep = Model.sleepMinutes(state.date, rec, state.prev);
  $('hSleep').textContent = Model.fmtSleep(sleep);
  $('editBar').hidden = state.date === logicalToday();
  $('legacyBar').hidden = rec.v === 2;

  for (const s of TIME_SLOTS) {
    const el = document.querySelector(`.slot[data-slot="${s.key}"]`);
    const v = rec.times[s.key];
    el.classList.toggle('done', !!v);
    const val = el.querySelector('.val');
    val.textContent = v || '未記録';
    val.classList.toggle('none', !v);
  }

  for (const m of MEALS) {
    const row = document.querySelector(`.meal[data-meal="${m.key}"]`);
    row.querySelector('.mtime').textContent = rec.times[m.key] || '未記録';
    for (const n of NUTRI_ITEMS) {
      triPaint(row.querySelector(`[data-n="${n.key}"]`), Model.nutriState(rec, m.key, n.key), TRI.nutri);
    }
    const memo = row.querySelector('.memo');
    const has = !!Model.mealText(rec, m.key);
    memo.classList.toggle('filled', has);
    memo.textContent = has ? '●' : '＋';
  }

  for (const c of CARE_ITEMS) {
    triPaint(document.querySelector(`[data-care="${c.key}"]`), Model.careState(rec, c.key), TRI.care);
  }
  for (const o of OTHER_ITEMS) {
    triPaint(document.querySelector(`[data-other="${o.key}"]`), Model.otherState(rec, o.key), TRI[o.dict]);
  }

  /* 生理 */
  const pb = $('periodBtn');
  const on = Model.periodOn(state.periods, state.date);
  pb.classList.toggle('on', !!on);
  pb.classList.toggle('lg', !on && Model.legacyPeriodMark(rec));
  pb.querySelector('.st').textContent = on
    ? (on.ongoing ? `${on.day}日目（継続中）` : `${on.day}日目`)
    : (Model.legacyPeriodMark(rec) ? '開始日（旧）' : '記録なし');

  /* 運動 */
  const wst = Model.workoutState(rec);
  $('wkPlan').innerHTML = Model.isWorkoutDay(state.date) ? '今日は<b>予定日</b>です' : '今日は予定外（休息日）';
  const wk = Model.weekWorkout(state.date, state.week);
  $('wkWeek').textContent = `今週 ${wk.done} / ${wk.planned} 回`;
  document.querySelectorAll('[data-wk]').forEach(b => {
    b.classList.toggle('on', b.dataset.wk === wst.s);
    b.classList.toggle('auto', b.dataset.wk === wst.s && wst.auto);
  });
  $('wkClear').hidden = !rec.workout;

  /* 体調 */
  for (const c of COND_ITEMS) {
    const el = document.querySelector(`[data-cond="${c.key}"]`);
    const v = Model.condValue(rec, c.key).v;
    const now = el.querySelector('.now');
    now.textContent = v === null ? '未入力' : `${v} / ${CONFIG.COND_MAX}`;
    now.classList.toggle('set', v !== null);
    el.querySelectorAll('.sc').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === v));
  }
  const olds = [];
  for (const c of COND_ITEMS) {
    const o = Model.oldTen(rec, c.key);
    if (o !== null) olds.push(`${c.short} ${o}/10`);
  }
  const lf = Model.legacyFatigue(rec);
  if (lf !== null) olds.push(`旧疲労感 ${lf}/10`);
  $('oldNote').hidden = olds.length === 0;
  if (olds.length) $('oldNote').textContent =
    `この日には旧10段階の記録があります（${olds.join('・')}）。別の指標のため、5段階の集計には混ぜません。`;

  const w = $('inWeight'), ws = $('inWaist'), me = $('inMemo');
  if (document.activeElement !== w)  w.value  = rec.weight ?? '';
  if (document.activeElement !== ws) ws.value = rec.waist  ?? '';
  if (document.activeElement !== me) me.value = rec.memo   ?? '';

  paintSummary(sleep, wk);
}

function paintSummary(sleep, wk) {
  const rec = state.rec;
  const b = Model.basicSummary(rec), c = Model.careSummary(rec);
  const rows = [];
  rows.push(['基本生活', `<em>${b.done}/${b.total}</em>実施` +
    (b.missing.length ? ` <i>未記録 ${b.missing.length}（${b.missing.join('・')}）</i>` : '')]);
  for (const n of NUTRI_ITEMS) {
    const s = Model.nutriSummary(rec, n.key);
    rows.push([n.short, `<em>あり${s.yes}</em> <i>なし${s.no}・未入力${s.un}</i>`]);
  }
  rows.push(['セルフケア', `<em>${c.yes}/${c.total}</em>実施 <i>未実施${c.no}・未入力${c.un}</i>`]);
  rows.push(['筋トレ', `<em>${Model.workoutLabel(rec)}</em> <i>今週${wk.done}/${wk.planned}回</i>`]);
  rows.push(['睡眠', `<em>${Model.fmtSleep(sleep)}</em>`]);
  const f = Model.condValue(rec, 'fulfill');
  rows.push(['達成感（主観）', f.v === null ? '<i>未入力</i>' : `<em>${f.v}/${CONFIG.COND_MAX}</em>`]);
  $('summary').innerHTML = rows.map(r =>
    `<div class="r"><span class="k">${r[0]}</span><span class="v">${r[1]}</span></div>`).join('');
}

async function updateNotices() {
  const today = logicalToday();
  /* 昨日の就寝 */
  const el = $('sleepNotice');
  if (noticeHidden || state.date !== today) el.hidden = true;
  else {
    const y = prevDay(today);
    const r = await Storage.getDay(y);
    el.hidden = !(Object.values(r.times).some(Boolean) && !r.times.sleep);
    el.dataset.date = y;
  }
  /* 生理が長引いている */
  const pn = $('periodNotice');
  const act = Model.activePeriod(state.periods);
  if (act && state.date === today) {
    const n = diffDays(act.start, today) + 1;
    pn.hidden = n < CONFIG.PERIOD_WARN_DAYS;
    pn.textContent = `生理の記録が${n}日続いています。終了日の入力を忘れていませんか`;
  } else pn.hidden = true;
}

/* ============================================================
   操作
   ============================================================ */
function bindEvents() {

  $('timeList').addEventListener('click', (e) => {
    const btn = e.target.closest('button'); if (!btn) return;
    const key = btn.closest('.slot').dataset.slot;
    if (state.rec.times[key]) { openSheet(key, state.date); return; }
    const t = nowHM();
    mutate(r => { r.times[key] = t; });
    toast(`${TIME_SLOTS.find(s => s.key === key).label}　${t}`);
  });

  $('nutriList').addEventListener('click', (e) => {
    const btn = e.target.closest('button'); if (!btn) return;
    const meal = btn.closest('.meal').dataset.meal;
    if (btn.dataset.act === 'memo') { openMealSheet(meal); return; }
    const k = btn.dataset.n;
    const cur = Model.nutriState(state.rec, meal, k).s;
    mutate(r => { r.nutri[meal][k] = nextTri(cur); });
  });

  $('careList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-care]'); if (!b) return;
    const cur = Model.careState(state.rec, b.dataset.care).s;
    mutate(r => { r.care[b.dataset.care] = nextTri(cur); });
  });

  $('bowelBox').addEventListener('click', (e) => {
    const b = e.target.closest('[data-other]'); if (!b) return;
    const cur = Model.otherState(state.rec, b.dataset.other).s;
    mutate(r => { r[b.dataset.other] = nextTri(cur); });
  });

  $('periodBtn').addEventListener('click', openPeriodSheet);

  $('wkGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-wk]'); if (!b) return;
    mutate(r => { r.workout = (r.workout === b.dataset.wk) ? null : b.dataset.wk; });
  });
  $('wkClear').addEventListener('click', () => mutate(r => { r.workout = null; }));

  $('condList').addEventListener('click', (e) => {
    const b = e.target.closest('.sc, .clear'); if (!b) return;
    const k = b.closest('[data-cond]').dataset.cond;
    const v = b.dataset.v === '' ? null : Number(b.dataset.v);
    const cur = Model.condValue(state.rec, k).v;
    mutate(r => { r.cond5[k] = (cur === v) ? null : v; });
  });

  const num = (el) => el.value.trim() === '' ? null : Number(el.value);
  $('inWeight').addEventListener('input', () => mutate(r => { r.weight = num($('inWeight')); }, { immediate:false }));
  $('inWaist') .addEventListener('input', () => mutate(r => { r.waist  = num($('inWaist'));  }, { immediate:false }));
  $('inMemo')  .addEventListener('input', () => mutate(r => { r.memo   = $('inMemo').value;  }, { immediate:false }));
  ['inWeight','inWaist','inMemo'].forEach(id => $(id).addEventListener('blur', flush));

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => switchView(t.dataset.view)));
  $('btnBackToday').addEventListener('click', async () => { await load(logicalToday()); switchView('today'); });
  $('btnFixSleep').addEventListener('click', () => openSheet('sleep', $('sleepNotice').dataset.date));
  $('btnHideSleep').addEventListener('click', () => { noticeHidden = true; $('sleepNotice').hidden = true; });

  $('histList').addEventListener('click', async (e) => {
    const row = e.target.closest('[data-date]'); if (!row) return;
    await load(row.dataset.date); switchView('today');
  });
  $('btnPick').addEventListener('click', async () => {
    const v = $('pickDate').value;
    if (!v) { toast('日付を選んでください'); return; }
    await load(v); switchView('today');
  });

  /* 時刻シート */
  $('sheet').addEventListener('click', (e) => { if (e.target.dataset.close) closeSheet(); });
  $('sheetNow').addEventListener('click', () => { $('sheetTime').value = nowHM(); });
  $('sheetSave').addEventListener('click', async () => {
    const v = $('sheetTime').value;
    if (!v) { toast('時刻を入力してください'); return; }
    await applySheet(r => { r.times[state.slot] = v; });
    toast('保存しました');
  });
  $('sheetDelete').addEventListener('click', async () => {
    const label = TIME_SLOTS.find(s => s.key === state.slot).label;
    if (!confirm(`${label}の記録を削除します。よろしいですか。`)) return;
    await applySheet(r => { r.times[state.slot] = null; });
    toast('削除しました');
  });

  /* 食事メモ */
  $('mealSheet').addEventListener('click', (e) => { if (e.target.dataset.close) closeMealSheet(); });
  $('mealText').addEventListener('input', () =>
    mutate(r => { r.mealText[state.meal] = $('mealText').value; }, { immediate:false }));

  /* 生理シート */
  $('prdSheet').addEventListener('click', (e) => { if (e.target.dataset.close) $('prdSheet').hidden = true; });
  $('prdMain').addEventListener('click', periodMain);
  $('prdUndo').addEventListener('click', periodUndo);

  /* データ管理 */
  $('btnExport').addEventListener('click', exportBackup);
  $('btnImport').addEventListener('click', () => $('fileImport').click());
  $('fileImport').addEventListener('change', importBackup);

  /* AI共有 */
  $('presetGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]'); if (!b) return;
    selectPreset(b.dataset.preset);
  });
  $('rangeGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]'); if (!b) return;
    setRange(b.dataset.range);
  });
  const fieldClick = (e) => {
    const b = e.target.closest('[data-field]'); if (!b) return;
    const k = b.dataset.field;
    if (state.share.fields.has(k)) state.share.fields.delete(k); else state.share.fields.add(k);
    paintFields();
  };
  $('fieldGrid').addEventListener('click', fieldClick);
  $('fieldGridMore').addEventListener('click', fieldClick);
  $('chkDaily').addEventListener('change', () => { state.share.daily = $('chkDaily').checked; });
  $('btnBuild').addEventListener('click', buildShareText);
  $('btnShareCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('shareText').value); toast('コピーしました'); }
    catch { $('shareText').focus(); $('shareText').select(); toast('選択しました。長押しでコピーを'); }
  });
  $('btnShareSend').addEventListener('click', shareSend);

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    if (state.date !== logicalToday()) { noticeHidden = false; await load(logicalToday()); }
    else await updateNotices();
  });
}

/* ---------- シート ---------- */
function openSheet(key, date) {
  $('toast').hidden = true;
  state.slot = key; state.slotDate = date;
  const label = TIME_SLOTS.find(s => s.key === key).label;
  const other = date !== state.date;
  $('sheetTitle').textContent = (other ? '昨日の ' : '') + label + ' の記録';
  $('sheetTime').value = other ? CONFIG.SLEEP_DEFAULT
    : (state.rec.times[key] || (key === 'sleep' ? CONFIG.SLEEP_DEFAULT : nowHM()));
  if (other) Storage.getDay(date).then(r => { if (r.times[key]) $('sheetTime').value = r.times[key]; });
  $('sheet').hidden = false;
}
function closeSheet() { $('sheet').hidden = true; }
async function applySheet(fn) {
  if (state.slotDate === state.date) mutate(fn);
  else { await mutateOther(state.slotDate, fn); await load(state.date); }
  closeSheet();
  await updateNotices();
  if (state.view === 'history') await renderHistory();
}
function openMealSheet(meal) {
  $('toast').hidden = true;
  state.meal = meal;
  $('mealTitle').textContent = MEALS.find(m => m.key === meal).label + ' のメモ';
  $('mealText').value = Model.mealText(state.rec, meal);
  $('mealSheet').hidden = false;
}
function closeMealSheet() { flush(); $('mealSheet').hidden = true; }

/* ---------- 生理 ---------- */
function openPeriodSheet() {
  $('toast').hidden = true;
  const on = Model.periodOn(state.periods, state.date);
  const t = $('prdTitle'), note = $('prdNote'), main = $('prdMain'), undo = $('prdUndo');
  if (!on) {
    t.textContent = '生理の記録';
    note.textContent = `${md(state.date)} から生理を開始しますか。終了を押すまで自動で続きます。`;
    main.textContent = 'この日から開始'; main.hidden = false; undo.hidden = true;
  } else if (on.ongoing) {
    t.textContent = '生理 継続中';
    note.textContent = `${md(on.p.start)} から継続中（${on.day}日目）です。`;
    main.textContent = 'この日で終了'; main.hidden = false;
    undo.textContent = 'この記録を取り消す'; undo.hidden = false;
  } else {
    t.textContent = '生理の記録';
    note.textContent = `${md(on.p.start)}〜${md(on.p.end)}（${diffDays(on.p.start, on.p.end)+1}日間）の記録があります。`;
    main.textContent = '終了日をこの日にする'; main.hidden = false;
    undo.textContent = 'この記録を取り消す'; undo.hidden = false;
  }
  $('prdSheet').hidden = false;
}
async function periodMain() {
  const on = Model.periodOn(state.periods, state.date);
  let list = state.periods.slice();
  if (!on) {
    list.push({ start: state.date, end: null });
    toast('生理の記録を開始しました');
  } else {
    list = list.map(p => (p.start === on.p.start) ? { ...p, end: state.date } : p);
    toast('終了日を記録しました');
  }
  await Storage.savePeriods(list);
  state.periods = await Storage.getPeriods();
  $('prdSheet').hidden = true;
  paint(); await updateNotices();
  if (state.view === 'history') await renderHistory();
}
async function periodUndo() {
  const on = Model.periodOn(state.periods, state.date);
  if (!on) return;
  if (!confirm('この生理の記録を削除します。よろしいですか。')) return;
  await Storage.savePeriods(state.periods.filter(p => p.start !== on.p.start));
  state.periods = await Storage.getPeriods();
  $('prdSheet').hidden = true;
  toast('削除しました');
  paint(); await updateNotices();
  if (state.view === 'history') await renderHistory();
}

async function switchView(name) {
  state.view = name;
  $('viewToday').hidden   = name !== 'today';
  $('viewHistory').hidden = name !== 'history';
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('is-on', t.dataset.view === name));
  if (name === 'history') await renderHistory();
  window.scrollTo(0, 0);
}

/* ---------- 履歴 ---------- */
async function renderHistory() {
  const days = await Storage.listDays();
  const byDate = {}; days.forEach(r => { byDate[r.date] = r; });
  const today = logicalToday();
  const set = new Set(Object.keys(byDate));
  if (state.restart && state.restart <= today) {
    let n = 0;
    for (let d = state.restart; d <= today && n < 800; d = addDays(d, 1), n++) set.add(d);
  }
  const all = [...set].sort().reverse();
  const wrap = $('histList'); wrap.innerHTML = '';
  $('histEmpty').hidden = all.length > 0;
  $('pickDate').max = today;

  for (const date of all) {
    const rec = byDate[date];
    const d = toDate(date);
    const btn = document.createElement('button');
    btn.type = 'button'; btn.dataset.date = date;
    const mark = (rec && Model.legacyPeriodMark(rec)) || Model.periodOn(state.periods, date)
      ? '<span class="pmark">●</span>' : '';
    const head = `<span class="d">${md(date)}${mark}<small>${WEEKJP[d.getDay()]}曜</small></span>`;
    if (!rec) {
      btn.className = 'hist empty';
      btn.innerHTML = head + '<span class="none">記録なし（タップで入力）</span>';
    } else {
      const b = Model.basicSummary(rec), c = Model.careSummary(rec);
      const sl = Model.sleepMinutes(date, rec, byDate[prevDay(date)] || null);
      btn.className = 'hist' + (date === today ? ' today' : '') + (rec.v !== 2 ? ' lg' : '');
      btn.innerHTML = head +
        `<span class="g">${b.done}/${b.total}</span>` +
        `<span class="g">${c.yes}/${c.total}</span>` +
        `<span class="${Model.workoutDone(rec) ? 'g' : 'mut'}">${Model.workoutLabel(rec)}</span>` +
        `<span class="${sl.min ? '' : 'mut'}">${Model.fmtSleep(sl)}</span>`;
    }
    wrap.appendChild(btn);
  }
}

/* ============================================================
   AI共有
   ============================================================ */
function buildShareUI() {
  $('presetGrid').innerHTML = SHARE_PRESETS.map(p =>
    `<button type="button" class="pbtn" data-preset="${p.k}">${p.label}</button>`).join('');
  $('rangeGrid').innerHTML = SHARE_RANGES.map(n =>
    `<button type="button" class="rbtn" data-range="${n}">${n}日</button>`).join('') +
    `<button type="button" class="rbtn" data-range="custom">任意</button>`;
  selectPreset(SHARE_PRESETS[0].k);
}
function selectPreset(k) {
  const p = SHARE_PRESETS.find(x => x.k === k); if (!p) return;
  state.share.preset = k;
  state.share.fields = new Set(p.on);
  document.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('on', b.dataset.preset === k));
  setRange(String(p.days));
  paintFields();
}
function setRange(v) {
  state.share.days = (v === 'custom') ? 'custom' : Number(v);
  document.querySelectorAll('[data-range]').forEach(b => b.classList.toggle('on', b.dataset.range === v));
  $('customRange').hidden = v !== 'custom';
  const today = logicalToday();
  if (v === 'custom') {
    if (!$('cTo').value) $('cTo').value = today;
    if (!$('cFrom').value) $('cFrom').value = addDays(today, -13);
    $('cTo').max = today; $('cFrom').max = today;
  }
  const n = (v === 'custom') ? spanDays() : Number(v);
  state.share.daily = n <= CONFIG.DAILY_OFF_OVER_DAYS;
  $('chkDaily').checked = state.share.daily;
  $('dailyHint').textContent = state.share.daily
    ? '日別データを含めます（長くなります）'
    : `${CONFIG.DAILY_OFF_OVER_DAYS}日を超えるため、集計だけにしています`;
}
function spanDays() {
  const f = $('cFrom').value, t = $('cTo').value;
  return (f && t && f <= t) ? diffDays(f, t) + 1 : 14;
}
function paintFields() {
  const p = SHARE_PRESETS.find(x => x.k === state.share.preset) || { on: [], off: [] };
  const main = [...p.on, ...p.off];
  const rest = SHARE_FIELDS.filter(f => !main.includes(f.k)).map(f => f.k);
  const chip = (k) => {
    const f = SHARE_FIELDS.find(x => x.k === k); if (!f) return '';
    const on = state.share.fields.has(k) ? ' on' : '';
    return `<button type="button" class="fbtn${on}" data-field="${k}">${f.label}</button>`;
  };
  $('fieldGrid').innerHTML = main.map(chip).join('');
  $('fieldGridMore').innerHTML = rest.map(chip).join('');
  $('fieldCount').textContent = `（${state.share.fields.size}件を選択中）`;
}

async function buildShareText() {
  const today = logicalToday();
  let from, to;
  if (state.share.days === 'custom') {
    from = $('cFrom').value; to = $('cTo').value;
    if (!from || !to || from > to) { toast('期間を正しく選んでください'); return; }
  } else {
    to = today; from = addDays(to, -(state.share.days - 1));
  }
  if (!state.share.fields.size) { toast('項目を1つ以上選んでください'); return; }

  const days = await Storage.listDays();
  const byDate = {}; days.forEach(r => { byDate[r.date] = r; });
  const preset = (SHARE_PRESETS.find(p => p.k === state.share.preset) || {}).label || '';

  const text = Model.buildShare({
    preset, from, to, today,
    fields: SHARE_FIELDS.map(f => f.k).filter(k => state.share.fields.has(k)),
    includeDaily: state.share.daily,
    byDate, periods: state.periods, restartDate: state.restart,
  });
  $('shareText').value = text;
  $('shareWrap').hidden = false;
  $('shareLen').textContent = `${text.length.toLocaleString()}文字`;
  $('shareText').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function shareSend() {
  const text = $('shareText').value;
  if (!text) return;
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('コピーしました'); }
  catch { $('shareText').focus(); $('shareText').select(); toast('選択しました。長押しでコピーを'); }
}

/* ---------- バックアップ ---------- */
async function exportBackup() {
  const json = await Storage.exportAll();
  const name = `daily-care-backup-${logicalToday()}.json`;
  try {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      toast('書き出しました'); return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('書き出しました');
  } catch {
    $('exportText').value = json; $('exportText').hidden = false;
    toast('下の文字をコピーして保存してください');
  }
}

async function importBackup(e) {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let data;
  try { data = JSON.parse(await f.text()); }
  catch { alert('ファイルを読み取れませんでした。'); return; }
  if (!data || !Array.isArray(data.days)) { alert('このファイルはバックアップではありません。'); return; }
  if (!confirm(`${data.days.length}日分を復元します。\n同じ日付の記録は上書きされ、取り消せません。\n\nよろしいですか。`)) return;
  let n = 0;
  for (const day of data.days) {
    if (day && typeof day.date === 'string') { await Storage.saveDay(day.date, day); n++; }
  }
  if (Array.isArray(data.periods)) await Storage.savePeriods(data.periods);
  if (data.meta && data.meta.restartDate) await Storage.setMeta({ restartDate: data.meta.restartDate });
  state.restart = (await Storage.getMeta()).restartDate || state.restart;
  await load(state.date);
  if (state.view === 'history') await renderHistory();
  toast(`${n}日分を復元しました`);
}

/* ---------- 起動 ---------- */
async function init() {
  buildTimeList(); buildNutri(); buildCare(); buildOther(); buildWorkout(); buildCond();
  buildShareUI();
  bindEvents();
  $('fVer').textContent = CONFIG.VERSION;
  state.restart = await Storage.ensureRestartDate(logicalToday());
  await load(logicalToday());
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

window.App = { state, load, logicalToday, switchView, Model };
init();

})();
