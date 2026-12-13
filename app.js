'use strict';

/* ---------- Persistência ---------- */
const STORAGE_KEY = 'flashcards.v1';
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const NEW_PER_SESSION = 20;

let state = load();
let currentDeckId = null;
let editingCardId = null;
let listFilter = 'all'; // all | review | known
let session = null;

function emptyState() { return { version: 1, decks: [], cards: [] }; }

function isValidState(s) {
  return s && Array.isArray(s.decks) && Array.isArray(s.cards);
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (isValidState(s)) return s;
  } catch { /* ignora dados corrompidos */ }
  return emptyState();
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    alert('Não foi possível guardar os dados (armazenamento cheio ou bloqueado). Exporta um backup.');
  }
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2));

/* ---------- Utilitários DOM ---------- */
const $ = (sel) => document.querySelector(sel);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function show(view) {
  for (const v of ['decks', 'deck', 'study']) $('#view-' + v).hidden = v !== view;
  window.scrollTo(0, 0);
}

/* ---------- Agendamento (SM-2 simplificado) ---------- */
// grade: 0 = Não sabia, 1 = Difícil, 2 = Bom, 3 = Fácil
function nextState(card, grade, now = Date.now()) {
  let { interval = 0, ease = 2.5, reps = 0, lapses = 0 } = card;

  if (grade === 0) {
    if (reps > 0) lapses++;
    return { interval: 0, ease: Math.max(1.3, ease - 0.2), reps: 0, lapses, due: now + 10 * MIN };
  }

  if (reps === 0) {
    interval = [0, 1, 2, 4][grade];
    if (grade === 1) ease = Math.max(1.3, ease - 0.15);
  } else if (grade === 1) {
    interval = Math.max(interval + 1, Math.round(interval * 1.2));
    ease = Math.max(1.3, ease - 0.15);
  } else if (grade === 2) {
    interval = Math.max(interval + 1, Math.round(interval * ease));
  } else {
    interval = Math.max(interval + 2, Math.round(interval * ease * 1.3));
    ease += 0.15;
  }
  return { interval, ease, reps: reps + 1, lapses, due: now + interval * DAY };
}

function formatInterval(card, grade) {
  if (grade === 0) return 'repete já';
  const d = nextState(card, grade).interval;
  if (d < 30) return d === 1 ? '1 dia' : `${d} dias`;
  if (d < 365) { const m = Math.round(d / 30); return m === 1 ? '1 mês' : `${m} meses`; }
  return `${(d / 365).toFixed(1).replace('.', ',')} anos`;
}

const isNew = (c) => !c.lastReview;
// Marca manual do utilizador: 'known' (conhecido) ou 'review' (para rever, por omissão).
const isKnown = (c) => c.status === 'known';

function setStatus(card, status) {
  card.status = status;
  save();
}

