// Token Radar dashboard. Reads window.RADAR (written beside dashboard/ by the
// data builder) and renders the ranked board, filters, live-token set and a
// per-protocol detail view. No network: every figure shown comes from RADAR.
// Farm plans are rendered from each row's own farm_steps strings, never re-derived.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA || !DATA.rows) return;
  var MODEL = DATA.model || {};
  var state = { q: '', category: 'all', chain: 'all', minTvl: '', view: 'pre', sort: 'implied', dir: -1, selected: null };
  var doneSteps = {};

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (n === null || n === undefined) ? 'n/a' : Number(n).toFixed(4); }

  // Recompute one row from the snapshot figures with the stated model, so the
  // detail view can show its arithmetic and check it against the board value.
  // radar-2: the base multiple is the row's own category multiple (the median
  // mcap/TVL of live-token comps in its category, or the fallback when the
  // category has too few comps), and the chain factor multiplies it in.
  function impliedOf(row) {
    var m = MODEL;
    var raw = (row.change_7d === null || row.change_7d === undefined) ? 0 : row.change_7d;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, raw));
    var growthMult = 1 + (growth / 100) * m.growth_weight;
    var age = (row.age_days === null || row.age_days === undefined) ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var baseMultiple = (row.base_multiple === null || row.base_multiple === undefined) ? m.base_multiple : row.base_multiple;
    var chainMult = (row.chain_multiplier === null || row.chain_multiplier === undefined)
      ? 1 + Math.min(Math.max((row.chains || []).length - 1, 0), m.chain_max_extra || 4) * (m.chain_step || 0.03)
      : row.chain_multiplier;
    var base = row.tvl_usd * baseMultiple;
    return { base: base, baseMultiple: baseMultiple, growthPct: growth, growthMult: growthMult, maturity: maturity, chainMult: chainMult, implied: Math.max(1, Math.round(base * growthMult * maturity * chainMult)) };
  }

  // One farm_steps string is "action. Cost: <cost>. Time: <time>." — split it
  // into its three parts for the checklist display.
  function parseStep(s) {
    var text = String(s || '');
    var ci = text.lastIndexOf(' Cost: ');
    var ti = text.lastIndexOf(' Time: ');
    if (ci < 0 || ti < 0 || ti < ci) return { action: text, cost: '', time: '' };
    var cost = text.slice(ci + 7, ti);
    var time = text.slice(ti + 7).replace(/\.$/, '');
    return { action: text.slice(0, ci).trim(), cost: cost.replace(/\.$/, '').trim(), time: time.trim() };
  }

  function fillOptions(select, values) {
    var cur = select.value;
    select.innerHTML = '<option value="all">' + (select.id === 'category' ? 'All categories' : 'All chains') + '</option>' +
      values.map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('');
    if (values.indexOf(cur) >= 0) select.value = cur;
  }

  function filtered(list) {
    var q = state.q.trim().toLowerCase();
    var min = state.minTvl === '' ? 0 : Number(state.minTvl);
    return list.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).some(function (c) { return c === state.chain; })) return false;
      if (min > 0 && !(r.tvl_usd >= min)) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sorted(list) {
    var key = state.sort, dir = state.dir;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'rank') { av = a.rank || 0; bv = b.rank || 0; }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = (a.change_7d === null || a.change_7d === undefined) ? -Infinity : a.change_7d; bv = (b.change_7d === null || b.change_7d === undefined) ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = (a.age_days === null || a.age_days === undefined) ? Infinity : a.age_days; bv = (b.age_days === null || b.age_days === undefined) ? Infinity : b.age_days; }
      else if (key === 'mcap') { av = a.mcap_usd || 0; bv = b.mcap_usd || 0; }
      else if (key === 'name') { av = String(a.name).toLowerCase(); bv = String(b.name).toLowerCase(); }
      else { av = a.implied_value_usd || 0; bv = b.implied_value_usd || 0; }
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return String(a.slug) < String(b.slug) ? -1 : 1;
    });
  }

  function sortBtn(key, label) {
    var arrow = state.sort === key ? ' <span class="arrow">' + (state.dir < 0 ? '&#8595;' : '&#8593;') + '</span>' : '';
    return '<button type="button" data-sort="' + key + '" aria-sort="' + (state.sort === key ? (state.dir < 0 ? 'descending' : 'ascending') : 'none') + '">' + label + arrow + '</button>';
  }

  function renderHead() {
    var head = $('board-head');
    if (state.view === 'live') {
      head.innerHTML = '<tr><th scope="col">' + sortBtn('name', 'Protocol') + '</th><th scope="col">Category</th><th scope="col">Chains</th>' +
        '<th scope="col">' + sortBtn('tvl', 'TVL') + '</th><th scope="col">' + sortBtn('growth', '7d') + '</th>' +
        '<th scope="col">' + sortBtn('mcap', 'Market cap') + '</th><th scope="col">Token</th></tr>';
    } else {
      head.innerHTML = '<tr><th scope="col">' + sortBtn('rank', 'Rank') + '</th><th scope="col">' + sortBtn('name', 'Protocol') + '</th>' +
        '<th scope="col">Category</th><th scope="col">Chains</th>' +
        '<th scope="col">' + sortBtn('tvl', 'TVL') + '</th><th scope="col">' + sortBtn('growth', '7d') + '</th>' +
        '<th scope="col">' + sortBtn('age', 'Age') + '</th><th scope="col">' + sortBtn('implied', 'Implied value') + '</th><th scope="col">Token</th></tr>';
    }
  }

  function rowHtml(r, maxImplied) {
    var growth = r.change_7d === null || r.change_7d === undefined ? 'n/a' : fmtPct(r.change_7d);
    var gCls = (r.change_7d === null || r.change_7d === undefined) ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
    var chains = (r.chains || []).slice(0, 2).join(', ') || '—';
    var chainTitle = (r.chains || []).join(', ');
    if (state.view === 'live') {
      return '<tr data-slug="' + esc(r.slug) + '"><td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.slug) + '</span></div></td>' +
        '<td>' + esc(r.category || 'Other') + '</td><td title="' + esc(chainTitle) + '">' + esc(chains) + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td><td class="num ' + gCls + '">' + growth + '</td>' +
        '<td class="num">' + fmtUsd(r.mcap_usd) + '</td><td><span class="tag live">already trades</span></td></tr>';
    }
    var pct = Math.max(3, Math.round((r.implied_value_usd / maxImplied) * 100));
    var top3 = r.rank <= 3 ? ' class="top3"' : '';
    return '<tr' + top3 + ' data-slug="' + esc(r.slug) + '" data-selected="' + (state.selected === r.slug) + '" tabindex="0">' +
      '<td><span class="rank-badge">' + r.rank + '</span></td>' +
      '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.slug) + '</span></div></td>' +
      '<td>' + esc(r.category || 'Other') + '</td><td title="' + esc(chainTitle) + '">' + esc(chains) + '</td>' +
      '<td class="num">' + fmtUsd(r.tvl_usd) + '</td><td class="num ' + gCls + '">' + growth + '</td>' +
      '<td class="num">' + fmtAge(r.age_days) + '</td>' +
      '<td><div class="implied"><div class="bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div><span class="num">' + fmtUsd(r.implied_value_usd) + '</span></div></td>' +
      '<td><span class="tag pre">records no token</span></td></tr>';
  }

  function renderBoard() {
    renderHead();
    var source = state.view === 'live' ? DATA.live : DATA.rows;
    var total = state.view === 'live' ? DATA.live_size : DATA.board_size;
    var list = sorted(filtered(source));
    var body = $('board-body');
    var maxImplied = (DATA.rows[0] && DATA.rows[0].implied_value_usd) || 1;
    $('board-empty').hidden = list.length > 0;
    body.innerHTML = list.map(function (r) { return rowHtml(r, maxImplied); }).join('');
    $('board-caption').textContent = state.view === 'live'
      ? 'Live-token protocols by market cap. These are market values, not implied values — select a pre-token row for a farm plan.'
      : 'Pre-token protocols, strongest implied value first. Select a row for its model breakdown and farm plan.';
    $('count').textContent = list.length + ' of ' + total + ' rows';
    $('tab-pre').setAttribute('aria-pressed', state.view === 'pre' ? 'true' : 'false');
    $('tab-live').setAttribute('aria-pressed', state.view === 'live' ? 'true' : 'false');
  }

  function renderLive() {
    var top = (DATA.live || []).slice(0, 10);
    $('live-body').innerHTML = top.map(function (r) {
      var ratio = (r.mcap_usd && r.tvl_usd) ? (r.mcap_usd / r.tvl_usd).toFixed(2) + '×' : 'n/a';
      var gCls = (r.change_7d === null || r.change_7d === undefined) ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
      return '<tr><td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.slug) + '</span></div></td>' +
        '<td>' + esc(r.category || 'Other') + '</td><td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + gCls + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtUsd(r.mcap_usd) + '</td><td class="num">' + ratio + '</td></tr>';
    }).join('');
  }

  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    var calc = impliedOf(row);
    var match = calc.implied === row.implied_value_usd;
    var steps = (row.farm_steps || []).map(parseStep);
    var key = slug;
    var done = doneSteps[key] || {};
    var stepsHtml = steps.length ? steps.map(function (s, i) {
      return '<li class="' + (done[i] ? 'done' : '') + '"><input type="checkbox" data-step="' + i + '"' + (done[i] ? ' checked' : '') + ' aria-label="Mark step ' + (i + 1) + ' done">' +
        '<div><p>' + esc(s.action) + '</p><div class="chips">' +
        (s.cost ? '<span class="chip">Cost: ' + esc(s.cost) + '</span>' : '') +
        (s.time ? '<span class="chip time">Time: ' + esc(s.time) + '</span>' : '') + '</div></div></li>';
    }).join('') : '<li><div><p>No farm plan was supplied for this protocol in the data file.</p></div></li>';
    $('detail-body').innerHTML =
      '<div class="detail-head"><div><span class="tag pre">Rank ' + row.rank + ' of ' + DATA.board_size + ' · records no token</span>' +
      '<h2 id="detail-title">' + esc(row.name) + '</h2>' +
      '<p class="sub">' + esc(row.category || 'Other') + ' · ' + esc((row.chains || []).join(', ') || '—') + '</p></div>' +
      '<button type="button" class="close" id="detail-close">Close</button></div>' +
      '<section class="detail-section"><h3>Implied value — the model, with this protocol&rsquo;s numbers</h3>' +
      '<div class="equation">' +
      '<div><span>TVL</span><b class="num">' + fmtUsd(row.tvl_usd) + '</b></div>' +
      '<div><span>Base = TVL × ' + fmtMult(calc.baseMultiple) + ' (category multiple' + (calc.baseMultiple === MODEL.base_multiple ? ', the fallback' : '') + ')</span><b class="num">' + fmtUsd(calc.base) + '</b></div>' +
      '<div><span>7-day change (clamped to ' + MODEL.growth_floor + '% … ' + MODEL.growth_cap + '%)</span><b class="num">' + fmtPct(row.change_7d) + ' → ' + calc.growthPct.toFixed(2) + '%</b></div>' +
      '<div><span>Growth multiplier</span><b class="num">' + fmtMult(calc.growthMult) + ' (board: ' + fmtMult(row.growth_multiplier) + ')</b></div>' +
      '<div><span>Age with no token</span><b class="num">' + fmtAge(row.age_days) + (row.listed_at ? ' · listed ' + esc(row.listed_at) : '') + '</b></div>' +
      '<div><span>Maturity multiplier</span><b class="num">' + fmtMult(calc.maturity) + ' (board: ' + fmtMult(row.maturity_multiplier) + ')</b></div>' +
      '<div><span>Chain multiplier (' + (row.chains || []).length + ' chain' + ((row.chains || []).length === 1 ? '' : 's') + ', +0.03 per extra chain, max +0.12)</span><b class="num">' + fmtMult(calc.chainMult) + ' (board: ' + fmtMult(row.chain_multiplier) + ')</b></div>' +
      '<div class="total"><span>Implied value</span><b class="num">' + fmtUsd(row.implied_value_usd) + '</b></div></div>' +
      '<p class="check">Recomputed from the snapshot figures above, the page gets <b>' + fmtUsd(calc.implied) + '</b> — ' +
      (match ? 'the same number the board carries.' : 'which differs from the board value ' + fmtUsd(row.implied_value_usd) + '; the data would be stale.') +
      ' This is a model estimate, not a price.</p></section>' +
      '<section class="detail-section"><h3>Protocol facts</h3><div class="facts">' +
      '<div><span>TVL</span><b>' + fmtUsd(row.tvl_usd) + '</b></div>' +
      '<div><span>7-day change</span><b>' + fmtPct(row.change_7d) + '</b></div>' +
      '<div><span>Category</span><b>' + esc(row.category || 'Other') + '</b></div>' +
      '<div><span>Chains</span><b>' + esc((row.chains || []).join(', ') || '—') + '</b></div>' +
      '<div><span>Age</span><b>' + fmtAge(row.age_days) + '</b></div>' +
      '<div><span>First listed</span><b>' + esc(row.listed_at || 'unknown') + '</b></div></div></section>' +
      '<section class="detail-section"><h3>Farm plan — ' + steps.length + ' steps</h3>' +
      '<ol class="steps">' + stepsHtml + '</ol>' +
      '<p class="check">Tick steps off as you do them. Costs and times are the plan&rsquo;s own figures from the data file; never pay to claim, and check the protocol&rsquo;s own points page before withdrawing.</p></section>';
    var dlg = $('detail');
    if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
    $('detail-close').addEventListener('click', function () { dlg.close(); });
    var boxes = $('detail-body').querySelectorAll('input[type="checkbox"]');
    boxes.forEach(function (box) {
      box.addEventListener('change', function () {
        doneSteps[key] = doneSteps[key] || {};
        doneSteps[key][Number(box.getAttribute('data-step'))] = box.checked;
        box.closest('li').classList.toggle('done', box.checked);
      });
    });
    renderBoard();
  }

  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('min')) state.minTvl = params.get('min');
    if (params.get('view') === 'live') state.view = 'live';
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.minTvl !== '') params.set('min', state.minTvl);
    if (state.view === 'live') params.set('view', 'live');
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  function resetFilters() {
    state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = '';
    $('q').value = ''; $('category').value = 'all'; $('chain').value = 'all'; $('min-tvl').value = '';
    writeHash(); renderBoard();
  }

  function init() {
    // Header, stats and model constants — all from RADAR, nothing hard-coded.
    $('meta-date').textContent = DATA.as_of;
    $('meta-model').textContent = DATA.model_version + ' model';
    $('meta-floor').textContent = fmtUsd(DATA.floor_usd);
    $('stat-watch').textContent = DATA.watchlist_size + ' / ' + DATA.watchlist_size;
    $('stat-board').textContent = String(DATA.board_size);
    $('stat-early').textContent = String(DATA.early_size);
    $('stat-live').textContent = String(DATA.live_size);
    $('stat-top').textContent = fmtUsd(DATA.rows[0] ? DATA.rows[0].implied_value_usd : 0);
    $('method-date').textContent = DATA.as_of;
    $('method-total').textContent = DATA.board_size + ' pre-token rows scored and ' + DATA.live_size + ' live-token protocols set aside';
    $('method-floor').textContent = fmtUsd(DATA.floor_usd);
    $('foot-model').textContent = DATA.model_version;
    $('foot-date').textContent = DATA.as_of;
    document.querySelectorAll('[data-model]').forEach(function (node) {
      var v = MODEL[node.getAttribute('data-model')];
      if (v !== undefined) node.textContent = String(v);
    });
    var formula = 'implied = round( tvl_usd × category_multiple × (1 + clamp(change_7d, ' + MODEL.growth_floor + ', ' + MODEL.growth_cap + ') / 100 × ' + MODEL.growth_weight + ') × (' + MODEL.maturity_floor + ' + min(age_days, ' + MODEL.maturity_days + ') / ' + MODEL.maturity_days + ' × ' + MODEL.maturity_range + ') × (1 + min(chains − 1, ' + MODEL.chain_max_extra + ') × ' + MODEL.chain_step + ') )';
    // category_multiple is the median mcap/TVL of live-token comps in the
    // protocol's own category (≥ 5 comps), else the fallback MODEL.base_multiple.
    $('formula-line').textContent = formula;
    $('formula-full').textContent = formula;

    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.concat(DATA.live || []).reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    fillOptions($('category'), cats);
    fillOptions($('chain'), chains);

    readHash();
    $('q').value = state.q;
    if (cats.indexOf(state.category) >= 0) $('category').value = state.category;
    if (chains.indexOf(state.chain) >= 0) $('chain').value = state.chain;
    $('min-tvl').value = state.minTvl;

    $('q').addEventListener('input', function () { state.q = $('q').value; writeHash(); renderBoard(); });
    $('category').addEventListener('change', function () { state.category = $('category').value; writeHash(); renderBoard(); });
    $('chain').addEventListener('change', function () { state.chain = $('chain').value; writeHash(); renderBoard(); });
    $('min-tvl').addEventListener('input', function () { state.minTvl = $('min-tvl').value; writeHash(); renderBoard(); });
    $('tab-pre').addEventListener('click', function () { state.view = 'pre'; writeHash(); renderBoard(); });
    $('tab-live').addEventListener('click', function () { state.view = 'live'; writeHash(); renderBoard(); });
    $('reset').addEventListener('click', resetFilters);
    $('clear-filters').addEventListener('click', resetFilters);
    $('board-head').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-sort]');
      if (!btn) return;
      var key = btn.getAttribute('data-sort');
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
      writeHash(); renderBoard();
    });
    $('board-body').addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-slug]');
      if (tr) openDetail(tr.getAttribute('data-slug'));
    });
    $('board-body').addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-slug]')) { e.preventDefault(); openDetail(e.target.getAttribute('data-slug')); }
    });
    $('detail').addEventListener('close', function () { state.selected = null; writeHash(); renderBoard(); });

    renderBoard();
    renderLive();
    if (state.selected) openDetail(state.selected);
  }

  init();
})();
