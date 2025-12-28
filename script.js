// script.js
document.addEventListener('DOMContentLoaded', async () => {  
  
  try {
    await authManager.init();
    
    if (!authManager.isAuthenticated()) {
      window.location.href = 'index.html';
      return;
    }
  } catch (error) {
    console.error('Auth error:', error);
    window.location.href = 'index.html';
    return;
  }

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const on = (el, ev, fn, opt) => el && el.addEventListener(ev, fn, opt);
  const setHidden = (el, v) => el && el.setAttribute('aria-hidden', v ? 'true' : 'false');
  const pad2 = n => String(n).padStart(2, '0');
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  let txSeq = 0, billSeq = 0;
  let txCategoryFilter = 'all', billsCategoryFilter = 'all';
  let txRangeFilter = 'last-30', billsRangeFilter = 'last-30';
  let txChart = null, billsChart = null;
  let selectedDocType = null;
  let chatHistory = [];
  let isAiProcessing = false;

  const ui = {
    pageTitle: $('.page-title'),
    menus: $$('.menu'),
    tx: { tall: $('.topbar--tall'), xl: $('.topbar--xl'), recent: $('.topbar--recent'), activity: $('.topbar--activity'), list: $('#activityList'), footer: $('.transactions-footer') },
    bills: { tall: $('.topbar--tall-bills'), xl: $('.topbar--xl-bills'), recent: $('.topbar--recent-bills'), activity: $('.topbar--activity-bills'), list: $('#billsActivityList'), footer: $('.bills-footer') },
    docs: { select: $('.topbar--docs-select'), generate: $('.topbar--docs-generate') },
    aiChat: { section: $('.topbar--ai-chat'), content: $('#aiChatContent'), input: $('#aiChatInput'), form: $('#aiChatForm'), typing: $('#aiChatTyping') },
    learn: { section: $('.topbar--learn-business') },
    scan: { section: $('.topbar--scan-receipt'), uploadArea: $('#scanUploadArea'), fileInput: $('#scanFileInput'), preview: $('#scanPreview'), previewImg: $('#scanPreviewImage'), status: $('#scanStatus'), results: $('#scanResults'), dataGrid: $('#scanDataGrid') },
    settings: { section: $('.topbar--settings') },
    help: { section: $('.topbar--help') }
  };

  const initMobileMenu = () => {
    const hamburgerBtn = $('#hamburgerBtn'), sidebar = $('#sidebar'), overlay = $('#mobileOverlay'), menuItems = $$('.menu__item');
    const openMenu = () => { sidebar?.classList.add('is-open'); overlay?.classList.add('is-visible'); document.body.style.overflow = 'hidden'; };
    const closeMenu = () => { sidebar?.classList.remove('is-open'); overlay?.classList.remove('is-visible'); document.body.style.overflow = ''; };
    on(hamburgerBtn, 'click', openMenu); on(overlay, 'click', closeMenu); menuItems.forEach(item => on(item, 'click', closeMenu));
    on(document, 'keydown', e => { if (e.key === 'Escape' && sidebar?.classList.contains('is-open')) closeMenu(); });
  };

  const initLearnBusiness = () => {
    const askButtons = $$('.learn-card__ask');
    askButtons.forEach(btn => {
      on(btn, 'click', () => {
        const question = btn.dataset.question;
        if (!question) return;
        const aiChatMenuItem = Array.from($$('.menu__item')).find(item => $('.menu__text', item)?.textContent?.trim() === 'Lorta AI Chat');
        if (aiChatMenuItem) setActive(aiChatMenuItem);
        if (ui.aiChat.input) {
          ui.aiChat.input.value = question; ui.aiChat.input.focus();
          ui.aiChat.input.style.height = '48px'; ui.aiChat.input.style.height = Math.min(120, ui.aiChat.input.scrollHeight) + 'px';
        }
      });
    });
  };

  
  const parseRuDate = s => {
    s = String(s || '').trim();
    let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (m) { const d = new Date(+m[3], +m[2] - 1, +m[1]); return Number.isNaN(d.getTime()) ? null : d; }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3]); return Number.isNaN(d.getTime()) ? null : d; }
    return null;
  };

  const parseKztPrice = s => {
    s = String(s || '').trim(); if (!s) return NaN;
    const sign = s.includes('-') ? -1 : 1, digits = s.replace(/[^\d]/g, '');
    return digits ? sign * Number(digits) : NaN;
  };

  const parseTimeMinutes = s => {
    const m = String(s || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const hh = +m[1], mm = +m[2];
    return Number.isNaN(hh) || Number.isNaN(mm) ? null : hh * 60 + mm;
  };

  const startOfDay = dt => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const startOfMonth = dt => new Date(dt.getFullYear(), dt.getMonth(), 1);
  const startOfYear = dt => new Date(dt.getFullYear(), 0, 1);
  const addDays = (dt, d) => { const x = new Date(dt); x.setDate(x.getDate() + d); return x; };
  const addMonths = (dt, m) => new Date(dt.getFullYear(), dt.getMonth() + m, 1);
  const fmtDay = dt => `${pad2(dt.getDate())}.${pad2(dt.getMonth() + 1)}`;
  const fmtMonth = dt => `${pad2(dt.getMonth() + 1)}.${dt.getFullYear()}`;
  const fmtMonthName = dt => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][dt.getMonth()];
  const fmtFull = dt => `${pad2(dt.getDate())}.${pad2(dt.getMonth() + 1)}.${dt.getFullYear()}`;

  const startOfWeekMon = dt => {
    const d = startOfDay(dt), day = (d.getDay() + 6) % 7;
    return addDays(d, -day);
  };

  const getRangeBounds = (key, now = new Date()) => {
    const today = startOfDay(now), k = String(key || 'last-30').toLowerCase();
    let start = addDays(today, -29), endInclusive = today;
    if (k === 'today') start = endInclusive = today;
    else if (k === 'this-week') { start = startOfWeekMon(today); endInclusive = today; }
    else if (k === 'last-30') { start = addDays(today, -29); endInclusive = today; }
    else if (k === 'this-year') { start = startOfYear(today); endInclusive = today; }
    return { start, endInclusive, endExclusive: addDays(endInclusive, 1) };
  };

  const filterItemsByRange = (items, rangeKey) => {
    const now = new Date(), { start, endExclusive } = getRangeBounds(rangeKey, now);
    const a = start.getTime(), b = endExclusive.getTime();
    return (items || []).filter(it => {
      const t = (it?.date instanceof Date ? it.date : null)?.getTime?.();
      return typeof t === 'number' && t >= a && t < b;
    });
  };

  const categoryKey = s => {
    const x = String(s || '').toLowerCase(); if (!x) return 'other';
    if (x.includes('food') || x.includes('drink')) return 'food';
    if (x.includes('transport') || x.includes('taxi') || x.includes('ride')) return 'transport';
    if (x.includes('utilit') || x.includes('internet') || x.includes('energo')) return 'utilities';
    if (x.includes('salary') || x.includes('payroll') || x.includes('bonus')) return 'salary';
    if (x.includes('entertain') || x.includes('cinema') || x.includes('concert')) return 'entertainment';
    return 'other';
  };

  const billStatusKey = s => {
    const x = String(s || '').toLowerCase();
    if (x.includes('overdue')) return 'overdue';
    if (x.includes('await') || x.includes('expect')) return 'expected';
    if (x.includes('paid')) return 'paid';
    return 'expected';
  };

  const fmtKzt = (n, { abs = false } = {}) => {
    const val = Number(n) || 0, v = abs ? Math.abs(val) : val;
    const sign = !abs && v < 0 ? '-' : '';
    return `${sign}${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}₸`;
  };

  const getRangeLabelPrefix = rangeKey => {
    const k = String(rangeKey || '').toLowerCase();
    if (k === 'today') return 'Daily';
    if (k === 'this-week') return 'Weekly';
    if (k === 'last-30') return 'Last 30 Days';
    if (k === 'this-year') return 'Yearly';
    return 'Last 30 Days';
  };

  const updateTxLabels = () => {
    const prefix = getRangeLabelPrefix(txRangeFilter);
    const labelBalance = $('#txTotalBalanceLabel'), labelIncome = $('#txIncomeLabel');
    const labelExpenses = $('#txExpensesLabel'), labelProfit = $('#txProfitLabel');
    if (labelBalance) labelBalance.textContent = `${prefix === 'Daily' ? 'Total' : 'Total'} Balance`;
    if (labelIncome) labelIncome.textContent = `${prefix} Income`;
    if (labelExpenses) labelExpenses.textContent = `${prefix} Expenses`;
    if (labelProfit) labelProfit.textContent = `${prefix} Profit`;
  };

  const updateBillsLabels = () => {
    const prefix = getRangeLabelPrefix(billsRangeFilter);
    const labelTotal = $('#billsTotalDisplayedLabel'), labelPaid = $('#billsPaidLabel'), labelExpected = $('#billsExpectedLabel');
    if (labelTotal) labelTotal.textContent = `${prefix} Total`;
    if (labelPaid) labelPaid.textContent = `${prefix} Paid For`;
    if (labelExpected) labelExpected.textContent = `${prefix} Payment Expected`;
  };

  const refreshAll = () => { updateTxSummary(); updateBillsSummary(); updateTxLabels(); updateBillsLabels(); txChart?.renderSoon(); billsChart?.renderSoon(); };

  const setDropdownSelection = (dropdown, value) => {
    if (!dropdown) return;
    const btn = $('.dropdown__button', dropdown), label = btn && $('.btn__text', btn);
    const menu = $('.dropdown__menu', dropdown), options = menu ? $$('.dropdown__option', menu) : [];
    const desired = String(value || 'all').toLowerCase();
    const opt = options.find(o => String(o.dataset.value || '').toLowerCase() === desired) || options[0];
    options.forEach(o => o.setAttribute('aria-selected', 'false'));
    if (opt) { opt.setAttribute('aria-selected', 'true'); if (label) label.textContent = opt.textContent.trim(); }
    dropdown.setAttribute('aria-expanded', 'false'); btn && btn.setAttribute('aria-expanded', 'false');
  };

  const isRowHidden = row => !row || row.style.display === 'none' || row.getAttribute('aria-hidden') === 'true';

  const applyCategoryFilter = (listEl, type, value) => {
    if (!listEl) return;
    const sel = type === 'bill' ? '.bill-row' : '.transaction-row';
    $$(sel, listEl).forEach(row => {
      const current = row.dataset.category || categoryKey(($('.cell--category', row)?.textContent || '').trim());
      row.dataset.category = current;
      const show = !value || value === 'all' || current === value;
      row.style.display = show ? '' : 'none'; row.setAttribute('aria-hidden', show ? 'false' : 'true');
    });
    refreshAll();
  };

  const readTransactionsFromList = listEl => {
    const items = [];
    for (const row of $$('.transaction-row', listEl || document.createElement('div'))) {
      if (isRowHidden(row)) continue;
      const dateText = ($('.cell--date', row)?.textContent || '').trim();
      const priceText = ($('.cell--price', row)?.textContent || '').trim();
      const activity = ($('.cell--activity', row)?.textContent || '').trim();
      const dt = parseRuDate(dateText), price = parseKztPrice(priceText);
      if (!dt || Number.isNaN(price)) continue;
      items.push({ date: startOfDay(dt), price, activity, dateText, priceText });
    }
    items.sort((a, b) => a.date - b.date);
    return items;
  };

  const readBillsFromList = listEl => {
    const items = [];
    for (const row of $$('.bill-row', listEl || document.createElement('div'))) {
      if (isRowHidden(row)) continue;
      const dateText = ($('.cell--date', row)?.textContent || '').trim();
      const priceText = ($('.cell--price', row)?.textContent || '').trim();
      const activity = ($('.cell--activity', row)?.textContent || '').trim();
      const statusText = ($('.cell--status', row)?.textContent || '').trim();
      const dt = parseRuDate(dateText), price = parseKztPrice(priceText);
      if (!dt || Number.isNaN(price)) continue;
      items.push({ date: startOfDay(dt), amount: Math.abs(price), activity, statusText, statusKey: billStatusKey(statusText), dateText, priceText });
    }
    items.sort((a, b) => a.date - b.date);
    return items;
  };

  const aggregateSeries = (items, mode) => {
    if (!items.length) return { labels: [], earning: [], spending: [], meta: [] };
    const now = new Date(), map = new Map();
    const key = dt => mode === 'yearly' ? `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}` : `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    for (const { date, price, activity, dateText, priceText } of items) {
      const bucketDate = mode === 'yearly' ? startOfMonth(date) : startOfDay(date), k = key(bucketDate);
      const cur = map.get(k) || { date: bucketDate, earning: 0, spending: 0, earningTx: [], spendingTx: [] };
      if (price >= 0) { cur.earning += price; cur.earningTx.push({ activity, dateText, priceText, price }); }
      else { cur.spending += Math.abs(price); cur.spendingTx.push({ activity, dateText, priceText, price }); }
      map.set(k, cur);
    }
    const labels = [], earning = [], spending = [], meta = [];
    const push = (rec, label) => { labels.push(label); earning.push(rec.earning); spending.push(rec.spending); meta.push({ label, earning: rec.earning, spending: rec.spending, earningTx: rec.earningTx || [], spendingTx: rec.spendingTx || [] }); };
    if (mode === 'yearly') {
      const currentYear = now.getFullYear(), startMonth = new Date(currentYear, 0, 1), endMonth = new Date(currentYear, 11, 1);
      for (let cur = new Date(startMonth); cur <= endMonth; cur = addMonths(cur, 1)) {
        const rec = map.get(key(cur)) || { earning: 0, spending: 0, earningTx: [], spendingTx: [] };
        push(rec, fmtMonthName(cur));
      }
    } else {
      const start = items.length > 0 ? startOfDay(items[0].date) : startOfDay(now), end = startOfDay(now);
      for (let cur = new Date(start); cur <= end; cur = addDays(cur, 1)) {
        const rec = map.get(key(cur)) || { earning: 0, spending: 0, earningTx: [], spendingTx: [] };
        push(rec, fmtDay(cur));
      }
    }
    return { labels, earning, spending, meta };
  };

  const aggregateBillsSeries = (items, mode) => {
    if (!items.length) return { labels: [], paid: [], expected: [], overdue: [], meta: [] };
    const now = new Date(), map = new Map();
    const key = dt => mode === 'yearly' ? `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}` : `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    for (const { date, amount, activity, statusText, statusKey, dateText, priceText } of items) {
      const bucketDate = mode === 'yearly' ? startOfMonth(date) : startOfDay(date), k = key(bucketDate);
      const cur = map.get(k) || { date: bucketDate, paid: 0, expected: 0, overdue: 0, paidTx: [], expectedTx: [], overdueTx: [] };
      if (statusKey === 'paid') { cur.paid += amount; cur.paidTx.push({ activity, statusText, dateText, priceText, amount }); }
      else if (statusKey === 'overdue') { cur.overdue += amount; cur.overdueTx.push({ activity, statusText, dateText, priceText, amount }); }
      else { cur.expected += amount; cur.expectedTx.push({ activity, statusText, dateText, priceText, amount }); }
      map.set(k, cur);
    }
    const labels = [], paid = [], expected = [], overdue = [], meta = [];
    const push = (rec, label) => { labels.push(label); paid.push(rec.paid); expected.push(rec.expected); overdue.push(rec.overdue); meta.push({ label, paid: rec.paid, expected: rec.expected, overdue: rec.overdue, paidTx: rec.paidTx || [], expectedTx: rec.expectedTx || [], overdueTx: rec.overdueTx || [] }); };
    if (mode === 'yearly') {
      const currentYear = now.getFullYear(), startMonth = new Date(currentYear, 0, 1), endMonth = new Date(currentYear, 11, 1);
      for (let cur = new Date(startMonth); cur <= endMonth; cur = addMonths(cur, 1)) {
        const rec = map.get(key(cur)) || { paid: 0, expected: 0, overdue: 0, paidTx: [], expectedTx: [], overdueTx: [] };
        push(rec, fmtMonthName(cur));
      }
    } else {
      const start = items.length > 0 ? startOfDay(items[0].date) : startOfDay(now), end = startOfDay(now);
      for (let cur = new Date(start); cur <= end; cur = addDays(cur, 1)) {
        const rec = map.get(key(cur)) || { paid: 0, expected: 0, overdue: 0, paidTx: [], expectedTx: [], overdueTx: [] };
        push(rec, fmtDay(cur));
      }
    }
    return { labels, paid, expected, overdue, meta };
  };

  const updateTxSummary = () => {
    const items = filterItemsByRange(readTransactionsFromList(ui.tx.list), txRangeFilter);
    let income = 0, expenses = 0, balance = 0;
    for (const it of items) { balance += it.price; if (it.price >= 0) income += it.price; else expenses += Math.abs(it.price); }
    $('#txTotalBalanceValue') && ($('#txTotalBalanceValue').textContent = fmtKzt(balance));
    $('#txIncomeValue') && ($('#txIncomeValue').textContent = fmtKzt(income, { abs: true }));
    $('#txExpensesValue') && ($('#txExpensesValue').textContent = fmtKzt(expenses, { abs: true }));
    $('#txProfitValue') && ($('#txProfitValue').textContent = fmtKzt(income - expenses));
  };

  const updateBillsSummary = () => {
    const items = filterItemsByRange(readBillsFromList(ui.bills.list), billsRangeFilter);
    let total = 0, paid = 0, expected = 0;
    for (const it of items) { total += it.amount; if (it.statusKey === 'paid') paid += it.amount; if (it.statusKey === 'expected') expected += it.amount; }
    $('#billsTotalDisplayedValue') && ($('#billsTotalDisplayedValue').textContent = fmtKzt(total, { abs: true }));
    $('#billsPaidValue') && ($('#billsPaidValue').textContent = fmtKzt(paid, { abs: true }));
    $('#billsExpectedValue') && ($('#billsExpectedValue').textContent = fmtKzt(expected, { abs: true }));
  };

  const createLineChartManager = ({ canvas, empty, tooltip, xl, chartEl, listEl, monthlyBtn, yearlyBtn, readItems, aggregate, lines, getRangeKey }) => {
    if (!canvas || !listEl) return null;
    const ctx = canvas.getContext('2d');
    const mode = () => (yearlyBtn?.classList.contains('is-active') ? 'yearly' : 'monthly');
    const setEmpty = isEmpty => empty && empty.setAttribute('aria-hidden', isEmpty ? 'false' : 'true');

    const trimZero = s => String(s).replace(/\.0$/, '');
    const formatYTick = v => {
      const abs = Math.abs(v); if (!abs) return '0'; if (abs < 1000) return String(Math.round(v));
      if (abs >= 1e9) { const x = abs / 1e9; return `${trimZero((x < 10 ? x.toFixed(1) : x.toFixed(0)))}B`; }
      if (abs >= 1e6) { const x = abs / 1e6; return `${trimZero((x < 10 ? x.toFixed(1) : x.toFixed(0)))}M`; }
      const x = abs / 1e3; return `${trimZero((x < 10 ? x.toFixed(1) : x.toFixed(0)))}K`;
    };

    const niceNum = (range, round) => {
      const r = Math.max(0, Number(range) || 0); if (!r) return 0;
      const exponent = Math.floor(Math.log10(r)), fraction = r / Math.pow(10, exponent);
      const nf = round ? (fraction < 1.5 ? 1 : fraction < 3 ? 2 : fraction < 7 ? 5 : 10) : (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10);
      return nf * Math.pow(10, exponent);
    };

    const makeNiceScale = (maxVal, tickCount = 6) => {
      const v = Math.max(0, Number(maxVal) || 0); if (!v) return { max: 1, ticks: [0, 1] };
      const padded = v * 1.08, range = niceNum(padded, false), step = Math.max(1e-9, niceNum(range / Math.max(1, tickCount - 1), true));
      const niceMax = Math.max(step, Math.ceil(padded / step) * step), nSteps = Math.max(1, Math.round(niceMax / step));
      const ticks = Array.from({ length: nSteps + 1 }, (_, i) => i * step);
      ticks[ticks.length - 1] = niceMax;
      return { max: niceMax, ticks };
    };

    const size = () => {
      const r = canvas.getBoundingClientRect(), w = Math.max(0, r.width | 0), h = Math.max(0, r.height | 0);
      const dpr = window.devicePixelRatio || 1, W = Math.max(1, (w * dpr) | 0), H = Math.max(1, (h * dpr) | 0);
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const drawLine = (xs, ys, line, hoverKey, hoverIndex) => {
      ctx.save();
      ctx.strokeStyle = line.color; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      ys.forEach((y, i) => (i ? ctx.lineTo(xs[i], y) : ctx.moveTo(xs[i], y)));
      ctx.stroke();
      ys.forEach((y, i) => {
        const isHover = hoverKey === line.key && i === hoverIndex;
        ctx.beginPath(); ctx.fillStyle = isHover && line.hoverColor ? line.hoverColor : line.color;
        ctx.arc(xs[i], y, isHover ? 4 : 3, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
    };

    let raf = 0, last = null, hover = null;

    const buildTooltipHtml = hit => {
      if (!last || !hit) return '';
      const meta = last.series.meta?.[hit.index]; if (!meta) return '';
      const line = lines.find(l => l.key === hit.line), txs = line?.getTx?.(meta) || [];
      if (!txs.length) return '';
      let html = `<div class="tx-tooltip__header"><div class="tx-tooltip__line">${line.title}</div><div class="tx-tooltip__bucket">${meta.label}</div></div><div class="tx-tooltip__body">`;
      for (const tx of txs) html += `<div class="tx-tooltip__row"><div class="tx-tooltip__activity">${tx.activity || ''}</div><div class="tx-tooltip__meta">${tx.dateText || meta.label || ''} · ${tx.priceText || ''}</div></div>`;
      return html + '</div>';
    };

    const setTooltip = (hit, px, py) => {
      if (!tooltip || !chartEl) return;
      const hide = () => { tooltip.setAttribute('aria-hidden', 'true'); tooltip.style.opacity = '0'; tooltip.style.transform = 'translate3d(0,0,0)'; };
      if (!hit) return hide();
      const html = buildTooltipHtml(hit); if (!html) return hide();
      tooltip.innerHTML = html; tooltip.setAttribute('aria-hidden', 'false');
      tooltip.style.opacity = '1'; tooltip.style.left = `${px + 14}px`; tooltip.style.top = `${py - 18}px`; tooltip.style.transform = 'translate3d(0,0,0)';
      const cr = chartEl.getBoundingClientRect(), tr = tooltip.getBoundingClientRect();
      let dx = 0, dy = 0;
      if (tr.right > cr.right) dx = cr.right - tr.right - 8;
      if (tr.left < cr.left) dx = cr.left - tr.left + 8;
      if (tr.bottom > cr.bottom) dy = cr.bottom - tr.bottom - 8;
      if (tr.top < cr.top) dy = cr.top - tr.top + 8;
      if (dx || dy) tooltip.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    };

    const hitTest = (px, py) => {
      if (!last) return null;
      const { series, xs, ysByKey } = last, n = xs.length; if (!n) return null;
      const r2 = 144;
      let best = null, bestD2 = Infinity;
      for (let i = 0; i < n; i++) {
        const x = xs[i];
        for (const line of lines) {
          const vals = series[line.key]; if (!vals || vals[i] <= 0) continue;
          const y = ysByKey[line.key][i], dx = px - x, dy = py - y, d2 = dx * dx + dy * dy;
          if (d2 < r2 && d2 < bestD2) { bestD2 = d2; best = { line: line.key, index: i }; }
        }
      }
      return best;
    };

    const render = () => {
      if (xl?.getAttribute('aria-hidden') === 'true') return;
      const { w, h } = size(); if (!w || !h) return;
      ctx.clearRect(0, 0, w, h);
      const all = readItems(listEl), rangeKey = getRangeKey ? getRangeKey() : null;
      const items = rangeKey ? filterItemsByRange(all, rangeKey) : all, series = aggregate(items, mode()), n = series.labels.length;
      setEmpty(!n); if (!n) { last = null; return; }
      const maxVal = Math.max(0, ...lines.flatMap(l => series[l.key] || [])), scale = makeNiceScale(maxVal, 6), yMax = scale.max;
      const padLeft = 70, padRight = 18, padTop = 18, padBottom = 42;
      const x0 = padLeft, y0 = padTop, x1 = w - padRight, y1 = h - padBottom;
      const plotW = Math.max(1, x1 - x0), plotH = Math.max(1, y1 - y0);
      const xAt = i => (n === 1 ? x0 + plotW / 2 : x0 + (i / (n - 1)) * plotW);
      const yAt = v => y1 - (yMax ? (v / yMax) * plotH : 0);
      ctx.save(); ctx.lineWidth = 1; ctx.font = '12px Gilroy, -apple-system, Segoe UI, Roboto, Arial, sans-serif'; ctx.fillStyle = '#8A8A8A';
      for (const v of scale.ticks) {
        const y = yAt(v);
        ctx.beginPath(); ctx.strokeStyle = '#E9E9E9'; ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        ctx.fillText(formatYTick(v), 10, y + 4);
      }
      ctx.beginPath(); ctx.strokeStyle = '#DCDCDC'; ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.restore();
      const desired = mode() === 'yearly' ? 12 : 8;
      const step = Math.max(1, Math.ceil(n / desired)), idx = new Set([0, n - 1]);
      for (let i = 0; i < n; i += step) idx.add(i);
      ctx.save(); ctx.font = '12px Gilroy, -apple-system, Segoe UI, Roboto, Arial, sans-serif'; ctx.fillStyle = '#8A8A8A'; ctx.strokeStyle = '#E9E9E9'; ctx.lineWidth = 1;
      [...idx].sort((a, b) => a - b).forEach(i => {
        const x = xAt(i);
        ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
        const label = series.labels[i] || '', tw = ctx.measureText(label).width;
        ctx.fillText(label, clamp(x - tw / 2, x0, x1 - tw), y1 + 26);
      });
      ctx.restore();
      const xs = series.labels.map((_, i) => xAt(i)), ysByKey = {};
      for (const line of lines) ysByKey[line.key] = (series[line.key] || []).map(yAt);
      for (const line of lines) drawLine(xs, ysByKey[line.key], line, hover?.line, hover?.index);
      ctx.save(); ctx.font = '12px Gilroy, -apple-system, Segoe UI, Roboto, Arial, sans-serif'; ctx.fillStyle = '#8A8A8A'; ctx.fillText('KZT', 10, 14); ctx.restore();
      last = { series, xs, ysByKey, x0, x1, y0, y1 };
    };

    const renderSoon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };

    on(canvas, 'mousemove', e => {
      const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, hit = hitTest(px, py);
      const changed = (!!hit !== !!hover) || (hit && hover && (hit.line !== hover.line || hit.index !== hover.index));
      if (changed) { hover = hit; renderSoon(); }
      setTooltip(hit, px, py);
    });
    on(canvas, 'mouseleave', () => { hover = null; renderSoon(); setTooltip(null); });

    new MutationObserver(renderSoon).observe(listEl, { childList: true, subtree: true, characterData: true });
    ['resize', 'orientationchange'].forEach(ev => on(window, ev, renderSoon));
    on(monthlyBtn, 'click', renderSoon); on(yearlyBtn, 'click', renderSoon);
    document.fonts?.ready?.then(renderSoon).catch(renderSoon);
    renderSoon();

    return { renderSoon };
  };

  const getFinancialContext = () => {
    const transactions = readTransactionsFromList(ui.tx.list), bills = readBillsFromList(ui.bills.list);
    const monthTx = filterItemsByRange(transactions, 'last-30');
    let income = 0, expenses = 0;
    for (const it of monthTx) {
      if (it.price >= 0) income += it.price;
      else expenses += Math.abs(it.price);
    }
    const categorySpending = {};
    for (const tx of monthTx) {
      if (tx.price < 0) {
        const cat = categoryKey(tx.activity);
        categorySpending[cat] = (categorySpending[cat] || 0) + Math.abs(tx.price);
      }
    }
    return {
      totalIncome: income, totalExpenses: expenses, netProfit: income - expenses,
      transactionCount: transactions.length, billsCount: bills.length,
      categoryBreakdown: categorySpending,
      recentTransactions: transactions.slice(-5).map(t => ({ activity: t.activity, date: t.dateText, amount: t.priceText })),
      upcomingBills: bills.filter(b => b.statusKey === 'expected').slice(0, 3)
    };
  };

  const addAiMessage = (content, isUser = false, insights = null) => {
    const chatContent = ui.aiChat.content; if (!chatContent) return;
    const welcome = $('.ai-chat-welcome', chatContent); if (welcome) welcome.remove();
    const messageDiv = document.createElement('div');
    messageDiv.className = `ai-chat-message${isUser ? ' ai-chat-message--user' : ' ai-chat-message--assistant'}`;
    const avatar = document.createElement('div');
    avatar.className = 'ai-chat-message__avatar';
    if (isUser) { avatar.textContent = 'A'; }
    else { avatar.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 16v-4M12 8h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`; }
    const contentDiv = document.createElement('div');
    contentDiv.className = 'ai-chat-message__content';
    const bubble = document.createElement('div');
    bubble.className = 'ai-chat-message__bubble'; bubble.textContent = content;
    const time = document.createElement('div');
    time.className = 'ai-chat-message__time';
    const now = new Date();
    time.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    contentDiv.appendChild(bubble);
    if (insights) {
      const insightDiv = document.createElement('div');
      insightDiv.className = 'ai-chat-insight';
      const header = document.createElement('div');
      header.className = 'ai-chat-insight__header';
      header.innerHTML = `<div class="ai-chat-insight__icon"><svg width="16" height="16" viewBox="0 0 24 24"><path d="M3 3v18h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18 17l-5-5-4 4-3-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div><div class="ai-chat-insight__title">${insights.title || 'Financial Insights'}</div>`;
      const insightContent = document.createElement('div');
      insightContent.className = 'ai-chat-insight__content';
      insightContent.textContent = insights.content || '';
      insightDiv.appendChild(header); insightDiv.appendChild(insightContent);
      if (insights.stats && insights.stats.length > 0) {
        const statsDiv = document.createElement('div');
        statsDiv.className = 'ai-chat-insight__stats';
        insights.stats.forEach(stat => {
          const statDiv = document.createElement('div');
          statDiv.className = 'ai-chat-insight__stat';
          statDiv.innerHTML = `<div class="ai-chat-insight__stat-value">${stat.value}</div><div class="ai-chat-insight__stat-label">${stat.label}</div>`;
          statsDiv.appendChild(statDiv);
        });
        insightDiv.appendChild(statsDiv);
      }
      contentDiv.appendChild(insightDiv);
    }
    if (!isUser) {
      const actions = document.createElement('div');
      actions.className = 'ai-chat-message__actions';
      actions.innerHTML = `<button type="button" class="ai-chat-message__action" data-action="copy">Copy</button>`;
      contentDiv.appendChild(actions);
      on(actions, 'click', async e => {
        const btn = e.target.closest('[data-action]');
        if (btn && btn.dataset.action === 'copy') {
          try {
            await navigator.clipboard.writeText(content);
            btn.textContent = 'Copied!';
            setTimeout(() => btn.textContent = 'Copy', 2000);
          } catch {}
        }
      });
    }
    contentDiv.appendChild(time);
    messageDiv.appendChild(avatar); messageDiv.appendChild(contentDiv);
    chatContent.appendChild(messageDiv);
    setTimeout(() => messageDiv.scrollIntoView({ behavior: 'smooth', block: 'end' }), 100);
  };

  const callClaudeApi = async (message, context) => {
    const systemPrompt = `You are Lorta AI Assistant, a helpful financial advisor integrated into the Lorta finance management app. 

Current user's financial data:
- Total Income (last 30 days): ${fmtKzt(context.totalIncome)}
- Total Expenses (last 30 days): ${fmtKzt(context.totalExpenses)}
- Net Profit: ${fmtKzt(context.netProfit)}
- Total Transactions: ${context.transactionCount}
- Total Bills: ${context.billsCount}

Category spending breakdown:
${Object.entries(context.categoryBreakdown).map(([cat, amt]) => `- ${cat}: ${fmtKzt(amt)}`).join('\n')}

Recent transactions:
${context.recentTransactions.map(t => `- ${t.activity}: ${t.amount} on ${t.date}`).join('\n')}

Your role is to:
1. Analyze spending patterns and provide insights
2. Help find specific transactions
3. Offer budgeting advice
4. Forecast future expenses
5. Suggest ways to save money
6. Answer questions about financial data

Be concise, friendly, and actionable in your responses. Use specific numbers from the data when relevant. Keep responses under 150 words unless detailed analysis is requested.`;

    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 1000,
          system: systemPrompt,
          messages: [...chatHistory, { role: 'user', content: message }]
        })
      });
      const data = await response.json();
      if (!data.content || !data.content[0]) throw new Error('Invalid response from AI');
      const assistantMessage = data.content[0].text || 'I apologize, but I encountered an error. Please try again.';
      chatHistory.push({ role: 'user', content: message });
      chatHistory.push({ role: 'assistant', content: assistantMessage });
      if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
      return assistantMessage;
    } catch (error) {
      console.error('AI API error:', error);
      return 'I apologize, but I encountered an error connecting to the AI service. Please try again later.';
    }
  };

  const handleQuickPrompt = async (promptType) => {
    const context = getFinancialContext();
    let message = '', insights = null;
    switch (promptType) {
      case 'analyze':
        message = 'Analyze my spending patterns for the last 30 days and give me key insights.';
        insights = { title: 'Spending Analysis', content: 'Analyzing your expenses across categories...', stats: [{ value: fmtKzt(context.totalExpenses, { abs: true }), label: 'Total Spent' }, { value: Object.keys(context.categoryBreakdown).length, label: 'Categories' }, { value: fmtKzt(context.netProfit), label: 'Net Profit' }] };
        break;
      case 'find': message = 'Help me find a specific transaction. What information do you need?'; break;
      case 'forecast': message = 'Based on my spending patterns, forecast my expenses for next month.'; break;
      case 'tips': message = 'Give me personalized tips to save money based on my spending habits.'; break;
      default: message = 'How can I help you with your finances today?';
    }
    addAiMessage(message, true);
    setHidden(ui.aiChat.typing, false); ui.aiChat.input.disabled = true; isAiProcessing = true;
    const response = await callClaudeApi(message, context);
    setHidden(ui.aiChat.typing, true); ui.aiChat.input.disabled = false; isAiProcessing = false;
    addAiMessage(response, false, insights);
  };

  const initAiChat = () => {
    const quickPrompts = $$('.ai-chat-quick-prompt');
    quickPrompts.forEach(prompt => on(prompt, 'click', () => handleQuickPrompt(prompt.dataset.prompt)));
    on(ui.aiChat.form, 'submit', async e => {
      e.preventDefault();
      const message = ui.aiChat.input.value.trim();
      if (!message || isAiProcessing) return;
      addAiMessage(message, true);
      ui.aiChat.input.value = ''; ui.aiChat.input.style.height = '48px';
      setHidden(ui.aiChat.typing, false); ui.aiChat.input.disabled = true; isAiProcessing = true;
      const context = getFinancialContext();
      const response = await callClaudeApi(message, context);
      setHidden(ui.aiChat.typing, true); ui.aiChat.input.disabled = false; isAiProcessing = false;
      addAiMessage(response, false);
    });
    on(ui.aiChat.input, 'input', () => {
      ui.aiChat.input.style.height = '48px';
      ui.aiChat.input.style.height = Math.min(120, ui.aiChat.input.scrollHeight) + 'px';
    });
    on($('#clearChatBtn'), 'click', () => {
      chatHistory = [];
      if (ui.aiChat.content) {
        ui.aiChat.content.innerHTML = `<div class="ai-chat-welcome"><div class="ai-chat-welcome__icon"><svg width="48" height="48" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 16v-4M12 8h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div><h3 class="ai-chat-welcome__title">Welcome to Lorta AI Assistant!</h3><p class="ai-chat-welcome__desc">I can help you analyze your finances, find transactions, create documents, and provide financial insights.</p><div class="ai-chat-quick-prompts"><button type="button" class="ai-chat-quick-prompt" data-prompt="analyze"><svg class="ai-chat-quick-prompt__icon" width="20" height="20" viewBox="0 0 24 24"><path d="M3 3v18h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18 17l-5-5-4 4-3-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="ai-chat-quick-prompt__content"><div class="ai-chat-quick-prompt__title">Analyze Spending</div><div class="ai-chat-quick-prompt__desc">Get insights on your expenses</div></div></button><button type="button" class="ai-chat-quick-prompt" data-prompt="find"><svg class="ai-chat-quick-prompt__icon" width="20" height="20" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M21 21l-4.35-4.35" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><div class="ai-chat-quick-prompt__content"><div class="ai-chat-quick-prompt__title">Find Transaction</div><div class="ai-chat-quick-prompt__desc">Search through your history</div></div></button><button type="button" class="ai-chat-quick-prompt" data-prompt="forecast"><svg class="ai-chat-quick-prompt__icon" width="20" height="20" viewBox="0 0 24 24"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="ai-chat-quick-prompt__content"><div class="ai-chat-quick-prompt__title">Forecast Budget</div><div class="ai-chat-quick-prompt__desc">Predict future expenses</div></div></button><button type="button" class="ai-chat-quick-prompt" data-prompt="tips"><svg class="ai-chat-quick-prompt__icon" width="20" height="20" viewBox="0 0 24 24"><path d="M12 2a7 7 0 014 12.93V17a1 1 0 01-1 1h-2v2h-2v-2h-2a1 1 0 01-1-1v-2.07A7 7 0 0112 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 21h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><div class="ai-chat-quick-prompt__content"><div class="ai-chat-quick-prompt__title">Saving Tips</div><div class="ai-chat-quick-prompt__desc">Get personalized advice</div></div></button></div></div>`;
        const newPrompts = $$('.ai-chat-quick-prompt', ui.aiChat.content);
        newPrompts.forEach(prompt => on(prompt, 'click', () => handleQuickPrompt(prompt.dataset.prompt)));
      }
    });
    on($('#newChatBtn'), 'click', () => $('#clearChatBtn')?.click());
  };

  const generateDocumentWithClaude = async (docType, description) => {
    const statusEl = $('#docsStatus');
    if (statusEl) { setHidden(statusEl, false); statusEl.textContent = 'Generating document...'; }
    try {
      const transactions = readTransactionsFromList(ui.tx.list), bills = readBillsFromList(ui.bills.list);
      const { start, endInclusive } = getRangeBounds('last-30', new Date());
      const monthTx = filterItemsByRange(transactions, 'last-30');
      let income = 0, expenses = 0;
      for (const it of monthTx) {
        if (it.price >= 0) income += it.price;
        else expenses += Math.abs(it.price);
      }
      const contextData = JSON.stringify({
        period: `${fmtFull(start)} - ${fmtFull(endInclusive)}`,
        totalIncome: income, totalExpenses: expenses, netProfit: income - expenses,
        recentTransactions: transactions.slice(-10).map(t => ({ activity: t.activity, date: t.dateText, amount: t.priceText })),
        recentBills: bills.slice(-5).map(b => ({ activity: b.activity, date: b.dateText, amount: b.priceText, status: b.statusText }))
      });
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 1000,
          messages: [{
            role: 'user',
            content: `You are creating a ${docType} document. User request: "${description}"

Financial data context:
${contextData}

Generate professional document content in JSON format with these fields:
- title: Document title
- sections: Array of {heading, content} objects
- date: Today's date in DD.MM.YYYY format

Requirements:
1. Use formal business language appropriate for Kazakhstan
2. Include relevant financial data from the context where applicable
3. Follow standard ${docType} document structure
4. Return ONLY valid JSON, no markdown or preamble`
          }]
        })
      });
      const data = await response.json();
      if (!data.content || !data.content[0]) throw new Error('Invalid response from AI');
      const contentText = data.content[0].text || '';
      const jsonMatch = contentText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Could not parse document structure');
      const docData = JSON.parse(jsonMatch[0]);
      await generateDocxFile(docData, docType);
      if (statusEl) {
        statusEl.textContent = 'Document generated successfully! Check your downloads.';
        setTimeout(() => setHidden(statusEl, true), 3000);
      }
    } catch (error) {
      console.error('Document generation error:', error);
      if (statusEl) {
        statusEl.textContent = `Error: ${error.message || 'Failed to generate document'}`;
        setTimeout(() => setHidden(statusEl, true), 5000);
      }
    }
  };

  const generateDocxFile = async (docData, docType) => {
    try {
      const content = createSimpleDocument(docData);
      downloadTextAsFile(content, `${docType}-${Date.now()}.txt`);
    } catch (error) {
      console.error('Error generating document:', error);
      const content = createSimpleDocument(docData);
      downloadTextAsFile(content, `${docType}-${Date.now()}.txt`);
    }
  };

  const createSimpleDocument = (docData) => {
    let content = `${docData.title || 'Document'}\n${'='.repeat((docData.title || 'Document').length)}\n\nDate: ${docData.date || new Date().toLocaleDateString('ru-RU')}\n\n`;
    if (docData.sections && Array.isArray(docData.sections)) {
      for (const section of docData.sections) {
        content += `\n${section.heading || ''}\n${'-'.repeat((section.heading || '').length)}\n\n${section.content || ''}\n\n`;
      }
    }
    return content;
  };

  const downloadTextAsFile = (text, filename) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const initDocsUI = () => {
    const docTypes = $$('.docs-type'), docsBackBtn = $('#docsBackBtn');
    const generateBtn = $('#generateDocBtn'), descInput = $('#docsDescInput'), suggestions = $$('.docs-suggestion');
    docTypes.forEach(btn => {
      on(btn, 'click', () => {
        selectedDocType = btn.dataset.type;
        setHidden(ui.docs.select, true); setHidden(ui.docs.generate, false);
        descInput && descInput.focus();
      });
    });
    on(docsBackBtn, 'click', () => {
      setHidden(ui.docs.generate, true); setHidden(ui.docs.select, false);
      selectedDocType = null;
      if (descInput) descInput.value = '';
      setHidden($('#docsStatus'), true);
    });
    suggestions.forEach(btn => {
      on(btn, 'click', () => {
        if (descInput) {
          descInput.value = btn.dataset.suggestion === 'service' ? 'Create a service agreement for web development project worth 500,000₸, duration 3 months' : btn.dataset.suggestion === 'invoice' ? 'Generate an invoice for consulting services provided in November, total amount based on recent transactions' : 'Prepare a financial report summarizing all income and expenses for the current month';
          descInput.focus();
        }
      });
    });
    on(generateBtn, 'click', async () => {
      const description = descInput?.value?.trim();
      if (!description || !selectedDocType) {
        const statusEl = $('#docsStatus');
        if (statusEl) {
          setHidden(statusEl, false);
          statusEl.textContent = 'Please provide a description for the document.';
          setTimeout(() => setHidden(statusEl, true), 3000);
        }
        return;
      }
      await generateDocumentWithClaude(selectedDocType, description);
    });
  };

  const computeActiveSrc = src => {
    src = String(src || '');
    const dot = src.lastIndexOf('.');
    return dot === -1 ? `${src}a` : `${src.slice(0, dot)}a${src.slice(dot)}`;
  };

  const initMenuIcons = () => $$('.menu__icon').forEach(img => {
    const base = img.getAttribute('src') || '';
    img.dataset.iconBase = base; img.dataset.iconActive = computeActiveSrc(base);
  });

  const refreshMenuIcons = () => $$('.menu .menu__item').forEach(link => {
    const img = $('.menu__icon', link); if (!img) return;
    const active = link.classList.contains('is-active');
    const src = active ? (img.dataset.iconActive || img.getAttribute('src')) : (img.dataset.iconBase || img.getAttribute('src'));
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  });

  const ensureIndicator = menu => $('.menu__indicator', menu) || (() => { const s = document.createElement('span'); s.className = 'menu__indicator'; s.setAttribute('aria-hidden', 'true'); menu.appendChild(s); return s; })();
  const moveIndicator = (menu, link) => { const ind = ensureIndicator(menu); ind.style.setProperty('--indicator-y', `${link.offsetTop + 8}px`); ind.style.setProperty('--indicator-h', `${Math.max(8, link.offsetHeight - 16)}px`); ind.style.opacity = '1'; };
  const hideIndicator = menu => (ensureIndicator(menu).style.opacity = '0');

  const updateVisibility = activeLink => {
    const name = activeLink ? ($('.menu__text', activeLink)?.textContent || '').trim() : '';
    const isTx = name === 'Transaction', isBills = name === 'Bills', isDocs = name === 'Creating a document', isAiChat = name === 'Lorta AI Chat', isLearn = name === 'Learn business', isScan = name === 'Scan the receipt', isSettings = name === 'Settings', isHelp = name === 'Help';
    setHidden(ui.tx.tall, !isTx); setHidden(ui.tx.xl, !isTx); setHidden(ui.tx.recent, !isTx); setHidden(ui.tx.activity, !isTx); setHidden(ui.tx.list, !isTx); setHidden(ui.tx.footer, !isTx);
    setHidden(ui.bills.tall, !isBills); setHidden(ui.bills.xl, !isBills); setHidden(ui.bills.recent, !isBills); setHidden(ui.bills.activity, !isBills); setHidden(ui.bills.list, !isBills); setHidden(ui.bills.footer, !isBills);
    setHidden(ui.docs.select, !isDocs); setHidden(ui.docs.generate, true);
    setHidden(ui.aiChat.section, !isAiChat); setHidden(ui.learn.section, !isLearn);
    setHidden(ui.scan.section, !isScan); setHidden(ui.settings.section, !isSettings); setHidden(ui.help.section, !isHelp);
    if (isTx) txChart?.renderSoon();
    if (isBills) billsChart?.renderSoon();
  };

  const setActive = link => {
    if (!link) return;
    $$('.menu .menu__item.is-active').forEach(el => { el.classList.remove('is-active'); el.removeAttribute('aria-current'); });
    link.classList.add('is-active'); link.setAttribute('aria-current', 'page');
    const text = ($('.menu__text', link)?.textContent || '').trim();
    if (text && ui.pageTitle) { ui.pageTitle.textContent = text; document.title = `Lorta — ${text}`; }
    updateVisibility(link); refreshMenuIcons();
    const currentMenu = link.closest('.menu');
    ui.menus.forEach(menu => (menu === currentMenu ? moveIndicator(menu, link) : hideIndicator(menu)));
  };

  const initMenus = () => {
    ui.menus.forEach(ensureIndicator);
    const initial = $('.menu .menu__item.is-active');
    if (initial) { ui.menus.forEach(hideIndicator); moveIndicator(initial.closest('.menu'), initial); }
    updateVisibility(initial); refreshMenuIcons();
    ui.menus.forEach(menu => {
      on(menu, 'click', e => { const link = e.target.closest('.menu__item'); if (!link || !menu.contains(link)) return; e.preventDefault(); setActive(link); });
      on(menu, 'keydown', e => { const link = e.target.closest('.menu__item'); if (!link) return; if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); setActive(link); } });
    });
    const recalc = () => {
      const active = $('.menu .menu__item.is-active'); if (!active) return;
      const current = active.closest('.menu');
      moveIndicator(current, active);
      ui.menus.forEach(menu => menu !== current && hideIndicator(menu));
    };
    on(window, 'resize', recalc); on(window, 'orientationchange', recalc);
    document.fonts?.ready?.then(recalc).catch(() => {});
  };

  const initDropdown = (dropdown, onSelect) => {
    if (!dropdown) return;
    const btn = $('.dropdown__button', dropdown), label = btn && $('.btn__text', btn);
    const menu = $('.dropdown__menu', dropdown), options = menu ? $$('.dropdown__option', menu) : [];
    if (!btn || !menu || !options.length) return;
    const isOpen = () => dropdown.getAttribute('aria-expanded') === 'true';
    const open = () => { dropdown.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-expanded', 'true'); (options.find(o => o.getAttribute('aria-selected') === 'true') || options[0])?.focus(); };
    const close = focusBtn => { dropdown.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-expanded', 'false'); focusBtn && btn.focus(); };
    const select = opt => {
      options.forEach(o => o.setAttribute('aria-selected', 'false'));
      opt.setAttribute('aria-selected', 'true');
      label && (label.textContent = opt.textContent.trim());
      onSelect && onSelect(opt);
      close(true); refreshAll();
    };
    on(btn, 'click', () => (isOpen() ? close(true) : open()));
    on(menu, 'click', e => { const opt = e.target.closest('.dropdown__option'); opt && menu.contains(opt) && select(opt); });
    on(document, 'click', e => { if (!dropdown.contains(e.target) && isOpen()) close(false); });
    on(btn, 'keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); isOpen() ? close(true) : open(); }
      if (e.key === 'Escape' && isOpen()) { e.preventDefault(); close(true); }
    });
    on(menu, 'keydown', e => {
      const cur = options.findIndex(o => o === document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); (options[Math.min(options.length - 1, cur + 1)] || options[0])?.focus(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); (options[Math.max(0, cur - 1)] || options[options.length - 1])?.focus(); return; }
      if (e.key === 'Home') { e.preventDefault(); options[0]?.focus(); return; }
      if (e.key === 'End') { e.preventDefault(); options[options.length - 1]?.focus(); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.activeElement?.closest?.('.dropdown__option')?.click?.(); return; }
      if (e.key === 'Tab') close(false);
    });
  };

  const initTogglePair = (monthlyBtn, yearlyBtn) => {
    if (!monthlyBtn || !yearlyBtn) return;
    const set = which => {
      const isM = which === 'monthly';
      monthlyBtn.classList.toggle('is-active', isM); yearlyBtn.classList.toggle('is-active', !isM);
      monthlyBtn.setAttribute('aria-pressed', String(isM)); yearlyBtn.setAttribute('aria-pressed', String(!isM));
      txChart?.renderSoon(); billsChart?.renderSoon();
    };
    on(monthlyBtn, 'click', () => set('monthly'));
    on(yearlyBtn, 'click', () => set('yearly'));
    [monthlyBtn, yearlyBtn].forEach(btn => on(btn, 'keydown', e => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); set(btn === monthlyBtn ? 'monthly' : 'yearly'); }
    }));
  };

  const buildCopyTextFromRow = row => {
    if (!row) return '';
    const v = sel => ($(`${sel}`, row)?.textContent || '').trim();
    const activity = v('.cell--activity'), id = v('.cell--id'), date = v('.cell--date'), time = v('.cell--time');
    const price = v('.cell--price'), category = v('.cell--category'), status = v('.cell--status');
    return [activity, `ID: ${id}`, `Date: ${date}${time ? ` ${time}` : ''}`, `Price: ${price}`, `Category: ${category}`, `Status: ${status}`].filter(Boolean).join(' | ');
  };

  const copyText = async text => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      }
      return true;
    } catch { return false; }
  };

  const createRow = (type, data) => {
    const row = document.createElement('div');
    row.className = type === 'bill' ? 'bill-row' : 'transaction-row';
    row.dataset.seq = String(type === 'bill' ? ++billSeq : ++txSeq);
    row.dataset.category = categoryKey(data.category ?? '');
    row.dataset.itemId = String(data.id ?? '');
    const dt = parseRuDate(String(data.date ?? '').trim());
    if (dt) row.dataset.dateTs = String(startOfDay(dt).getTime());
    ['activity', 'id', 'date', 'price', 'time', 'category', 'status'].forEach(k => {
      const div = document.createElement('div');
      div.className = `cell cell--${k}`;
      div.textContent = data[k] ?? '';
      row.appendChild(div);
    });
    const actions = document.createElement('div');
    actions.className = 'row-actions dropdown';
    actions.setAttribute('aria-haspopup', 'menu'); actions.setAttribute('aria-expanded', 'false');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'kebab-btn dropdown__button'; btn.setAttribute('aria-label', 'More actions');
    btn.innerHTML = `<svg class="kebab-btn__icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle></svg>`;
    const menu = document.createElement('ul');
    menu.className = 'dropdown__menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', type === 'bill' ? 'Bill actions' : 'Transaction actions');
    menu.innerHTML = `<li><button type="button" class="dropdown__option" role="menuitem" data-action="delete">Delete</button></li><li><button type="button" class="dropdown__option" role="menuitem" data-action="copy">Copy info</button></li>`;
    actions.appendChild(btn); actions.appendChild(menu); row.appendChild(actions);
    return row;
  };

  const addRow = (listEl, rowEl) => {
    if (!listEl || !rowEl) return;
    listEl.prepend(rowEl);
    if (listEl === ui.tx.list) applyCategoryFilter(ui.tx.list, 'transaction', txCategoryFilter);
    if (listEl === ui.bills.list) applyCategoryFilter(ui.bills.list, 'bill', billsCategoryFilter);
    refreshAll();
  };

  const closeAllRowMenus = (scope, except = null) => {
    if (!scope) return;
    $$('[aria-expanded="true"].row-actions', scope).forEach(dd => {
      if (dd === except) return;
      dd.setAttribute('aria-expanded', 'false');
      $('.dropdown__button', dd)?.setAttribute('aria-expanded', 'false');
    });
  };

  const initRowActions = listEl => {
    if (!listEl) return;
    on(listEl, 'click', async e => {
      const dropdown = e.target.closest('.row-actions'), btn = e.target.closest('.kebab-btn'), option = e.target.closest('.dropdown__option');
      if (btn && dropdown && listEl.contains(dropdown)) {
        e.stopPropagation();
        const open = dropdown.getAttribute('aria-expanded') === 'true';
        if (open) { dropdown.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-expanded', 'false'); }
        else { closeAllRowMenus(listEl, dropdown); dropdown.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-expanded', 'true'); }
        return;
      }
      if (option && dropdown && listEl.contains(dropdown)) {
        e.stopPropagation();
        const row = option.closest('.transaction-row,.bill-row'), action = option.dataset.action;
        if (action === 'delete') { row?.remove(); refreshAll(); }
        if (action === 'copy') option.title = (await copyText(buildCopyTextFromRow(row))) ? 'Copied!' : 'Copy failed';
        dropdown.setAttribute('aria-expanded', 'false');
        $('.dropdown__button', dropdown)?.setAttribute('aria-expanded', 'false');
      }
    });
    on(listEl, 'keydown', e => {
      const dropdown = e.target.closest('.row-actions');
      if (!dropdown) return;
      const isOpen = dropdown.getAttribute('aria-expanded') === 'true', btn = $('.kebab-btn', dropdown), options = $$('.dropdown__option', dropdown);
      if (e.target === btn) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar' || e.key === 'ArrowDown') {
          e.preventDefault();
          if (!isOpen) { closeAllRowMenus(listEl, dropdown); dropdown.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-expanded', 'true'); }
          options[0]?.focus();
        }
        if (e.key === 'Escape' && isOpen) { e.preventDefault(); dropdown.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-expanded', 'false'); }
        return;
      }
      if (isOpen && options.includes(e.target)) {
        const i = options.indexOf(e.target);
        if (e.key === 'Escape') { e.preventDefault(); dropdown.setAttribute('aria-expanded', 'false'); btn?.focus(); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); (options[Math.min(options.length - 1, i + 1)] || options[0])?.focus(); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); (options[Math.max(0, i - 1)] || options[options.length - 1])?.focus(); return; }
        if (e.key === 'Home') { e.preventDefault(); options[0]?.focus(); return; }
        if (e.key === 'End') { e.preventDefault(); options[options.length - 1]?.focus(); return; }
        if (e.key === 'Tab') dropdown.setAttribute('aria-expanded', 'false');
      }
    });
  };

  const initGlobalCloseHandlers = () => {
    on(document, 'click', e => {
      if (!e.target.closest('#activityList .row-actions')) closeAllRowMenus(ui.tx.list);
      if (!e.target.closest('#billsActivityList .row-actions')) closeAllRowMenus(ui.bills.list);
    });
  };

  const initFilterSortDropdown = ({ dropdown, listEl, rowSelector, onAfter }) => {
    if (!dropdown || !listEl) return;
    const btn = $('.dropdown__button', dropdown), menu = $('.dropdown__menu', dropdown);
    const optDate = $('.dropdown__option[data-filter="date"]', dropdown), optAmount = $('.dropdown__option[data-filter="amount"]', dropdown);
    if (!btn || !menu || !optDate || !optAmount) return;
    const state = { date: 'none', amount: 'none' };
    const svg = {
      none: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7l4-4 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3v10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M16 17l-4 4-4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 11v10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
      asc: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 5l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 5v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
      desc: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19l5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 19l-5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 5v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`
    };
    const cycle = s => (s === 'none' ? 'desc' : s === 'desc' ? 'asc' : 'none');
    const setOptionState = (opt, s) => {
      opt.dataset.state = s; opt.setAttribute('aria-selected', s === 'none' ? 'false' : 'true');
      const icon = $('.filter-option__icon', opt);
      icon && (icon.innerHTML = svg[s] || svg.none);
    };
    const getRowDateValue = row => {
      const d = parseRuDate(($('.cell--date', row)?.textContent || '').trim()), t = parseTimeMinutes(($('.cell--time', row)?.textContent || '').trim());
      return (d ? d.getTime() : 0) + ((t != null ? t : 0) * 60000);
    };
    const getRowAmountValue = row => {
      const p = parseKztPrice(($('.cell--price', row)?.textContent || '').trim());
      return Number.isNaN(p) ? 0 : Math.abs(p);
    };
    const ensureSeqForExisting = () => {
      const rows = $$(rowSelector, listEl);
      if (!rows.length || !rows.some(r => !r.dataset.seq)) return;
      const n = rows.length;
      rows.forEach((r, i) => { if (!r.dataset.seq) r.dataset.seq = String(n - i); });
      const maxSeq = Math.max(0, ...rows.map(r => Number(r.dataset.seq || 0)));
      if (rowSelector === '.transaction-row') txSeq = Math.max(txSeq, maxSeq);
      if (rowSelector === '.bill-row') billSeq = Math.max(billSeq, maxSeq);
    };
    const reorder = rows => {
      const frag = document.createDocumentFragment();
      rows.forEach(r => frag.appendChild(r));
      listEl.appendChild(frag);
      onAfter && onAfter();
    };
    const applySort = () => {
      ensureSeqForExisting();
      const rows = $$(rowSelector, listEl);
      if (state.date !== 'none') {
        rows.sort((a, b) => {
          const av = getRowDateValue(a), bv = getRowDateValue(b);
          if (av === bv) return Number(b.dataset.seq || 0) - Number(a.dataset.seq || 0);
          return state.date === 'desc' ? (bv - av) : (av - bv);
        });
        return reorder(rows);
      }
      if (state.amount !== 'none') {
        rows.sort((a, b) => {
          const av = getRowAmountValue(a), bv = getRowAmountValue(b);
          if (av === bv) return Number(b.dataset.seq || 0) - Number(a.dataset.seq || 0);
          return state.amount === 'desc' ? (bv - av) : (av - bv);
        });
        return reorder(rows);
      }
      rows.sort((a, b) => Number(b.dataset.seq || 0) - Number(a.dataset.seq || 0));
      reorder(rows);
    };
    const isOpen = () => dropdown.getAttribute('aria-expanded') === 'true';
    const closeOthers = () => $$('.dropdown[aria-expanded="true"]').forEach(dd => dd !== dropdown && (dd.setAttribute('aria-expanded', 'false'), $('.dropdown__button', dd)?.setAttribute('aria-expanded', 'false')));
    const open = () => { closeOthers(); dropdown.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-expanded', 'true'); optDate.focus(); };
    const close = focusBtn => { dropdown.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-expanded', 'false'); focusBtn && btn.focus(); };
    const clickOption = which => {
      if (which === 'date') { state.date = cycle(state.date); if (state.date !== 'none') state.amount = 'none'; }
      else { state.amount = cycle(state.amount); if (state.amount !== 'none') state.date = 'none'; }
      setOptionState(optDate, state.date); setOptionState(optAmount, state.amount);
      applySort();
    };
    setOptionState(optDate, state.date); setOptionState(optAmount, state.amount);
    on(btn, 'click', () => (isOpen() ? close(true) : open()));
    on(optDate, 'click', () => clickOption('date')); on(optAmount, 'click', () => clickOption('amount'));
    on(document, 'click', e => { if (!dropdown.contains(e.target) && isOpen()) close(false); });
    on(btn, 'keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); isOpen() ? close(true) : open(); }
      if (e.key === 'Escape' && isOpen()) { e.preventDefault(); close(true); }
    });
    on(menu, 'keydown', e => {
      const opts = [optDate, optAmount], cur = opts.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); (opts[Math.min(opts.length - 1, cur + 1)] || opts[0]).focus(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); (opts[Math.max(0, cur - 1)] || opts[opts.length - 1]).focus(); return; }
      if (e.key === 'Home') { e.preventDefault(); opts[0].focus(); return; }
      if (e.key === 'End') { e.preventDefault(); opts[opts.length - 1].focus(); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); document.activeElement?.click?.(); return; }
      if (e.key === 'Tab') close(false);
    });
  };

  const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const levenshtein = (a, b) => {
    a = String(a || ''); b = String(b || '');
    const n = a.length, m = b.length;
    if (!n) return m; if (!m) return n;
    const dp = Array.from({ length: m + 1 }, (_, i) => i);
    for (let i = 1; i <= n; i++) {
      let prev = dp[0]; dp[0] = i;
      for (let j = 1; j <= m; j++) {
        const tmp = dp[j], cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
        prev = tmp;
      }
    }
    return dp[m];
  };

  const scoreActivity = (activity, q) => {
    const a = norm(activity);
    if (!a || !q) return 1e9;
    if (a === q) return 0;
    if (a.startsWith(q)) return 1;
    const idx = a.indexOf(q);
    if (idx !== -1) return 10 + idx;
    return 1000 + levenshtein(q, a);
  };

  const initSearchSuggest = ({ input, suggest, listEl, rowSelector, categoryDropdown, onResetCategory }) => {
    if (!input || !suggest || !listEl) return;
    const hide = () => { suggest.innerHTML = ''; suggest.setAttribute('aria-hidden', 'true'); };
    const jumpToRow = row => {
      if (!row) return;
      if (row.style.display === 'none' || row.getAttribute('aria-hidden') === 'true') {
        if (onResetCategory) onResetCategory();
      }
      row.classList.remove('tx-jump'); void row.offsetWidth; row.classList.add('tx-jump');
      setTimeout(() => {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.setAttribute('tabindex', '-1');
        try { row.focus({ preventScroll: true }); } catch { try { row.focus(); } catch (e) {} }
      }, 100);
      setTimeout(() => { row.classList.remove('tx-jump'); if (row.getAttribute('tabindex') === '-1') row.removeAttribute('tabindex'); }, 1300);
    };
    const render = () => {
      const q = norm(input.value);
      if (!q) return hide();
      let best = null, bestScore = 1e9;
      for (const row of $$(rowSelector, listEl)) {
        const activity = ($('.cell--activity', row)?.textContent || '').trim(), sc = scoreActivity(activity, q);
        if (sc < bestScore) { bestScore = sc; best = row; }
      }
      if (!best || bestScore >= 1e9) return hide();
      const activity = ($('.cell--activity', best)?.textContent || '').trim(), date = ($('.cell--date', best)?.textContent || '').trim(), price = ($('.cell--price', best)?.textContent || '').trim();
      suggest.innerHTML = '';
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'search-suggest__item'; b.setAttribute('role', 'option');
      b.innerHTML = `<span class="search-suggest__text">${activity}</span><span class="search-suggest__meta">${date}${price ? ` • ${price}` : ''}</span>`;
      on(b, 'mousedown', e => e.preventDefault());
      on(b, 'click', () => { jumpToRow(best); hide(); input.value = ''; });
      suggest.appendChild(b);
      suggest.setAttribute('aria-hidden', 'false');
    };
    on(input, 'input', render);
    on(input, 'keydown', e => {
      const shown = suggest.getAttribute('aria-hidden') === 'false', first = $('.search-suggest__item', suggest);
      if (e.key === 'Escape') return hide();
      if (e.key === 'Enter' && shown && first) { e.preventDefault(); first.click(); return; }
      if (e.key === 'ArrowDown' && shown && first) { e.preventDefault(); first.focus(); }
    });
    on(suggest, 'keydown', e => {
      if (e.key === 'Escape') { hide(); input.focus(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); input.focus(); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('.search-suggest__item', suggest)?.click?.(); }
    });
    on(document, 'click', e => { if (e.target !== input && !suggest.contains(e.target)) hide(); });
    hide();
    if (categoryDropdown && !onResetCategory) {
      onResetCategory = () => { setDropdownSelection(categoryDropdown, 'all'); };
    }
  };

  const initBillsModal = () => {
    const addBillBtn = $('#addBillBtn'), billModal = $('#billModal'), billForm = $('#billForm'), closeBtn = $('#billModalClose'), cancelBtn = $('#billCancelBtn');
    const inputActivity = $('#billActivity'), inputDate = $('#billDate'), inputPrice = $('#billPrice'), inputTime = $('#billTime');
    const categoryDrop = $('.js-category-modal'), statusDrop = $('.js-status-modal'), categoryBtn = $('#categoryBtnModal'), statusBtn = $('#statusBtnModal');
    const hiddenCategory = $('#billCategoryValue'), hiddenStatus = $('#billStatusValue');
    const errActivity = $('#errorActivity'), errDate = $('#errorDate'), errPrice = $('#errorPrice'), errTime = $('#errorTime'), errCategory = $('#errorCategory'), errStatus = $('#errorStatus');
    const clearErrors = () => [[inputActivity, errActivity], [inputDate, errDate], [inputPrice, errPrice], [inputTime, errTime], [categoryBtn, errCategory], [statusBtn, errStatus]]
      .forEach(([el, err]) => { el?.closest('.field')?.classList.remove('field--invalid'); err && (err.textContent = ''); });
    const setError = (inputEl, errEl, msg) => { inputEl?.closest('.field')?.classList.add('field--invalid'); errEl && (errEl.textContent = msg || ''); };
    const resetDropdownLabel = dropEl => {
      if (!dropEl) return;
      const b = $('.dropdown__button', dropEl), span = b && $('.btn__text', b);
      if (span) span.textContent = span.getAttribute('data-default-label') || span.dataset.defaultLabel || span.textContent;
      $$('.dropdown__option', dropEl).forEach(o => o.setAttribute('aria-selected', 'false'));
      dropEl.setAttribute('aria-expanded', 'false'); b && b.setAttribute('aria-expanded', 'false');
    };
    initDropdown(categoryDrop, opt => hiddenCategory && (hiddenCategory.value = opt.dataset.value || opt.textContent.trim()));
    initDropdown(statusDrop, opt => hiddenStatus && (hiddenStatus.value = opt.dataset.value || opt.textContent.trim()));
    const setDefaultDateTime = () => {
      const now = new Date();
      inputDate && (inputDate.value = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`);
      inputTime && (inputTime.value = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`);
    };
    const fmtKztNeg = n => `-${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}₸`;
    const fmtRuDate = iso => { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; };
    const open = () => {
      if (!billModal || !billForm) return;
      billForm.reset(); clearErrors(); setDefaultDateTime();
      hiddenCategory && (hiddenCategory.value = ''); hiddenStatus && (hiddenStatus.value = '');
      resetDropdownLabel(categoryDrop); resetDropdownLabel(statusDrop);
      billModal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      setTimeout(() => inputActivity?.focus(), 0);
    };
    const close = () => {
      if (!billModal) return;
      billModal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    };
    on(inputPrice, 'input', () => {
      const v = inputPrice.value;
      if (v === '' || v === '-') return;
      const n = Number(v);
      if (!Number.isNaN(n)) inputPrice.value = String(n > 0 ? -Math.trunc(n) : Math.trunc(n));
    });
    on(addBillBtn, 'click', open); on(closeBtn, 'click', close); on(cancelBtn, 'click', close);
    on(billModal, 'click', e => { if (e.target?.matches?.('.modal__overlay,[data-close="true"]')) close(); });
    on(document, 'keydown', e => { if (e.key === 'Escape' && billModal?.getAttribute('aria-hidden') === 'false') close(); });
    on(billForm, 'submit', e => {
      e.preventDefault(); clearErrors();
      const activity = (inputActivity?.value || '').trim(), dateISO = inputDate?.value || '', time24 = inputTime?.value || '';
      const category = hiddenCategory?.value || '', status = hiddenStatus?.value || '', priceVal = Number(inputPrice?.value);
      let ok = true;
      if (!activity) { setError(inputActivity, errActivity, 'Enter activity.'); ok = false; }
      if (!dateISO) { setError(inputDate, errDate, 'Select date.'); ok = false; }
      if (!time24) { setError(inputTime, errTime, 'Select time.'); ok = false; }
      if (!category) { setError(categoryBtn, errCategory, 'Choose category.'); ok = false; }
      if (!status) { setError(statusBtn, errStatus, 'Choose status.'); ok = false; }
      if (Number.isNaN(priceVal)) { setError(inputPrice, errPrice, 'Enter a number.'); ok = false; }
      else if (priceVal >= 0) { setError(inputPrice, errPrice, 'Price must be negative (this is a bill).'); ok = false; }
      if (!ok) return;
      const id = `Bill-${Math.floor(1000 + Math.random() * 9000)}`, dateHuman = fmtRuDate(dateISO);
      const timeHuman = (() => { try { const [h, m] = time24.split(':'); return `${h}:${m}`; } catch { return time24; } })();
      addRow(ui.bills.list, createRow('bill', { activity, id, date: dateHuman, price: fmtKztNeg(priceVal), time: timeHuman, category, status }));
      close();
    });
  };

  const initTransactionsModal = () => {
    const addTransactionBtn = $('#addTransactionBtn'), transactionModal = $('#transactionModal'), transactionForm = $('#transactionForm'), closeBtn = $('#transactionModalClose'), cancelBtn = $('#txCancelBtn');
    const inputActivity = $('#txActivity'), inputDate = $('#txDate'), inputPrice = $('#txPrice'), inputTime = $('#txTime');
    const categoryDrop = $('.js-category-tx-modal'), statusDrop = $('.js-status-tx-modal'), categoryBtn = $('#categoryBtnTxModal'), statusBtn = $('#statusBtnTxModal');
    const hiddenCategory = $('#txCategoryValue'), hiddenStatus = $('#txStatusValue');
    const errActivity = $('#errorTxActivity'), errDate = $('#errorTxDate'), errPrice = $('#errorTxPrice'), errTime = $('#errorTxTime'), errCategory = $('#errorTxCategory'), errStatus = $('#errorTxStatus');
    const clearErrors = () => [[inputActivity, errActivity], [inputDate, errDate], [inputPrice, errPrice], [inputTime, errTime], [categoryBtn, errCategory], [statusBtn, errStatus]]
      .forEach(([el, err]) => { el?.closest('.field')?.classList.remove('field--invalid'); err && (err.textContent = ''); });
    const setError = (inputEl, errEl, msg) => { inputEl?.closest('.field')?.classList.add('field--invalid'); errEl && (errEl.textContent = msg || ''); };
    const resetDropdownLabel = dropEl => {
      if (!dropEl) return;
      const b = $('.dropdown__button', dropEl), span = b && $('.btn__text', b);
      if (span) span.textContent = span.getAttribute('data-default-label') || span.dataset.defaultLabel || span.textContent;
      $$('.dropdown__option', dropEl).forEach(o => o.setAttribute('aria-selected', 'false'));
      dropEl.setAttribute('aria-expanded', 'false'); b && b.setAttribute('aria-expanded', 'false');
    };
    initDropdown(categoryDrop, opt => hiddenCategory && (hiddenCategory.value = opt.dataset.value || opt.textContent.trim()));
    initDropdown(statusDrop, opt => hiddenStatus && (hiddenStatus.value = opt.dataset.value || opt.textContent.trim()));
    const setDefaultDateTime = () => {
      const now = new Date();
      inputDate && (inputDate.value = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`);
      inputTime && (inputTime.value = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`);
    };
    const fmtKztLocal = n => {
      const val = Number(n) || 0, sign = val < 0 ? '-' : '';
      return `${sign}${Math.abs(val).toLocaleString('en-US', { maximumFractionDigits: 0 })}₸`;
    };
    const fmtRuDate = iso => { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; };
    const open = () => {
      if (!transactionModal || !transactionForm) return;
      transactionForm.reset(); clearErrors(); setDefaultDateTime();
      hiddenCategory && (hiddenCategory.value = ''); hiddenStatus && (hiddenStatus.value = '');
      resetDropdownLabel(categoryDrop); resetDropdownLabel(statusDrop);
      transactionModal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      setTimeout(() => inputActivity?.focus(), 0);
    };
    const close = () => {
      if (!transactionModal) return;
      transactionModal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    };
    on(addTransactionBtn, 'click', open); on(closeBtn, 'click', close); on(cancelBtn, 'click', close);
    on(transactionModal, 'click', e => { if (e.target?.matches?.('.modal__overlay,[data-close="true"]')) close(); });
    on(document, 'keydown', e => { if (e.key === 'Escape' && transactionModal?.getAttribute('aria-hidden') === 'false') close(); });
    on(transactionForm, 'submit', e => {
      e.preventDefault(); clearErrors();
      const activity = (inputActivity?.value || '').trim(), dateISO = inputDate?.value || '', time24 = inputTime?.value || '';
      const category = hiddenCategory?.value || '', status = hiddenStatus?.value || '', priceVal = Number(inputPrice?.value);
      let ok = true;
      if (!activity) { setError(inputActivity, errActivity, 'Enter activity.'); ok = false; }
      if (!dateISO) { setError(inputDate, errDate, 'Select date.'); ok = false; }
      if (!time24) { setError(inputTime, errTime, 'Select time.'); ok = false; }
      if (!category) { setError(categoryBtn, errCategory, 'Choose category.'); ok = false; }
      if (!status) { setError(statusBtn, errStatus, 'Choose status.'); ok = false; }
      if (Number.isNaN(priceVal)) { setError(inputPrice, errPrice, 'Enter a valid number.'); ok = false; }
      if (!ok) return;
      const id = `Lor-${Math.floor(1000 + Math.random() * 9000)}`, dateHuman = fmtRuDate(dateISO);
      const timeHuman = (() => { try { const [h, m] = time24.split(':'); return `${h}:${m}`; } catch { return time24; } })();
      addRow(ui.tx.list, createRow('transaction', { activity, id, date: dateHuman, price: fmtKztLocal(priceVal), time: timeHuman, category, status }));
      close();
    });
  };

  const collectMiniPanelCards = container => {
    if (!container) return [];
    return $$('.mini-panel', container).map(p => ({
      label: ($('.mini-panel__label', p)?.textContent || '').trim(),
      value: ($('.mini-panel__value', p)?.textContent || '').trim(),
      sub: ($('.mini-panel__sub', p)?.textContent || '').trim()
    })).filter(x => x.label && x.value);
  };

  const escapePdfText = s => String(s || '').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const buildSimplePdf = ({ title, subtitle, periodLine, cards, layout }) => {
    const W = 595, H = 842, margin = 48, objs = [];
    const push = s => (objs.push(s), objs.length);
    const pagesN = push(''), pageN = push('');
    const fontRegN = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const fontBoldN = push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
    const rgb = hex => {
      const h = String(hex || '').replace('#', '');
      return { r: parseInt(h.slice(0, 2), 16) / 255, g: parseInt(h.slice(2, 4), 16) / 255, b: parseInt(h.slice(4, 6), 16) / 255 };
    };
    const cBg = rgb('F5F5F7'), cBorder = rgb('E9E9E9'), cText = rgb('303030'), cMuted = rgb('8A8A8A'), cAccent = rgb('DC9DFE');
    const setFill = c => `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} rg\n`;
    const setStroke = c => `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} RG\n`;
    const drawRect = (x, y, w, h, fill, stroke) => {
      let s = '';
      if (fill) s += setFill(fill);
      if (stroke) s += setStroke(stroke);
      s += `${x} ${y} ${w} ${h} re `;
      s += fill && stroke ? 'B\n' : fill ? 'f\n' : 'S\n';
      return s;
    };
    const text = (fontKey, size, x, y, str, color) => {
      const c = color || cText;
      return `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} rg\nBT /${fontKey} ${size} Tf ${x} ${y} Td (${escapePdfText(str)}) Tj ET\n`;
    };
    const now = new Date();
    const generated = `${pad2(now.getDate())}.${pad2(now.getMonth() + 1)}.${now.getFullYear()} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    let content = '';
    content += drawRect(0, 0, W, H, cBg, null);
    content += text('F2', 18, margin, H - margin - 18, title, cText);
    content += text('F1', 11, margin, H - margin - 36, subtitle, cMuted);
    content += text('F1', 11, margin, H - margin - 52, periodLine, cMuted);
    const cardFill = { r: 1, g: 1, b: 1 }, safeValue = v => String(v || '').replace('₸', ' KZT');
    if (layout === 'tx') {
      const gap = 18, cardW = Math.floor((W - margin * 2 - gap) / 2), cardH = 110;
      const x1 = margin, x2 = margin + cardW + gap, y1 = H - margin - 52 - 30 - cardH, y2 = y1 - gap - cardH;
      const pos = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x1, y: y2 }, { x: x2, y: y2 }];
      cards.slice(0, 4).forEach((card, i) => {
        const { x, y } = pos[i] || pos[0];
        content += drawRect(x, y, cardW, cardH, cardFill, cBorder);
        content += drawRect(x, y, 4, cardH, cAccent, null);
        content += text('F1', 11, x + 14, y + cardH - 24, card.label, cMuted);
        content += text('F2', 16, x + 14, y + cardH - 48, safeValue(card.value), cText);
        if (card.sub) content += text('F1', 10, x + 14, y + 18, card.sub, cMuted);
      });
    } else {
      const cardW = W - margin * 2, cardH = 96, gap = 14;
      let y = H - margin - 52 - 34 - cardH;
      cards.slice(0, 4).forEach(card => {
        content += drawRect(margin, y, cardW, cardH, cardFill, cBorder);
        content += drawRect(margin, y, 4, cardH, cAccent, null);
        content += text('F1', 11, margin + 14, y + cardH - 24, card.label, cMuted);
        content += text('F2', 16, margin + 14, y + cardH - 48, safeValue(card.value), cText);
        if (card.sub) content += text('F1', 10, margin + 14, y + 18, card.sub, cMuted);
        y -= (cardH + gap);
      });
    }
    content += text('F1', 10, margin, 28, `Generated: ${generated}`, cMuted);
    const contentObj = `<< /Length ${content.length} >>\nstream\n${content}endstream`, contentN = push(contentObj);
    objs[pageN - 1] = `<< /Type /Page /Parent ${pagesN} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${fontRegN} 0 R /F2 ${fontBoldN} 0 R >> >> /Contents ${contentN} 0 R >>`;
    objs[pagesN - 1] = `<< /Type /Pages /Kids [${pageN} 0 R] /Count 1 >>`;
    const catalogN = push(`<< /Type /Catalog /Pages ${pagesN} 0 R >>`);
    let pdf = '%PDF-1.4\n', offsets = [0];
    for (let i = 0; i < objs.length; i++) { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`; }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objs.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogN} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    return new TextEncoder().encode(pdf);
  };

  const downloadBytes = (bytes, filename) => {
    const blob = new Blob([bytes], { type: 'application/pdf' }), url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const exportTxPdf = () => {
    const container = $('.topbar--tall .mini-panels'), cards = collectMiniPanelCards(container);
    const rangeLabel = ($('#rangeBtn .btn__text')?.textContent || 'Last 30 Days').trim();
    const now = new Date(), { start, endInclusive } = getRangeBounds(txRangeFilter, now);
    const bytes = buildSimplePdf({ title: 'Lorta - Transactions Summary', subtitle: `Range: ${rangeLabel}`, periodLine: `Period: ${fmtFull(start)} - ${fmtFull(endInclusive)}`, cards, layout: 'tx' });
    downloadBytes(bytes, `Lorta-Transactions-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const exportBillsPdf = () => {
    const container = $('.topbar--tall-bills .mini-panels'), cards = collectMiniPanelCards(container);
    const rangeLabel = ($('#rangeBtnBills .btn__text')?.textContent || 'Last 30 Days').trim();
    const now = new Date(), { start, endInclusive } = getRangeBounds(billsRangeFilter, now);
    const bytes = buildSimplePdf({ title: 'Lorta - Bills Summary', subtitle: `Range: ${rangeLabel}`, periodLine: `Period: ${fmtFull(start)} - ${fmtFull(endInclusive)}`, cards, layout: 'bills' });
    downloadBytes(bytes, `Lorta-Bills-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const initScanReceipt = () => {
    const uploadBtn = $('#scanUploadBtn'), processBtn = $('#scanProcessBtn'), removeBtn = $('#scanRemoveBtn'), addTransactionBtn = $('#scanAddTransactionBtn');
    let currentFile = null;
    const showPreview = file => {
      if (!file || !ui.scan.preview || !ui.scan.previewImg) return;
      const reader = new FileReader();
      reader.onload = e => {
        ui.scan.previewImg.src = e.target.result;
        setHidden($('.scan-upload-prompt', ui.scan.uploadArea), true);
        setHidden(ui.scan.preview, false);
        processBtn && (processBtn.disabled = false);
      };
      reader.readAsDataURL(file);
      currentFile = file;
    };
    const resetUpload = () => {
      currentFile = null;
      ui.scan.fileInput && (ui.scan.fileInput.value = '');
      setHidden($('.scan-upload-prompt', ui.scan.uploadArea), false);
      setHidden(ui.scan.preview, true);
      setHidden(ui.scan.status, true);
      setHidden(ui.scan.results, true);
      processBtn && (processBtn.disabled = true);
    };
    on(uploadBtn, 'click', () => ui.scan.fileInput?.click());
    on(ui.scan.fileInput, 'change', e => {
      const file = e.target.files?.[0];
      file && showPreview(file);
    });
    on(removeBtn, 'click', resetUpload);
    on(ui.scan.uploadArea, 'click', e => {
      if (e.target.closest('.scan-preview__remove')) return;
      if (!ui.scan.preview || ui.scan.preview.getAttribute('aria-hidden') === 'true') {
        ui.scan.fileInput?.click();
      }
    });
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evt => {
      on(ui.scan.uploadArea, evt, e => {
        e.preventDefault(); e.stopPropagation();
      });
    });
    on(ui.scan.uploadArea, 'dragenter', () => ui.scan.uploadArea?.classList.add('is-dragover'));
    on(ui.scan.uploadArea, 'dragleave', () => ui.scan.uploadArea?.classList.remove('is-dragover'));
    on(ui.scan.uploadArea, 'drop', e => {
      ui.scan.uploadArea?.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file && file.type.startsWith('image/')) {
        showPreview(file);
      }
    });
    on(processBtn, 'click', async () => {
      if (!currentFile) return;
      setHidden(ui.scan.status, false);
      if (ui.scan.status) ui.scan.status.textContent = 'Processing receipt...';
      processBtn.disabled = true;
      try {
        const base64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = reject;
          reader.readAsDataURL(currentFile);
        });
        const response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 1000,
            messages: [{
              role: 'user',
              content: [
                { type: 'image', source: { type: 'base64', media_type: currentFile.type, data: base64 } },
                { type: 'text', text: 'Extract transaction data from this receipt. Return ONLY a JSON object with: merchant (string), amount (number, positive), date (DD.MM.YYYY), time (HH:MM), category (one of: Food & Drinks, Transport, Utilities, Entertainment, Other). No markdown, no preamble.' }
              ]
            }]
          })
        });
        const data = await response.json();
        const text = data.content?.[0]?.text || '{}';
        const match = text.match(/\{[\s\S]*\}/);
        const extracted = match ? JSON.parse(match[0]) : {};
        if (ui.scan.dataGrid) {
          ui.scan.dataGrid.innerHTML = `<div class="scan-data-item"><div class="scan-data-label">Merchant</div><div class="scan-data-value" id="scanMerchant">${extracted.merchant || 'Unknown'}</div></div><div class="scan-data-item"><div class="scan-data-label">Amount</div><div class="scan-data-value" id="scanAmount">${extracted.amount || '0'}₸</div></div><div class="scan-data-item"><div class="scan-data-label">Date</div><div class="scan-data-value" id="scanDate">${extracted.date || new Date().toLocaleDateString('ru-RU')}</div></div><div class="scan-data-item"><div class="scan-data-label">Time</div><div class="scan-data-value" id="scanTime">${extracted.time || '12:00'}</div></div><div class="scan-data-item"><div class="scan-data-label">Category</div><div class="scan-data-value" id="scanCategory">${extracted.category || 'Other'}</div></div>`;
        }
        setHidden(ui.scan.status, true);
        setHidden(ui.scan.results, false);
      } catch (error) {
        if (ui.scan.status) ui.scan.status.textContent = `Error: ${error.message}`;
        processBtn.disabled = false;
      }
    });
    on(addTransactionBtn, 'click', () => {
      const merchant = $('#scanMerchant')?.textContent || 'Unknown';
      const amount = $('#scanAmount')?.textContent?.replace('₸', '') || '0';
      const date = $('#scanDate')?.textContent || '';
      const time = $('#scanTime')?.textContent || '';
      const category = $('#scanCategory')?.textContent || 'Other';
      const id = `Lor-${Math.floor(1000 + Math.random() * 9000)}`;
      addRow(ui.tx.list, createRow('transaction', { activity: merchant, id, date, price: `-${amount}₸`, time, category, status: 'Success' }));
      const txMenuItem = Array.from($$('.menu__item')).find(item => {
        const text = $('.menu__text', item)?.textContent?.trim();
        return text === 'Transaction';
      });
      txMenuItem && setActive(txMenuItem);
      resetUpload();
    });
  };

  const initSettings = () => {
    const exportBtn = $('#settingsExportBtn'), clearBtn = $('#settingsClearBtn');
    
    on(exportBtn, 'click', () => {
      const data = { transactions: readTransactionsFromList(ui.tx.list), bills: readBillsFromList(ui.bills.list), exportedAt: new Date().toISOString() };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `lorta-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click(); URL.revokeObjectURL(url);
    });
    
    on(clearBtn, 'click', () => {
      if (confirm('Clear all cached data?')) {
        localStorage.clear();
        alert('Cache cleared!');
      }
    });
  };

  const initHelp = () => {
    const articles = $$('.help-article'), chatBtn = $('#helpChatBtn');
    const articleContent = {
      overview: 'Lorta is a comprehensive finance management platform. Start by adding transactions, tracking bills, and exploring AI-powered insights.',
      transactions: 'Add transactions manually or scan receipts. Filter by category, date, or amount. Export reports as PDF.',
      ai: 'Lorta AI Chat analyzes your spending patterns, provides insights, and answers financial questions. Click on quick prompts to get started.',
      documents: 'Generate invoices, reports, and financial documents automatically using AI. Describe what you need and Lorta will create it.'
    };
    articles.forEach(article => {
      on(article, 'click', () => {
        const key = article.dataset.article;
        const content = articleContent[key] || 'Content not available.';
        alert(`${article.querySelector('.help-article__title')?.textContent}\n\n${content}`);
      });
    });
    on(chatBtn, 'click', () => {
      const aiChatMenuItem = Array.from($$('.menu__item')).find(item => {
        const text = $('.menu__text', item)?.textContent?.trim();
        return text === 'Lorta AI Chat';
      });
      aiChatMenuItem && setActive(aiChatMenuItem);
    });
  };

  const initGlobalSearch = () => {
    const searchInput = $('.topbar .search__input');
    if (!searchInput || searchInput.id === 'txSearchInput' || searchInput.id === 'billsSearchInput' || searchInput.id === 'helpSearchInput') return;
    const suggest = document.createElement('div');
    suggest.className = 'global-search-suggest';
    suggest.setAttribute('aria-hidden', 'true');
    suggest.setAttribute('role', 'listbox');
    searchInput.closest('.search')?.appendChild(suggest);
    const searchables = [
      { title: 'Bills', desc: 'Manage your bills and payments', icon: '<path d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', page: 'Bills' },
      { title: 'Lorta AI Chat', desc: 'Get financial insights from AI', icon: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 16v-4M12 8h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', page: 'Lorta AI Chat' },
      { title: 'Scan Receipt', desc: 'Upload and scan receipts', icon: '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>', page: 'Scan the receipt' },
      { title: 'Create Documents', desc: 'Generate invoices and reports', icon: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', page: 'Creating a document' },
      { title: 'Settings', desc: 'Manage your preferences', icon: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 1v6m0 6v6M5.64 5.64l4.24 4.24m4.24 4.24l4.24 4.24M1 12h6m6 0h6M5.64 18.36l4.24-4.24m4.24-4.24l4.24-4.24" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', page: 'Settings' },
      { title: 'Help Center', desc: 'Find answers and support', icon: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', page: 'Help' },
      { title: 'Learn Business', desc: 'Educational resources', icon: '<path d="M12 2a7 7 0 014 12.93V17a1 1 0 01-1 1h-2v2h-2v-2h-2a1 1 0 01-1-1v-2.07A7 7 0 0112 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 21h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>', page: 'Learn business' }
    ];
    const render = () => {
      const q = norm(searchInput.value);
      if (!q) {
        suggest.setAttribute('aria-hidden', 'true');
        suggest.innerHTML = '';
        return;
      }
      const matches = searchables.filter(item => norm(item.title).includes(q) || norm(item.desc).includes(q)).slice(0, 5);
      if (!matches.length) {
        suggest.setAttribute('aria-hidden', 'true');
        suggest.innerHTML = '';
        return;
      }
      suggest.innerHTML = matches.map(item => `<button type="button" class="global-search-suggest__item" data-page="${item.page}"><svg class="global-search-suggest__icon" width="20" height="20" viewBox="0 0 24 24">${item.icon}</svg><div class="global-search-suggest__content"><div class="global-search-suggest__title">${item.title}</div><div class="global-search-suggest__desc">${item.desc}</div></div></button>`).join('');
      suggest.setAttribute('aria-hidden', 'false');
    };
    on(searchInput, 'input', render);
    on(searchInput, 'focus', render);
    on(suggest, 'click', e => {
      const btn = e.target.closest('.global-search-suggest__item');
      if (!btn) return;
      const pageName = btn.dataset.page;
      const menuItem = Array.from($$('.menu__item')).find(item => {
        const text = $('.menu__text', item)?.textContent?.trim();
        return text === pageName;
      });
      if (menuItem) {
        setActive(menuItem);
        searchInput.value = '';
        suggest.setAttribute('aria-hidden', 'true');
        suggest.innerHTML = '';
      }
    });
    on(document, 'click', e => {
      if (!searchInput.closest('.search')?.contains(e.target)) {
        suggest.setAttribute('aria-hidden', 'true');
      }
    });
    on(searchInput, 'keydown', e => {
      if (e.key === 'Escape') {
        suggest.setAttribute('aria-hidden', 'true');
        searchInput.value = '';
      }
      if (e.key === 'Enter' && suggest.getAttribute('aria-hidden') === 'false') {
        const first = $('.global-search-suggest__item', suggest);
        first && first.click();
      }
    });
  };

  initMobileMenu(); initLearnBusiness();

  txChart = createLineChartManager({
    canvas: $('#txChart'), empty: $('#txChartEmpty'), tooltip: $('#txChartTooltip'), xl: ui.tx.xl,
    chartEl: $('.topbar--xl .tx-chart'), listEl: ui.tx.list, monthlyBtn: $('#monthlyBtn'), yearlyBtn: $('#yearlyBtn'),
    readItems: readTransactionsFromList, aggregate: aggregateSeries, getRangeKey: () => txRangeFilter,
    lines: [
      { key: 'earning', title: 'Earning', color: '#DC9DFE', hoverColor: '#C382F8', getTx: m => m.earningTx || [] },
      { key: 'spending', title: 'Spending', color: '#E7413B', hoverColor: '#FF7D76', getTx: m => m.spendingTx || [] }
    ]
  });

  billsChart = createLineChartManager({
    canvas: $('#billsChart'), empty: $('#billsChartEmpty'), tooltip: $('#billsChartTooltip'), xl: ui.bills.xl,
    chartEl: $('#billsChart')?.closest?.('.tx-chart'), listEl: ui.bills.list, monthlyBtn: $('#monthlyBtnBills'), yearlyBtn: $('#yearlyBtnBills'),
    readItems: readBillsFromList, aggregate: aggregateBillsSeries, getRangeKey: () => billsRangeFilter,
    lines: [
      { key: 'paid', title: 'Paid for', color: '#9EFFBE', hoverColor: '#62F593', getTx: m => m.paidTx || [] },
      { key: 'expected', title: 'Expected', color: '#F98327', hoverColor: '#FFB06B', getTx: m => m.expectedTx || [] },
      { key: 'overdue', title: 'Overdue', color: '#E7413B', hoverColor: '#FF7D76', getTx: m => m.overdueTx || [] }
    ]
  });

  initMenuIcons(); initMenus(); initDocsUI(); initAiChat(); initScanReceipt(); initSettings(); initHelp(); initGlobalSearch();

  const initRangeFromSelected = dropdownEl => String($('.dropdown__option[aria-selected="true"]', dropdownEl)?.dataset?.value || 'last-30');
  txRangeFilter = initRangeFromSelected($('.js-range')) || 'last-30';
  billsRangeFilter = initRangeFromSelected($('.js-range-bills')) || 'last-30';

  initDropdown($('.js-range'), opt => { txRangeFilter = String(opt.dataset.value || 'last-30'); updateTxSummary(); updateTxLabels(); txChart?.renderSoon(); });
  initDropdown($('.js-range-bills'), opt => { billsRangeFilter = String(opt.dataset.value || 'last-30'); updateBillsSummary(); updateBillsLabels(); billsChart?.renderSoon(); });
  initDropdown($('.js-category'), opt => { txCategoryFilter = String(opt.dataset.value || 'all'); applyCategoryFilter(ui.tx.list, 'transaction', txCategoryFilter); });
  initDropdown($('.js-category-bills'), opt => { billsCategoryFilter = String(opt.dataset.value || 'all'); applyCategoryFilter(ui.bills.list, 'bill', billsCategoryFilter); });

  initTogglePair($('#monthlyBtn'), $('#yearlyBtn')); initTogglePair($('#monthlyBtnBills'), $('#yearlyBtnBills'));

  initFilterSortDropdown({ dropdown: $('.js-filter'), listEl: ui.tx.list, rowSelector: '.transaction-row', onAfter: () => { txChart?.renderSoon(); updateTxSummary(); } });
  initFilterSortDropdown({ dropdown: $('.js-filter-bills'), listEl: ui.bills.list, rowSelector: '.bill-row', onAfter: () => { billsChart?.renderSoon(); updateBillsSummary(); } });

  on($('#exportBtn'), 'click', exportTxPdf); on($('#exportBtnBills'), 'click', exportBillsPdf);


try {
  const savedTransactions = await dbManager.loadTransactions();
  const savedBills = await dbManager.loadBills();
  
  if (savedTransactions.length > 0) {
    savedTransactions.forEach(tx => addRow(ui.tx.list, createRow('transaction', tx)));
  } else {
    [
      { activity: 'IP Zaman Delivery', id: 'Lor-1041', date: '03.09.2025', price: '-45,000₸', time: '09:12', category: 'Food & Drinks', status: 'Success' },
      { activity: 'LLP Nova Payroll', id: 'Lor-1042', date: '05.09.2025', price: '+1,250,000₸', time: '11:05', category: 'Salary', status: 'Success' },
      { activity: 'Taxi CityLine', id: 'Lor-1043', date: '06.09.2025', price: '-120,000₸', time: '19:41', category: 'Transport', status: 'Success' },
      { activity: 'Kasspi Refund', id: 'Lor-1044', date: '08.09.2025', price: '+380,000₸', time: '13:26', category: 'Other', status: 'Success' },
      { activity: 'Almaty Energo', id: 'Lor-1045', date: '10.09.2025', price: '-250,000₸', time: '10:18', category: 'Utilities', status: 'Success' },
      { activity: 'LLP Nova Payroll', id: 'Lor-1046', date: '12.09.2025', price: '+2,100,000₸', time: '11:03', category: 'Salary', status: 'Success' },
      { activity: 'Cinema MegaPark', id: 'Lor-1047', date: '14.09.2025', price: '-90,000₸', time: '21:10', category: 'Entertainment', status: 'Success' },
      { activity: 'Coffee Bar 12', id: 'Lor-1048', date: '15.09.2025', price: '-60,500₸', time: '08:44', category: 'Food & Drinks', status: 'Success' },
      { activity: 'Freelance Retainer', id: 'Lor-1049', date: '18.09.2025', price: '+650,000₸', time: '17:22', category: 'Other', status: 'Success' },
      { activity: 'Intercity Tickets', id: 'Lor-1050', date: '20.09.2025', price: '-310,000₸', time: '12:09', category: 'Transport', status: 'Success' },
      { activity: 'Home Internet KZ', id: 'Lor-1051', date: '22.09.2025', price: '-140,000₸', time: '16:40', category: 'Utilities', status: 'Success' },
      { activity: 'LLP Nova Payroll', id: 'Lor-1052', date: '25.09.2025', price: '+4,500,000₸', time: '11:02', category: 'Salary', status: 'Success' },
      { activity: 'Concert Hall', id: 'Lor-1053', date: '27.09.2025', price: '-520,000₸', time: '20:15', category: 'Entertainment', status: 'Success' },
      { activity: 'Client Advance', id: 'Lor-1054', date: '30.11.2025', price: '+900,000₸', time: '15:30', category: 'Other', status: 'Success' },
      { activity: 'Grocery Market', id: 'Lor-1055', date: '03.12.2025', price: '-75,000₸', time: '18:07', category: 'Food & Drinks', status: 'Success' },
      { activity: 'LLP Nova Payroll', id: 'Lor-1056', date: '07.12.2025', price: '+1,700,000₸', time: '11:04', category: 'Salary', status: 'Success' },
      { activity: 'RideShare Pro', id: 'Lor-1057', date: '11.12.2025', price: '-260,000₸', time: '09:58', category: 'Transport', status: 'Success' },
      { activity: 'Annual Bonus', id: 'Lor-1058', date: '23.12.2025', price: '+8,700,000₸', time: '12:00', category: 'Salary', status: 'Success' },
      { activity: 'Office Utilities Bundle', id: 'Lor-1059', date: '17.11.2025', price: '-980,000₸', time: '10:22', category: 'Utilities', status: 'Pending' },
      { activity: 'Equipment Service', id: 'Lor-1060', date: '21.12.2025', price: '-430,000₸', time: '14:55', category: 'Other', status: 'Success' }
    ].forEach(d => addRow(ui.tx.list, createRow('transaction', d)));
  }
  
  if (savedBills.length > 0) {
    savedBills.forEach(bill => addRow(ui.bills.list, createRow('bill', bill)));
  } else {
    [
      { activity: 'LLP Vector Utilities', id: 'Bill-0007', date: '09.10.2025', price: '-18,990₸', time: '10:12', category: 'Utilities', status: 'Awaiting' },
      { activity: 'Office Rent October', id: 'Bill-0008', date: '01.10.2025', price: '-600,000₸', time: '09:05', category: 'Other', status: 'Paid' },
      { activity: 'Home Internet KZ', id: 'Bill-0009', date: '05.10.2025', price: '-45,000₸', time: '12:30', category: 'Utilities', status: 'Paid' },
      { activity: 'Tax Payment', id: 'Bill-0010', date: '15.10.2025', price: '-320,000₸', time: '15:20', category: 'Other', status: 'Paid' },
      { activity: 'Water Supply', id: 'Bill-0011', date: '20.10.2025', price: '-22,500₸', time: '10:10', category: 'Utilities', status: 'Awaiting' },
      { activity: 'Mobile Plan', id: 'Bill-0012', date: '22.10.2025', price: '-9,900₸', time: '08:40', category: 'Utilities', status: 'Paid' },
      { activity: 'Fuel Card', id: 'Bill-0013', date: '25.10.2025', price: '-110,000₸', time: '18:15', category: 'Transport', status: 'Paid' },
      { activity: 'Office Cleaning', id: 'Bill-0014', date: '28.10.2025', price: '-55,000₸', time: '17:00', category: 'Other', status: 'Awaiting' },
      { activity: 'Electricity November', id: 'Bill-0015', date: '02.11.2025', price: '-260,000₸', time: '11:10', category: 'Utilities', status: 'Awaiting' },
      { activity: 'Software Subscription', id: 'Bill-0016', date: '03.11.2025', price: '-79,000₸', time: '09:35', category: 'Other', status: 'Paid' },
      { activity: 'Business Insurance', id: 'Bill-0017', date: '06.11.2025', price: '-140,000₸', time: '10:25', category: 'Other', status: 'Paid' },
      { activity: 'Equipment Lease', id: 'Bill-0018', date: '09.11.2025', price: '-420,000₸', time: '14:00', category: 'Other', status: 'Overdue' },
      { activity: 'Courier Services', id: 'Bill-0019', date: '11.11.2025', price: '-38,000₸', time: '16:45', category: 'Transport', status: 'Paid' },
      { activity: 'Internet Penalty', id: 'Bill-0020', date: '14.11.2025', price: '-12,000₸', time: '13:15', category: 'Utilities', status: 'Overdue' },
      { activity: 'City Parking Fines', id: 'Bill-0021', date: '26.09.2025', price: '-30,000₸', time: '19:10', category: 'Transport', status: 'Overdue' }
    ].forEach(d => addRow(ui.bills.list, createRow('bill', d)));
  }
} catch (error) {
  console.error('Failed to load user data:', error);
}


let saveTimeout;
const autoSave = async () => {
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(async () => {
    if (!authManager.isAuthenticated()) return;
    
    try {
      const transactions = readTransactionsFromList(ui.tx.list);
      const bills = readBillsFromList(ui.bills.list);
      
      await dbManager.saveTransactions(transactions);
      await dbManager.saveBills(bills);
      
      console.log('✅ Data auto-saved successfully');
    } catch (error) {
      console.error('❌ Auto-save failed:', error);
    }
  }, 2000);
};


if (ui.tx.list) {
  new MutationObserver(autoSave).observe(ui.tx.list, { 
    childList: true, 
    subtree: true 
  });
}

if (ui.bills.list) {
  new MutationObserver(autoSave).observe(ui.bills.list, { 
    childList: true, 
    subtree: true 
  });
}

  applyCategoryFilter(ui.tx.list, 'transaction', txCategoryFilter);
  applyCategoryFilter(ui.bills.list, 'bill', billsCategoryFilter);

  initRowActions(ui.tx.list); initRowActions(ui.bills.list);
  initGlobalCloseHandlers(); initBillsModal(); initTransactionsModal();

  initSearchSuggest({
    input: $('#txSearchInput'), suggest: $('#txSearchSuggest'), listEl: ui.tx.list, rowSelector: '.transaction-row',
    categoryDropdown: $('.js-category'),
    onResetCategory: () => { txCategoryFilter = 'all'; setDropdownSelection($('.js-category'), 'all'); applyCategoryFilter(ui.tx.list, 'transaction', txCategoryFilter); }
  });

  initSearchSuggest({
    input: $('#billsSearchInput'), suggest: $('#billsSearchSuggest'), listEl: ui.bills.list, rowSelector: '.bill-row',
    categoryDropdown: $('.js-category-bills'),
    onResetCategory: () => { billsCategoryFilter = 'all'; setDropdownSelection($('.js-category-bills'), 'all'); applyCategoryFilter(ui.bills.list, 'bill', billsCategoryFilter); }
  });

  const scheduleSummaries = (() => {
    let raf = 0;
    return () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { updateTxSummary(); updateBillsSummary(); }); };
  })();

  ui.tx.list && new MutationObserver(scheduleSummaries).observe(ui.tx.list, { childList: true, subtree: true, characterData: true });
  ui.bills.list && new MutationObserver(scheduleSummaries).observe(ui.bills.list, { childList: true, subtree: true, characterData: true });

  updateTxSummary(); updateBillsSummary(); updateTxLabels(); updateBillsLabels();

  
});