function endOfToday() {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

function deckCards(deckId) { return state.cards.filter((c) => c.deckId === deckId); }

function deckStats(deckId) {
  const limit = endOfToday();
  const all = deckCards(deckId);
  const known = all.filter(isKnown).length;
  const cards = all.filter((c) => !isKnown(c)); // os conhecidos saem da rotação de estudo
  const nNew = cards.filter(isNew).length;
  const due = cards.filter((c) => !isNew(c) && c.due <= limit).length;
  return { total: all.length, known, toReview: all.length - known, studied: all.length - known - nNew,
    new: nNew, due, newToday: Math.min(nNew, NEW_PER_SESSION) };
}

function getDeck(id) { return state.decks.find((d) => d.id === id); }
function getCard(id) { return state.cards.find((c) => c.id === id); }

/* ---------- Barra de progresso do baralho ---------- */
// Três segmentos: conhecidos · já estudados (ainda "para rever") · nunca estudados.
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

function progressBar(s, withLegend) {
  const knownPct = pct(s.known, s.total);
  const bar = el('div', { className: 'progress' });
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-valuenow', String(knownPct));
  bar.setAttribute('aria-label', `${knownPct}% dos cartões conhecidos`);
  for (const [cls, n, label] of [['p-known', s.known, 'conhecidos'], ['p-studied', s.studied, 'já estudados'], ['p-new', s.new, 'nunca estudados']]) {
    if (!n) continue;
    const seg = el('span', { className: cls, title: `${n} ${label}` });
    seg.style.width = (n / s.total) * 100 + '%';
    bar.append(seg);
  }
  const head = el('div', { className: 'progress-head' },
    el('strong', { textContent: `${knownPct}% conhecidos` }),
    el('span', { className: 'muted', textContent: `${s.known} de ${s.total}` }));
  const wrap = el('div', { className: 'progress-wrap' }, head, bar);
  if (withLegend) {
    wrap.append(el('div', { className: 'legend' },
      el('span', { className: 'l-known', textContent: `Conhecidos ${s.known}` }),
      el('span', { className: 'l-studied', textContent: `Já estudados ${s.studied}` }),
      el('span', { className: 'l-new', textContent: `Nunca estudados ${s.new}` })));
  }
  return wrap;
}

/* ---------- Vista: baralhos ---------- */
function renderHomeStats() {
  const box = $('#home-stats');
  box.hidden = state.decks.length === 0;
  const totals = state.decks.map((d) => deckStats(d.id))
    .reduce((a, s) => ({ total: a.total + s.total, today: a.today + s.due + s.newToday, known: a.known + s.known }), { total: 0, today: 0, known: 0 });
  const stat = (value, label, cls = '') => el('div', { className: 'stat ' + cls }, el('strong', { textContent: value }), el('span', { textContent: label }));
  box.replaceChildren(
    stat(totals.total, totals.total === 1 ? 'cartão' : 'cartões'),
    stat(totals.today, 'para hoje', 'accent'),
    stat(pct(totals.known, totals.total) + '%', 'conhecidos'));
}

function renderDecks() {
  const list = $('#deck-list');
  list.replaceChildren();
  $('#decks-empty').hidden = state.decks.length > 0;
  renderHomeStats();

  const decks = [...state.decks].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  for (const deck of decks) {
    const s = deckStats(deck.id);
    const sub = el('div', { className: 'sub' },
      el('span', { className: 'badge due', textContent: `${s.due} pendentes` }),
      el('span', { className: 'badge new', textContent: `${s.new} novos` }),
      el('span', { className: 'badge known', textContent: `${s.known} conhecidos` }),
      el('span', { className: 'badge', textContent: `${s.total} ${s.total === 1 ? 'cartão' : 'cartões'}` }));
    const studyBtn = el('button', { type: 'button', textContent: 'Estudar' });
    studyBtn.addEventListener('click', () => startStudy(deck.id));
    const openBtn = el('button', { type: 'button', className: 'ghost', textContent: 'Abrir' });
    openBtn.addEventListener('click', () => openDeck(deck.id));

    list.append(el('li', {},
      el('div', { className: 'info' }, el('div', { className: 'title', textContent: deck.name }), sub, s.total ? progressBar(s, false) : null),
      el('div', { className: 'row' }, openBtn, studyBtn)));
  }
  show('decks');
}

$('#form-deck').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#deck-name').value.trim();
  if (!name) return;
  const deck = { id: uid(), name, created: Date.now() };
  state.decks.push(deck);
  save();
  $('#deck-name').value = '';
  openDeck(deck.id);
});

/* ---------- Vista: baralho ---------- */
function openDeck(id) {
  currentDeckId = id;
  resetCardForm();
  $('#card-search').value = '';
  listFilter = 'all';
  showDeckNotice('');
  renderDeck();
  show('deck');
}

