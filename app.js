(() => {
'use strict';

/* ========== 存储 ========== */
const KEY = 'calorie-tracker.v1';
const blank = () => ({ version: 1, profile: null, foods: {}, log: {}, meals: [], weights: [] });
let S;
function load() {
  try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || 'null') || {}); }
  catch (e) { S = blank(); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('保存失败：手机存储空间可能不够'); }
}
load();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ========== 工具 ========== */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = n => Math.round(n || 0);
const r1 = n => Math.round((n || 0) * 10) / 10;
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const dkey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseD = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseD(k); d.setDate(d.getDate() + n); return dkey(d); };
const todayKey = () => dkey(new Date());
const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
function niceDate(k) {
  const d = parseD(k), tk = todayKey();
  const md = (d.getMonth() + 1) + '月' + d.getDate() + '日';
  if (k === tk) return ['今天', md + ' ' + WD[d.getDay()]];
  if (k === addDays(tk, -1)) return ['昨天', md + ' ' + WD[d.getDay()]];
  if (k === addDays(tk, 1)) return ['明天', md + ' ' + WD[d.getDay()]];
  return [md, d.getFullYear() + '年 ' + WD[d.getDay()]];
}
let toastT;
function toast(msg) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hidden'), 2200);
}

/* ========== 计算 ========== */
const ACT = [
  { k: 1.2, n: '几乎不动', d: '坐办公室或在家，很少走路' },
  { k: 1.375, n: '轻度活动', d: '每天走路一些，偶尔站着工作' },
  { k: 1.55, n: '中度活动', d: '经常走动，或工作需要较多体力' },
  { k: 1.725, n: '很活跃', d: '体力劳动为主，一天大部分时间在动' },
];
const RATES = [
  { k: 0, n: '保持体重' }, { k: 0.25, n: '每周 0.25 kg' }, { k: 0.5, n: '每周 0.5 kg（推荐）' },
  { k: 0.75, n: '每周 0.75 kg' }, { k: 1, n: '每周 1 kg' },
];
const KCAL_PER_KG = 7700;

function ageOf(p) {
  if (!p.birthYear) return p.age || 30;
  const now = new Date();
  let a = now.getFullYear() - p.birthYear;
  if (p.birthMonth && now.getMonth() + 1 < p.birthMonth) a--;
  return a;
}
function sortedWeights() { return S.weights.slice().sort((a, b) => a.d < b.d ? -1 : 1); }
// 7 天平均（以最近一次称重为终点）
function trendAt(k) {
  const ws = sortedWeights().filter(w => w.d <= k);
  if (!ws.length) return null;
  const last = ws[ws.length - 1].d, from = addDays(last, -6);
  const win = ws.filter(w => w.d >= from);
  return win.reduce((s, w) => s + w.kg, 0) / win.length;
}
function currentWeight() { return trendAt(todayKey()) || (S.profile && S.profile.weight) || 70; }

function calc(p = S.profile, w = currentWeight()) {
  const age = ageOf(p), h = p.height, male = p.sex === 'm';
  const bmr = 10 * w + 6.25 * h - 5 * age + (male ? 5 : -161);
  const tdee = bmr * p.activity;
  let rate = p.rate;
  const reached = p.goalWeight && rate > 0 && w <= p.goalWeight;
  if (reached) rate = 0;
  const deficitWanted = rate * KCAL_PER_KG / 7;
  const sexMin = male ? 1500 : 1200;
  const floor = Math.max(bmr, sexMin, tdee * 0.75);
  let budget = tdee - deficitWanted, warns = [];
  if (rate > 0 && budget < floor) {
    budget = Math.min(floor, tdee);
    const why = [];
    if (tdee - deficitWanted < bmr) why.push('低于基础代谢');
    if (tdee - deficitWanted < sexMin) why.push('低于' + (male ? '男' : '女') + '性最低 ' + sexMin + ' 千卡');
    if (deficitWanted > tdee * 0.25) why.push('缺口超过每日消耗的 25%');
    warns.push('这个减重速度太激进（' + why.join('、') + '），已自动调回安全值。');
  }
  if (rate > w * 0.01) warns.push('每周减 ' + rate + ' kg 超过了体重的 1%，建议放慢。');
  if (reached) warns.push('已达到目标体重，预算按保持体重计算。可以在"我的"里设新目标。');
  if (p.customBudget) { budget = p.customBudget; warns = ['你手动设了每日预算 ' + p.customBudget + ' 千卡，自动计算只作参考。']; }
  const deficit = tdee - budget;
  const weekly = deficit * 7 / KCAL_PER_KG;
  const protein = (p.proteinPerKg || 1.8) * w;
  const fat = budget * (p.fatPct || 25) / 100 / 9;
  const carbs = Math.max(0, (budget - protein * 4 - fat * 9) / 4);
  return { age, w, bmr, tdee, rate, deficitWanted, deficit, budget, weekly, protein, fat, carbs, fiber: 30, warns, floor };
}

/* ========== 食物与营养 ========== */
const NK = ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'satfat', 'fiber', 'salt'];
const NNAME = { kcal: '热量', protein: '蛋白质', carbs: '碳水', sugar: '其中糖', fat: '脂肪', satfat: '其中饱和脂肪', fiber: '膳食纤维', salt: '盐' };
const NUNIT = { kcal: '千卡' };
const foodName = f => f.nameZh || f.name || '未命名食物';
function nutFor(per100, g) { const o = {}; NK.forEach(k => o[k] = (per100[k] || 0) * g / 100); return o; }
function sumN(list) { const o = {}; NK.forEach(k => o[k] = 0); list.forEach(n => NK.forEach(k => o[k] += n[k] || 0)); return o; }
function dayOf(k) { return S.log[k] || { items: [], ex: [] }; }
function ensureDay(k) { if (!S.log[k]) S.log[k] = { items: [], ex: [] }; return S.log[k]; }
function itemNut(it) { return nutFor(it.per100, it.g); }
function dayTotals(k) {
  const d = dayOf(k);
  const n = sumN(d.items.map(itemNut));
  const exRaw = d.ex.reduce((s, e) => s + (e.kcal || 0), 0);
  const back = S.profile.exBack == null ? 0.5 : S.profile.exBack;
  return { n, exRaw, ex: exRaw * back, back };
}
function recentFoods(limit = 30) {
  const seen = new Map();
  Object.keys(S.log).sort().reverse().forEach(k => S.log[k].items.slice().reverse().forEach(it => {
    if (!seen.has(it.foodId) && S.foods[it.foodId]) seen.set(it.foodId, it.g);
  }));
  return [...seen.entries()].slice(0, limit).map(([id, g]) => ({ f: S.foods[id], g }));
}
function upsertFood(f) { f.updatedAt = Date.now(); S.foods[f.id] = f; save(); return f; }
function foodByBarcode(code) { return Object.values(S.foods).find(f => f.barcode === code); }

/* ========== Open Food Facts ========== */
const OFF_FIELDS = 'code,product_name,product_name_zh,product_name_en,generic_name,brands,quantity,serving_size,serving_quantity,product_quantity,nutriments';
function offToFood(p) {
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g'];
  if (kcal == null && n['energy-kj_100g'] != null) kcal = n['energy-kj_100g'] / 4.184;
  if (kcal == null && n['energy_100g'] != null) kcal = n['energy_100g'] / 4.184;
  if (kcal == null) return null;
  const per100 = {
    kcal: num(kcal), protein: num(n.proteins_100g), carbs: num(n.carbohydrates_100g), sugar: num(n.sugars_100g),
    fat: num(n.fat_100g), satfat: num(n['saturated-fat_100g']), fiber: num(n.fiber_100g),
    salt: n.salt_100g != null ? num(n.salt_100g) : num(n.sodium_100g) * 2.5,
  };
  const servings = [];
  if (num(p.serving_quantity) > 0) servings.push({ n: '1 份（' + (p.serving_size || r0(p.serving_quantity) + 'g') + '）', g: num(p.serving_quantity) });
  if (num(p.product_quantity) > 0 && num(p.product_quantity) !== num(p.serving_quantity)) servings.push({ n: '整包（' + (p.quantity || r0(p.product_quantity) + 'g') + '）', g: num(p.product_quantity) });
  const unit = /ml|l\b|cl/i.test(p.quantity || '') ? 'ml' : 'g';
  return {
    id: 'off-' + p.code, source: 'off', barcode: p.code,
    name: p.product_name_en || p.product_name || p.generic_name || ('条码 ' + p.code),
    nameZh: p.product_name_zh || '', brand: (p.brands || '').split(',')[0].trim(),
    unit, per100, servings,
  };
}
async function offFetch(url) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(tm); }
}
async function offBarcode(code) {
  const j = await offFetch('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json?fields=' + OFF_FIELDS);
  if (!j || j.status !== 1 || !j.product) return { notFound: true };
  const f = offToFood(Object.assign({ code }, j.product));
  return f ? { food: f } : { noNutrition: true, name: j.product.product_name };
}
async function offSearch(q) {
  // 先在英国站搜（只含英国在售商品），没结果再搜全球
  const qs = '/cgi/search.pl?action=process&search_simple=1&json=1&page_size=25&sort_by=unique_scans_n&search_terms=' + encodeURIComponent(q) + '&fields=' + OFF_FIELDS;
  let j = await offFetch('https://uk.openfoodfacts.org' + qs);
  let list = (j.products || []).map(offToFood).filter(Boolean);
  if (!list.length) { j = await offFetch('https://world.openfoodfacts.org' + qs); list = (j.products || []).map(offToFood).filter(Boolean); }
  return list;
}

