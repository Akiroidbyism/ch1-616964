'use strict';
/* 中1ふくしゅう: 5教科を毎日1回(5〜10分)ずつ。2月末までに中1の全範囲をふくしゅうする。データは全部この端末の中に保存 */
const ORDER = ['jpn', 'mth', 'eng', 'sci', 'soc'];
const SUBJ = {
  jpn: { name: '国語', icon: '📖' }, mth: { name: '数学', icon: '➗' }, eng: { name: '英語', icon: '🔤' },
  sci: { name: '理科', icon: '🧪' }, soc: { name: '社会', icon: '🗺️' }
};
const DAY = 86400000, KEY = 'ch1.v1', INT = [1, 3, 7, 14, 30];
const WD = ['日', '月', '火', '水', '木', '金', '土'];

/* ---------- 日付 ---------- */
const dayNum = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
const parseDay = s => { const m = /^(\d+)-(\d+)-(\d+)$/.exec(s || ''); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : null; };
const dayStr = n => { const d = new Date(n * DAY); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
const md = n => { const d = new Date(n * DAY); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };
const dow = n => new Date(n * DAY).getUTCDay();
const today = () => dayNum();

/* ---------- 保存 ---------- */
let mem = null;
function defState() { return { v: 1, start: dayNum(), goal: '2027-02-28', done: {}, log: {}, wrong: {}, mocks: [], real: [] }; }
function load() {
  try { const r = localStorage.getItem(KEY); if (r) { const s = JSON.parse(r); if (s && s.v === 1) return Object.assign(defState(), s); } } catch (e) { }
  return mem || defState();
}
let S = load();
function save() { mem = S; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

/* ---------- データ ---------- */
const DB = {}; const LM = new Map();
async function loadAll() {
  const res = await Promise.all(ORDER.map(k => fetch('data/' + k + '.json').then(r => { if (!r.ok) throw new Error(k); return r.json(); })));
  ORDER.forEach((k, i) => { DB[k] = res[i]; DB[k].lessons.forEach(L => { L.s = k; LM.set(L.id, L); }); });
}
function getQ(qid) { const m = /^(.+)-(\d+)$/.exec(qid); if (!m) return null; const L = LM.get(m[1]); if (!L) return null; const q = L.qs[+m[2] - 1]; return q ? { q, L } : null; }

/* ---------- 小物 ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>').replace(/【(.+?)】/g, '<b class="lab">【$1】</b>').replace(/\n/g, '<br>');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.className = 'toast'; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2200); }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const logOf = d => (S.log[d] = S.log[d] || { s: {}, sec: 0, q: 0, ok: 0 });
const NTOTAL = () => ORDER.reduce((n, k) => n + DB[k].lessons.length, 0);

/* ---------- 進み具合 ---------- */
const doneCount = k => DB[k].lessons.filter(L => S.done[L.id]).length;
const nextLesson = k => DB[k].lessons.find(L => !S.done[L.id]);
const subjToday = k => ((S.log[today()] || {}).s || {})[k] || 0;
const fullDay = d => { const l = S.log[d]; return !!l && ORDER.every(k => (l.s[k] || 0) > 0); };
const dayCount = d => { const l = S.log[d]; return l ? ORDER.filter(k => (l.s[k] || 0) > 0).length : 0; };
function streak() { let d = today(); if (!fullDay(d)) d--; let n = 0; while (fullDay(d)) { n++; d--; } return n; }
function paceOf(k) { const since = clamp(today() - S.start + (subjToday(k) > 0 ? 1 : 0), 0, DB[k].lessons.length); return doneCount(k) - since; }   // 今日の分をやったら「今日ぶんまで」を予定とする   // +先行 / 0 ちょうど / -おくれ
function forecast() {
  // 各教科を毎日1回ずつ進める場合の最終日(今日すでにやった教科は明日から数える)
  const t = today(); let last = t - 1, rem = 0;
  ORDER.forEach(k => { const r = DB[k].lessons.length - doneCount(k); rem += r; if (r > 0) last = Math.max(last, t + r - (subjToday(k) > 0 ? 0 : 1)); });
  return { rem, last };
}

/* ---------- 間違いの復習(1・3・7・14・30日) ---------- */
function markResult(qid, ok) {
  const t = today(), w = S.wrong[qid];
  if (ok) { if (w) { w.s++; if (w.s >= INT.length) delete S.wrong[qid]; else w.due = t + INT[w.s]; } }
  else S.wrong[qid] = { s: 0, due: t + 1, n: (w ? w.n : 0) + 1 };
}
function dueWrong(k, n, exceptLid) {
  const t = today();
  return Object.entries(S.wrong).filter(([id, w]) => (!k || id.startsWith(k)) && w.due <= t && getQ(id) && getQ(id).L.id !== exceptLid)
    .sort((a, b) => a[1].due - b[1].due || b[1].n - a[1].n).slice(0, n).map(e => e[0]);
}
const wrongList = k => Object.keys(S.wrong).filter(id => (!k || id.startsWith(k)) && getQ(id));

/* ---------- 画面の状態 ---------- */
let ui = { tab: 'home', sub: 'jpn', vsub: null, rsub: null, rq: '', view: null, lid: null, selDay: null };
let tick = null;
let Q = null;
const view = () => $('#view');
function setTab(t) { ui.tab = t; ui.view = null; Q = null; document.body.classList.remove('quizmode'); document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t)); render(); window.scrollTo(0, 0); }
function render() {
  const goal = parseDay(S.goal); const left = goal - today();
  $('#countdown').textContent = left >= 0 ? md(goal) + 'まで あと' + left + '日' : '期間おわり';
  if (!DB.jpn) return;
  if (ui.view === 'intro') view().innerHTML = vIntro();
  else if (ui.view === 'quiz') { view().innerHTML = qView(); afterQ(); }
  else if (ui.view === 'result') view().innerHTML = vResult();
  else view().innerHTML = ({ home: vHome, learn: vLearn, video: vVideo, mock: vMock, record: vRecord, ref: vRef }[ui.tab])();
}