function renderDeck() {
  const deck = getDeck(currentDeckId);
  if (!deck) return renderDecks();
  const s = deckStats(deck.id);
  $('#deck-title').textContent = deck.name;
  $('#deck-stats').replaceChildren(...[
    [s.total, s.total === 1 ? 'cartão' : 'cartões'], [s.toReview, 'para rever'], [s.known, s.known === 1 ? 'conhecido' : 'conhecidos'],
    [s.due, s.due === 1 ? 'pendente hoje' : 'pendentes hoje'], [s.new, s.new === 1 ? 'novo' : 'novos'],
  ].map(([n, label]) => el('span', { className: 'chip' }, el('b', { textContent: n }), ' ' + label)));
  $('#study-hint').textContent = studyHint(s);
  $('#deck-progress').replaceChildren(s.total ? progressBar(s, true) : '');
  $('#opt-shuffle').checked = !!deck.shuffle;
  if (s.total > 0) showDeckNotice('');
  for (const b of document.querySelectorAll('#card-filter button')) {
    const n = { all: s.total, review: s.toReview, known: s.known }[b.dataset.filter];
    b.querySelector('span').textContent = n;
    b.setAttribute('aria-pressed', b.dataset.filter === listFilter);
  }
  renderCardList();
}

// Explica o que o botão "Estudar" vai fazer, para nunca parecer que não funciona.
function studyHint(s) {
  if (s.total === 0) return 'Adiciona cartões para começar a estudar.';
  const n = s.due + s.newToday;
  if (n > 0) return `"Estudar" mostra ${n} ${n === 1 ? 'cartão' : 'cartões'}: ${s.due} ${s.due === 1 ? 'pendente' : 'pendentes'} hoje e ${s.newToday} ${s.newToday === 1 ? 'novo' : 'novos'}.`;
  if (s.toReview === 0) return 'Todos os cartões estão marcados como conhecidos. "Estudar" faz uma revisão livre de todos.';
  return 'Nada pendente para hoje. "Estudar" faz uma revisão livre de todos os cartões.';
}

function showDeckNotice(text) {
  const n = $('#deck-notice');
  n.textContent = text;
  n.hidden = !text;
}

function describeDue(c) {
  if (isKnown(c)) return 'Fora do estudo (conhecido)';
  if (isNew(c)) return 'Novo';
  const days = Math.ceil((c.due - Date.now()) / DAY);
  if (c.due <= endOfToday()) return 'Pendente hoje';
  return days === 1 ? 'Próxima revisão amanhã' : `Próxima revisão em ${days} dias`;
}

// Controlo de dois estados: [Para rever] [Conhecido]
function statusToggle(card, onChange) {
  const wrap = el('div', { className: 'segmented' });
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Estado do cartão');
  for (const [value, label] of [['review', 'Para rever'], ['known', 'Conhecido']]) {
    const b = el('button', { type: 'button', textContent: label, className: 'seg-' + value });
    b.setAttribute('aria-pressed', (card.status || 'review') === value);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      setStatus(card, value);
      onChange();
    });
    wrap.append(b);
  }
  return wrap;
}

function renderCardList() {
  const q = $('#card-search').value.trim().toLowerCase();
  const list = $('#card-list');
  list.replaceChildren();
  const cards = deckCards(currentDeckId)
    .filter((c) => listFilter === 'all' || (listFilter === 'known') === isKnown(c))
    .filter((c) => !q || c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q))
    .sort((a, b) => b.created - a.created);

  if (cards.length === 0) {
    const empty = deckCards(currentDeckId).length === 0;
    list.append(el('p', { className: 'muted', textContent: empty ? 'Este baralho ainda não tem cartões.' : 'Nenhum cartão encontrado.' }));
    return;
  }
  for (const c of cards) {
    const editBtn = el('button', { type: 'button', className: 'ghost', textContent: 'Editar' });
    editBtn.addEventListener('click', () => startEdit(c.id));
    const delBtn = el('button', { type: 'button', className: 'ghost danger', textContent: 'Apagar' });
    delBtn.addEventListener('click', () => {
      if (!confirm('Apagar este cartão?')) return;
      state.cards = state.cards.filter((x) => x.id !== c.id);
      if (editingCardId === c.id) resetCardForm();
      save();
      renderDeck();
    });
    list.append(el('li', { className: (c.id === editingCardId ? 'editing ' : '') + (isKnown(c) ? 'is-known' : '') },
      el('div', { className: 'info' },
        el('div', { className: 'title', textContent: c.front }),
        el('div', { className: 'sub', textContent: c.back }),
        el('div', { className: 'sub', textContent: describeDue(c) })),
      el('div', { className: 'card-actions' }, statusToggle(c, renderDeck), el('div', { className: 'row' }, editBtn, delBtn))));
  }
}