/* ========== 运动 ========== */
const EX = [
  { n: '散步（慢）', met: 3.0 }, { n: '快走', met: 4.3 }, { n: '慢跑（约 8 km/h）', met: 8.3 }, { n: '跑步（约 10 km/h）', met: 9.8 },
  { n: '骑车（休闲）', met: 4.0 }, { n: '骑车（较快）', met: 8.0 }, { n: '健身房力量训练', met: 5.0 }, { n: '椭圆机', met: 5.0 },
  { n: '游泳（一般）', met: 6.0 }, { n: '跳绳', met: 11.0 }, { n: '爬楼梯', met: 8.0 }, { n: 'HIIT / 循环训练', met: 8.0 },
  { n: '瑜伽 / 拉伸', met: 2.5 }, { n: '羽毛球', met: 5.5 }, { n: '篮球', met: 6.5 }, { n: '足球', met: 7.0 },
  { n: '打扫家务', met: 3.3 }, { n: '跳舞', met: 5.0 },
];
// 净消耗：扣掉本来就会消耗的静息 1 MET，避免和每日消耗重复计算
const exKcal = (met, kg, min) => Math.max(0, (met - 1) * kg * min / 60);

/* ========== 视图 ========== */
let view = 'today', curDay = todayKey();
const main = $('#main');

function render() {
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  if (!S.profile) { $('nav.tabs').classList.add('hidden'); return renderSetup(); }
  $('nav.tabs').classList.remove('hidden');
  ({ today: renderToday, weight: renderWeight, foods: renderFoods, me: renderMe })[view]();
  window.scrollTo(0, 0);
}
document.querySelectorAll('nav.tabs button').forEach(b => b.onclick = () => { view = b.dataset.v; if (view === 'today') curDay = todayKey(); render(); });

/* ---------- 今天 ---------- */
function ring(pct, over) {
  const R = 64, C = 2 * Math.PI * R, p = Math.max(0, Math.min(1, pct));
  return `<svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="${R}" fill="none" stroke="var(--line)" stroke-width="13"/>
  <circle cx="75" cy="75" r="${R}" fill="none" stroke="${over ? 'var(--danger)' : 'var(--brand)'}" stroke-width="13" stroke-linecap="round" stroke-dasharray="${C * p} ${C}"/></svg>`;
}
function macroBar(name, val, goal, color) {
  const pct = goal ? Math.min(100, val / goal * 100) : 0;
  return `<div class="macro"><div class="t"><span>${name}</span><span class="num">${r0(goal)}g</span></div>
  <div class="bar"><i style="width:${pct}%;background:${color}"></i></div><div class="v num">${r0(val)} g${val > goal * 1.05 ? ' <span style="color:var(--danger)">↑</span>' : ''}</div></div>`;
}
function renderToday() {
  const k = curDay, c = calc(S.profile, trendAt(k) || currentWeight()), T = dayTotals(k), d = dayOf(k);
  const rem = c.budget - T.n.kcal + T.ex, over = rem < 0;
  const [dn, ds] = niceDate(k);
  const mealOrder = ['breakfast', 'lunch', 'dinner', 'snack'];
  const yd = dayOf(addDays(k, -1));
  main.innerHTML = `
  <header class="top"><div class="datenav">
    <button class="iconbtn" id="prevD" aria-label="前一天">‹</button>
    <div class="d" id="pickD">${dn}<small>${ds}</small></div>
    <button class="iconbtn" id="nextD" aria-label="后一天">›</button></div>
    <input type="date" id="dateInp" class="hidden" value="${k}"></header>
  <div class="card">
    <div class="summary">
      <div class="ring ${over ? 'over' : ''}">${ring(T.n.kcal / Math.max(1, c.budget + T.ex), over)}
        <div class="mid"><div class="lab">${over ? '超出' : '还能吃'}</div><div class="big num">${r0(Math.abs(rem))}</div><div class="lab">千卡</div></div></div>
      <div class="eq">
        <span>预算</span><b class="num">${r0(c.budget)}</b>
        <span>− 已吃</span><b class="num">${r0(T.n.kcal)}</b>
        <span>+ 运动${T.back < 1 && T.exRaw ? `<small class="muted">（×${r0(T.back * 100)}%）</small>` : ''}</span><b class="num">${r0(T.ex)}</b>
        <span class="tot">= ${over ? '超出' : '剩余'}</span><b class="num tot" style="${over ? 'color:var(--danger)' : 'color:var(--brand)'}">${r0(Math.abs(rem))}</b>
      </div>
    </div>
    <div class="macros">
      ${macroBar('蛋白质', T.n.protein, c.protein, 'var(--p)')}
      ${macroBar('碳水', T.n.carbs, c.carbs, 'var(--c)')}
      ${macroBar('脂肪', T.n.fat, c.fat, 'var(--f)')}
    </div>
    <div class="extra"><span>纤维 <b class="num">${r0(T.n.fiber)}</b>/30 g</span><span>糖 <b class="num">${r0(T.n.sugar)}</b> g</span><span>盐 <b class="num">${r1(T.n.salt)}</b> g</span></div>
  </div>
  ${mealOrder.map(m => {
    const its = d.items.filter(i => i.meal === m);
    const kc = its.reduce((s, i) => s + itemNut(i).kcal, 0);
    const yIts = yd.items.filter(i => i.meal === m);
    return `<div class="card meal"><h2>${t('meals.' + m)}<span class="k num">${its.length ? r0(kc) + ' 千卡' : ''}</span>
      ${its.length ? `<button class="iconbtn" data-mealmenu="${m}" aria-label="更多">⋯</button>` : ''}</h2>
      ${its.length ? `<div class="items">${its.map(i => `<div class="item" data-it="${i.id}"><div class="nm"><div>${esc(i.name)}</div><small class="num">${r0(i.g)} ${i.unit || 'g'} · 蛋白 ${r0(itemNut(i).protein)}g</small></div><div class="kc num">${r0(itemNut(i).kcal)}</div></div>`).join('')}</div>` : ''}
      <div class="mealbtns"><button class="chip add" data-add="${m}">＋ 添加</button><button class="chip" data-scan="${m}">扫条码</button>
      ${!its.length && yIts.length ? `<button class="chip" data-copy="${m}">复制${k === todayKey() ? '昨天' : '前一天'}的</button>` : ''}</div></div>`;
  }).join('')}
  <div class="card meal"><h2>运动<span class="k num">${T.exRaw ? r0(T.exRaw) + ' 千卡' : ''}</span></h2>
    ${d.ex.length ? `<div class="items">${d.ex.map(e => `<div class="item" data-ex="${e.id}"><div class="nm"><div>${esc(e.name)}</div><small>${e.min ? e.min + ' 分钟' : '手动填写'}</small></div><div class="kc num">${r0(e.kcal)}</div></div>`).join('')}</div>` : ''}
    <div class="mealbtns"><button class="chip add" id="addEx">＋ 添加运动</button></div>
    ${T.exRaw ? `<div class="muted small" style="margin-top:8px">运动消耗按 ${r0(T.back * 100)}% 加回剩余热量，可在"我的"里修改。</div>` : ''}
  </div>
  ${c.warns.length ? `<div class="warn">${c.warns.map(esc).join('<br>')}</div>` : ''}`;
  $('#prevD').onclick = () => { curDay = addDays(curDay, -1); render(); };
  $('#nextD').onclick = () => { curDay = addDays(curDay, 1); render(); };
  $('#pickD').onclick = () => { const i = $('#dateInp'); i.classList.remove('hidden'); i.style.cssText = 'position:absolute;opacity:0;width:1px;height:1px'; if (i.showPicker) { try { i.showPicker(); } catch (e) { i.focus(); } } else i.focus(); };
  $('#dateInp').onchange = e => { if (e.target.value) { curDay = e.target.value; render(); } };
  main.querySelectorAll('[data-add]').forEach(b => b.onclick = () => openAdd(b.dataset.add));
  main.querySelectorAll('[data-scan]').forEach(b => b.onclick = () => openScanner(b.dataset.scan));
  main.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => {
    const m = b.dataset.copy, src = dayOf(addDays(k, -1)).items.filter(i => i.meal === m), day = ensureDay(k);
    src.forEach(i => day.items.push(Object.assign({}, i, { id: uid(), ts: Date.now() })));
    save(); render(); toast('已复制 ' + src.length + ' 样');
  });
  main.querySelectorAll('[data-it]').forEach(el => el.onclick = () => openEntry(k, el.dataset.it));
  main.querySelectorAll('[data-ex]').forEach(el => el.onclick = () => openExercise(k, el.dataset.ex));
  main.querySelectorAll('[data-mealmenu]').forEach(b => b.onclick = () => openMealMenu(k, b.dataset.mealmenu));
  $('#addEx').onclick = () => openExercise(k);
}