/* ---------- ホーム ---------- */
function vHome() {
  const tot = NTOTAL(); const dn = ORDER.reduce((n, k) => n + doneCount(k), 0);
  const nToday = ORDER.filter(k => subjToday(k) > 0).length;
  const pace = ORDER.reduce((n, k) => n + paceOf(k), 0);
  const f = forecast(); const goal = parseDay(S.goal);
  let paceTxt, paceCls = '';
  if (dn >= tot) { paceTxt = '🎉 全部おわり!'; paceCls = 'good'; }
  else if (pace > 0) { paceTxt = '予定より ' + pace + '回 先行'; paceCls = 'good'; }
  else if (pace === 0) { paceTxt = '予定どおり'; paceCls = 'good'; }
  else { paceTxt = '予定より ' + (-pace) + '回 おくれ'; paceCls = 'late'; }
  let fc;
  if (dn >= tot) fc = '中1の全範囲をひとまわりしました。あとは「まちがい」で弱点をつぶそう。';
  else if (f.last <= goal) fc = '毎日1教科1回ずつ進めると ' + md(f.last) + ' に全部おわります(' + md(goal) + 'まで余裕 ' + (goal - f.last) + '日)。';
  else { const dl = Math.max(1, goal - today() + 1); const per = Math.max(...ORDER.map(k => Math.ceil((DB[k].lessons.length - doneCount(k)) / dl))); fc = md(goal) + 'に間に合わせるには、1教科あたり1日 ' + per + '回ずつ進めよう。'; }
  const hasDue = dueWrong(null, 99).length;
  let h = '<div class="card hero"><div class="row"><div class="ring" style="--p:' + Math.round(nToday / 5 * 100) + '"><b><span>' + nToday + '/5<small>きょう</small></span></b></div>' +
    '<div class="grow"><div style="font-size:19px;font-weight:900">' + (nToday >= 5 ? '今日の5教科 クリア🎉' : 'きょうの5教科') + '</div>' +
    '<div class="muted">' + (nToday >= 5 ? '連続 ' + streak() + '日! えらい!' : 'あと ' + (5 - nToday) + '教科(1教科 5〜10分)') + '</div>' +
    '<div style="margin-top:6px"><span class="pace ' + paceCls + '">' + paceTxt + '</span></div></div></div>' +
    '<div style="margin-top:12px" class="row"><b>全体 ' + dn + '/' + tot + '回</b><span class="muted" style="margin-left:auto">' + Math.round(dn / tot * 100) + '% ・ 連続' + streak() + '日</span></div>' +
    '<div class="bar big" style="margin-top:6px;background:rgba(255,255,255,.25);--c:#ffd54a"><i style="width:' + (dn / tot * 100) + '%"></i></div>' +
    '<div class="muted" style="margin-top:8px;font-size:12px">' + esc(fc) + '</div></div>';
  h += '<h2>きょうのメニュー</h2>';
  ORDER.forEach(k => {
    const L = nextLesson(k), td = subjToday(k) > 0, s = SUBJ[k];
    if (!L) { h += '<div class="today-item done s-' + k + '"><div class="ic">' + s.icon + '</div><div class="grow"><div class="nm">' + s.name + '</div><div class="ls">全部おわり🎉(まちがいノートで仕上げよう)</div></div></div>'; return; }
    h += '<div class="today-item s-' + k + (td ? ' done' : '') + '"><div class="ic">' + (td ? '✓' : s.icon) + '</div><div class="grow"><div class="nm">' + s.name + (td ? ' <span class="tag" style="background:var(--ok)">きょう完了</span>' : '') + '</div>' +
      '<div class="ls">' + (td ? 'つぎ: ' : '') + esc(L.title) + '</div></div>' +
      '<button class="btn sm ' + (td ? 'ghost' : 'sj') + '" data-a="open" data-v="' + L.id + '">' + (td ? 'もう1回' : 'はじめる') + '</button></div>';
  });
  h += '<h2>🎬 動画授業(YouTube)</h2><div class="grid5 vq">' + ORDER.map(k => '<button class="mini s-' + k + '" data-a="vgo" data-v="' + k + '"><b>' + SUBJ[k].name + '</b><span>▶</span></button>').join('') + '</div><div class="muted small" style="margin:4px 2px 0">教科をおすと、中1の動画の再生リストが出ます。</div>';
  h += '<h2>教科ごとの進み</h2><div class="card">';
  ORDER.forEach(k => { const n = doneCount(k), t = DB[k].lessons.length, p = paceOf(k); h += '<div class="sbar s-' + k + '"><span class="nm">' + SUBJ[k].name + '</span><div class="bar"><i style="width:' + (n / t * 100) + '%"></i></div><span class="nn">' + n + '/' + t + (p < 0 ? ' <span style="color:var(--ng)">▼' + (-p) + '</span>' : p > 0 ? ' <span style="color:var(--ok)">▲' + p + '</span>' : '') + '</span></div>'; });
  h += '<div class="muted small">▲=予定より先行 ▼=予定よりおくれ(1日1回ずつの予定)</div></div>';
  const wn = wrongList().length;
  h += '<div class="card row"><div class="grow"><h3>📝 まちがいノート ' + wn + '問</h3><div class="muted">' + (hasDue ? '今日ふくしゅうする問題が ' + hasDue + '問あります' : '今日の復習はありません') + '</div></div><button class="btn sm ghost" data-a="note">ひらく</button></div>';
  const lm = S.mocks[S.mocks.length - 1];
  h += '<div class="card row"><div class="grow"><h3>📝 模試で実力チェック</h3><div class="muted">' + (lm ? '前回:' + SUBJ[lm.k].name + ' ' + lm.score + '点(' + md(lm.day) + ')' : '20問・20分の時間つきテスト。週末におすすめ') + '</div></div><button class="btn sm ghost" data-a="tab" data-v="mock">ひらく</button></div>';
  h += '<div class="card"><button class="btn block ghost" data-a="copyrep">📋 今日の報告をコピー(LINE用)</button></div>';
  return h;
}

/* ---------- 学習(一覧) ---------- */
function vLearn() {
  if (ui.sub === 'note') return '<button class="btn sm ghost" data-a="sub" data-v="jpn">← 教科の一覧にもどる</button><div style="height:10px"></div>' + vNote();
  const k = ui.sub, L0 = nextLesson(k);
  let h = '<div class="card row"><div class="grow"><h3>📝 まちがいノート ' + wrongList().length + '問</h3><div class="muted">' + (dueWrong(null, 99).length ? '今日ふくしゅうする問題 ' + dueWrong(null, 99).length + '問' : '今日の復習はありません') + '</div></div><button class="btn sm ghost" data-a="note">ひらく</button></div>';
  h += '<div class="seg">' + ORDER.map(x => '<button class="s-' + x + (x === k ? ' on' : '') + '" data-a="sub" data-v="' + x + '">' + SUBJ[x].icon + SUBJ[x].name + '</button>').join('') + '</div>';
  const n = doneCount(k), t = DB[k].lessons.length;
  h += '<div class="card s-' + k + '"><div class="row"><div class="grow"><h3>' + SUBJ[k].icon + ' ' + SUBJ[k].name + '</h3><div class="muted">' + n + '/' + t + '回 おわり</div></div><div class="big-num" style="color:var(--c)">' + Math.round(n / t * 100) + '%</div></div><div class="bar" style="margin-top:8px"><i style="width:' + (n / t * 100) + '%"></i></div></div>';
  const units = []; DB[k].lessons.forEach(L => { let u = units.find(x => x.u === L.unit); if (!u) { u = { u: L.unit, ls: [] }; units.push(u); } u.ls.push(L); });
  units.forEach(u => {
    const dn = u.ls.filter(L => S.done[L.id]).length; const open = L0 && u.ls.includes(L0);
    h += '<details class="unit s-' + k + '"' + (open ? ' open' : '') + '><summary><span>' + esc(u.u) + '</span><span class="cnt">' + dn + '/' + u.ls.length + '</span></summary>';
    u.ls.forEach(L => {
      const d = S.done[L.id], no = +L.id.slice(3); let st = '', sc = '';
      if (d) { st = d.best + '/6'; sc = d.best >= 5 ? 'g' : d.best >= 3 ? 'o' : 'r'; }
      else if (L0 && L.id === L0.id) { st = 'つぎ ▶'; sc = 'o'; }
      h += '<button class="lrow' + (d ? ' done' : '') + (L0 && L.id === L0.id ? ' next' : '') + '" data-a="open" data-v="' + L.id + '"><span class="no">' + (d ? '✓' : no) + '</span><span class="tt">' + esc(L.title) + '</span><span class="st ' + sc + '">' + st + '</span></button>';
    });
    h += '</details>';
  });
  return h;
}