$('#card-search').addEventListener('input', renderCardList);
$('#card-filter').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-filter]');
  if (!b) return;
  listFilter = b.dataset.filter;
  renderDeck();
});

function resetCardForm() {
  editingCardId = null;
  $('#form-card').reset();
  $('#card-form-title').textContent = 'Novo cartão';
  $('#btn-save-card').textContent = 'Adicionar';
  $('#btn-cancel-edit').hidden = true;
}

function startEdit(id) {
  const c = getCard(id);
  if (!c) return;
  editingCardId = id;
  $('#card-front').value = c.front;
  $('#card-back').value = c.back;
  $('#card-form-title').textContent = 'Editar cartão';
  $('#btn-save-card').textContent = 'Guardar';
  $('#btn-cancel-edit').hidden = false;
  renderCardList();
  $('#form-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('#card-front').focus({ preventScroll: true });
}

function newCard(deckId, front, back) {
  return { id: uid(), deckId, front, back, status: 'review', created: Date.now(), due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0, lastReview: null };
}

$('#form-card').addEventListener('submit', (e) => {
  e.preventDefault();
  const front = $('#card-front').value.trim();
  const back = $('#card-back').value.trim();
  if (!front || !back) return;
  if (editingCardId) {
    const c = getCard(editingCardId);
    if (c) Object.assign(c, { front, back });
    resetCardForm();
  } else {
    state.cards.push(newCard(currentDeckId, front, back));
    $('#form-card').reset();
  }
  save();
  renderDeck();
  $('#card-front').focus();
});

$('#form-card').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    $('#form-card').requestSubmit();
  }
});

$('#btn-cancel-edit').addEventListener('click', () => { resetCardForm(); renderCardList(); });

$('#btn-rename').addEventListener('click', () => {
  const deck = getDeck(currentDeckId);
  const name = prompt('Novo nome do baralho:', deck.name);
  if (name && name.trim()) { deck.name = name.trim().slice(0, 80); save(); renderDeck(); }
});

$('#btn-delete-deck').addEventListener('click', () => {
  const deck = getDeck(currentDeckId);
  const n = deckCards(deck.id).length;
  if (!confirm(`Apagar o baralho "${deck.name}" e os seus ${n} cartões? Esta ação não pode ser desfeita.`)) return;
  state.decks = state.decks.filter((d) => d.id !== deck.id);
  state.cards = state.cards.filter((c) => c.deckId !== deck.id);
  save();
  renderDecks();
});

/* ---------- Importação CSV ---------- */
function parseDelimited(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delim = ['\t', ';', ','].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delim) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

$('#btn-import-csv').addEventListener('click', () => $('#file-csv').click());
$('#file-csv').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const rows = parseDelimited(await file.text());
  const header = (rows[0]?.[0] || '').trim().toLowerCase();
  if (['frente', 'front', 'pergunta', 'question'].includes(header)) rows.shift();
  let added = 0, skipped = 0;
  for (const r of rows) {
    const front = (r[0] || '').trim(), back = (r[1] || '').trim();
    if (front && back) { state.cards.push(newCard(currentDeckId, front, back)); added++; }
    else if (r.some((f) => f.trim())) skipped++;
  }
  save();
  renderDeck();
  alert(`${added} cartões importados.` + (skipped ? ` ${skipped} linhas ignoradas (sem frente ou verso).` : ''));
});

