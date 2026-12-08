/* ============================================================
   config.js --- 設定値と項目の定義。項目を増減するならここだけ
   ============================================================ */
const CONFIG = {
  APP_NAME: 'Daily Care',
  VERSION: '0.3.0',

  /* 残り日数の表示。使いたくなったら SHOW_COUNTDOWN を true に */
  SHOW_COUNTDOWN: false,
  TARGET_DATE: null,

  /* 深夜0時〜この時刻までの操作は「前日」として記録する */
  DAY_ROLLOVER_HOUR: 4,

  /* 「昨日の就寝」を後から入れるときの初期値 */
  SLEEP_DEFAULT: '23:00',
  /* これを超える睡眠時間は計算違いとみなし「要確認」にする */
  SLEEP_MAX_HOURS: 16,

  /* 筋トレの予定曜日  0=日 1=月 2=火 3=水 4=木 5=金 6=土 */
  WORKOUT_DAYS: [1, 3, 6],

  /* 保存キー。既存データを読むため v1 のまま変更しない */
  STORAGE_PREFIX: 'dailycare:v1:',
};

/* A. 基本生活（タップで現在時刻） */
const TIME_SLOTS = [
  { key: 'wake',      label: '起床' },
  { key: 'breakfast', label: '朝食', meal: 'breakfast' },
  { key: 'lunch',     label: '昼食', meal: 'lunch' },
  { key: 'dinner',    label: '夕食', meal: 'dinner' },
  { key: 'bath',      label: '入浴' },
  { key: 'sleep',     label: '就寝' },
];

/* B. 食事の質 */
const MEALS = [
  { key: 'breakfast', label: '朝食' },
  { key: 'lunch',     label: '昼食' },
  { key: 'dinner',    label: '夕食' },
];
const NUTRI_ITEMS = [
  { key: 'protein', label: 'たんぱく質', short: 'たんぱく質',
    hint: '肉・魚・卵・大豆製品・乳製品など' },
  { key: 'veggie',  label: '野菜・果物', short: '野菜果物', hint: '' },
];

/* C. セルフケア（legacy = v0.2 までの保存キー） */
const CARE_ITEMS = [
  { key: 'skinAM',  label: '朝スキンケア', legacy: 'skinAM' },
  { key: 'skinPM',  label: '夜スキンケア', legacy: 'skinPM' },
  { key: 'stretch', label: 'ストレッチ',   legacy: 'stretch' },
];

/* D. 運動 */
const WORKOUT_STATES = [
  { v: 'r1',   label: '1周実施' },
  { v: 'r2',   label: '2周実施' },
  { v: 'no',   label: '未実施' },
  { v: 'rest', label: '休息日' },
];

/* E-1. その他の記録（3状態・採点対象外）
   period は v0.2 で追加した項目。v2.1仕様書に記載が無いが、
   記録手段を失わないよう採点対象外として残している。 */
const OTHER_ITEMS = [
  { key: 'bowel',  label: '便通',     dict: 'bowel'  },
  { key: 'period', label: '生理開始', dict: 'period', marker: true },
];

/* E-2. 体調（0〜10・任意・大きいほど良い） */
const COND_ITEMS = [
  { key: 'vitality', label: '身体の元気度', short: '元気度',
    low: '疲れ切っている', high: '身体が軽く元気' },
  { key: 'mood',     label: '気分', short: '気分', legacy: 'mood',
    low: 'とても悪い', high: 'とても良い' },
  { key: 'fulfill',  label: '達成感', short: '達成感',
    low: '全く満足できない', high: 'とても満足' },
];

/* 3状態の表示ラベル */
const TRI = {
  care:  { yes: '実施', no: '未実施', null: '未入力' },
  nutri: { yes: 'あり', no: 'なし',   null: '未入力' },
  bowel:  { yes: 'あり', no: 'なし', null: '未入力' },
  period: { yes: 'あり', no: 'なし', null: '未入力' },
};