/* ---------- 底部弹层 ---------- */
let sheetStack = [];
function sheet(title, html, { full = false, onClose } = {}) {
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet ${full ? 'full' : ''}" role="dialog" aria-label="${esc(title)}"><div class="hd"><h3>${esc(title)}</h3><button class="iconbtn" data-x aria-label="关闭">✕</button></div><div class="bd">${html}</div></div>`;
  document.body.appendChild(bg);
  document.body.style.overflow = 'hidden';
  const api = {
    el: bg, bd: $('.bd', bg),
    close() { bg.remove(); sheetStack = sheetStack.filter(s => s !== api); if (!sheetStack.length) document.body.style.overflow = ''; onClose && onClose(); },
  };
  bg.addEventListener('click', e => { if (e.target === bg) api.close(); });
  $('[data-x]', bg).onclick = () => api.close();
  sheetStack.push(api);
  return api;
}
function confirmBox(msg, okText, fn, danger = true) {
  const s = sheet('请确认', `<p>${esc(msg)}</p><div class="btns"><button class="btn ghost" data-c>取消</button><button class="btn ${danger ? 'danger' : ''}" data-o>${esc(okText)}</button></div>`);
  $('[data-c]', s.el).onclick = () => s.close();
  $('[data-o]', s.el).onclick = () => { s.close(); fn(); };
}

/* ---------- 添加食物 ---------- */
function foodRow(f, extra = '') {
  return `<div class="fi" data-fid="${esc(f.id)}"><div class="nm"><div>${esc(foodName(f))}${f.source === 'custom' ? '<span class="tag">自建</span>' : ''}</div>
  <small>${esc([f.nameZh && f.name !== f.nameZh ? f.name : '', f.brand].filter(Boolean).join(' · '))}${f.nameZh || f.brand ? ' · ' : ''}<span class="num">${r0(f.per100.kcal)} 千卡/100${f.unit || 'g'}</span>${extra}</small></div><div>›</div></div>`;
}
function searchLocal(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const words = q.split(/\s+/);
  return Object.values(S.foods).filter(f => {
    const hay = [f.name, f.nameZh, f.brand, f.barcode].join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  }).slice(0, 50);
}
function openAdd(meal) {
  const s = sheet('添加到' + t('meals.' + meal), `
    <div class="search"><input class="inp" id="q" placeholder="搜索食物（中英文都可以）" autocomplete="off" enterkeyhint="search">
    <div class="btns" style="margin-top:8px"><button class="btn sec" id="bScan">扫条码</button><button class="btn sec" id="bNew">新建食物</button></div></div>
    <div id="res"></div>`, { full: true });
  const res = $('#res', s.el), q = $('#q', s.el);
  const pick = list => res.querySelectorAll('[data-fid]').forEach(el => el.onclick = () => {
    const f = list.find(x => x.id === el.dataset.fid);
    openPortion(f, { meal, day: curDay, onDone: () => { s.close(); render(); } });
  });
  function base() {
    const rec = recentFoods(), meals = S.meals;
    res.innerHTML = (meals.length ? `<div class="sec-t">常用餐</div><div class="flist">${meals.map(m => `<div class="fi" data-meal="${m.id}"><div class="nm"><div>${esc(m.name)}</div><small class="num">${m.items.length} 样 · ${r0(m.items.reduce((a, i) => a + (S.foods[i.foodId] ? S.foods[i.foodId].per100.kcal * i.g / 100 : 0), 0))} 千卡</small></div><div class="chip add">加入</div></div>`).join('')}</div>` : '')
      + `<div class="sec-t">最近吃过</div>` + (rec.length ? `<div class="flist">${rec.map(r => foodRow(r.f, ` · 上次 ${r0(r.g)}${r.f.unit || 'g'}`)).join('')}</div>` : `<div class="empty">还没有记录。可以搜索、扫条码，或者新建食物。</div>`);
    pick(rec.map(r => r.f));
    res.querySelectorAll('[data-meal]').forEach(el => el.onclick = () => {
      const m = S.meals.find(x => x.id === el.dataset.meal), day = ensureDay(curDay);
      let n = 0;
      m.items.forEach(i => { const f = S.foods[i.foodId]; if (f) { day.items.push(mkEntry(f, i.g, meal)); n++; } });
      save(); s.close(); render(); toast('已加入"' + m.name + '"（' + n + ' 样）');
    });
  }
  let timer;
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(doLocal, 150); };
  q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); doOnline(); } };
  function doLocal() {
    const v = q.value.trim();
    if (!v) return base();
    const loc = searchLocal(v);
    res.innerHTML = `<div class="sec-t">我的食物库</div>` + (loc.length ? `<div class="flist">${loc.map(f => foodRow(f)).join('')}</div>` : `<div class="empty">本地没找到</div>`)
      + `<button class="btn ghost block" id="bOnline" style="margin-top:10px">在线搜索"${esc(v)}"（Open Food Facts）</button>
      <div class="muted small" style="margin-top:6px">在线库里英国商品大多是英文名，用英文搜更容易找到，比如 "tesco chicken breast"。</div><div id="onl"></div>`;
    pick(loc);
    $('#bOnline', s.el).onclick = doOnline;
  }
  async function doOnline() {
    const v = q.value.trim(); if (!v) return;
    if (!$('#onl', s.el)) doLocal();
    const box = $('#onl', s.el); box.innerHTML = `<div class="empty">正在搜索…</div>`;
    try {
      const list = await offSearch(v);
      box.innerHTML = `<div class="sec-t">在线结果</div>` + (list.length ? `<div class="flist">${list.map(f => foodRow(f)).join('')}</div>` : `<div class="empty">没有找到。可以换个英文关键词，或者新建食物。</div>`);
      box.querySelectorAll('[data-fid]').forEach(el => el.onclick = () => {
        const f = list.find(x => x.id === el.dataset.fid);
        openPortion(S.foods[f.id] || f, { meal, day: curDay, isNew: !S.foods[f.id], onDone: () => { s.close(); render(); } });
      });
    } catch (e) { box.innerHTML = `<div class="empty">网络出错了，或者在线库太忙（每分钟最多搜 10 次）。稍后再试。</div>`; }
  }
  $('#bScan', s.el).onclick = () => openScanner(meal, () => { s.close(); render(); });
  $('#bNew', s.el).onclick = () => openFoodEdit(null, { onSaved: f => openPortion(f, { meal, day: curDay, onDone: () => { s.close(); render(); } }) });
  base();
}
function mkEntry(f, g, meal) {
  return { id: uid(), ts: Date.now(), meal, foodId: f.id, name: foodName(f), unit: f.unit || 'g', g, per100: Object.assign({}, f.per100) };
}

