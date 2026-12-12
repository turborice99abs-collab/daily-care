/* ============================================================
   config.js --- 設定値と項目の定義。項目を増減するならここだけ
   ============================================================ */
const CONFIG = {
  APP_NAME: 'Daily Care',
  VERSION: '0.4.0',

  SHOW_COUNTDOWN: false,
  TARGET_DATE: null,

  /* 深夜0時〜この時刻までの操作は「前日」として記録する */
  DAY_ROLLOVER_HOUR: 4,

  SLEEP_DEFAULT: '23:00',
  SLEEP_MAX_HOURS: 16,

  /* 筋トレの予定曜日  0=日 1=月 2=火 3=水 4=木 5=金 6=土 */
  WORKOUT_DAYS: [1, 3, 6],

  /* 生理がこの日数を超えたら注意バナーを出す（自動終了はしない） */
  PERIOD_WARN_DAYS: 8,

  /* 体調の段階数（1〜5） */
  COND_MAX: 5,

  /* AI共有で日別データを初期OFFにする期間のしきい値 */
  DAILY_OFF_OVER_DAYS: 60,

  /* 保存キー。既存データを読むため v1 のまま変更しない */
  STORAGE_PREFIX: 'dailycare:v1:',
};

/* ---------- A. 基本生活（タップで現在時刻） ---------- */
const TIME_SLOTS = [
  { key: 'wake',      label: '起床' },
  { key: 'breakfast', label: '朝食', meal: 'breakfast' },
  { key: 'lunch',     label: '昼食', meal: 'lunch' },
  { key: 'dinner',    label: '夕食', meal: 'dinner' },
  { key: 'bath',      label: '入浴' },
  { key: 'sleep',     label: '就寝' },
];

/* ---------- B. 食事の質 ---------- */
const MEALS = [
  { key: 'breakfast', label: '朝食' },
  { key: 'lunch',     label: '昼食' },
  { key: 'dinner',    label: '夕食' },
];
const NUTRI_ITEMS = [
  { key: 'protein', label: 'たんぱく質', short: 'たんぱく質' },
  { key: 'veggie',  label: '野菜・果物', short: '野菜果物' },
];

/* ---------- C. セルフケア（legacy = v0.2 までの保存キー） ---------- */
const CARE_ITEMS = [
  { key: 'skinAM',  label: '朝スキンケア', legacy: 'skinAM' },
  { key: 'skinPM',  label: '夜スキンケア', legacy: 'skinPM' },
  { key: 'stretch', label: 'ストレッチ',   legacy: 'stretch' },
];

/* ---------- D. 運動 ---------- */
const WORKOUT_STATES = [
  { v: 'r1',   label: '1周実施' },
  { v: 'r2',   label: '2周実施' },
  { v: 'no',   label: '未実施' },
  { v: 'rest', label: '休息日' },
];

/* ---------- E-1. その他の3状態（採点対象外） ---------- */
const OTHER_ITEMS = [
  { key: 'bowel', label: '便通', dict: 'bowel' },
];

/* ---------- E-2. 体調（1〜5・任意・大きいほど良い） ----------
   cond5 = 新（1〜5） / cond = v0.3の0〜10 / condition = v0.2以前の0〜10
   旧データは保持するが、集計には混ぜない                        */
const COND_ITEMS = [
  { key: 'vitality', label: '身体の元気度', short: '元気度',
    low: '疲れ切っている', high: '身体が軽く元気', old10: 'vitality' },
  { key: 'mood', label: '気分', short: '気分',
    low: 'とても悪い', high: 'とても良い', old10: 'mood', oldV1: 'mood' },
  { key: 'fulfill', label: '達成感', short: '達成感',
    low: '全く満足できない', high: 'とても満足' },
];

/* 3状態の表示ラベル */
const TRI = {
  care:  { yes: '実施', no: '未実施', null: '未入力' },
  nutri: { yes: 'あり', no: 'なし',   null: '未入力' },
  bowel: { yes: 'あり', no: 'なし',   null: '未入力' },
};