/* ---------- 回の入口(要点) ---------- */
function vIntro() {
  const L = LM.get(ui.lid), k = L.s, d = S.done[L.id];
  const due = dueWrong(k, 2, L.id).length;
  return '<div class="s-' + k + '"><button class="btn sm ghost" data-a="back">← もどる</button>' +
    '<div class="card" style="margin-top:10px"><div class="qlab" style="font-size:13px">' + SUBJ[k].icon + ' ' + SUBJ[k].name + ' ・ ' + esc(L.unit) + '</div><h3 style="font-size:19px;margin:2px 0 8px">第' + (+L.id.slice(3)) + '回　' + esc(L.title) + '</h3>' +
    (d ? '<div class="muted" style="margin-bottom:8px">これまで ' + d.n + '回やった・最高 ' + d.best + '/6</div>' : '') +
    '<div class="qlab">📌 まず要点を読もう(1分)</div><div class="point">' + fmt(L.point) + '</div></div>' +
    vidCard(L) +
    '<div class="card"><div class="muted" style="margin-bottom:8px">6問' + (due ? ' + 前にまちがえた問題 ' + due + '問' : '') + '(約5〜8分)。まちがえても大丈夫。解説を読んで、次の復習で取り返そう。</div>' +
    '<button class="btn block sj" data-a="start" data-v="' + L.id + '">▶ 問題をはじめる</button></div></div>';
}