/* ---------- 份量 ---------- */
function portionHTML(f, g, meal, showMeal = true) {
  const n = nutFor(f.per100, g), u = f.unit || 'g';
  return `
  <div class="muted small">${esc([f.nameZh && f.name, f.brand, f.barcode && '条码 ' + f.barcode].filter(Boolean).join(' · '))}</div>
  <div class="nut"><div><b class="num">${r0(n.kcal)}</b><span>千卡</span></div><div><b class="num" style="color:var(--p)">${r1(n.protein)}</b><span>蛋白质 g</span></div><div><b class="num" style="color:var(--c)">${r1(n.carbs)}</b><span>碳水 g</span></div><div><b class="num" style="color:var(--f)">${r1(n.fat)}</b><span>脂肪 g</span></div></div>
  <label class="f"><span>吃了多少（${u}）</span><input class="inp" id="g" type="number" inputmode="decimal" value="${r1(g)}" min="0" step="any"></label>
  <div class="seg" id="sv">${(f.servings || []).map((s, i) => `<button data-sv="${i}">${esc(s.n)} · ${r0(s.g)}${u}</button>`).join('')}<button data-g="100">100${u}</button>
  ${(f.servings || []).length ? `<button data-half="1">半份</button><button data-dbl="1">2 份</button>` : ''}</div>
  ${showMeal ? `<label class="f"><span>餐次</span><div class="seg" id="ml">${['breakfast', 'lunch', 'dinner', 'snack'].map(m => `<button data-m="${m}" class="${m === meal ? 'on' : ''}">${t('meals.' + m)}</button>`).join('')}</div></label>` : ''}
  <details style="margin-top:6px"><summary class="muted small">更多营养（按这次的量）</summary><table class="nut2">${NK.map(k => `<tr><td>${NNAME[k]}</td><td class="num">${k === 'kcal' ? r0(n[k]) + ' 千卡' : r1(n[k]) + ' g'}</td></tr>`).join('')}</table></details>`;
}
function openPortion(f, { meal, day, entry, isNew, onDone }) {
  let g = entry ? entry.g : ((f.servings && f.servings[0]) ? f.servings[0].g : (recentFoods(200).find(r => r.f.id === f.id) || {}).g || 100);
  let m = entry ? entry.meal : meal;
  const s = sheet(foodName(f), `<div id="pw"></div>
    ${isNew ? `<label class="f"><span>中文名（选填，存下来以后显示这个名字）</span><input class="inp" id="zh" placeholder="比如：Tesco 鸡胸肉" value="${esc(f.nameZh || '')}"></label>` : ''}
    <div class="btns">${entry ? '<button class="btn danger" id="del">删除</button>' : `<button class="btn ghost" id="ed">改营养信息</button>`}<button class="btn" id="ok">${entry ? '保存' : '添加'}</button></div>`);
  const pw = $('#pw', s.el);
  function draw(keepFocus) {
    pw.innerHTML = portionHTML(f, g, m);
    const gi = $('#g', s.el);
    gi.oninput = () => { g = num(gi.value); const n = nutFor(f.per100, g); const bs = pw.querySelectorAll('.nut b'); bs[0].textContent = r0(n.kcal); bs[1].textContent = r1(n.protein); bs[2].textContent = r1(n.carbs); bs[3].textContent = r1(n.fat); pw.querySelectorAll('.nut2 td.num').forEach((td, i) => td.textContent = i === 0 ? r0(n.kcal) + ' 千卡' : r1(n[NK[i]]) + ' g'); };
    pw.querySelectorAll('[data-sv]').forEach(b => b.onclick = () => { g = f.servings[b.dataset.sv].g; draw(); });
    pw.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { g = num(b.dataset.g); draw(); });
    pw.querySelectorAll('[data-half]').forEach(b => b.onclick = () => { g = f.servings[0].g / 2; draw(); });
    pw.querySelectorAll('[data-dbl]').forEach(b => b.onclick = () => { g = f.servings[0].g * 2; draw(); });
    pw.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { m = b.dataset.m; pw.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); });
  }
  draw();
  if (entry) $('#del', s.el).onclick = () => { const d = ensureDay(day); d.items = d.items.filter(i => i.id !== entry.id); save(); s.close(); onDone && onDone(); toast('已删除'); };
  else $('#ed', s.el).onclick = () => openFoodEdit(f, { onSaved: nf => { s.close(); openPortion(nf, { meal: m, day, onDone }); } });
  $('#ok', s.el).onclick = () => {
    if (!(g > 0)) return toast('请填吃了多少');
    if (isNew) { const zh = $('#zh', s.el).value.trim(); if (zh) f.nameZh = zh; }
    if (!S.foods[f.id] || isNew) upsertFood(f);
    const d = ensureDay(day);
    if (entry) { Object.assign(entry, { g, meal: m }); }
    else d.items.push(mkEntry(S.foods[f.id], g, m));
    save(); s.close(); onDone && onDone(); toast(entry ? '已保存' : '已添加 ' + r0(nutFor(f.per100, g).kcal) + ' 千卡');
  };
}
function openEntry(day, id) {
  const e = dayOf(day).items.find(i => i.id === id); if (!e) return;
  const f = S.foods[e.foodId] || { id: e.foodId, name: e.name, unit: e.unit, per100: e.per100, servings: [] };
  const ff = Object.assign({}, f, { per100: e.per100 });
  openPortion(ff, { day, entry: e, onDone: render });
}
function openMealMenu(day, meal) {
  const its = dayOf(day).items.filter(i => i.meal === meal);
  const s = sheet(t('meals.' + meal), `
    <button class="btn sec block" id="saveMeal">把这一餐存为常用餐</button>
    <div class="muted small" style="margin:6px 2px 14px">以后在"添加食物"里一键加入同样的组合。</div>
    ${day !== todayKey() ? `<button class="btn sec block" id="toToday">复制到今天的${t('meals.' + meal)}</button><div style="height:12px"></div>` : ''}
    <button class="btn ghost block" id="clr" style="color:var(--danger)">清空这一餐</button>`);
  $('#saveMeal', s.el).onclick = () => {
    s.close();
    const s2 = sheet('存为常用餐', `<label class="f"><span>名字</span><input class="inp" id="mn" value="${esc(t('meals.' + meal))}：${esc(its.slice(0, 2).map(i => i.name).join(' + '))}"></label><button class="btn block" id="ok">保存</button>`);
    $('#ok', s2.el).onclick = () => { S.meals.push({ id: uid(), name: $('#mn', s2.el).value.trim() || '常用餐', items: its.map(i => ({ foodId: i.foodId, g: i.g })) }); save(); s2.close(); toast('已存为常用餐'); };
  };
  if ($('#toToday', s.el)) $('#toToday', s.el).onclick = () => { const d = ensureDay(todayKey()); its.forEach(i => d.items.push(Object.assign({}, i, { id: uid(), ts: Date.now() }))); save(); s.close(); toast('已复制到今天'); };
  $('#clr', s.el).onclick = () => { s.close(); confirmBox('清空这一餐的 ' + its.length + ' 样食物？', '清空', () => { const d = ensureDay(day); d.items = d.items.filter(i => i.meal !== meal); save(); render(); }); };
}