/* ---------- Backup JSON ---------- */
$('#btn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `flashcards-backup-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('#btn-import').addEventListener('click', () => $('#file-backup').click());
$('#file-backup').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (!isValidState(data)) { alert('Ficheiro de backup inválido.'); return; }
  if (!confirm(`O backup tem ${data.decks.length} baralhos e ${data.cards.length} cartões.\nSubstituir TODOS os dados atuais?`)) return;
  state = { ...data, seeded: true };
  save();
  session = null;
  renderDecks();
});

/* ---------- Estudo ---------- */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// mode: 'srs' = repetição espaçada (só "para rever"); 'drill' = todos os "para rever"; 'all' = todos.
// Em 'drill' e 'all' o agendamento não é alterado.
function startStudy(deckId, mode = 'srs') {
  currentDeckId = deckId;
  let cram = mode !== 'srs';
  const all = deckCards(deckId);
  const cards = mode === 'all' ? all : all.filter((c) => !isKnown(c));
  let queue;
  const byCreated = (a, b) => a.created - b.created;
  if (cram) {
    queue = [...cards].sort(byCreated).map((c) => c.id);
  } else {
    const limit = endOfToday();
    const due = cards.filter((c) => !isNew(c) && c.due <= limit).sort((a, b) => a.due - b.due);
    const fresh = cards.filter(isNew).sort((a, b) => a.created - b.created).slice(0, NEW_PER_SESSION);
    queue = [...due, ...fresh].map((c) => c.id);
  }
  // Nunca falhar em silêncio: sem cartões, explica; sem nada pendente, faz revisão livre de todos.
  let notice = '';
  if (all.length === 0) {
    openDeck(deckId);
    showDeckNotice('Este baralho ainda não tem cartões. Adiciona alguns abaixo para poderes estudar.');
    $('#card-front').focus();
    return;
  }
  if (queue.length === 0) {
    notice = mode === 'drill'
      ? 'Não há cartões marcados "para rever". A mostrar todos os cartões em revisão livre.'
      : all.every(isKnown)
        ? 'Todos os cartões estão marcados como conhecidos. A mostrar todos em revisão livre.'
        : 'Não há cartões pendentes para hoje. A mostrar todos os cartões em revisão livre.';
    mode = 'all';
    cram = true;
    queue = [...all].sort(byCreated).map((c) => c.id);
  }
  beginSession(deckId, queue, cram, notice);
}

// Arranca uma sessão com uma lista concreta de cartões (usada também pelo "Recomeçar").
function beginSession(deckId, ids, cram, notice = '') {
  const queue = [...ids];
  if (getDeck(deckId).shuffle) shuffle(queue);
  if (cram && !notice) notice = 'Revisão livre: as tuas respostas não alteram as datas de revisão.';
  else if (notice) notice += ' As tuas respostas não alteram as datas de revisão.';
  $('#study-notice').textContent = notice;
  $('#study-notice').hidden = !notice;
  session = { deckId, cram, cardIds: [...ids], queue, total: queue.length, done: 0, again: 0, flipped: false };
  $('#btn-stop').hidden = false;
  $('#btn-reshuffle').hidden = false;
  $('#study-active').hidden = false;
  $('#study-done').hidden = true;
  show('study');
  showNext();
}

function showNext() {
  const card = session && getCard(session.queue[0]);
  if (!card) {
    if (session && session.queue.length) { session.queue.shift(); return showNext(); }
    return finishStudy();
  }
  session.flipped = false;   // a mostrar o verso?
  session.revealed = false;  // já viu o verso pelo menos uma vez? (mostra os botões de avaliação)

  // Volta à frente sem animação, para não se ver o verso do cartão seguinte a rodar.
  const el = $('#study-card');
  el.classList.add('no-anim');
  el.classList.remove('flipped');
  void el.offsetWidth;
  el.classList.remove('no-anim');

  $('#study-front').textContent = card.front;
  $('#study-back').textContent = card.back;
  renderStudyStatus();
  $('#flip-hint').hidden = false;
  $('#grade-buttons').hidden = true;
  $('#study-progress').textContent = `${session.done} / ${session.total}` + (session.cram ? ' · revisão livre' : '');
  $('#session-fill').style.width = pct(session.done, session.total) + '%';
  el.focus({ preventScroll: true });
}

