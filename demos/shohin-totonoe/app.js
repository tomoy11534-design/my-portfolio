// 画面の動き（計算は convert.js）
(function () {
  'use strict';
  const T = window.Totonoe, $ = (id) => document.getElementById(id), KEY = 'shohin-totonoe-words';
  let rows = [], answers = [], current = {}, words = load(), tab = 'check', res = [], isSample = false;
  const NAMES = { check: '人が確認', ok: '登録できる', merged: '同じ商品をまとめた', skip: '今回は登録しない' };
  const yen = (n) => n.toLocaleString('ja-JP') + '円';

  function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(words)); } catch (e) { /* 保存できない環境では、開いている間だけ使う */ } }
  // 素材の表は、もとの表に、お店で足した言葉を重ねたもの
  const table = () => Object.assign({}, T.MATERIALS, words);
  function el(tag, props, ...kids) { const e = document.createElement(tag); Object.assign(e, props || {}); e.append(...kids.filter((k) => k != null)); return e; }
  const btn = (text, fn, cls) => el('button', { type: 'button', textContent: text, onclick: fn, className: cls || '' });
  function note(id, text, bad) { $(id).textContent = text; $(id).classList.toggle('bad', !!bad); }

  function start(list, sample) {
    rows = list; answers = []; tab = 'check'; isSample = sample; $('saved').checked = false;
    $('map').hidden = true; $('work').hidden = false; draw();
    $('work').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  function answer(i, change) { const a = answers[i] || {}; answers[i] = Object.assign({}, a, change, { fix: Object.assign({}, a.fix, change.fix) }); draw(true); }

  function draw(move) {
    res = T.convert(rows, { answers, current, materials: table() });
    const n = { check: 0, ok: 0, merged: 0, skip: 0 }; res.forEach((o) => n[o.state]++);
    $('sum').textContent = n.check ? `${rows.length}件のうち、${n.check}件だけ教えてください` : `${rows.length}件の確認が終わりました`;
    $('bar').replaceChildren(...['ok', 'merged', 'check', 'skip'].filter((k) => n[k]).map((k) => { const i = el('i', { className: 's-' + k }); i.style.flexGrow = n[k]; return i; }));
    $('tabs').replaceChildren(...Object.keys(NAMES).map((k) => {
      const b = btn(NAMES[k], () => { tab = k; draw(); $('tab-' + k).focus(); }); b.id = 'tab-' + k; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(k === tab)); b.setAttribute('aria-controls', 'view'); b.append(el('b', { textContent: n[k] })); return b;
    }));
    $('view').setAttribute('aria-labelledby', 'tab-' + tab);
    const list = res.filter((o) => o.state === tab);
    $('view').replaceChildren(...(tab === 'check' ? asks(list) : [plain(list)]));
    drawOut(n); drawWords();
    if (move) $('view').focus({ preventScroll: true });
  }

  // ---- 人が確認するもの ----
  function asks(list) {
    if (!list.length) return [el('p', { textContent: '確認するものはありません。下の「レジ用のCSVを出す」へ進めます。' })];
    return list.map((o) => {
      const dl = el('dl'); T.COLS.slice(1).forEach((c) => dl.append(el('div', {}, el('dt', { textContent: c }), el('dd', { textContent: T.norm(o.r[c]) || '（空欄）' }))));
      const qs = el('div'); o.why.forEach((w, k) => { const q = ask(o, w); if (k) q.style.marginTop = '8px'; qs.append(q); });
      return el('article', { className: 'ask' }, el('div', { className: 'what' }, el('h3', { textContent: o.raw['管理番号'] || `${o.i + 1}行目` }), dl), qs,
        btn('この商品は、今回は登録しない', () => answer(o.i, { skip: true }), 'link'));
    });
  }
  function field(label, value, fn, mode) {
    const input = el('input', { type: 'text', value: value || '' }); input.setAttribute('aria-label', label); input.placeholder = label; if (mode) input.inputMode = mode;
    const f = el('form', {}, input, el('button', { type: 'submit', textContent: '決める' })); f.onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) fn(input.value.trim()); else input.focus(); }; return f;
  }
  function ask(o, w) {
    const c = el('div', { className: 'choices' }), fix = (k, v) => () => answer(o.i, { fix: { [k]: v } });
    if (w.type === 'size') {
      if (w.noUnit) { const [a, b] = w.noUnit; c.append(btn(`cm（${a}×${b}cm）`, fix('サイズ', `${a}×${b}cm`)), btn(`mm（${a}×${b}mm）`, fix('サイズ', `${a}×${b}mm`))); }
      else if (T.norm(o.r['サイズ']).toUpperCase() === 'B5') c.append(btn('B5の紙（182×257mm）', fix('サイズ', '182×257mm')));
      c.append(field('例 900×600mm', '', (v) => answer(o.i, { fix: { サイズ: v } })));
    } else if (w.type === 'price') c.append(field('価格（円）', '', (v) => answer(o.i, { fix: { 単価: v } }), 'numeric'));
    else if (w.type === 'tax') c.append(btn('税込', fix('税', '税込')), btn('税抜', fix('税', '税抜')));
    else if (w.type === 'dept') Object.keys(T.DEPTS).forEach((d) => c.append(btn(d, fix('分類', d))));
    else if (w.type === 'color') Object.keys(T.COLORS).forEach((d) => c.append(btn(d || 'なし', fix('色', d))));
    else if (w.type === 'change') {
      c.append(btn(`${yen(o.price)}に変える`, () => answer(o.i, { priceOk: o.price })));
      // 今の価格のままにする：まとめた行にも同じ価格を入れる
      c.append(btn(`今の${yen(o.now.price)}のまま`, () => { res.filter((x) => x.code === o.code).forEach((x) => setPrice(x.i, o.now.price, o.tax)); draw(true); }));
      c.append(field('ちがう価格（円）', '', (v) => answer(o.i, { fix: { 単価: v } }), 'numeric'));
    } else if (w.type === 'conflict') {
      const seen = new Set(); w.group.forEach((i) => { const x = res[i], k = x.price + '/' + x.tax; if (seen.has(k)) return; seen.add(k);
        c.append(btn(`${yen(x.price)}（${x.tax ? '税抜' : '税込'}・${x.raw['管理番号'] || i + 1 + '行目'}）にそろえる`, () => { w.group.forEach((j) => setPrice(j, x.price, x.tax)); draw(true); })); });
    } else if (w.type === 'mat') material(o, c);
    return el('div', { className: 'q' }, el('p', { textContent: w.text + (w.type === 'conflict' ? `（${w.group.map((i) => res[i].raw['管理番号'] || i + 1 + '行目').join('と')}）` : '') }), c);
  }
  function setPrice(i, price, tax) { const a = answers[i] || {}; answers[i] = Object.assign({}, a, { fix: Object.assign({}, a.fix, { 単価: String(price), 税: tax ? '税抜' : '税込' }) }); }
  function kinds() { const m = new Map(); Object.values(table()).forEach((v) => m.set(v[0], v[1])); return m; }
  function material(o, c) {
    const key = T.matKey(o.r['素材']), learn = (v) => { if (key) { words[key] = v; save(); draw(true); } else answer(o.i, { fix: { 素材: v[0] } }); };
    kinds().forEach((code, name) => c.append(btn(name + 'と同じ', () => learn([name, code]))));
    if (!key) return;
    const code = el('input', { type: 'text', placeholder: '記号 例 SS', maxLength: 3 }); code.setAttribute('aria-label', '商品コードに使う記号（英字2〜3文字）'); code.style.width = '8em';
    const f = el('form', {}, code, el('button', { type: 'submit', textContent: `「${T.norm(o.r['素材'])}」を新しい素材にする` })), msg = el('span'); msg.setAttribute('role', 'alert');
    f.onsubmit = (e) => { e.preventDefault(); const v = T.norm(code.value).toUpperCase();
      if (!/^[A-Z]{2,3}$/.test(v)) { msg.textContent = '英字2〜3文字で入れてください'; code.focus(); return; }
      if ([...kinds().values()].includes(v)) { msg.textContent = `「${v}」はほかの素材で使っています`; code.focus(); return; }
      learn([T.norm(o.r['素材']), v]); };
    c.append(f, msg);
  }

  // ---- 一覧 ----
  function grid(head, body, nums) { const t = el('table', {}, el('thead', {}, el('tr', {}, ...head.map((h, i) => el('th', { textContent: h, className: nums.includes(i) ? 'num' : '' })))), el('tbody', {}, ...body.map((r) => el('tr', {}, ...r.map((v, i) => { const td = el('td', { className: nums.includes(i) ? 'num' : '' }); td.append(v instanceof Node ? v : String(v)); return td; }))))); return el('div', { className: 'scroll' }, t); }
  const back = (o) => (answers[o.i] ? btn('答えを取り消す', () => { answers[o.i] = undefined; draw(true); }, 'link') : '');
  function plain(list) {
    if (!list.length) return el('p', { textContent: 'まだありません。' });
    const id = (o) => o.raw['管理番号'] || `${o.i + 1}行目`;
    if (tab === 'ok') return grid(['番号', '商品名', '価格', '税', '商品コード', '', ''], list.map((o) => [id(o), o.name, yen(o.price), o.tax ? '税抜' : '税込', o.code, o.now ? el('span', { className: 'tag', textContent: '今ある商品を更新' }) : '新しい商品', back(o)]), [2]);
    if (tab === 'merged') return grid(['番号', '元の書き方', 'まとめ先', '価格', ''], list.map((o) => [id(o), `${T.norm(o.raw['素材'])} ${T.norm(o.raw['サイズ'])}`, `${id(res[o.to])}　${o.name}`, yen(o.price), back(o)]), [3]);
    return grid(['番号', '分類', '素材', 'サイズ', '単価', ''], list.map((o) => [id(o), ...['分類', '素材', 'サイズ', '単価'].map((k) => T.norm(o.raw[k])), back(o)]), [4]);
  }

  // ---- 書き出し ----
  function drawOut(n) {
    const ok = res.filter((o) => o.state === 'ok'), up = ok.filter((o) => o.now);
    const kids = [el('p', { textContent: `${ok.length}件を出します（新しい商品 ${ok.length - up.length}件、今ある商品の更新 ${up.length}件）。` + (n.check ? `確認が残っている${n.check}件は入りません。` : '') })];
    if (!Object.keys(current).length) kids.push(el('p', { className: 'note', textContent: '今のレジの商品CSVを入れていないので、全部「新しい商品」になります。すでにある商品が重なっていないか、先に確かめてください。' }));
    if (up.length) kids.push(grid(['更新する商品', '今の価格', '新しい価格'], up.map((o) => [o.name, yen(o.now.price), yen(o.price)]), [1, 2]));
    $('out-body').replaceChildren(...kids); note('out-note', ''); $('dl').disabled = !ok.length || !$('saved').checked;
  }
  $('saved').onchange = () => { $('dl').disabled = !res.some((o) => o.state === 'ok') || !$('saved').checked; };
  $('dl').onclick = () => {
    const out = res.filter((o) => o.state === 'ok').map((o) => o.out), enc = T.encodeSjis(T.toCsv([T.HEAD, ...out]));
    if (enc.bad.length) { note('out-note', `レジで使えない文字があるため、保存していません：${enc.bad.join(' ')}`, true); return; }
    const url = URL.createObjectURL(new Blob([enc.bytes], { type: 'text/csv' })), a = el('a', { href: url, download: 'smaregi-upload.csv' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    note('out-note', `${out.length}件を「smaregi-upload.csv」で保存しました。レジに入れたら、2〜3品の名前と価格を見てください。`);
  };
  function drawWords() {
    $('words-body').replaceChildren(el('p', { className: 'note', textContent: 'お店での言い方を、右の名前にそろえます。確認のときに選んだ言葉は、次からは聞きません。' }),
      grid(['お店での言い方', 'そろえる名前', '記号', ''], Object.entries(table()).map(([k, v]) => [k, v[0], v[1], Object.prototype.hasOwnProperty.call(words, k) ? btn('消す', () => { delete words[k]; save(); draw(); }, 'link') : '']), []));
  }

  // ---- 読みこみ ----
  $('use-sample').onclick = () => { current = SAMPLE.current; note('load-note', '架空の見本データを入れました。'); start(SAMPLE.rows.slice(1).map((r) => Object.fromEntries(T.COLS.map((c, i) => [c, r[i]]))), true); };
  async function read(input) { const f = input.files[0]; input.value = ''; if (!f) return null; if (f.size > 5e6) throw new Error('ファイルが大きすぎます（5MBまで）'); const r = T.parseCsv(T.decode(await f.arrayBuffer())); if (r.length < 2) throw new Error('商品の行が見つかりません'); return { name: f.name, head: r[0].map(T.norm), body: r.slice(1) }; }
  const LIKE = { 管理番号: /管理|番号|品番|ID|コード/i, 分類: /分類|部門|カテゴリ|種類/, 素材: /素材|材質|用紙/, サイズ: /サイズ|寸法|大きさ/, 色: /色|カラー|面/, 単価: /単価|価格|金額|値段/, 税: /税/ };
  $('file').onchange = async (e) => {
    try {
      const d = await read(e.target); if (!d) return;
      if (isSample || !rows.length) { if (current === SAMPLE.current) current = {}; }
      const pick = T.COLS.map((c) => { const k = d.head.indexOf(c); return k >= 0 ? k : d.head.findIndex((h) => LIKE[c].test(h) && !T.COLS.includes(h)); });
      const go = () => { note('load-note', `「${d.name}」の${d.body.length}件を入れました。`); start(d.body.map((r) => Object.fromEntries(T.COLS.map((c, i) => [c, pick[i] < 0 ? '' : r[pick[i]] || '']))), false); };
      if (T.COLS.every((c) => d.head.includes(c))) return go();
      const g = el('div', { className: 'map-grid' });
      T.COLS.forEach((c, i) => { const s = el('select', {}, el('option', { value: -1, textContent: '（この列はない）' }), ...d.head.map((h, k) => el('option', { value: k, textContent: h || `${k + 1}列目` }))); s.value = pick[i]; s.onchange = () => { pick[i] = Number(s.value); }; g.append(el('label', {}, c, s)); });
      $('map').replaceChildren(el('p', { textContent: 'どの列が何にあたるか、選んでください。' }), g, btn('この列で進める', go, 'main')); $('map').hidden = false; $('work').hidden = true; note('load-note', `「${d.name}」を読みました。列の名前がちがいます。`);
    } catch (err) { note('load-note', err.message, true); }
  };
  $('file-now').onchange = async (e) => {
    try {
      const d = await read(e.target); if (!d) return; const [i, c, p] = ['商品ID', '商品コード', '商品単価'].map((h) => d.head.indexOf(h));
      if (i < 0 || c < 0 || p < 0) throw new Error('「商品ID」「商品コード」「商品単価」の列が必要です');
      const m = Object.create(null); let miss = 0; d.body.forEach((r) => { const code = T.norm(r[c]), pr = T.parsePrice(r[p]), id = T.norm(r[i]); if (code && id && pr !== null) m[code] = { id, price: pr }; else miss++; });
      current = m; note('load-note', `今のレジの商品を${Object.keys(m).length}件読みました。` + (miss ? `読めない行が${miss}件あります。` : '')); if (rows.length) { answers = answers.map((a) => a && Object.assign({}, a, { priceOk: undefined })); draw(); }
    } catch (err) { note('load-note', err.message, true); }
  };
})();