/* ---------- 新建 / 编辑食物 ---------- */
function openFoodEdit(f, { barcode, onSaved } = {}) {
  const isNew = !f || !S.foods[f.id];
  f = f ? JSON.parse(JSON.stringify(f)) : { id: 'c-' + uid(), source: 'custom', name: '', nameZh: '', brand: '', barcode: barcode || '', unit: 'g', per100: {}, servings: [] };
  const p = f.per100;
  const s = sheet(isNew && f.source !== 'off' ? '新建食物' : '编辑食物', `
    <label class="f"><span>名字 *</span><input class="inp" id="nm" value="${esc(f.nameZh || f.name)}" placeholder="比如：自制燕麦粥"></label>
    ${f.nameZh && f.name ? `<div class="muted small">原名：${esc(f.name)}</div>` : ''}
    <div class="grid2"><label class="f"><span>品牌</span><input class="inp" id="br" value="${esc(f.brand)}"></label>
    <label class="f"><span>条码</span><input class="inp" id="bc" inputmode="numeric" value="${esc(f.barcode)}"></label></div>
    <label class="f"><span>单位</span><div class="seg" id="un"><button data-u="g" class="${f.unit !== 'ml' ? 'on' : ''}">克 g</button><button data-u="ml" class="${f.unit === 'ml' ? 'on' : ''}">毫升 ml</button></div></label>
    <div class="sec-t">营养标签：每 100<span id="uu">${f.unit || 'g'}</span>（英国包装上 "per 100g" 那一列）</div>
    <div class="grid2">
      <label class="f"><span>热量 千卡 kcal *</span><input class="inp" id="n_kcal" inputmode="decimal" value="${p.kcal != null ? r1(p.kcal) : ''}"></label>
      <label class="f"><span>或填 千焦 kJ</span><input class="inp" id="n_kj" inputmode="decimal" placeholder="自动换算"></label>
      <label class="f"><span>脂肪 g</span><input class="inp" id="n_fat" inputmode="decimal" value="${p.fat != null ? r1(p.fat) : ''}"></label>
      <label class="f"><span>其中饱和脂肪 g</span><input class="inp" id="n_satfat" inputmode="decimal" value="${p.satfat != null ? r1(p.satfat) : ''}"></label>
      <label class="f"><span>碳水 g</span><input class="inp" id="n_carbs" inputmode="decimal" value="${p.carbs != null ? r1(p.carbs) : ''}"></label>
      <label class="f"><span>其中糖 g</span><input class="inp" id="n_sugar" inputmode="decimal" value="${p.sugar != null ? r1(p.sugar) : ''}"></label>
      <label class="f"><span>膳食纤维 g</span><input class="inp" id="n_fiber" inputmode="decimal" value="${p.fiber != null ? r1(p.fiber) : ''}"></label>
      <label class="f"><span>蛋白质 g</span><input class="inp" id="n_protein" inputmode="decimal" value="${p.protein != null ? r1(p.protein) : ''}"></label>
      <label class="f"><span>盐 g</span><input class="inp" id="n_salt" inputmode="decimal" value="${p.salt != null ? r1(p.salt) : ''}"></label>
    </div>
    <div class="sec-t">常用份量（选填）</div>
    <div id="svs"></div><button class="btn ghost block" id="addSv" style="margin-top:6px">＋ 加一个份量，比如"1 片 = 30g"</button>
    <div class="btns">${!isNew ? '<button class="btn danger" id="del">删除</button>' : ''}<button class="btn" id="ok">保存</button></div>`, { full: true });
  const el = s.el;
  let unit = f.unit || 'g';
  const svs = (f.servings || []).map(x => Object.assign({}, x));
  function drawSv() {
    $('#svs', el).innerHTML = svs.map((x, i) => `<div class="row" style="margin-bottom:8px"><input class="inp grow" data-sn="${i}" value="${esc(x.n)}" placeholder="名称，如 1 片"><input class="inp" style="width:90px" data-sg="${i}" inputmode="decimal" value="${x.g || ''}" placeholder="${unit}"><button class="iconbtn" data-sd="${i}" aria-label="删除">✕</button></div>`).join('');
    el.querySelectorAll('[data-sn]').forEach(i => i.oninput = () => svs[i.dataset.sn].n = i.value);
    el.querySelectorAll('[data-sg]').forEach(i => i.oninput = () => svs[i.dataset.sg].g = num(i.value));
    el.querySelectorAll('[data-sd]').forEach(b => b.onclick = () => { svs.splice(b.dataset.sd, 1); drawSv(); });
  }
  drawSv();
  $('#addSv', el).onclick = () => { svs.push({ n: '', g: 0 }); drawSv(); };
  el.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { unit = b.dataset.u; el.querySelectorAll('[data-u]').forEach(x => x.classList.toggle('on', x === b)); $('#uu', el).textContent = unit; });
  $('#n_kj', el).oninput = e => { const v = num(e.target.value); if (v) $('#n_kcal', el).value = r1(v / 4.184); };
  if (!isNew) $('#del', el).onclick = () => confirmBox('从食物库删除"' + foodName(f) + '"？已经记下的饮食不受影响。', '删除', () => { delete S.foods[f.id]; S.meals.forEach(m => m.items = m.items.filter(i => i.foodId !== f.id)); save(); s.close(); render(); });
  $('#ok', el).onclick = () => {
    const nm = $('#nm', el).value.trim(); const kcal = $('#n_kcal', el).value.trim();
    if (!nm) return toast('请填名字');
    if (kcal === '') return toast('请填热量');
    if (f.source === 'off' && f.name && nm !== f.name) f.nameZh = nm; else if (f.source === 'off') f.nameZh = ''; else { f.name = nm; f.nameZh = ''; }
    f.brand = $('#br', el).value.trim(); f.barcode = $('#bc', el).value.replace(/\D/g, ''); f.unit = unit;
    NK.forEach(k => { const v = $('#n_' + k, el).value.trim(); f.per100[k] = v === '' ? 0 : num(v); });
    f.servings = svs.filter(x => x.g > 0).map(x => ({ n: x.n.trim() || ('1 份 ' + x.g + unit), g: x.g }));
    if (f.barcode) { const dup = foodByBarcode(f.barcode); if (dup && dup.id !== f.id) { delete S.foods[dup.id]; } }
    upsertFood(f); s.close(); toast('已保存'); onSaved ? onSaved(f) : render();
  };
}