/* ============================================================
   AI共有
   ============================================================ */
/* 共有できる項目。kind が集計方法を決める */
const SHARE_FIELDS = [
  { k: 'wake',      label: '起床',         kind: 'time',  src: 'wake' },
  { k: 'breakfast', label: '朝食時刻',     kind: 'time',  src: 'breakfast' },
  { k: 'lunch',     label: '昼食時刻',     kind: 'time',  src: 'lunch' },
  { k: 'dinner',    label: '夕食時刻',     kind: 'time',  src: 'dinner' },
  { k: 'bath',      label: '入浴',         kind: 'time',  src: 'bath' },
  { k: 'sleepAt',   label: '就寝',         kind: 'time',  src: 'sleep' },
  { k: 'sleepDur',  label: '睡眠時間',     kind: 'sleep' },
  { k: 'protein',   label: 'たんぱく質',   kind: 'nutri', src: 'protein' },
  { k: 'veggie',    label: '野菜・果物',   kind: 'nutri', src: 'veggie' },
  { k: 'mealText',  label: '食事内容',     kind: 'mealtext' },
  { k: 'skinAM',    label: '朝スキンケア', kind: 'care',  src: 'skinAM' },
  { k: 'skinPM',    label: '夜スキンケア', kind: 'care',  src: 'skinPM' },
  { k: 'stretch',   label: 'ストレッチ',   kind: 'care',  src: 'stretch' },
  { k: 'workout',   label: '筋トレ',       kind: 'workout' },
  { k: 'vitality',  label: '身体の元気度', kind: 'cond',  src: 'vitality' },
  { k: 'mood',      label: '気分',         kind: 'cond',  src: 'mood' },
  { k: 'fulfill',   label: '達成感',       kind: 'cond',  src: 'fulfill' },
  { k: 'bowel',     label: '便通',         kind: 'tri',   src: 'bowel' },
  { k: 'period',    label: '生理',         kind: 'period' },
  { k: 'weight',    label: '体重',         kind: 'num',   src: 'weight', unit: 'kg' },
  { k: 'waist',     label: 'ウエスト',     kind: 'num',   src: 'waist',  unit: 'cm' },
  { k: 'memo',      label: '自由メモ',     kind: 'text' },
];

/* 相談テーマ別プリセット。on=初期ON / off=候補に出すが初期OFF
   自由メモは全プリセットで初期OFF                               */
const SHARE_PRESETS = [
  { k: 'diet',   label: 'ダイエット・体型', days: 30,
    on: ['weight','waist','breakfast','lunch','dinner','protein','veggie','workout','sleepDur','vitality','period'],
    off: ['memo'] },
  { k: 'train',  label: '運動・筋トレ', days: 14,
    on: ['workout','stretch','sleepDur','vitality','protein'],
    off: ['weight','memo'] },
  { k: 'health', label: '体調全般', days: 14,
    on: ['wake','sleepAt','sleepDur','breakfast','lunch','dinner','vitality','mood','bowel','period'],
    off: ['memo'] },
  { k: 'gut',    label: '胃腸・便通', days: 14,
    on: ['bowel','breakfast','lunch','dinner','mealText','sleepDur','vitality','period'],
    off: ['memo'] },
  { k: 'cycle',  label: '生理・周期', days: 90,
    on: ['period','vitality','mood','sleepDur','bowel'],
    off: ['memo'] },
  { k: 'mental', label: 'メンタル・生活状態', days: 30,
    on: ['mood','vitality','fulfill','sleepDur','wake','sleepAt','breakfast','lunch','dinner','workout','stretch','period'],
    off: ['memo'] },
  { k: 'beauty', label: '美容・肌', days: 30,
    on: ['skinAM','skinPM','sleepDur','protein','veggie','vitality','period'],
    off: ['memo'] },
  { k: 'rhythm', label: '生活リズム', days: 14,
    on: ['wake','sleepAt','sleepDur','breakfast','lunch','dinner','bath','vitality','mood'],
    off: ['memo'] },
];

const SHARE_RANGES = [7, 14, 30, 90, 180];