function renderStudyStatus() {
  const card = session && getCard(session.queue[0]);
  if (card) $('#study-status').replaceChildren(statusToggle(card, renderStudyStatus));
}

// Vira o cartão nos dois sentidos: frente → verso → frente…
function flip() {
  if (!session) return;
  session.flipped = !session.flipped;
  $('#study-card').classList.toggle('flipped', session.flipped);
  if (session.flipped && !session.revealed) {
    session.revealed = true;
    const card = getCard(session.queue[0]);
    $('#flip-hint').hidden = true;
    $('#grade-buttons').hidden = false;
    for (const b of document.querySelectorAll('#grade-buttons button')) {
      b.querySelector('small').textContent = session.cram ? '' : formatInterval(card, Number(b.dataset.grade));
    }
  }
}

function grade(g) {
  if (!session || !session.revealed) return;
  const id = session.queue.shift();
  const card = getCard(id);
  if (card && !session.cram) {
    Object.assign(card, nextState(card, g), { lastReview: Date.now() });
    save();
  }
  if (g === 0) { session.queue.push(id); session.again++; } else session.done++;
  showNext();
}

/* ---------- Resumo do fim da sessão ---------- */
let lastSession = null; // { deckId, cardIds, cram, done, again, total, complete }

function finishStudy() {
  const s = session;
  session = null;
  if (!s) return;
  lastSession = { deckId: s.deckId, cardIds: s.cardIds, cram: s.cram, done: s.done, again: s.again,
    total: s.total, complete: s.queue.length === 0 };
  $('#study-active').hidden = true;
  $('#study-done').hidden = false;
  $('#btn-stop').hidden = true;
  $('#btn-reshuffle').hidden = true;
  $('#study-progress').textContent = '';
  $('#session-fill').style.width = pct(s.done, s.total) + '%';
  renderSummary();
  $('#btn-restart').focus();
}

function renderSummary() {
  const s = lastSession;
  if (!s) return;
  const cards = s.cardIds.map(getCard).filter(Boolean);
  const known = cards.filter(isKnown);
  const review = cards.filter((c) => !isKnown(c));

  $('#study-done-title').textContent = s.complete ? 'Sessão concluída' : 'Sessão terminada';
  $('#study-summary').textContent =
    `Respondeste ${s.done} de ${s.total} ${s.total === 1 ? 'cartão' : 'cartões'}`
    + (s.again ? ` · ${s.again}× "Não sabia"` : '')
    + (s.cram ? ' · revisão livre (datas de revisão não alteradas)' : '') + '.';
  $('#sum-known').textContent = known.length;
  $('#sum-review').textContent = review.length;

  const bar = $('#sum-bar');
  bar.replaceChildren();
  for (const [cls, n] of [['p-known', known.length], ['p-review', review.length]]) {
    if (!n) continue;
    const seg = el('span', { className: cls });
    seg.style.width = (n / cards.length) * 100 + '%';
    bar.append(seg);
  }
  bar.setAttribute('aria-valuenow', String(pct(known.length, cards.length)));

  fillSummaryList('#sum-review-list', 'Para rever', review);
  fillSummaryList('#sum-known-list', 'Conhecidos', known);

  const btn = $('#btn-restart-review');
  btn.hidden = review.length === 0 || review.length === cards.length;
  btn.textContent = `Rever só os "para rever" (${review.length})`;
}