/* ---------- 扫条码 ---------- */
let scanStop = null;
function openScanner(meal, onDone) {
  const s = sheet('扫条码', `
    <div class="scan"><video id="vid" playsinline muted autoplay></video><div class="frame"></div><div class="msg" id="smsg">正在打开摄像头…</div></div>
    <div class="muted small" style="margin:8px 2px">把商品条码对准框里，扫到会自动识别。</div>
    <div class="row"><input class="inp grow" id="code" inputmode="numeric" placeholder="或者手动输入条码数字"><button class="btn" id="go">查询</button></div>
    <label class="btn ghost block" style="margin-top:10px">拍照识别条码<input type="file" accept="image/*" capture="environment" id="photo" class="hidden"></label>
    <div id="sres"></div>`, { full: true, onClose: () => { scanStop && scanStop(); scanStop = null; } });
  const el = s.el;
  let handled = false;
  async function found(code) {
    if (handled) return; handled = true;
    code = String(code).replace(/\D/g, '');
    if (navigator.vibrate) navigator.vibrate(60);
    scanStop && scanStop(); scanStop = null;
    $('#smsg', el).textContent = '识别到 ' + code;
    const local = foodByBarcode(code);
    const finish = () => { s.close(); onDone ? onDone() : render(); };
    if (local) { s.close(); return openPortion(local, { meal, day: curDay, onDone: () => onDone ? onDone() : render() }); }
    $('#sres', el).innerHTML = `<div class="empty">正在查询 ${code} …</div>`;
    try {
      const r = await offBarcode(code);
      if (r.food) { s.close(); openPortion(r.food, { meal, day: curDay, isNew: true, onDone: () => onDone ? onDone() : render() }); return; }
      $('#sres', el).innerHTML = `<div class="warn">${r.noNutrition ? '在线库里有这个商品（' + esc(r.name || '') + '），但没有营养数据。' : '在线库里没有这个条码（' + code + '）。'}照着包装上的营养标签填一次，以后扫这个条码就能直接用。</div>
        <button class="btn block" id="mk" style="margin-top:10px">手动录入这个商品</button><button class="btn ghost block" id="again" style="margin-top:8px">重新扫</button>`;
      $('#mk', el).onclick = () => openFoodEdit({ id: 'c-' + uid(), source: 'custom', name: r.name || '', nameZh: '', brand: '', barcode: code, unit: 'g', per100: {}, servings: [] }, { onSaved: f => { s.close(); openPortion(f, { meal, day: curDay, onDone: () => onDone ? onDone() : render() }); } });
      $('#again', el).onclick = () => { $('#sres', el).innerHTML = ''; handled = false; start(); };
    } catch (e) {
      $('#sres', el).innerHTML = `<div class="warn">查询失败，可能是网络问题。可以稍后再试，或者直接手动录入。</div><button class="btn block" id="mk" style="margin-top:10px">手动录入</button><button class="btn ghost block" id="again" style="margin-top:8px">重试</button>`;
      $('#mk', el).onclick = () => openFoodEdit(null, { barcode: code, onSaved: f => { s.close(); openPortion(f, { meal, day: curDay, onDone: () => onDone ? onDone() : render() }); } });
      $('#again', el).onclick = () => { handled = false; found(code); };
    }
  }
  $('#go', el).onclick = () => { const v = $('#code', el).value.replace(/\D/g, ''); if (v.length >= 6) found(v); else toast('条码一般是 8 或 13 位数字'); };
  $('#photo', el).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    $('#smsg', el).textContent = '正在识别照片…';
    try { const code = await decodeImage(file); if (code) found(code); else { $('#smsg', el).textContent = '照片里没认出条码，靠近一点再拍'; } }
    catch (err) { $('#smsg', el).textContent = '照片里没认出条码，靠近一点再拍'; }
  };
  async function start() {
    const video = $('#vid', el), msg = $('#smsg', el);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = '这个浏览器不能直接用摄像头，请用下面的拍照或手动输入'; return; }
    try {
      if ('BarcodeDetector' in window) {
        const fmts = await BarcodeDetector.getSupportedFormats();
        if (fmts.includes('ean_13')) {
          const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'].filter(x => fmts.includes(x)) });
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
          video.srcObject = stream; await video.play();
          msg.textContent = '对准条码';
          let alive = true;
          scanStop = () => { alive = false; stream.getTracks().forEach(t => t.stop()); };
          const loop = async () => {
            if (!alive) return;
            try { const r = await det.detect(video); if (r.length) return found(r[0].rawValue); } catch (e) {}
            setTimeout(loop, 120);
          };
          loop(); return;
        }
      }
      const reader = new ZXing.BrowserMultiFormatReader(zxHints(), 150);
      msg.textContent = '对准条码';
      await reader.decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }, video, (res) => { if (res) found(res.getText()); });
      scanStop = () => { try { reader.reset(); } catch (e) {} };
    } catch (e) {
      msg.textContent = (e && e.name === 'NotAllowedError') ? '没有摄像头权限。请在系统设置里允许，或用下面的拍照 / 手动输入' : '摄像头打不开，请用下面的拍照或手动输入';
    }
  }
  start();
}
function zxHints() {
  const h = new Map();
  h.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E, ZXing.BarcodeFormat.CODE_128]);
  h.set(ZXing.DecodeHintType.TRY_HARDER, true);
  return h;
}
async function decodeImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    if ('BarcodeDetector' in window) {
      try { const r = await new BarcodeDetector().detect(img); if (r.length) return r[0].rawValue; } catch (e) {}
    }
    // 缩放到合适大小再用 ZXing 识别
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = img.naturalWidth * scale; c.height = img.naturalHeight * scale;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const reader = new ZXing.BrowserMultiFormatReader(zxHints());
    const res = await reader.decodeFromImageUrl(c.toDataURL('image/jpeg', 0.92));
    return res && res.getText();
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- 运动 ---------- */
function openExercise(day, id) {
  const d = ensureDay(day), e = id ? d.ex.find(x => x.id === id) : null;
  const w = trendAt(day) || currentWeight();
  let mode = e && !e.met ? 'manual' : 'met', ti = e && e.met ? Math.max(0, EX.findIndex(x => x.n === e.name)) : 1, min = e ? e.min || 30 : 30;
  const s = sheet(e ? '编辑运动' : '添加运动', `
    <div class="seg" id="mode"><button data-md="met">按运动类型估算</button><button data-md="manual">直接填消耗（手表数据）</button></div>
    <div id="eb"></div>
    <div class="btns">${e ? '<button class="btn danger" id="del">删除</button>' : ''}<button class="btn" id="ok">${e ? '保存' : '添加'}</button></div>`);
  const el = s.el;
  function draw() {
    el.querySelectorAll('[data-md]').forEach(b => b.classList.toggle('on', b.dataset.md === mode));
    if (mode === 'met') {
      $('#eb', el).innerHTML = `<label class="f"><span>运动类型</span><select class="inp" id="ty">${EX.map((x, i) => `<option value="${i}" ${i === ti ? 'selected' : ''}>${x.n}</option>`).join('')}</select></label>
      <label class="f"><span>时长（分钟）</span><input class="inp" id="mi" type="number" inputmode="numeric" value="${min}"></label>
      <div class="calc"><span>估算消耗</span><b class="num hl" id="est"></b></div>
      <div class="muted small" style="margin-top:6px">按 (MET − 1) × 体重 ${r1(w)} kg × 小时 计算，扣掉了本来就会消耗的部分。</div>`;
      const upd = () => { ti = +$('#ty', el).value; min = num($('#mi', el).value); $('#est', el).textContent = r0(exKcal(EX[ti].met, w, min)) + ' 千卡'; };
      $('#ty', el).onchange = upd; $('#mi', el).oninput = upd; upd();
    } else {
      $('#eb', el).innerHTML = `<label class="f"><span>名称</span><input class="inp" id="en" value="${esc(e && !e.met ? e.name : '运动')}"></label>
      <div class="grid2"><label class="f"><span>消耗（千卡）</span><input class="inp" id="ek" type="number" inputmode="numeric" value="${e && !e.met ? r0(e.kcal) : ''}"></label>
      <label class="f"><span>时长（分钟，选填）</span><input class="inp" id="em" type="number" inputmode="numeric" value="${e && !e.met && e.min ? e.min : ''}"></label></div>
      <div class="muted small">手表上一般填"活动消耗 / Active"那个数，不要填包含基础代谢的"总消耗"。</div>`;
    }
  }
  el.querySelectorAll('[data-md]').forEach(b => b.onclick = () => { mode = b.dataset.md; draw(); });
  draw();
  if (e) $('#del', el).onclick = () => { d.ex = d.ex.filter(x => x.id !== e.id); save(); s.close(); render(); };
  $('#ok', el).onclick = () => {
    let rec;
    if (mode === 'met') { if (!(min > 0)) return toast('请填时长'); rec = { name: EX[ti].n, met: EX[ti].met, min, kcal: exKcal(EX[ti].met, w, min) }; }
    else { const k = num($('#ek', el).value); if (!(k > 0)) return toast('请填消耗'); rec = { name: $('#en', el).value.trim() || '运动', met: 0, min: num($('#em', el).value) || 0, kcal: k }; }
    if (e) Object.assign(e, rec); else d.ex.push(Object.assign({ id: uid() }, rec));
    save(); s.close(); render();
  };
}