/* ---------- クイズ ---------- */
function startLesson(lid) {
  const L = LM.get(lid), k = L.s;
  const items = L.qs.map((q, i) => ({ qid: L.id + '-' + (i + 1), q, s: k, L, review: false }));
  dueWrong(k, 2, lid).forEach(id => { const g = getQ(id); items.push({ qid: id, q: g.q, s: k, L: g.L, review: true }); });
  Q = { kind: 'lesson', lid, s: k, items, i: 0, t0: Date.now() };
  ui.view = 'quiz'; document.body.classList.add('quizmode'); render(); window.scrollTo(0, 0);
}
function startReview(k) {
  let ids = dueWrong(k, 8); if (ids.length < 8) { const more = wrongList(k).filter(id => !ids.includes(id)).sort((a, b) => S.wrong[a].due - S.wrong[b].due); ids = ids.concat(more).slice(0, 8); }
  if (!ids.length) { toast('まちがいノートは空です。すばらしい!'); return; }
  const items = ids.map(id => { const g = getQ(id); return { qid: id, q: g.q, s: g.L.s, L: g.L, review: true }; });
  Q = { kind: 'review', lid: null, s: k || items[0].s, items, i: 0, t0: Date.now() };
  ui.view = 'quiz'; document.body.classList.add('quizmode'); render(); window.scrollTo(0, 0);
}
function initItem(it) {
  if (it.init) return; it.init = true; const q = it.q;
  if (q.t === 'c' || q.t === 'l') it.perm = shuffle([0, 1, 2, 3]);
  if (q.t === 'n') it.val = '';
  if (q.t === 's') { it.pool = shuffle(q.w.map((w, i) => i)); it.placed = []; }
  it.t1 = Date.now();
}
function qView() {
  const it = Q.items[Q.i], q = it.q, k = it.s; initItem(it);
  const n = Q.items.length;
  let h = '<div class="s-' + k + '"><div class="qhead"><button class="x" data-a="quit" aria-label="やめる">✕</button><div class="bar"><i style="width:' + (Q.i / n * 100) + '%"></i></div><b class="muted">' + (Q.kind === 'mock' ? '⏱ <span id="mtimer"></span> ・ ' : '') + (Q.i + 1) + '/' + n + '</b></div>' +
    '<div class="qcard"><div class="qlab">' + SUBJ[k].icon + ' ' + SUBJ[k].name + ' ・ ' + esc(it.L.title) + (it.review ? '<span class="rv">ふくしゅう</span>' : '') + (Q.kind === 'mock' ? '<span class="rv">模試 第' + (Q.i + 1) + '問</span>' : '') + '</div>';
  if (q.svg) h += '<div class="qsvg">' + q.svg + '</div>';
  h += '<div class="qtext">' + fmt(q.q) + '</div>';
  if (q.t === 'l') h += '<div class="speak"><button data-a="say">🔊 きく</button><button class="btn sm ghost" data-a="showsay" style="min-height:36px">文字で見る</button></div><div id="sayt" class="muted" hidden></div>';
  if (q.t === 'c' || q.t === 'l') h += '<div class="opts" id="opts">' + it.perm.map((p, j) => '<button class="opt" data-a="pick" data-v="' + j + '">' + fmt(q.o[p]) + '</button>').join('') + '</div>';
  else if (q.t === 'tf') h += '<div class="opts tf" id="opts"><button class="opt" data-a="tf" data-v="1">○</button><button class="opt" data-a="tf" data-v="0">×</button></div>';
  else if (q.t === 'n') h += '<div class="ansbox" id="ans"><span id="ansv"></span><span class="u">' + esc(q.u || '') + '</span></div><div class="keys" id="keys">' +
    ['7', '8', '9', '⌫', '4', '5', '6', '−', '1', '2', '3', '/', '0', '.'].map(c => '<button class="key' + (c === '⌫' ? ' fn' : '') + '" data-a="key" data-v="' + c + '">' + c + '</button>').join('') + '<button class="key go" data-a="submit">答える</button></div>';
  else if (q.t === 'i') h += '<input class="txtin" id="txt" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="' + esc(q.ph || '答えを入力') + '"><button class="btn block sj" data-a="submit" id="sub">答える</button>';
  else if (q.t === 's') h += '<div class="tray" id="tray"></div><div class="chips" id="pool"></div><div style="margin-top:12px"><button class="btn block sj" data-a="submit" id="sub" disabled>答える</button></div>';
  if (Q.kind === 'mock') h += '<div style="margin-top:12px"><button class="btn sm ghost" data-a="skip">わからない(つぎへ)</button></div>';
  h += '</div><div id="fb"></div></div>';
  return h;
}
function afterQ() {
  const it = Q.items[Q.i], q = it.q;
  if (q.t === 'n') updNum();
  if (q.t === 's') drawS();
  if (q.t === 'i') { const t = $('#txt'); if (t) { t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); act('submit'); } }); setTimeout(() => t.focus(), 50); } }
  if (q.t === 'l') setTimeout(() => say(q.say), 200);
}
function updNum() { const it = Q.items[Q.i]; const el = $('#ansv'); if (el) el.textContent = it.val || '　'; }
function drawS() {
  const it = Q.items[Q.i], q = it.q; if (it.done) return;
  $('#tray').innerHTML = it.placed.length ? it.placed.map((i, j) => '<button class="chip2" data-a="unplace" data-v="' + j + '">' + esc(q.w[i]) + '</button>').join(' ') : '<span class="muted">ここに語を並べよう(タップで入れる・もう一度タップでもどす)</span>';
  $('#pool').innerHTML = it.pool.map(i => '<button class="chip2' + (it.placed.includes(i) ? ' used' : '') + '" data-a="place" data-v="' + i + '">' + esc(q.w[i]) + '</button>').join('');
  $('#sub').disabled = it.placed.length !== q.w.length;
}
/* 採点 */
const norm = s => String(s).normalize('NFKC').toLowerCase().replace(/[\s　]+/g, '').replace(/[。．.、,!！?？]+$/g, '');
const kana = s => s.replace(/[ァ-ン]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
const gcd = (a, b) => b ? gcd(b, a % b) : a;
function parseNum(s) {
  s = String(s).normalize('NFKC').replace(/[−ー―‐–]/g, '-').replace(/\s+/g, '');
  const m = /^(-?)(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(s); if (!m) return null;
  const fr = t => { const p = t.split('.'); return p.length === 1 ? [+t, 1] : [+(p[0] + p[1]), Math.pow(10, p[1].length)]; };
  const a = fr(m[2]), b = m[3] ? fr(m[3]) : [1, 1]; if (b[0] === 0) return null;
  let n = a[0] * b[1], d = a[1] * b[0]; if (m[1]) n = -n; const g = gcd(Math.abs(n), d) || 1; return [n / g, d / g];
}
function judge(it, resp) {
  const q = it.q;
  if (q.t === 'c' || q.t === 'l') return it.perm[resp] === q.a;
  if (q.t === 'tf') return !!resp === q.a;
  if (q.t === 'n') { const a = parseNum(q.a), b = parseNum(resp); return !!(a && b && a[0] === b[0] && a[1] === b[1]); }
  if (q.t === 'i') { const r = kana(norm(resp)); return q.a.some(x => kana(norm(x)) === r); }
  if (q.t === 's') { const r = it.placed.map(i => q.w[i]).join(' ').toLowerCase(); return [q.a].concat(q.alt || []).some(x => x.toLowerCase().replace(/\s+/g, ' ').trim() === r); }
  return false;
}
function correctText(it) {
  const q = it.q;
  if (q.t === 'c' || q.t === 'l') return q.o[q.a];
  if (q.t === 'tf') return q.a ? '○' : '×';
  if (q.t === 'n') return (q.ad || q.a.replace('-', '−')) + (q.u ? ' ' + q.u : '');
  if (q.t === 'i') return q.a[0];
  if (q.t === 's') return q.a;
  return '';
}
function answerWith(resp) {
  const it = Q.items[Q.i]; if (it.done) return; const q = it.q;
  const ok = judge(it, resp); it.done = true; it.ok = ok; it.resp = resp; it.sec = Math.round((Date.now() - it.t1) / 1000);
  markResult(it.qid, ok); save();
  if (Q.kind === 'mock') { setTimeout(() => { if (Q && Q.kind === 'mock' && Q.items[Q.i] === it) nextQ(); }, 180); return; }
  if (q.t === 'c' || q.t === 'l') { const bs = document.querySelectorAll('#opts .opt'); bs.forEach((b, j) => { b.disabled = true; if (it.perm[j] === q.a) b.classList.add('ok'); else if (j === resp) b.classList.add('ng'); else b.classList.add('dim'); }); }
  if (q.t === 'tf') { document.querySelectorAll('#opts .opt').forEach(b => { b.disabled = true; const v = b.dataset.v === '1'; if (v === q.a) b.classList.add('ok'); else if (v === !!resp) b.classList.add('ng'); else b.classList.add('dim'); }); }
  if (q.t === 'n') { $('#ans').classList.add(ok ? 'ok' : 'ng'); document.querySelectorAll('#keys .key').forEach(b => b.disabled = true); }
  if (q.t === 'i') { const t = $('#txt'); t.disabled = true; t.style.borderColor = ok ? 'var(--ok)' : 'var(--ng)'; $('#sub').hidden = true; }
  if (q.t === 's') { $('#tray').classList.add(ok ? 'ok' : 'ng'); $('#sub').hidden = true; document.querySelectorAll('#pool .chip2,#tray .chip2').forEach(b => b.disabled = true); }
  const last = Q.i === Q.items.length - 1;
  $('#fb').innerHTML = '<div class="fb ' + (ok ? 'ok' : 'ng') + '"><div class="h">' + (ok ? '⭕ せいかい!' : '❌ ざんねん') + '</div>' + (ok ? '' : '<div>正解: <span class="ca">' + fmt(correctText(it)) + '</span></div>') + '<div style="margin-top:4px">' + fmt(q.e) + '</div></div>' +
    '<button class="btn block sj" data-a="next">' + (last ? '結果を見る' : 'つぎへ ▶') + '</button>';
  $('#fb').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function nextQ() {
  if (Q.i < Q.items.length - 1) { Q.i++; speechCancel(); render(); window.scrollTo(0, 0); } else finish();
}
function finish() {
  speechCancel(); clearInterval(tick);
  if (Q.kind === 'mock') Q.items.forEach(it => { if (!it.done) { it.done = true; it.ok = false; markResult(it.qid, false); } });
  const t = today(), items = Q.items, nNew = items.filter(i => !i.review).length;
  const okAll = items.filter(i => i.ok).length, okNew = items.filter(i => !i.review && i.ok).length;
  const sec = clamp(Math.round((Date.now() - Q.t0) / 1000), 5, 1500);
  const was5 = fullDay(t); const lg = logOf(t);
  lg.sec += sec; lg.q += items.length; lg.ok += okAll;
  if (Q.kind === 'lesson') {
    const d = S.done[Q.lid] || { n: 0, best: 0 };
    S.done[Q.lid] = { n: d.n + 1, best: Math.max(d.best, okNew), last: t, ok: okNew };
    lg.s[Q.s] = (lg.s[Q.s] || 0) + 1;
    (lg.l = lg.l || []).push(Q.lid);
  }
  let score = null, prev = null;
  if (Q.kind === 'mock') {
    score = Math.round(okAll / items.length * 100);
    const pm = S.mocks.filter(x => x.k === Q.s && x.id === Q.mock.id); prev = pm.length ? pm[pm.length - 1] : null;
    S.mocks.push({ day: t, k: Q.s, id: Q.mock.id, title: Q.mock.title, score, ok: okAll, n: items.length, sec });
  }
  save();
  Q.res = { sec, okAll, okNew, nNew, total: items.length, clear5: Q.kind === 'lesson' && !was5 && fullDay(t), score, prev };
  ui.view = 'result'; document.body.classList.add('quizmode'); render(); window.scrollTo(0, 0);
}
function vResult() {
  const r = Q.res, k = Q.s; const bad = Q.items.filter(i => !i.ok);
  const msg = r.okAll === r.total ? '全問せいかい!パーフェクト✨' : r.okAll / r.total >= 0.7 ? 'いいぞ!この調子' : 'まちがいは「伸びしろ」。解説を読んでおこう';
  let h = '<div class="s-' + k + '">' + (r.clear5 ? '<div class="card" style="text-align:center"><div class="celebrate">🎉 5教科クリア! 🎉</div><b>今日の5教科がそろいました。連続 ' + streak() + '日!</b></div>' : '') +
    '<div class="card"><div class="muted" style="text-align:center">' + (Q.kind === 'lesson' ? SUBJ[k].name + ' ・ ' + esc(LM.get(Q.lid).title) : Q.kind === 'mock' ? '📝 ' + SUBJ[k].name + ' 模試 ・ ' + esc(Q.mock.title) : 'まちがい練習') + '</div>' +
    (Q.kind === 'mock' ? '<div class="score" style="color:var(--c)">' + r.score + '<span style="font-size:22px"> 点</span></div><div class="muted" style="text-align:center">' + r.total + '問中 ' + r.okAll + '問せいかい(100点満点)' + (r.prev ? ' ・ 前回 ' + r.prev.score + '点' + (r.score > r.prev.score ? '(+' + (r.score - r.prev.score) + ')' : r.score < r.prev.score ? '(' + (r.score - r.prev.score) + ')' : '') : '') + '</div>' : '<div class="score" style="color:var(--c)">' + r.okAll + '<span style="font-size:22px"> / ' + r.total + '問</span></div>') +
    '<div style="text-align:center;font-weight:800">' + msg + '</div><div class="muted" style="text-align:center;margin-top:4px">' + Math.floor(r.sec / 60) + '分' + (r.sec % 60) + '秒</div></div>';
  if (Q.kind === 'mock') {
    const us = []; Q.items.forEach(i => { let u = us.find(x => x.u === i.L.unit); if (!u) { u = { u: i.L.unit, n: 0, ok: 0 }; us.push(u); } u.n++; if (i.ok) u.ok++; });
    h += '<h2>単元ごとの結果</h2><div class="card">' + us.map(u => '<div class="sbar"><span class="nm" style="width:auto;flex:1;font-size:13px;color:var(--ink)">' + esc(u.u) + '</span><span class="nn" style="width:46px;color:' + (u.ok === u.n ? 'var(--ok)' : u.ok / u.n < 0.5 ? 'var(--ng)' : 'var(--sub)') + '">' + u.ok + '/' + u.n + '</span></div>').join('') + '</div>';
    const wl = []; bad.forEach(i => { if (!wl.includes(i.L)) wl.push(i.L); });
    if (wl.length) h += '<h2>もう一度やるとよい回</h2><div class="card">' + wl.slice(0, 8).map(L => '<button class="lrow s-' + k + '" style="border:0;border-bottom:1px solid var(--line)" data-a="open" data-v="' + L.id + '"><span class="tag sj">' + (+L.id.slice(3)) + '回</span><span class="tt">' + esc(L.title) + '</span><span class="st">▶</span></button>').join('') + '</div>';
  }
  if (bad.length) { h += '<h2>まちがえた問題(次の復習で出ます)</h2><div class="card">' + bad.map(i => '<div class="rline"><span class="m" style="color:var(--ng)">✕</span><div style="min-width:0"><div>' + fmt(i.q.q.length > 140 ? i.q.q.slice(0, 140) + '…' : i.q.q) + '</div><div style="margin-top:3px"><b>正解:</b> ' + fmt(correctText(i)) + '</div><details style="margin-top:4px"><summary class="muted" style="cursor:pointer">くわしい解説を読む</summary><div style="margin-top:4px;font-size:14px;line-height:1.7">' + fmt(i.q.e) + '</div></details></div></div>').join('') + '</div>'; }
  h += '<div class="card">';
  if (Q.kind === 'lesson') {
    const rest = ORDER.filter(x => x !== k && subjToday(x) === 0 && nextLesson(x));
    if (rest.length) { const x = rest[0], nl = nextLesson(x); h += '<div class="s-' + x + '" style="margin-bottom:8px"><button class="btn block sj" data-a="open" data-v="' + nl.id + '">きょうの つぎの教科へ ▶ ' + SUBJ[x].icon + SUBJ[x].name + '(あと' + rest.length + '教科)</button></div>'; }
    const nx = nextLesson(k); if (nx) h += '<button class="btn block ghost" data-a="open" data-v="' + nx.id + '" style="margin-bottom:8px">' + SUBJ[k].name + 'をもう1回(' + esc(nx.title) + ')</button>';
  }
  if (Q.kind === 'mock') h += '<button class="btn block ghost" data-a="mock" data-v="' + k + ':' + Q.mock.id + '" style="margin-bottom:8px">もう一度この模試をやる</button>';
  h += '<button class="btn block ghost" data-a="home">ホームにもどる</button></div></div>';
  return h;
}

/* ---------- 動画(YouTube『とある男が授業をしてみた』) ---------- */
const CHV = typeof VIDEOS !== 'undefined' ? VIDEOS : null;
const plUrl = id => 'https://www.youtube.com/playlist?list=' + id;
const cleanT = t => t.replace(/[()（）~〜.・?？]/g, ' ').replace(/[①-⑩]/g, '').replace(/\s+/g, ' ').trim();
const ytAll = q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
const ext = (href, label, cls) => '<a class="btn sm ' + (cls || 'ghost') + ' vl" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
function vidCard(L) {
  if (!CHV) return '';
  const ids = CHV.les[L.id] || [], k = L.s, q = cleanT(L.title);
  let h = '<div class="card"><div class="qlab" style="color:var(--g)">🎬 動画で見る(YouTube「' + esc(CHV.ch.name) + '」)</div>';
  if (ids.length) h += '<div class="vls">' + ids.map(id => ext(plUrl(id), '▶ ' + esc(CHV.pl[id].t) + (CHV.pl[id].n ? '(全' + CHV.pl[id].n + '本)' : ''))).join('') + '</div>';
  h += '<div class="vls">' + ext(CHV.ch.search + encodeURIComponent(q), '🔎 チャンネル内で「' + esc(q.slice(0, 14)) + '」を探す') + ext(ytAll('中1 ' + SUBJ[k].name + ' ' + q), '🌐 YouTube全体で探す') + '</div>' +
    '<div class="muted small" style="margin-top:6px">YouTubeが開きます(通信が必要)。見たあとに、この回の6問をやると身につきます。</div></div>';
  return h;
}
function vVideo() {
  if (!CHV) return '<div class="card">動画データがありません</div>';
  const k = ui.vsub || 'mth';
  let h = '<div class="card hero"><div style="font-size:19px;font-weight:900">🎬 動画で復習</div><div class="muted">「' + esc(CHV.ch.name) + '」(中学生向けの授業・全教科)の中1の再生リスト。見たい教科・章をえらぼう。</div>' +
    '<div class="row" style="margin-top:10px"><a class="btn sm" style="background:#fff;color:var(--g)" href="' + esc(CHV.ch.url) + '" target="_blank" rel="noopener noreferrer">チャンネルを開く</a><a class="btn sm" style="background:rgba(255,255,255,.2)" href="' + esc(CHV.ch.all) + '" target="_blank" rel="noopener noreferrer">再生リスト一覧</a></div></div>';
  h += '<div class="card"><div class="row"><input id="vsq" class="txtin" style="margin:0" placeholder="単元で探す(例:比例)" autocomplete="off"><button class="btn sm" data-a="vsearch" style="flex:none">探す</button></div><div class="muted small" style="margin-top:6px">チャンネルの中だけを検索します。</div></div>';
  h += '<div class="seg">' + ORDER.map(x => '<button class="s-' + x + (x === k ? ' on' : '') + '" data-a="vsub" data-v="' + x + '">' + SUBJ[x].icon + SUBJ[x].name + '</button>').join('') + '</div>';
  CHV.subj[k].forEach(g => {
    h += '<div class="card s-' + k + '"><h3 style="color:var(--c)">' + esc(g[0]) + '</h3>' + g[1].map(id => '<a class="lrow vrow" href="' + esc(plUrl(id)) + '" target="_blank" rel="noopener noreferrer"><span class="vplay" style="background:var(--c)">▶</span><span class="tt">' + esc(CHV.pl[id].t) + '</span><span class="st">' + (CHV.pl[id].n ? '全' + CHV.pl[id].n + '本 ' : '') + '見る ›</span></a>').join('') + '</div>';
  });
  h += '<div class="card"><div class="muted small">国語・理科の一部は、再生リストに合う授業がありません。そんなときは上の検索や、各回の「YouTube全体で探す」を使ってね。</div>' + ext(ytAll('中1 ' + SUBJ[k].name + ' 総復習'), '🌐 「中1 ' + SUBJ[k].name + ' 総復習」をYouTubeで探す') + '</div>';
  return h;
}

/* ---------- 模試(まとめテスト) ---------- */
const MOCKS = [
  { id: 'm1', title: '第1回 前半(1〜20回)', a: 0, b: 20 },
  { id: 'm2', title: '第2回 中盤(21〜40回)', a: 20, b: 40 },
  { id: 'm3', title: '第3回 後半(41〜60回)', a: 40, b: 60 },
  { id: 'all', title: '総合テスト(全範囲・毎回ちがう問題)', rand: true }
];
const MOCK_MIN = 20;
function hsh(t) { let h = 7; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
function mockItems(k, m) {
  const ls = DB[k].lessons; let picks;
  if (m.rand) picks = shuffle(ls).slice(0, 20).sort((a, b) => a.id < b.id ? -1 : 1).map(L => ({ L, i: Math.floor(Math.random() * L.qs.length) }));
  else picks = ls.slice(m.a, m.b).map(L => ({ L, i: hsh(L.id + m.id) % L.qs.length }));
  return picks.map(p => ({ qid: p.L.id + '-' + (p.i + 1), q: p.L.qs[p.i], s: k, L: p.L, review: false }));
}
function startMock(k, id) {
  const m = MOCKS.find(x => x.id === id), items = mockItems(k, m);
  if (!items.length) { toast('準備中です'); return; }
  Q = { kind: 'mock', mock: m, s: k, items, i: 0, t0: Date.now(), end: Date.now() + MOCK_MIN * 60000 };
  ui.view = 'quiz'; document.body.classList.add('quizmode'); render(); window.scrollTo(0, 0);
  clearInterval(tick);
  tick = setInterval(() => {
    if (!Q || Q.kind !== 'mock' || ui.view !== 'quiz') { clearInterval(tick); return; }
    const rem = Math.max(0, Math.round((Q.end - Date.now()) / 1000)), el = $('#mtimer');
    if (el) el.textContent = Math.floor(rem / 60) + ':' + String(rem % 60).padStart(2, '0');
    if (rem === 0) { toast('時間です。ここまでの答えで採点します'); finish(); }
  }, 1000);
}
function vMock() {
  let h = '<div class="card hero"><div style="font-size:19px;font-weight:900">📝 模試(まとめテスト)</div><div class="muted">各教科の全範囲(60回)から、1回に1問ずつ集めた <b>20問・20分・100点満点</b> の時間つきテスト。答えは最後にまとめて採点。まちがえた問題は、まちがいノートに入ります。</div></div>';
  h += '<div class="card" style="background:#fff7dc;border-color:#e3c46a"><b>おすすめの使い方</b><div class="small" style="margin-top:4px">その範囲の回をやったあとに受けると、実力がわかる。週末に1教科ずつ、または、12月末・1月末・2月中旬に全教科を受けよう。</div></div>';
  ORDER.forEach(k => {
    h += '<h2>' + SUBJ[k].icon + ' ' + SUBJ[k].name + '</h2>';
    MOCKS.forEach(m => {
      const ds = S.mocks.filter(x => x.k === k && x.id === m.id), last = ds[ds.length - 1], best = ds.length ? Math.max(...ds.map(x => x.score)) : null;
      const n = m.rand ? Math.min(20, DB[k].lessons.length) : DB[k].lessons.slice(m.a, m.b).length;
      h += '<div class="card s-' + k + '"><div class="row"><div class="grow"><h3 style="font-size:15px">' + esc(m.title) + '</h3><div class="muted small">' + n + '問・' + MOCK_MIN + '分' + (last ? ' ・ 前回 <b>' + last.score + '点</b>(' + md(last.day) + ')' + (best !== last.score ? ' ・ 最高 ' + best + '点' : '') : ' ・ まだ未受験') + '</div></div><button class="btn sm sj" data-a="mock" data-v="' + k + ':' + m.id + '">' + (last ? 'もう一度' : '解く') + '</button></div></div>';
    });
  });
  return h;
}

/* ---------- 参考書(要点まとめ) ---------- */
function vRef() {
  const k = ui.rsub || 'mth', q = (ui.rq || '').trim();
  let h = '<div class="card hero"><div style="font-size:19px;font-weight:900">📖 参考書(要点まとめ)</div><div class="muted">全60回の「要点」を教科ごとにまとめたもの。テスト前の見直しに。回のタイトルをおすと、その要点が開きます。</div></div>';
  h += '<div class="card"><div class="row"><input id="rq" class="txtin" style="margin:0" placeholder="ことばで探す(例:比例)" value="' + esc(q) + '" autocomplete="off"><button class="btn sm" data-a="rsearch" style="flex:none">探す</button></div></div>';
  h += '<div class="seg">' + ORDER.map(x => '<button class="s-' + x + (x === k ? ' on' : '') + '" data-a="rsub" data-v="' + x + '">' + SUBJ[x].icon + SUBJ[x].name + '</button>').join('') + '</div>';
  const units = []; DB[k].lessons.forEach(L => {
    if (q && !(L.title + ' ' + L.point + ' ' + L.unit).includes(q)) return;
    let u = units.find(x => x.u === L.unit); if (!u) { u = { u: L.unit, ls: [] }; units.push(u); } u.ls.push(L);
  });
  if (!units.length) h += '<div class="card muted">「' + esc(q) + '」に合う回は、' + SUBJ[k].name + 'にはありません。ほかの教科も見てね。</div>';
  units.forEach(u => {
    h += '<details class="unit s-' + k + '"' + (q ? ' open' : '') + '><summary><span>' + esc(u.u) + '</span><span class="cnt">' + u.ls.length + '回</span></summary>';
    u.ls.forEach(L => { h += '<details class="rf"><summary>第' + (+L.id.slice(3)) + '回 ' + esc(L.title) + (S.done[L.id] ? ' <span class="tag" style="background:var(--ok)">✓</span>' : '') + '</summary><div class="point" style="margin:6px 0">' + fmt(L.point) + '</div><button class="btn sm sj" data-a="open" data-v="' + L.id + '" style="margin-bottom:10px">この回の問題をやる</button></details>'; });
    h += '</details>';
  });
  return h;
}

/* ---------- まちがいノート ---------- */
function vNote() {
  const all = wrongList(), due = dueWrong(null, 999).length;
  let h = '<div class="card hero"><div class="row"><div class="grow"><div style="font-size:19px;font-weight:900">📝 まちがいノート</div><div class="muted">まちがえた問題は、1・3・7・14・30日後にもう一度出ます。連続で正解すると卒業。</div></div><div class="big-num">' + all.length + '<small style="font-size:14px">問</small></div></div>' +
    '<button class="btn block acc" style="margin-top:12px" data-a="review" data-v="">▶ 今日の復習をする(最大8問' + (due ? '・期限のもの ' + due + '問' : '') + ')</button></div>';
  ORDER.forEach(k => {
    const ids = wrongList(k), dd = dueWrong(k, 999).length;
    h += '<div class="card s-' + k + '"><div class="row"><div class="grow"><h3 style="color:var(--c)">' + SUBJ[k].icon + ' ' + SUBJ[k].name + '</h3><div class="muted">' + ids.length + '問' + (dd ? '(今日の復習 ' + dd + '問)' : '') + '</div></div>' +
      (ids.length ? '<button class="btn sm sj" data-a="review" data-v="' + k + '">練習</button>' : '<span class="muted">なし ✓</span>') + '</div>';
    if (ids.length) h += '<details style="margin-top:8px"><summary class="muted" style="cursor:pointer">問題をみる</summary>' + ids.slice(0, 40).map(id => { const g = getQ(id); return '<div class="rline"><span class="m">・</span><div><div style="font-size:13px">' + esc(g.q.q.replace(/\n/g, ' ').slice(0, 60)) + '</div><div class="muted small">' + esc(g.L.title) + '</div></div></div>'; }).join('') + '</details>';
    h += '</div>';
  });
  return h;
}

/* ---------- きろく ---------- */
function vRecord() {
  const t = today(), start = S.start, goal = parseDay(S.goal);
  const fulls = Object.keys(S.log).filter(d => fullDay(+d)).length;
  const lt = logOf(t); const secAll = Object.values(S.log).reduce((n, l) => n + l.sec, 0);
  const qAll = Object.values(S.log).reduce((n, l) => n + l.q, 0), okAll = Object.values(S.log).reduce((n, l) => n + l.ok, 0);
  let h = '<div class="stat3"><div class="st"><b>' + Math.round(lt.sec / 60) + '分</b><span>きょうの時間</span></div><div class="st"><b>' + fulls + '日</b><span>5教科そろった日</span></div><div class="st"><b>' + streak() + '日</b><span>連続</span></div></div>';
  h += '<h2>カレンダー(' + md(start) + '〜' + md(goal) + ')</h2><div class="card"><table class="cal"><tr><th></th>' + ['月', '火', '水', '木', '金', '土', '日'].map(x => '<th>' + x + '</th>').join('') + '</tr>';
  const first = start - ((dow(start) + 6) % 7); const end = Math.max(goal, t);
  for (let w = first; w <= end; w += 7) {
    let lab = ''; if (w === first) lab = (new Date(start * DAY).getUTCMonth() + 1) + '月'; else for (let i = 0; i < 7; i++) { const d = new Date((w + i) * DAY); if (d.getUTCDate() === 1) { lab = (d.getUTCMonth() + 1) + '月'; break; } }
    h += '<tr><td class="out mlabel" style="font-size:10px">' + lab + '</td>';
    for (let i = 0; i < 7; i++) {
      const d = w + i, inr = d >= start && d <= end; const dd = new Date(d * DAY).getUTCDate();
      if (!inr) { h += '<td class="out"></td>'; continue; }
      const c = dayCount(d); const fut = d > t;
      h += '<td class="' + (fut ? 'f' : 'l' + c) + (d === t ? ' today' : '') + (ui.selDay === d ? ' sel' : '') + '"' + (fut ? '' : ' data-a="day" data-v="' + d + '"') + '>' + dd + '</td>';
    }
    h += '</tr>';
  }
  h += '</table><div class="legend">0<i style="background:#eef1f0"></i><i style="background:#cdeadf"></i><i style="background:#a5dcc8"></i><i style="background:#73c4a6"></i><i style="background:#3fa985"></i><i style="background:#0f6b5c"></i>5教科(色が濃いほど たくさん)</div>';
  const sd = ui.selDay; if (sd) { const l = S.log[sd]; h += '<div style="margin-top:10px;border-top:1px solid var(--line);padding-top:8px"><b>' + md(sd) + '(' + WD[dow(sd)] + ')</b> ' + (l ? ORDER.map(k => (l.s[k] ? '<span class="tag sj s-' + k + '">' + SUBJ[k].name + '</span>' : '')).join(' ') + '<div class="muted">' + Math.round(l.sec / 60) + '分 ・ ' + l.q + '問中 ' + l.ok + '問せいかい</div>' : '<span class="muted">この日は記録なし</span>') + '</div>'; }
  h += '</div><h2>教科ごとの様子</h2><div class="card">';
  ORDER.forEach(k => {
    const ls = DB[k].lessons.filter(L => S.done[L.id]); const avg = ls.length ? Math.round(ls.reduce((n, L) => n + S.done[L.id].best, 0) / ls.length / 6 * 100) : null;
    h += '<div class="sbar s-' + k + '"><span class="nm">' + SUBJ[k].name + '</span><div class="bar"><i style="width:' + (ls.length / 60 * 100) + '%"></i></div><span class="nn">' + ls.length + '回' + (avg !== null ? ' ・' + avg + '%' : '') + '</span></div>';
  });
  h += '<div class="muted small">% = 各回の最高点の平均(正答率の目安)。通算 ' + qAll + '問中 ' + okAll + '問せいかい' + (qAll ? '(' + Math.round(okAll / qAll * 100) + '%)' : '') + ' ・ 勉強時間 ' + Math.round(secAll / 60) + '分</div></div>';
  const days14 = []; for (let d = t - 13; d <= t; d++) days14.push(d);
  const mx = Math.max(30, ...days14.map(d => Math.round(((S.log[d] || {}).sec || 0) / 60)));
  h += '<h2>勉強時間(直近14日・分)</h2><div class="card"><div class="bars14">' + days14.map(d => { const m = Math.round(((S.log[d] || {}).sec || 0) / 60); return '<div class="b14"><span>' + (m || '') + '</span><i style="height:' + Math.max(m ? 3 : 0, m / mx * 100) + '%"></i><em>' + new Date(d * DAY).getUTCDate() + '</em></div>'; }).join('') + '</div><div class="muted small" style="margin-top:6px">1日の目安は 25〜50分(5教科×5〜10分)。</div></div>';
  h += '<h2>模試(まとめテスト)の得点</h2><div class="card">' + (S.mocks.length ? S.mocks.slice(-10).reverse().map(m => '<div class="sbar s-' + m.k + '"><span class="nm" style="width:54px">' + SUBJ[m.k].name + '</span><div class="bar"><i style="width:' + m.score + '%"></i></div><span class="nn" style="width:96px">' + m.score + '点 ' + md(m.day) + '</span></div>').join('') + '<div class="muted small">' + esc(S.mocks[S.mocks.length - 1].title) + ' が最新</div>' : '<div class="muted">まだ受けていません。「模試」タブから受けられます。</div>') + '</div>';
  h += '<h2>学校のテストの点数を記録</h2><div class="card"><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label class="f">教科<select id="rSub">' + ORDER.map(k => '<option value="' + k + '">' + SUBJ[k].name + '</option>').join('') + '</select></label><label class="f">テストの名前<input id="rName" placeholder="例:期末テスト"></label><label class="f">点数<input id="rScore" type="number" inputmode="numeric" placeholder="例:78"></label><label class="f">満点<input id="rMax" type="number" inputmode="numeric" value="100"></label></div><button class="btn block ghost" data-a="realsave">記録する</button>' +
    (S.real.length ? '<div style="margin-top:10px">' + S.real.slice(-8).reverse().map((r, j) => '<div class="rline"><span class="m" style="width:auto">' + md(r.day) + '</span><div class="grow">' + SUBJ[r.k].name + ' ' + esc(r.name || '') + ' <b>' + r.score + '/' + r.max + '</b></div><button class="btn sm ghost" data-a="realdel" data-v="' + (S.real.length - 1 - j) + '" style="min-height:28px;padding:2px 10px">消す</button></div>').join('') + '</div>' : '') + '</div>';
  const weak = []; ORDER.forEach(k => DB[k].lessons.forEach(L => { const d = S.done[L.id]; if (d && d.best <= 3) weak.push(L); }));
  h += '<h2>もう一度やりたい回(最高点3以下)</h2><div class="card">' + (weak.length ? weak.slice(0, 12).map(L => '<button class="lrow s-' + L.s + '" style="border:0;border-bottom:1px solid var(--line)" data-a="open" data-v="' + L.id + '"><span class="tag sj">' + SUBJ[L.s].name + '</span><span class="tt">' + esc(L.title) + '</span><span class="st r">' + S.done[L.id].best + '/6</span></button>').join('') : '<div class="muted">まだありません。</div>') + '</div>';
  h += '<div class="card"><button class="btn block ghost" data-a="copyrep">📋 今日の報告をコピー(LINE用)</button><button class="btn block ghost" style="margin-top:8px" data-a="settings">⚙ バックアップ・設定</button></div>';
  return h;
}

/* ---------- 設定・バックアップ ---------- */
function openSettings() {
  const o = $('#overlay'); o.hidden = false;
  o.innerHTML = '<div class="sheet"><h3>⚙ 設定とバックアップ</h3>' +
    '<div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label class="f">はじめた日<input type="date" id="stStart" value="' + dayStr(S.start) + '"></label><label class="f">ゴールの日<input type="date" id="stGoal" value="' + S.goal + '"></label></div>' +
    '<button class="btn block" data-a="stsave">日付を保存</button>' +
    '<h3 style="margin-top:16px">バックアップ</h3><div class="muted" style="margin-bottom:6px">機種変更・ブラウザのデータ削除の前にコピーして、メモなどに貼っておく。復元は下の欄にはって「復元」。</div>' +
    '<button class="btn block ghost" data-a="backup">記録をコピー</button><textarea id="stText" placeholder="ここにバックアップをはりつけて「復元」"></textarea><button class="btn block ghost" data-a="restore" style="margin-top:6px">復元する</button>' +
    '<button class="btn block ng" style="margin-top:14px" data-a="reset">すべて消して最初から</button>' +
    '<button class="btn block ghost" style="margin-top:8px" data-a="closeov">とじる</button></div>';
}
function copyText(txt, okMsg) {
  const fb = () => { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(okMsg); } catch (e) { toast('コピーできませんでした'); } ta.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => toast(okMsg), fb); else fb();
}
function report() {
  const t = today(), l = S.log[t] || { s: {}, sec: 0, q: 0, ok: 0 }, dn = ORDER.reduce((n, k) => n + doneCount(k), 0), tot = NTOTAL();
  return '【中1ふくしゅう ' + md(t) + '(' + WD[dow(t)] + ')】\n' + ORDER.map(k => (l.s[k] ? '✅' : '⬜') + SUBJ[k].name).join(' ') + '\n今日 ' + dayCount(t) + '/5教科・' + Math.round(l.sec / 60) + '分・' + l.q + '問中' + l.ok + '問せいかい\n全体 ' + dn + '/' + tot + '回(' + Math.round(dn / tot * 100) + '%)・連続' + streak() + '日';
}

/* ---------- 音声(英語リスニング) ---------- */
function say(t) {
  if (!('speechSynthesis' in window)) { toast('この端末は読み上げに対応していません。「文字で見る」を使ってね'); return; }
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = 0.85; const vs = speechSynthesis.getVoices(); const v = vs.find(x => /^en[-_]US/i.test(x.lang)) || vs.find(x => /^en/i.test(x.lang)); if (v) u.voice = v; speechSynthesis.speak(u); } catch (e) { }
}
function speechCancel() { try { speechSynthesis.cancel(); } catch (e) { } }

/* ---------- 操作 ---------- */
function act(a, v, el) {
  switch (a) {
    case 'tab': setTab(v); break;
    case 'sub': ui.sub = v; render(); break;
    case 'vsub': ui.vsub = v; render(); break;
    case 'vgo': ui.vsub = v; setTab('video'); break;
    case 'note': ui.sub = 'note'; setTab('learn'); break;
    case 'mock': { const p = v.split(':'); startMock(p[0], p[1]); break; }
    case 'skip': { const it = Q.items[Q.i]; if (it.done) break; it.done = true; it.ok = false; markResult(it.qid, false); save(); nextQ(); break; }
    case 'rsub': ui.rsub = v; render(); break;
    case 'rsearch': ui.rq = ($('#rq').value || '').trim(); render(); break;
    case 'realsave': { const sc = parseFloat($('#rScore').value), mxv = parseFloat($('#rMax').value) || 100; if (isNaN(sc) || sc < 0 || sc > mxv) { toast('点数を入れてね'); break; } S.real.push({ day: today(), k: $('#rSub').value, name: $('#rName').value.trim(), score: sc, max: mxv }); save(); render(); toast('記録しました'); break; }
    case 'realdel': S.real.splice(+v, 1); save(); render(); break;
    case 'vsearch': { const q = ($('#vsq').value || '').trim(); if (!q) { toast('探したい単元を入れてね'); break; } const a = document.createElement('a'); a.href = CHV.ch.search + encodeURIComponent(q); a.target = '_blank'; a.rel = 'noopener noreferrer'; document.body.appendChild(a); a.click(); a.remove(); break; }
    case 'open': ui.lid = v; ui.view = 'intro'; Q = null; document.body.classList.remove('quizmode'); render(); window.scrollTo(0, 0); break;
    case 'back': ui.view = null; render(); break;
    case 'home': setTab('home'); break;
    case 'start': startLesson(v); break;
    case 'review': startReview(v || null); break;
    case 'quit': if (confirm('ここでやめますか?(この回の記録は残りません)')) { speechCancel(); clearInterval(tick); Q = null; ui.view = null; document.body.classList.remove('quizmode'); render(); } break;
    case 'pick': answerWith(+v); break;
    case 'tf': answerWith(v === '1'); break;
    case 'say': say(Q.items[Q.i].q.say); break;
    case 'showsay': { const e = $('#sayt'); e.hidden = false; e.textContent = Q.items[Q.i].q.say; break; }
    case 'key': { const it = Q.items[Q.i]; if (it.done) break; if (v === '⌫') it.val = it.val.slice(0, -1); else if (it.val.length < 14) it.val += (v === '−' ? '-' : v); updNum(); break; }
    case 'place': { const it = Q.items[Q.i]; if (it.done) break; const i = +v; if (!it.placed.includes(i)) it.placed.push(i); drawS(); break; }
    case 'unplace': { const it = Q.items[Q.i]; if (it.done) break; it.placed.splice(+v, 1); drawS(); break; }
    case 'submit': { const it = Q.items[Q.i]; if (it.done) break; const q = it.q;
      if (q.t === 'n') { if (!it.val) { toast('数を入力してね'); break; } answerWith(it.val); }
      else if (q.t === 'i') { const t = $('#txt').value.trim(); if (!t) { toast('答えを入力してね'); break; } answerWith(t); }
      else if (q.t === 's') { if (it.placed.length === q.w.length) answerWith(it.placed); }
      break; }
    case 'next': nextQ(); break;
    case 'day': ui.selDay = ui.selDay === +v ? null : +v; render(); break;
    case 'copyrep': copyText(report(), '報告をコピーしました。LINEに貼りつけてね'); break;
    case 'settings': openSettings(); break;
    case 'closeov': $('#overlay').hidden = true; break;
    case 'stsave': { const a1 = parseDay($('#stStart').value), g = $('#stGoal').value; if (a1 === null || parseDay(g) === null) { toast('日付を入れてね'); break; } S.start = a1; S.goal = g; save(); $('#overlay').hidden = true; render(); toast('保存しました'); break; }
    case 'backup': copyText(JSON.stringify(S), 'バックアップをコピーしました'); break;
    case 'restore': { try { const s = JSON.parse($('#stText').value); if (!s || s.v !== 1 || !s.done) throw 0; S = s; save(); $('#overlay').hidden = true; render(); toast('復元しました'); } catch (e) { toast('バックアップの形が違います'); } break; }
    case 'reset': if (confirm('記録をすべて消します。よろしいですか?')) { S = defState(); save(); $('#overlay').hidden = true; setTab('home'); toast('最初からになりました'); } break;
  }
}
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; act(el.dataset.a, el.dataset.v, el); });
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) setTab(b.dataset.tab); });
$('#btnSettings').addEventListener('click', openSettings);
$('#overlay').addEventListener('click', e => { if (e.target.id === 'overlay') e.target.hidden = true; });

loadAll().then(() => { render(); }).catch(() => { view().innerHTML = '<div class="card"><h3>データを読み込めませんでした</h3><div class="muted">一度インターネットにつないで、ページをひらき直してください。</div></div>'; });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