function fillSummaryList(sel, label, cards) {
  const box = $(sel);
  box.hidden = cards.length === 0;
  box.querySelector('summary').textContent = `${label} (${cards.length})`;
  const ul = box.querySelector('ul');
  ul.replaceChildren();
  for (const c of cards) {
    ul.append(el('li', { className: isKnown(c) ? 'is-known' : '' },
      el('div', { className: 'info' },
        el('div', { className: 'title', textContent: c.front }),
        el('div', { className: 'sub', textContent: c.back })),
      statusToggle(c, renderSummary)));
  }
}

function restart(onlyReview) {
  const s = lastSession;
  if (!s) return;
  let ids = s.cardIds.filter((id) => getCard(id));
  if (onlyReview) ids = ids.filter((id) => !isKnown(getCard(id)));
  if (ids.length === 0) return openDeck(s.deckId);
  // Em "Estudar" as datas já foram atualizadas: repetir os mesmos cartões é sempre revisão livre.
  const notice = s.cram ? '' : `A repetir os mesmos ${ids.length === 1 ? 'cartão' : ids.length + ' cartões'} em revisão livre.`;
  beginSession(s.deckId, ids, true, notice);
}

$('#btn-restart').addEventListener('click', () => restart(false));
$('#btn-restart-review').addEventListener('click', () => restart(true));

$('#study-card').addEventListener('click', flip);
$('#grade-buttons').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-grade]');
  if (b) grade(Number(b.dataset.grade));
});
// Baralhar: preferência guardada por baralho + baralhar a meio da sessão.
$('#opt-shuffle').addEventListener('change', (e) => {
  getDeck(currentDeckId).shuffle = e.target.checked;
  save();
});

function reshuffleSession() {
  if (!session || session.queue.length < 2) return;
  shuffle(session.queue);
  showNext();
  const p = $('#study-progress');
  p.textContent += ' · baralhado';
}
$('#btn-reshuffle').addEventListener('click', reshuffleSession);

$('#btn-study').addEventListener('click', () => startStudy(currentDeckId, 'srs'));
$('#btn-drill').addEventListener('click', () => startStudy(currentDeckId, 'drill'));
$('#btn-cram').addEventListener('click', () => startStudy(currentDeckId, 'all'));
$('#btn-stop').addEventListener('click', () => {
  if (session && session.done + session.again > 0) finishStudy();
  else { session = null; openDeck(currentDeckId); }
});

document.addEventListener('keydown', (e) => {
  if ($('#view-study').hidden || !session) return;
  if (e.target.matches('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' || e.key === 'Enter') {
    if (e.target.matches('button')) return; // num botão, Enter/Espaço ativam esse botão
    e.preventDefault(); flip();
  }
  else if (session.revealed && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); grade(Number(e.key) - 1); }
  else if (e.key.toLowerCase() === 's') { e.preventDefault(); reshuffleSession(); }
  else if (e.key.toLowerCase() === 'k') {
    const card = getCard(session.queue[0]);
    if (card) { setStatus(card, isKnown(card) ? 'review' : 'known'); renderStudyStatus(); }
  }
});

/* ---------- Navegação ---------- */
document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (!nav) return;
  if (nav.dataset.nav === 'decks') renderDecks();
  else if (nav.dataset.nav === 'deck') openDeck(currentDeckId);
});
$('#go-home').addEventListener('click', () => { session = null; renderDecks(); });

/* ---------- Arranque ---------- */
// Cria o baralho de exemplo uma única vez (se o apagares, não volta a aparecer).
function seedSampleDeck() {
  if (state.seeded || typeof SAMPLE_DECK === 'undefined') return;
  const deck = { id: uid(), name: SAMPLE_DECK.name, created: Date.now() };
  state.decks.push(deck);
  for (const c of SAMPLE_DECK.cards) state.cards.push(newCard(deck.id, c.front, c.back));
  state.seeded = true;
  save();
}

seedSampleDeck();
renderDecks();
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
