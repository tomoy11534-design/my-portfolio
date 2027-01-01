// 看板・印刷の商品データを、スマレジの商品CSVに合わせて整える（画面とは切り離した計算だけ）
(function (root) {
  'use strict';
  const COLS = ['管理番号', '分類', '素材', 'サイズ', '色', '単価', '税'];
  const HEAD = ['商品ID', '部門ID', '商品コード', '商品名', '税区分', '商品単価', 'サイズ', 'カラー', 'グループコード', '品番'];
  // 素材：お店での言い方 → [そろえる名前, 商品コードの記号]
  const MATERIALS = {
    'アルミ複合板': ['アルミ複合板3mm', 'AP'], 'アルミ複合板3mm': ['アルミ複合板3mm', 'AP'], 'アルポリ': ['アルミ複合板3mm', 'AP'],
    'ターポリン': ['ターポリン', 'TP'], 'ターポ': ['ターポリン', 'TP'],
    '塩ビシート': ['塩ビシート', 'EN'], '塩ビ': ['塩ビシート', 'EN'],
    'コート紙90': ['コート紙90kg', 'CT'], 'コート紙90kg': ['コート紙90kg', 'CT'],
    'ポンジ': ['ポンジ', 'PJ'],
  };
  // 分類 → [部門ID（仮の番号）, 商品コードの頭文字]
  const DEPTS = { '看板': [10, 'KB'], '横断幕': [20, 'MK'], 'ステッカー': [30, 'ST'], 'チラシ': [40, 'CR'], 'のぼり': [50, 'NB'] };
  const PAPER = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841] };
  const COLORS = { '': '', '片面': '-1', '両面': '-2', '白': '-W', '透明': '-C' };
  const TAX = { '税込': 0, '税抜': 1 };
  const PRICE_CHANGE = 0.2; // 今の価格から2割より大きく変わるときは人が見る
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  const norm = (s) => String(s == null ? '' : s).normalize('NFKC').replace(/\s+/g, ' ').trim();
  const matKey = (s) => norm(s).replace(/ /g, '');

  function parseSize(s) {
    const t = norm(s).toUpperCase().replace(/ /g, '');
    if (has(PAPER, t)) return { size: PAPER[t] };
    const m = /^W?(\d+(?:\.\d+)?)(MM|CM|M)?[X×*]H?(\d+(?:\.\d+)?)(MM|CM|M)?$/.exec(t);
    if (!m) return { err: t ? 'サイズが読み取れません' : 'サイズが空欄です' };
    if (m[2] && m[4] && m[2] !== m[4]) return { err: '幅と高さの単位がちがいます' };
    const a = Number(m[1]), b = Number(m[3]);
    let unit = m[4] || m[2];
    if (!(a > 0 && b > 0)) return { err: 'サイズが0になっています' };
    if (!unit) {
      // 単位がなく数字が小さいときは、cm か mm か決められない
      if (Math.min(a, b) < 200) return { err: '単位がありません。cmですか、mmですか', noUnit: [m[1], m[3]] };
      unit = 'MM';
    }
    const k = { MM: 1, CM: 10, M: 1000 }[unit];
    return { size: [Math.round(a * k), Math.round(b * k)] };
  }

  function parsePrice(s) {
    const t = norm(s).replace(/[¥\\,円 ]/g, '');
    return /^\d{1,8}$/.test(t) && Number(t) > 0 ? Number(t) : null;
  }

  /* rows: [{COLS…}] / opt.answers: 行ごとの答え {fix:{列:値}, priceOk, skip}
     opt.current: {商品コード:{id, price}} / opt.materials: 素材の表
     返り値は rows と同じ順・同じ数。state は ok / check / merged / skip のどれか */
  function convert(rows, opt) {
    const { answers = [], current = {}, materials = MATERIALS } = opt || {};
    const res = rows.map((raw, i) => {
      const a = answers[i] || {};
      const r = Object.assign({}, raw, a.fix);
      const o = { i, raw, r, why: [], state: 'check' };
      if (a.skip) { o.state = 'skip'; return o; }
      const dept = norm(r['分類']);
      if (!has(DEPTS, dept)) o.why.push({ type: 'dept', text: dept ? `分類「${dept}」が表にありません` : '分類が空欄です' });
      const mk = matKey(r['素材']);
      if (!has(materials, mk)) o.why.push({ type: 'mat', text: mk ? `素材「${norm(r['素材'])}」が表にありません` : '素材が空欄です' });
      const s = parseSize(r['サイズ']);
      if (s.err) o.why.push({ type: 'size', text: s.err, noUnit: s.noUnit });
      const price = parsePrice(r['単価']);
      if (price === null) o.why.push({ type: 'price', text: norm(r['単価']) ? '価格が読み取れません' : '価格が空欄です' });
      const tax = norm(r['税']);
      if (!has(TAX, tax)) o.why.push({ type: 'tax', text: '税込か税抜かわかりません' });
      const color = norm(r['色']);
      if (!has(COLORS, color)) o.why.push({ type: 'color', text: `色・面「${color}」が表にありません` });
      if (o.why.length) return o;
      const [w, h] = s.size, d = DEPTS[dept], m = materials[mk];
      o.price = price; o.tax = TAX[tax];
      o.code = `${d[1]}-${m[1]}-${w}x${h}${COLORS[color]}`;
      o.name = `${dept} ${m[0]} ${w}×${h}mm${color ? ' ' + color : ''}`;
      if (o.code.length > 20 || o.name.length > 85) { o.why.push({ type: 'long', text: '商品コードか商品名が長すぎます' }); return o; }
      const now = has(current, o.code) ? current[o.code] : null;
      o.now = now;
      o.out = [now ? now.id : '', d[0], o.code, o.name, o.tax, price, `${w}×${h}mm`, color, `${dept}_${m[0]}`, norm(r['管理番号'])];
      o.state = 'ok';
      return o;
    });
    // 同じ商品コードどうしを集めて、まとめるか人に聞くか決める
    const groups = new Map();
    res.filter((o) => o.state === 'ok').forEach((o) => groups.set(o.code, (groups.get(o.code) || []).concat(o)));
    groups.forEach((g) => {
      if (g.some((o) => o.price !== g[0].price || o.tax !== g[0].tax)) {
        g.forEach((o) => { o.state = 'check'; o.why.push({ type: 'conflict', text: '同じ商品で価格がちがいます', group: g.map((x) => x.i) }); });
        return;
      }
      g.slice(1).forEach((o) => { o.state = 'merged'; o.to = g[0].i; });
      const o = g[0];
      const agreed = g.some((x) => (answers[x.i] || {}).priceOk === o.price);
      if (o.now && o.now.price > 0 && !agreed && Math.abs(o.price - o.now.price) / o.now.price > PRICE_CHANGE) {
        o.state = 'check';
        o.why.push({ type: 'change', text: `今の価格 ${o.now.price.toLocaleString('ja-JP')}円 から大きく変わります` });
      }
    });
    return res;
  }

  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    text = text.replace(/^\ufeff/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === '') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (q) throw new Error('「"」が閉じていません');
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((v) => v.trim() !== ''));
  }
  const toCsv = (rows) => rows.map((r) => r.map((v) => { v = String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',') + '\r\n').join('');

  // 文字コード：読むときは自動で見分け、書くときは Shift_JIS にする
  function decode(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('shift_jis').decode(buf); }
  }
  let table = null;
  function encodeSjis(text) {
    if (!table) {
      table = new Map(); const d = new TextDecoder('shift_jis');
      for (let c = 0xa1; c <= 0xdf; c++) table.set(d.decode(new Uint8Array([c])), [c]);
      for (let a = 0x81; a <= 0xfc; a++) {
        if ((a > 0x9f && a < 0xe0) || a === 0xed || a === 0xee || a >= 0xf0 && a <= 0xf9) continue;
        for (let b = 0x40; b <= 0xfc; b++) { if (b === 0x7f) continue; const ch = d.decode(new Uint8Array([a, b])); if (ch.length === 1 && ch !== '\ufffd' && !table.has(ch)) table.set(ch, [a, b]); }
      }
    }
    const out = [], bad = new Set();
    for (const ch of text) { const c = ch.codePointAt(0); if (c < 0x80) out.push(c); else if (table.has(ch)) out.push(...table.get(ch)); else { bad.add(ch); out.push(0x3f); } }
    return { bytes: new Uint8Array(out), bad: [...bad] };
  }

  const api = { COLS, HEAD, MATERIALS, DEPTS, COLORS, PRICE_CHANGE, norm, matKey, parseSize, parsePrice, convert, parseCsv, toCsv, decode, encodeSjis };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Totonoe = api;
})(typeof self !== 'undefined' ? self : this);