/* ---------- 体重 ---------- */
function renderWeight() {
  const ws = sortedWeights(), p = S.profile, tk = todayKey();
  const todayW = ws.find(w => w.d === tk);
  const trend = trendAt(tk);
  const start = p.startWeight || (ws[0] && ws[0].kg) || p.weight;
  // 最近 28 天的变化速度（用 7 天均值比较）
  let perWeek = null;
  if (ws.length >= 2) {
    const last = ws[ws.length - 1].d, from = addDays(last, -28);
    const first = ws.find(w => w.d >= from);
    const days = (parseD(last) - parseD(first.d)) / 864e5;
    if (days >= 7) perWeek = (trendAt(last) - trendAt(first.d)) / days * 7;
  }
  let eta = '';
  if (perWeek != null && p.goalWeight && trend && perWeek < -0.02 && trend > p.goalWeight) {
    const wk = (trend - p.goalWeight) / -perWeek; const d = new Date(); d.setDate(d.getDate() + Math.round(wk * 7));
    eta = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  main.innerHTML = `<header class="top"><h1>体重</h1></header>
  <div class="card"><div class="row"><input class="inp grow" id="wv" type="number" inputmode="decimal" step="0.1" placeholder="今天的体重 kg" value="${todayW ? todayW.kg : ''}"><input class="inp" id="wd" type="date" value="${tk}" style="width:150px"><button class="btn" id="wsave">记录</button></div>
  <div class="muted small" style="margin-top:6px">建议每天早上起床、上完厕所、吃东西前称。每天会有水分波动，看趋势线就好。</div></div>
  <div class="card"><h2>趋势</h2>${ws.length ? `<svg class="chart" id="ch"></svg><div class="legend"><span><i style="background:var(--sub);height:6px;width:6px;border-radius:50%"></i>每日体重</span><span><i style="background:var(--brand)"></i>7 天平均</span>${p.goalWeight ? '<span><i style="background:var(--accent)"></i>目标</span>' : ''}</div>` : '<div class="empty">记两三天以后这里会出现趋势图</div>'}</div>
  <div class="card"><div class="stats">
    <div class="stat"><span>当前（7 天平均）</span><b class="num">${trend ? r1(trend) + ' kg' : '—'}</b></div>
    <div class="stat"><span>比起始${trend && start && start - trend < 0 ? '增加' : '已减'}</span><b class="num">${trend && start ? r1(Math.abs(start - trend)) + ' kg' : '—'}</b></div>
    <div class="stat"><span>最近每周变化</span><b class="num">${perWeek != null ? (perWeek > 0 ? '+' : '') + (Math.round(perWeek * 100) / 100) + ' kg' : '—'}</b></div>
    <div class="stat"><span>目标 ${p.goalWeight ? r1(p.goalWeight) + ' kg' : ''}</span><b style="font-size:15px;line-height:1.3;display:block">${eta ? '预计 ' + eta : (p.goalWeight && trend ? '还差 ' + r1(Math.max(0, trend - p.goalWeight)) + ' kg' : '—')}</b></div>
  </div></div>
  <div class="card"><h2>记录</h2><div class="wlist">${ws.slice().reverse().slice(0, 60).map(w => `<div class="w"><span class="grow">${w.d.replace(/-/g, '/')}</span><b class="num">${r1(w.kg)} kg</b><button class="iconbtn" data-wd="${w.d}" aria-label="删除">✕</button></div>`).join('') || '<div class="empty">还没有记录</div>'}</div></div>`;
  $('#wsave').onclick = () => {
    const v = num($('#wv').value), d = $('#wd').value || tk;
    if (!(v > 20 && v < 400)) return toast('请填正确的体重');
    S.weights = S.weights.filter(w => w.d !== d); S.weights.push({ d, kg: v });
    save(); render(); toast('已记录，每日预算已按新体重更新');
  };
  main.querySelectorAll('[data-wd]').forEach(b => b.onclick = () => confirmBox('删除 ' + b.dataset.wd + ' 的体重记录？', '删除', () => { S.weights = S.weights.filter(w => w.d !== b.dataset.wd); save(); render(); }));
  const svg = $('#ch');
  if (svg) { const draw = () => drawChart(svg, ws, p.goalWeight); draw(); const ro = new ResizeObserver(draw); ro.observe(svg); }
}
function drawChart(svg, ws, goal) {
  const W = svg.clientWidth || 320, H = svg.clientHeight || 220, L = 38, R = 10, T = 10, B = 24;
  const last = ws[ws.length - 1].d, first = ws.length > 90 ? addDays(last, -90) : ws[0].d;
  const pts = ws.filter(w => w.d >= first);
  const t0 = parseD(first).getTime(), t1 = Math.max(parseD(last).getTime(), t0 + 6 * 864e5);
  const vals = pts.map(p => p.kg).concat(goal && goal > Math.min(...pts.map(p => p.kg)) - 3 ? [goal] : []);
  let lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
  if (hi - lo < 2) { hi += 1; lo -= 1; }
  const x = d => L + (parseD(d).getTime() - t0) / (t1 - t0) * (W - L - R);
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const step = Math.max(1, Math.ceil((hi - lo) / 4));
  let g = '';
  for (let v = lo; v <= hi; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--sub)">${v}</text>`;
  const lab = d => { const z = parseD(d); return (z.getMonth() + 1) + '/' + z.getDate(); };
  g += `<text x="${L}" y="${H - 6}" font-size="11" fill="var(--sub)">${lab(first)}</text><text x="${W - R}" y="${H - 6}" font-size="11" fill="var(--sub)" text-anchor="end">${lab(last)}</text>`;
  if (goal && goal >= lo && goal <= hi) g += `<line x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--accent)" stroke-dasharray="5 4" stroke-width="1.5"/>`;
  const tr = pts.map(p => [x(p.d), y(trendAt(p.d))]);
  g += pts.map(p => `<circle cx="${x(p.d)}" cy="${y(p.kg)}" r="3" fill="var(--sub)" opacity=".55"/>`).join('');
  if (tr.length > 1) g += `<polyline points="${tr.map(a => a.join(',')).join(' ')}" fill="none" stroke="var(--brand)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = g;
}

/* ---------- 食物库 ---------- */
function renderFoods() {
  main.innerHTML = `<header class="top"><h1>食物库</h1><button class="btn sec" id="nf">＋ 新建</button></header>
  <div class="search"><input class="inp" id="fq" placeholder="搜索我的食物" autocomplete="off"></div>
  <div class="card" id="mealsCard"></div>
  <div class="card"><h2>我的食物 <span class="muted small" id="fc"></span></h2><div class="flist" id="fl"></div></div>`;
  const draw = () => {
    const q = $('#fq').value.trim();
    const list = q ? searchLocal(q) : Object.values(S.foods).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    $('#fc').textContent = Object.keys(S.foods).length + ' 种';
    $('#fl').innerHTML = list.map(f => foodRow(f)).join('') || '<div class="empty">还没有食物。记录时扫码或搜到的食物会自动存到这里，也可以点右上角新建。</div>';
    $('#fl').querySelectorAll('[data-fid]').forEach(el => el.onclick = () => openFoodEdit(S.foods[el.dataset.fid]));
  };
  const mc = $('#mealsCard');
  mc.innerHTML = `<h2>常用餐</h2>` + (S.meals.length ? `<div class="flist">${S.meals.map(m => `<div class="fi" data-mid="${m.id}"><div class="nm"><div>${esc(m.name)}</div><small>${esc(m.items.map(i => S.foods[i.foodId] ? foodName(S.foods[i.foodId]) + ' ' + r0(i.g) + 'g' : '').filter(Boolean).join('、'))}</small></div><div>›</div></div>`).join('')}</div>` : '<div class="muted small">在"今天"页面，点某一餐右边的 ⋯ 可以把它存为常用餐。</div>');
  mc.querySelectorAll('[data-mid]').forEach(el => el.onclick = () => {
    const m = S.meals.find(x => x.id === el.dataset.mid);
    const s = sheet(m.name, `<label class="f"><span>名字</span><input class="inp" id="mn" value="${esc(m.name)}"></label>
      <div class="flist">${m.items.map((i, k) => S.foods[i.foodId] ? `<div class="fi"><div class="nm"><div>${esc(foodName(S.foods[i.foodId]))}</div></div><input class="inp" style="width:90px" data-ig="${k}" inputmode="decimal" value="${r1(i.g)}"><span class="muted">g</span></div>` : '').join('')}</div>
      <div class="btns"><button class="btn danger" id="del">删除</button><button class="btn" id="ok">保存</button></div>`);
    $('#ok', s.el).onclick = () => { m.name = $('#mn', s.el).value.trim() || m.name; s.el.querySelectorAll('[data-ig]').forEach(i => m.items[i.dataset.ig].g = num(i.value)); m.items = m.items.filter(i => i.g > 0); save(); s.close(); render(); };
    $('#del', s.el).onclick = () => { s.close(); confirmBox('删除常用餐"' + m.name + '"？', '删除', () => { S.meals = S.meals.filter(x => x !== m); save(); render(); }); };
  });
  $('#fq').oninput = draw;
  $('#nf').onclick = () => openFoodEdit(null);
  draw();
}

/* ---------- 我的 / 设置 ---------- */
function profileForm(p) {
  const by = p.birthYear || (new Date().getFullYear() - 30);
  return `
  <div class="seg" id="sex"><button data-sex="m" class="${p.sex === 'm' ? 'on' : ''}">男</button><button data-sex="f" class="${p.sex === 'f' ? 'on' : ''}">女</button></div>
  <div class="grid3">
    <label class="f"><span>出生年份</span><input class="inp" id="by" type="number" inputmode="numeric" value="${by}"></label>
    <label class="f"><span>身高 cm</span><input class="inp" id="ht" type="number" inputmode="decimal" value="${p.height || ''}"></label>
    <label class="f"><span>体重 kg</span><input class="inp" id="wt" type="number" inputmode="decimal" step="0.1" value="${p.weight || ''}"></label>
  </div>
  <label class="f"><span>日常活动水平（不算专门的运动，运动另外记）</span><div class="seg col" id="act">${ACT.map(a => `<button data-act="${a.k}" class="${p.activity === a.k ? 'on' : ''}">${a.n}<small>${a.d}</small></button>`).join('')}</div></label>
  <label class="f"><span>目标体重 kg</span><input class="inp" id="gw" type="number" inputmode="decimal" step="0.1" value="${p.goalWeight || ''}"></label>
  <label class="f"><span>减重速度</span><div class="seg" id="rate">${RATES.map(r => `<button data-rate="${r.k}" class="${p.rate === r.k ? 'on' : ''}">${r.n}</button>`).join('')}</div></label>
  <div class="card" style="background:var(--soft);margin-top:14px" id="preview"></div>`;
}
function bindProfile(root, p) {
  const upd = () => {
    p.birthYear = num($('#by', root).value); p.height = num($('#ht', root).value); p.weight = num($('#wt', root).value); p.goalWeight = num($('#gw', root).value) || null;
    const pv = $('#preview', root);
    if (!(p.sex && p.height > 100 && p.weight > 30 && p.birthYear > 1900 && p.activity)) { pv.innerHTML = '<div class="muted">填完上面的信息，这里会显示你每天该吃多少。</div>'; return; }
    const w = S.profile ? currentWeight() : p.weight;
    const c = calc(p, S.profile && S.weights.length ? w : p.weight);
    pv.innerHTML = calcHTML(c, p);
  };
  root.querySelectorAll('[data-sex]').forEach(b => b.onclick = () => { p.sex = b.dataset.sex; root.querySelectorAll('[data-sex]').forEach(x => x.classList.toggle('on', x === b)); upd(); });
  root.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { p.activity = num(b.dataset.act); root.querySelectorAll('[data-act]').forEach(x => x.classList.toggle('on', x === b)); upd(); });
  root.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => { p.rate = num(b.dataset.rate); root.querySelectorAll('[data-rate]').forEach(x => x.classList.toggle('on', x === b)); upd(); });
  ['by', 'ht', 'wt', 'gw'].forEach(id => $('#' + id, root).oninput = upd);
  upd();
  return () => p.sex && p.height > 100 && p.weight > 30 && p.birthYear > 1900 && p.activity;
}
function calcHTML(c, p) {
  return `<div class="calc">
    <span>基础代谢 BMR <small class="muted">（Mifflin-St Jeor，${c.age} 岁，${r1(c.w)} kg）</small></span><b class="num">${r0(c.bmr)}</b>
    <span>× 活动系数 ${p.activity}</span><span></span>
    <span>= 每日总消耗 TDEE</span><b class="num">${r0(c.tdee)}</b>
    <span>− 每日缺口 <small class="muted">（每周 ${r1(c.weekly * 100) / 100} kg）</small></span><b class="num">${r0(c.deficit)}</b>
    <div class="sep"></div>
    <span><b style="text-align:left">每日热量预算</b></span><b class="num hl">${r0(c.budget)} 千卡</b>
    <span>蛋白质 <small class="muted">${p.proteinPerKg || 1.8} g/kg</small></span><b class="num">${r0(c.protein)} g</b>
    <span>脂肪 <small class="muted">${p.fatPct || 25}% 热量</small></span><b class="num">${r0(c.fat)} g</b>
    <span>碳水 <small class="muted">剩下的热量</small></span><b class="num">${r0(c.carbs)} g</b>
    <span>膳食纤维</span><b class="num">30 g</b>
  </div>${c.warns.length ? `<div class="warn">${c.warns.map(esc).join('<br>')}</div>` : ''}
  <div class="muted small" style="margin-top:8px">安全下限：不低于基础代谢、${p.sex === 'm' ? '男性' : '女性'}不低于 ${p.sex === 'm' ? 1500 : 1200} 千卡、缺口不超过 TDEE 的 25%。1 kg 脂肪约 7700 千卡。</div>`;
}
function renderSetup() {
  const p = { sex: '', activity: 1.2, rate: 0.5, proteinPerKg: 1.8, fatPct: 25, exBack: 0.5 };
  main.innerHTML = `<header class="top"><h1>先设置一下</h1></header>
  <div class="card"><div class="muted" style="margin-bottom:8px">填好这些，就能算出你每天该吃多少。之后随时可以在"我的"里改。</div><div id="pf">${profileForm(p)}</div>
  <button class="btn block" id="go" style="margin-top:6px">开始使用</button></div>
  <div class="card"><div class="muted small">已经有备份？<label style="color:var(--brand);text-decoration:underline">从备份文件恢复<input type="file" accept="application/json,.json" id="imp" class="hidden"></label></div></div>`;
  const ok = bindProfile($('#pf'), p);
  $('#go').onclick = () => {
    if (!ok()) return toast('请把性别、出生年份、身高、体重、活动水平填完整');
    p.startWeight = p.weight; p.startDate = todayKey();
    S.profile = p;
    S.weights = S.weights.filter(w => w.d !== todayKey()); S.weights.push({ d: todayKey(), kg: p.weight });
    save(); view = 'today'; render(); toast('设置好了，开始记录吧');
  };
  $('#imp').onchange = importFile;
}
function renderMe() {
  const p = JSON.parse(JSON.stringify(S.profile));
  main.innerHTML = `<header class="top"><h1>我的</h1></header>
  <div class="card"><h2>个人资料与目标</h2><div id="pf">${profileForm(p)}</div>
    <div class="muted small">这里的体重是起点。之后在"体重"页记录，每日预算会按最近 7 天平均体重自动更新。</div>
    <button class="btn block" id="sv" style="margin-top:10px">保存</button></div>
  <div class="card"><h2>高级设置</h2>
    <label class="f"><span>运动消耗加回剩余热量的比例</span><div class="seg" id="eb">${[0, 0.5, 1].map(v => `<button data-eb="${v}" class="${(p.exBack == null ? 0.5 : p.exBack) === v ? 'on' : ''}">${v * 100}%</button>`).join('')}</div></label>
    <div class="muted small">运动消耗通常被高估，加回一半比较稳妥。</div>
    <div class="grid2">
      <label class="f"><span>蛋白质 g / 每公斤体重</span><input class="inp" id="ppk" type="number" inputmode="decimal" step="0.1" value="${p.proteinPerKg || 1.8}"></label>
      <label class="f"><span>脂肪占热量 %</span><input class="inp" id="fp" type="number" inputmode="numeric" value="${p.fatPct || 25}"></label>
    </div>
    <label class="f"><span>手动指定每日预算（千卡，留空=自动计算）</span><input class="inp" id="cb" type="number" inputmode="numeric" value="${p.customBudget || ''}"></label>
    <button class="btn sec block" id="sv2">保存高级设置</button></div>
  <div class="card"><h2>数据备份</h2>
    <div class="muted small" style="margin-bottom:10px">所有数据只存在这台手机的浏览器里。建议每周导出一次备份，存到网盘或发给自己。上次备份：${S.lastBackup ? new Date(S.lastBackup).toLocaleDateString('zh-CN') : '从未'}</div>
    <div class="btns" style="margin-top:0"><button class="btn sec" id="exp">导出备份</button><label class="btn ghost">导入备份<input type="file" accept="application/json,.json" id="imp" class="hidden"></label></div>
    <button class="btn ghost block" id="wipe" style="margin-top:14px;color:var(--danger)">清空所有数据</button></div>
  <p class="foot">食物数据来自 Open Food Facts（开放数据库，ODbL 许可）。</p>`;
  bindProfile($('#pf'), p);
  $('#sv').onclick = () => {
    if (!(p.sex && p.height > 100 && p.weight > 30)) return toast('请把资料填完整');
    if (p.weight !== S.profile.weight) { p.startWeight = p.weight; p.startDate = todayKey(); }
    Object.assign(S.profile, p); save(); toast('已保存'); render();
  };
  let eb = p.exBack == null ? 0.5 : p.exBack;
  main.querySelectorAll('[data-eb]').forEach(b => b.onclick = () => { eb = num(b.dataset.eb); main.querySelectorAll('[data-eb]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#sv2').onclick = () => {
    S.profile.exBack = eb; S.profile.proteinPerKg = num($('#ppk').value) || 1.8; S.profile.fatPct = num($('#fp').value) || 25;
    const cb = num($('#cb').value); S.profile.customBudget = cb >= 800 ? cb : null;
    if (cb && cb < 800) toast('预算太低，已忽略'); else toast('已保存');
    save(); render();
  };
  $('#exp').onclick = exportData;
  $('#imp').onchange = importFile;
  $('#wipe').onclick = () => confirmBox('清空所有记录、食物和设置？这个操作不能撤销，建议先导出备份。', '全部清空', () => { S = blank(); save(); view = 'today'; render(); });
}
async function exportData() {
  S.lastBackup = Date.now(); save();
  const json = JSON.stringify(S);
  const name = '热量记录备份-' + todayKey() + '.json';
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function importFile(e) {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const d = JSON.parse(rd.result);
      if (!d || typeof d !== 'object' || !('foods' in d) || !('log' in d)) throw 0;
      confirmBox('用备份覆盖这台手机上的数据？（备份里有 ' + Object.keys(d.foods).length + ' 种食物、' + Object.keys(d.log).length + ' 天记录）', '覆盖导入', () => { S = Object.assign(blank(), d); save(); view = 'today'; render(); toast('已恢复'); }, false);
    } catch (x) { toast('这个文件不是有效的备份'); }
  };
  rd.readAsText(f);
}

/* ========== 启动 ========== */
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'today' && !sheetStack.length) { const tk = todayKey(); if (curDay !== tk && curDay === addDays(tk, -1)) { curDay = tk; render(); } } });
window.__ct = { calc, get S() { return S; } };
})();
