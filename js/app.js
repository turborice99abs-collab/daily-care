/* ============================================================
   app.js --- 画面の組み立てと操作
   ============================================================ */
(() => {
'use strict';

const $ = (id) => document.getElementById(id);
const { pad, ymd, toDate, prevDay } = Model;
const WEEK = ['日','月','火','水','木','金','土'];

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
const state = { date: logicalToday(), rec: null, prev: null, week: {},
                view: 'today', slot: null, slotDate: null, meal: null };
let saveTimer = null;
let noticeHidden = false;

async function load(date) {
  state.date = date;
  state.rec  = await Storage.getDay(date);
  state.prev = await Storage.getDay(prevDay(date));
  state.week = {};
  for (const d of Model.weekRange(date)) {
    state.week[d] = (d === date) ? state.rec : await Storage.getDay(d);
  }
  paint();
  await updateSleepNotice();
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
/* 3状態を 未入力 → あり → なし → 未入力 と回す */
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
  for (const c of COND_ITEMS) {
    const el = document.createElement('div');
    el.className = 'cond'; el.dataset.cond = c.key;
    el.innerHTML = `
      <div class="cond-head"><span class="name">${c.label}</span>
        <span class="right"><span class="now">未入力</span>
          <button type="button" class="clear" data-v="">消す</button></span></div>
      <div class="anchor"><span>0 ${c.low}</span><span>${c.high} 10</span></div>
      <div class="scale">${Array.from({length:11},(_,i)=>`<button type="button" class="sc" data-v="${i}">${i}</button>`).join('')}</div>`;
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

  $('hDate').textContent = `${d.getFullYear()}/${pad(d.getMonth()+1)}/${pad(d.getDate())}（${WEEK[d.getDay()]}）`;
  const sleep = Model.sleepMinutes(state.date, rec, state.prev);
  $('hSleep').textContent = Model.fmtSleep(sleep);

  if (CONFIG.SHOW_COUNTDOWN && CONFIG.TARGET_DATE) {
    const left = Math.round((toDate(CONFIG.TARGET_DATE) - d) / 86400000);
    $('hCountdown').hidden = false;
    $('hCountdown').textContent = `${CONFIG.TARGET_DATE.replace(/-/g,'/')} まで あと ${left} 日`;
  }
  $('editBar').hidden  = state.date === logicalToday();
  $('legacyBar').hidden = rec.v === 2;

  /* 時刻 */
  for (const s of TIME_SLOTS) {
    const el = document.querySelector(`.slot[data-slot="${s.key}"]`);
    const v = rec.times[s.key];
    el.classList.toggle('done', !!v);
    const val = el.querySelector('.val');
    val.textContent = v || '未記録';
    val.classList.toggle('none', !v);
  }

  /* 食事の質 */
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

  /* セルフケア・便通 */
  for (const c of CARE_ITEMS) {
    triPaint(document.querySelector(`[data-care="${c.key}"]`), Model.careState(rec, c.key), TRI.care);
  }
  for (const o of OTHER_ITEMS) {
    triPaint(document.querySelector(`[data-other="${o.key}"]`), Model.otherState(rec, o.key), TRI[o.dict]);
  }

  /* 運動 */
  const wst = Model.workoutState(rec);
  const planned = Model.isWorkoutDay(state.date);
  $('wkPlan').innerHTML = planned ? '今日は<b>予定日</b>です' : '今日は予定外（休息日）';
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
    const r = Model.condValue(rec, c.key);
    const now = el.querySelector('.now');
    now.textContent = r.v === null ? '未入力' : `${r.v} / 10` + (r.legacy ? '（旧）' : '');
    now.classList.toggle('set', r.v !== null);
    el.querySelectorAll('.sc').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === r.v));
  }
  const lf = Model.legacyFatigue(rec);
  $('fatigueNote').hidden = lf === null;
  if (lf !== null) $('fatigueNote').textContent =
    `この日には旧「疲労感」${lf}/10 が記録されています。元気度とは別の指標のため、合算しません。`;

  /* 任意記録 */
  const w = $('inWeight'), ws = $('inWaist'), me = $('inMemo');
  if (document.activeElement !== w)  w.value  = rec.weight ?? '';
  if (document.activeElement !== ws) ws.value = rec.waist  ?? '';
  if (document.activeElement !== me) me.value = rec.memo   ?? '';

  paintSummary(sleep, wk);
}

function paintSummary(sleep, wk) {
  const rec = state.rec;
  const b = Model.basicSummary(rec);
  const c = Model.careSummary(rec);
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
  rows.push(['達成感（主観）', f.v === null ? '<i>未入力</i>' : `<em>${f.v}/10</em>`]);
  $('summary').innerHTML = rows.map(r =>
    `<div class="r"><span class="k">${r[0]}</span><span class="v">${r[1]}</span></div>`).join('');
}

async function updateSleepNotice() {
  const el = $('sleepNotice');
  if (noticeHidden || state.date !== logicalToday()) { el.hidden = true; return; }
  const y = prevDay(logicalToday());
  const rec = await Storage.getDay(y);
  const used = Object.values(rec.times).some(Boolean);
  el.hidden = !(used && !rec.times.sleep);
  el.dataset.date = y;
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
    const k = b.dataset.care;
    const cur = Model.careState(state.rec, k).s;
    mutate(r => { r.care[k] = nextTri(cur); });
  });

  $('bowelBox').addEventListener('click', (e) => {
    const b = e.target.closest('[data-other]'); if (!b) return;
    const k = b.dataset.other;
    const cur = Model.otherState(state.rec, k).s;
    mutate(r => { r[k] = nextTri(cur); });
  });

  $('wkGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-wk]'); if (!b) return;
    const v = b.dataset.wk;
    mutate(r => { r.workout = (r.workout === v) ? null : v; });
  });
  $('wkClear').addEventListener('click', () => mutate(r => { r.workout = null; }));

  $('condList').addEventListener('click', (e) => {
    const b = e.target.closest('.sc, .clear'); if (!b) return;
    const k = b.closest('[data-cond]').dataset.cond;
    const v = b.dataset.v === '' ? null : Number(b.dataset.v);
    const cur = Model.condValue(state.rec, k).v;
    mutate(r => { r.cond[k] = (cur === v) ? null : v; });
  });

  const num = (el) => el.value.trim() === '' ? null : Number(el.value);
  $('inWeight').addEventListener('input', () => mutate(r => { r.weight = num($('inWeight')); }, { immediate:false }));
  $('inWaist') .addEventListener('input', () => mutate(r => { r.waist  = num($('inWaist'));  }, { immediate:false }));
  $('inMemo')  .addEventListener('input', () => mutate(r => { r.memo   = $('inMemo').value;  }, { immediate:false }));
  ['inWeight','inWaist','inMemo'].forEach(id => $(id).addEventListener('blur', flush));

  $('btnReport').addEventListener('click', () => {
    const sleep = Model.sleepMinutes(state.date, state.rec, state.prev);
    const wk = Model.weekWorkout(state.date, state.week);
    $('reportText').value = Model.buildReport(state.rec, sleep, wk);
    $('reportWrap').hidden = false;
    $('copyHint').textContent = '長押しでも選択できます';
  });
  $('btnSelect').addEventListener('click', () => { $('reportText').focus(); $('reportText').select(); });
  $('btnCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('reportText').value); $('copyHint').textContent = 'コピーしました'; }
    catch {
      $('reportText').focus(); $('reportText').select();
      const okc = document.execCommand && document.execCommand('copy');
      $('copyHint').textContent = okc ? 'コピーしました' : '選択しました。長押しでコピーしてください';
    }
    toast('報告文をコピー');
  });

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => switchView(t.dataset.view)));
  $('btnBackToday').addEventListener('click', async () => { await load(logicalToday()); switchView('today'); });
  $('btnFixSleep').addEventListener('click', () => openSheet('sleep', $('sleepNotice').dataset.date));
  $('btnHideSleep').addEventListener('click', () => { noticeHidden = true; $('sleepNotice').hidden = true; });

  $('histList').addEventListener('click', async (e) => {
    const row = e.target.closest('[data-date]'); if (!row) return;
    await load(row.dataset.date); switchView('today');
  });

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

  $('mealSheet').addEventListener('click', (e) => { if (e.target.dataset.close) closeMealSheet(); });
  $('mealText').addEventListener('input', () =>
    mutate(r => { r.mealText[state.meal] = $('mealText').value; }, { immediate:false }));

  $('btnExport').addEventListener('click', exportBackup);
  $('btnImport').addEventListener('click', () => $('fileImport').click());
  $('fileImport').addEventListener('change', importBackup);

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    if (state.date !== logicalToday()) { noticeHidden = false; await load(logicalToday()); }
    else await updateSleepNotice();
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
  await updateSleepNotice();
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
  const wrap = $('histList'); wrap.innerHTML = '';
  $('histEmpty').hidden = days.length > 0;
  const today = logicalToday();
  for (const rec of days) {
    const d = toDate(rec.date);
    const b = Model.basicSummary(rec);
    const c = Model.careSummary(rec);
    const sl = Model.sleepMinutes(rec.date, rec, byDate[prevDay(rec.date)] || null);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hist' + (rec.date === today ? ' today' : '') + (rec.v !== 2 ? ' lg' : '');
    btn.dataset.date = rec.date;
    btn.innerHTML = `
      <span class="d">${pad(d.getMonth()+1)}/${pad(d.getDate())}${Model.otherState(rec,'period').s==='yes'?'<span class="pmark">●</span>':''}<small>${WEEK[d.getDay()]}曜</small></span>
      <span class="g">${b.done}/${b.total}</span>
      <span class="g">${c.yes}/${c.total}</span>
      <span class="${Model.workoutDone(rec) ? 'g' : 'mut'}">${Model.workoutLabel(rec).replace('（予定外）','')}</span>
      <span class="${sl.min ? '' : 'mut'}">${Model.fmtSleep(sl)}</span>`;
    wrap.appendChild(btn);
  }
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
  await load(state.date);
  if (state.view === 'history') await renderHistory();
  toast(`${n}日分を復元しました`);
}

/* ---------- 起動 ---------- */
async function init() {
  buildTimeList(); buildNutri(); buildCare(); buildOther(); buildWorkout(); buildCond();
  bindEvents();
  $('fVer').textContent = CONFIG.VERSION;
  await load(logicalToday());
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

window.App = { state, load, logicalToday, switchView, Model };
init();

})();
