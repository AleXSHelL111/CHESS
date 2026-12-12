import { colorFor, newMatch, other, playAction, position, seriesScore, squareName } from './game.js';
import { icon } from './icons.js';
import { chessPiece } from './pieces.js';

const byId = (id) => document.getElementById(id);
const board = byId('board');
const modeOptions = byId('mode-options');
const modeNames = { chess: 'Шахматы', checkers: 'Шашки', series: 'Шахматы, затем шашки' };
const pieceNames = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
const colorNames = { w: 'Белые', b: 'Чёрные' };
const resultNames = { mate: 'Мат', blocked: 'Нет доступных ходов', resignation: 'Сдача партии', stalemate: 'Пат', agreement: 'Ничья по соглашению', draw: 'Ничья' };
const invitePattern = /^[a-f0-9]{20}$/;
const roomStorageKey = (id) => 'dva-hoda:room:' + id;
const manage = byId('manage-dialog');
const joinDialog = byId('join-dialog');
const promotionDialog = byId('promotion-dialog');
const resultOverlay = byId('result-overlay');
const apiBase = new URL('/api/', document.querySelector('meta[name="game-api"]').content || location.origin);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let match = newMatch('chess');
let view = position(match);
let selected = null;
let focusSquare = 60;
let flipped = false;
let room = null;
let busy = false;
let connectionLost = false;
let watcher;
let noticeTimer;
let resultDismissed = false;
let optimisticMove = false;
let boardColor;
const squares = Array.from({ length: 64 }, (_, index) => {
  const cell = document.createElement('button');
  cell.type = 'button';
  cell.dataset.index = index;
  cell.dataset.square = squareName(index);
  cell.className = 'square';
  cell.classList.toggle('dark', (Math.floor(index / 8) + index % 8) % 2 === 1);
  return cell;
});

document.querySelectorAll('[data-icon]').forEach((element) => { element.innerHTML = icon(element.dataset.icon); });
document.querySelectorAll('[data-close]').forEach((element) => {
  element.addEventListener('click', () => byId(element.dataset.close).close());
});
document.querySelector('[data-open-rules]').addEventListener('click', () => byId('rules-dialog').showModal());

function notify(text) {
  const notice = byId('notice');
  notice.textContent = text;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4800);
}

function statusText() {
  if (room && !room.ready) return 'Ожидаем второго игрока';
  if (room && !room.lobby.started) return 'Партия начнётся, когда оба игрока готовы';
  if (match.result) {
    const { winner, reason } = match.result;
    if (winner) return resultNames[reason] + ' · ' + (winner === 'w' ? 'Победили белые' : 'Победили чёрные');
    return resultNames[reason] === 'Пат' ? 'Ничья · пат' : resultNames[reason];
  }
  if (view.chain) return 'Продолжите взятие этой же шашкой';
  if (view.check >= 0) return 'Шах · ' + (view.turn === 'w' ? 'ход белых' : 'ход чёрных');
  if (match.game === 'checkers' && view.legal.some((move) => move.victim !== null)) return 'Взятие обязательно';
  return room ? (colorFor(room.player, match.stage) === view.turn ? 'Ваш ход' : 'Ход друга') : 'Игра на одном экране';
}

function mayMove() {
  return !busy && !match.result && (!room || (room.lobby.started && colorFor(room.player, match.stage) === view.turn));
}

function perspective() {
  if (!room) return flipped ? 'b' : 'w';
  const playerColor = colorFor(room.player, match.stage);
  return flipped ? other(playerColor) : playerColor;
}

function renderPlayer(element, color) {
  const isYou = room && colorFor(room.player, match.stage) === color;
  const name = room ? (isYou ? 'Вы' : room.ready ? 'Друг' : 'Соперник') : colorNames[color];
  const subtitle = room ? colorNames[color] : 'Игрок ' + (colorFor(0, match.stage) === color ? '1' : '2');
  const current = !match.result && (!room || room.lobby.started) && view.turn === color;
  element.innerHTML = '<div class="player-avatar ' + (color === 'b' ? 'dark' : '') + '">' + icon('player')
    + '</div><div class="player-copy"><div class="player-name">' + name + '</div><div class="player-color">' + subtitle
    + '</div></div>' + (current ? '<span class="turn-tag">Ходит</span>' : '');
}

function renderBoard() {
  const ownColor = perspective();
  const canPlay = mayMove();
  const last = view.chain
    ? { from: view.chain.path[0], to: view.chain.path.at(-1) }
    : match.moves.at(-1);
  const legalFrom = new Set(canPlay ? view.legal.map((move) => move.from) : []);
  const possible = new Map(canPlay ? view.legal.filter((move) => move.from === selected).map((move) => [move.to, move]) : []);
  board.setAttribute('aria-label', match.game === 'chess' ? 'Шахматная доска' : 'Шашечная доска');
  if (boardColor !== ownColor) {
    const active = board.contains(document.activeElement);
    board.replaceChildren(...(ownColor === 'w' ? squares : [...squares].reverse()));
    if (active) squares[focusSquare].focus({ preventScroll: true });
    boardColor = ownColor;
  }
  for (let visual = 0; visual < 64; visual++) {
    const index = ownColor === 'w' ? visual : 63 - visual;
    const name = squareName(index);
    const piece = view.board[index];
    const checker = match.game === 'checkers';
    const removed = view.chain?.removed.includes(index);
    const target = possible.get(index);
    const cell = squares[index];
    cell.tabIndex = focusSquare === index ? 0 : -1;
    cell.classList.toggle('last', last?.from === index || last?.to === index);
    cell.classList.toggle('selected', selected === index);
    cell.classList.toggle('can-play', legalFrom.has(index) || Boolean(target));
    cell.classList.toggle('check', view.check === index);
    cell.classList.toggle('target', Boolean(target));
    cell.classList.toggle('occupied', Boolean(piece));
    cell.classList.toggle('capture', target?.victim != null);
    let label = name;
    if (piece && !removed) {
      const pieceName = checker ? (piece.length === 2 ? 'дамка' : 'шашка') : pieceNames[piece[1]];
      label += ', ' + pieceName + (piece[0] === 'w' ? ', белые' : ', чёрные');
    }
    if (target) label += ', доступный ход';
    cell.setAttribute('aria-label', label);
    if (selected === index) cell.setAttribute('aria-pressed', 'true');
    else cell.removeAttribute('aria-pressed');

    const rank = visual % 8 === 0 ? '<span aria-hidden="true" class="coordinate rank">' + name[1] + '</span>' : '';
    const file = visual >= 56 ? '<span aria-hidden="true" class="coordinate file">' + name[0] + '</span>' : '';
    let figure = '';
    if (piece && !removed) {
      figure = checker ? '<span aria-hidden="true" class="checker ' + (piece[0] === 'b' ? 'black' : '') + '">'
        + (piece.length === 2 ? icon('crown') : '') + '</span>' : chessPiece(piece);
    }
    const markup = rank + file + figure;
    if (cell.renderedMarkup !== markup) {
      cell.innerHTML = markup;
      cell.renderedMarkup = markup;
    }
  }
}

function animateMove(previous, next) {
  if (reducedMotion.matches || previous.game !== next.game || previous.stage !== next.stage) return;
  const previousChain = previous.checkers?.chain?.path;
  const chain = next.checkers?.chain?.path;
  const last = next.moves.at(-1);
  const from = chain?.at(-2) ?? previousChain?.at(-1) ?? last?.from;
  const to = chain?.at(-1) ?? last?.to;
  if (from === undefined || to === undefined) return;
  if (!chain && next.moves.length !== previous.moves.length + 1) return;
  if (chain && chain.length !== (previousChain?.length ?? 1) + 1) return;

  const figure = squares[to].querySelector('.piece, .checker');
  if (!figure?.animate) return;
  const start = squares[from].getBoundingClientRect();
  const end = squares[to].getBoundingClientRect();
  squares[to].classList.add('piece-moving');
  const animation = figure.animate([
    { transform: 'translate(' + (start.x - end.x) + 'px, ' + (start.y - end.y) + 'px)' },
    { transform: 'translate(0, 0)' },
  ], { duration: 155, easing: 'cubic-bezier(.2,.7,.25,1)' });
  animation.finished.catch(() => {}).then(() => squares[to].classList.remove('piece-moving'));
}

function renderHistory() {
  const element = byId('history');
  const stage = byId('stage-label');
  stage.hidden = match.mode !== 'series';
  stage.textContent = match.stage === 0 ? 'Партия 1 из 2' : 'Партия 2 из 2';
  element.replaceChildren();

  if (match.mode === 'series' && (match.stage || match.result)) {
    const row = document.createElement('p');
    const score = seriesScore(match).map((value) => String(value).replace('.', ','));
    const players = room ? [room.player, 1 - room.player] : [0, 1];
    row.className = 'score';
    row.textContent = (room ? 'Вы — друг' : 'Игрок 1 — игрок 2') + ' · ' + players.map((player) => score[player]).join(' : ');
    element.append(row);
  }

  if (match.moves.length) {
    const list = document.createElement('ol');
    list.setAttribute('aria-label', 'Список ходов');
    for (let index = 0; index < match.moves.length; index += 2) {
      const row = document.createElement('li');
      for (const text of [String(index / 2 + 1) + '.', match.moves[index].text, match.moves[index + 1]?.text ?? '']) {
        const cell = document.createElement('span');
        cell.textContent = text;
        row.append(cell);
      }
      list.append(row);
    }
    element.append(list);
    element.scrollTop = element.scrollHeight;
  } else {
    const hint = document.createElement('p');
    hint.textContent = 'Ходов пока нет.';
    element.append(hint);
  }

  let actions = byId('result-actions');
  if (!actions) {
    actions = document.createElement('div');
    actions.id = 'result-actions';
    element.after(actions);
  }
  actions.replaceChildren();
  if (match.result && resultDismissed) {
    actions.append(actionButton('Показать итог партии', () => {
      resultDismissed = false;
      render();
      byId('hide-result').focus();
    }, true));
  } else if (room?.lobby.started && match.drawOffer === other(colorFor(room.player, match.stage))) {
    const offer = document.createElement('p');
    offer.textContent = 'Друг предлагает ничью.';
    actions.append(offer, actionButton('Принять ничью', () => sendAction({ type: 'draw' }), true));
  }
}

function renderResult() {
  resultOverlay.hidden = !match.result || optimisticMove || resultDismissed;
  if (resultOverlay.hidden) return;
  const { winner, reason } = match.result;
  const youWon = room && colorFor(room.player, match.stage) === winner;
  byId('result-title').textContent = winner === null ? 'Ничья'
    : room ? (youWon ? 'Вы победили!' : 'Друг победил')
      : (winner === 'w' ? 'Победили белые!' : 'Победили чёрные!');
  const game = match.game === 'chess' ? 'Шахматы' : 'Шашки';
  const reasonLabel = reason === 'resignation' && room
    ? (youWon ? 'Друг сдался' : 'Вы сдались') : resultNames[reason];
  const details = [game, reasonLabel];
  if (match.mode === 'series') {
    const points = seriesScore(match);
    if (room?.player === 1) points.reverse();
    const label = match.stage ? 'Итог серии' : 'Счёт в серии';
    details.push(label + ' ' + points.map((point) => String(point).replace('.', ',')).join(' : '));
  }
  byId('result-detail').textContent = details.join(' · ');
  byId('result-next').textContent = nextLabel();
  byId('result-next').disabled = busy;
}

function renderLobby() {
  const waiting = Boolean(room && !room.lobby.started);
  const linkVisible = Boolean(room && room.player === 0 && !room.ready);
  document.querySelector('.shell').classList.toggle('is-lobby', waiting);
  byId('lobby').hidden = !waiting;
  byId('online-description').textContent = connectionLost ? 'Соединение потеряно. Подключаемся…'
    : waiting ? (room.ready ? 'Друг присоединился к комнате.' : 'Ссылка готова. Ждём вашего друга.')
      : room ? 'Вы играете онлайн.' : 'Пригласите друга по ссылке.';
  byId('invite').hidden = Boolean(room) && !linkVisible;
  byId('invite').disabled = busy;
  byId('invite-label').textContent = room ? 'Скопировать ссылку' : 'Создать приглашение';
  byId('invite-link-line').hidden = !linkVisible;
  if (linkVisible) byId('room-link').value = inviteUrl(room.id);
  byId('exit-room').hidden = !room;
  byId('exit-room').disabled = busy;
  if (!waiting) return;

  const ownReady = room.lobby.accepted[room.player];
  const friendReady = room.lobby.accepted[1 - room.player];
  const modeName = match.stage ? 'Шашки' : modeNames[match.mode];
  byId('lobby-hint').textContent = match.stage ? 'Вторая партия серии. Подтвердите готовность.'
    : 'Выберите режим и нажмите «Готов».';
  byId('lobby-hint').textContent += ' ' + modeName + '.';
  byId('you-ready').textContent = ownReady ? 'Вы готовы' : 'Вы не готовы';
  byId('friend-ready').textContent = !room.ready ? 'Ждём друга' : friendReady ? 'Друг готов' : 'Друг не готов';
  byId('you-ready').classList.toggle('accepted', ownReady);
  byId('friend-ready').classList.toggle('accepted', friendReady);
  const button = byId('ready-button');
  button.textContent = ownReady ? 'Отменить готовность' : 'Готов';
  button.setAttribute('aria-pressed', String(ownReady));
  button.disabled = busy || !room.ready;
}

function render({ history = true } = {}) {
  const ownColor = perspective();
  renderPlayer(byId('top-player'), other(ownColor));
  renderPlayer(byId('bottom-player'), ownColor);
  renderBoard();
  if (history) renderHistory();
  for (const button of modeOptions.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === match.mode));
    button.disabled = busy || Boolean(room && (room.lobby.started || match.stage));
  }
  renderLobby();
  renderResult();
  byId('game-status').textContent = statusText();
}

function updateMatch(next, { animate = true } = {}) {
  const previous = match;
  match = next;
  if (!match.result || !previous.result) resultDismissed = false;
  view = position(match);
  selected = view.chain?.path.at(-1) ?? null;
  render();
  if (animate) animateMove(previous, next);
}

function restoreRoom(data, token) {
  const sameRoom = room?.id === data.id;
  if (sameRoom && room.version > data.version) return;
  const started = sameRoom && !room.lobby.started && data.lobby.started;
  if (!sameRoom) {
    localStorage.setItem(roomStorageKey(data.id), token);
    resultDismissed = false;
  }
  room = { id: data.id, token, player: data.player, version: data.version, ready: data.ready, lobby: data.lobby };
  const url = new URL(location.href);
  if (url.searchParams.get('room') !== data.id) history.replaceState(null, '', inviteUrl(data.id));
  updateMatch(data.match, { animate: sameRoom });
  if (started && window.matchMedia('(max-width: 650px)').matches) {
    requestAnimationFrame(() => board.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' }));
  }
}

function inviteUrl(id) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', id);
  return url.href;
}

function leaveRoom() {
  stopWatching();
  room = null;
  busy = false;
  optimisticMove = false;
  connectionLost = false;
  flipped = false;
  const url = new URL(location.href);
  url.searchParams.delete('room');
  history.replaceState(null, '', url.href);
  updateMatch(newMatch(match.mode), { animate: false });
}

async function api(path, { data, token, version, signal } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (data !== undefined) headers['content-type'] = 'application/json';
  if (version !== undefined) headers['x-room-version'] = String(version);
  const timeout = AbortSignal.timeout(8000);
  const response = await fetch(new URL(path, apiBase), {
    method: data === undefined ? 'GET' : 'POST',
    headers,
    body: data === undefined ? undefined : JSON.stringify(data),
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message || 'Не удалось связаться с сервером.');
    error.status = response.status;
    throw error;
  }
  return body;
}

function stopWatching() {
  watcher?.abort();
  watcher = null;
}

async function watchRoom(signal) {
  while (room && !signal.aborted) {
    const current = room;
    try {
      const data = await api('rooms/' + current.id + '/watch', {
        token: current.token, version: current.version, signal,
      });
      if (signal.aborted || room?.id !== current.id) return;
      const recovered = connectionLost;
      connectionLost = false;
      if (data && room.version < data.version) restoreRoom(data, current.token);
      else if (recovered) render({ history: false });
    } catch (error) {
      if (signal.aborted || room?.id !== current.id) return;
      if ([403, 404].includes(error.status)) {
        leaveRoom();
        notify(error.message);
        return;
      }
      if (!connectionLost) {
        connectionLost = true;
        render({ history: false });
      }
      await new Promise((resolve) => setTimeout(resolve, 750));
    }
  }
}

function startWatching() {
  if (!room || watcher || document.hidden) return;
  watcher = new AbortController();
  watchRoom(watcher.signal);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopWatching();
  else startWatching();
});

async function sendAction(action) {
  if (busy) return;
  if (!room) {
    const next = playAction(match, action, view.turn);
    if (next) updateMatch(next);
    return;
  }

  const current = room;
  const previous = match;
  busy = true;
  const prediction = action.type === 'move' && playAction(match, action, colorFor(current.player, match.stage));
  optimisticMove = Boolean(prediction);
  if (prediction) updateMatch(prediction);
  else render();
  try {
    const response = await api('rooms/' + current.id + '/action', {
      token: current.token, data: { ...action, version: current.version },
    });
    if (room?.id === current.id) {
      optimisticMove = false;
      restoreRoom(response, current.token);
    }
  } catch (error) {
    if (room?.id === current.id) {
      optimisticMove = false;
      if (prediction && room.version === current.version) updateMatch(previous, { animate: false });
      notify(error.status ? error.message : 'Связь прервалась. Проверяем состояние партии.');
    }
  } finally {
    if (room?.id === current.id) {
      busy = false;
      render();
    }
  }
}

function selectCell(index) {
  if (!mayMove()) return;
  const reaches = view.legal.filter((move) => move.from === selected && move.to === index);
  if (reaches.some((move) => move.promotion)) {
    const options = byId('promotion-options');
    options.replaceChildren();
    for (const { from, to, promotion } of reaches) {
      const button = actionButton(pieceNames[promotion], () => {
        promotionDialog.close();
        sendAction({ type: 'move', from, to, promotion });
      });
      button.setAttribute('aria-label', pieceNames[promotion]);
      button.title = pieceNames[promotion];
      button.innerHTML = chessPiece(view.turn + promotion);
      options.append(button);
    }
    promotionDialog.showModal();
  } else if (reaches.length) {
    sendAction({ type: 'move', from: selected, to: index });
  } else if (!view.chain) {
    selected = index !== selected && view.legal.some((move) => move.from === index) ? index : null;
    renderBoard();
  }
}

board.addEventListener('click', (event) => {
  const square = event.target.closest('button');
  if (!square) return;
  board.querySelector('[tabindex="0"]').tabIndex = -1;
  square.tabIndex = 0;
  focusSquare = Number(square.dataset.index);
  selectCell(focusSquare);
});
board.addEventListener('keydown', (event) => {
  const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[event.key];
  const square = event.target.closest('button');
  if (!delta || !square) return;
  event.preventDefault();
  const visual = perspective() === 'w' ? focusSquare : 63 - focusSquare;
  const next = visual + delta;
  if (next < 0 || next > 63 || (Math.abs(delta) === 1 && (next >> 3) !== (visual >> 3))) return;
  focusSquare = perspective() === 'w' ? next : 63 - next;
  square.tabIndex = -1;
  const nextSquare = board.querySelector('[data-index="' + focusSquare + '"]');
  nextSquare.tabIndex = 0;
  nextSquare.focus();
});

function actionButton(label, handler, primary = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = primary ? 'primary-button' : 'outline-button';
  button.textContent = label;
  button.addEventListener('click', handler);
  return button;
}

function nextLabel() {
  return match.mode === 'series' && match.stage === 0 ? 'Начать партию в шашки'
    : match.mode === 'series' ? 'Сыграть новую серию' : 'Начать новую партию';
}

function showManage(description, entries) {
  byId('manage-description').textContent = description;
  byId('manage-actions').replaceChildren(...entries.map(([label, action, primary]) => actionButton(label, () => {
    manage.close();
    action();
  }, primary)));
  manage.showModal();
}

byId('manage').addEventListener('click', () => {
  if (match.result) {
    showManage(statusText(), [[nextLabel(), () => sendAction({ type: 'next' }), true]]);
  } else if (room?.lobby.started) {
    const color = colorFor(room.player, match.stage);
    const entries = match.drawOffer === color ? [] : [[match.drawOffer ? 'Принять ничью' : 'Предложить ничью', () => sendAction({ type: 'draw' })]];
    entries.push(['Сдаться', () => showManage('Соперник выиграет эту партию.', [['Подтвердить', () => sendAction({ type: 'resign' }), true]])]);
    showManage(match.drawOffer === color ? 'Предложение ничьей отправлено.' : 'Выберите действие.', entries);
  } else if (room) {
    showManage('Партия начнётся, когда оба игрока нажмут «Готов».', []);
  } else {
    showManage('Игра на одном экране.', [
      ['Начать заново', () => showManage('Текущая позиция и список ходов будут сброшены.', [['Начать заново', () => updateMatch(newMatch(match.mode)), true]])],
      ['Зафиксировать ничью', () => sendAction({ type: 'agree-draw' })],
      ['Сдать партию за ' + (view.turn === 'w' ? 'белых' : 'чёрных'), () => showManage('Победит другая сторона.', [['Подтвердить', () => sendAction({ type: 'resign' }), true]])],
    ]);
  }
});

modeOptions.addEventListener('click', (event) => {
  const mode = event.target.closest('[data-mode]')?.dataset.mode;
  if (!mode || mode === match.mode || busy) return;
  if (room) {
    if (!room.lobby.started && !match.stage) sendAction({ type: 'mode', mode });
    return;
  }
  if (!match.result && (match.moves.length || view.chain || match.stage)) {
    showManage('Смена режима завершит текущую партию.', [['Сменить режим', () => updateMatch(newMatch(mode)), true]]);
  } else {
    updateMatch(newMatch(mode));
  }
});
byId('ready-button').addEventListener('click', () => {
  if (!room?.ready || room.lobby.started) return;
  sendAction({ type: 'ready', accepted: !room.lobby.accepted[room.player], modeVersion: room.lobby.modeVersion });
});
byId('result-next').addEventListener('click', () => sendAction({ type: 'next' }));
byId('hide-result').addEventListener('click', () => {
  resultDismissed = true;
  render();
  byId('result-actions').querySelector('button').focus({ preventScroll: true });
});
byId('flip').addEventListener('click', () => { flipped = !flipped; render({ history: false }); });
byId('exit-room').addEventListener('click', () => showManage('Вы сможете вернуться по той же ссылке, пока комната активна.', [
  ['Вернуться на один экран', leaveRoom, true],
]));

async function copyInvite() {
  const input = byId('room-link');
  try {
    await navigator.clipboard.writeText(input.value);
    notify('Ссылка скопирована.');
  } catch {
    input.focus();
    input.select();
    notify('Скопируйте выделенную ссылку.');
  }
}

byId('invite').addEventListener('click', async () => {
  if (room) {
    await copyInvite();
    return;
  }
  busy = true;
  render();
  try {
    const data = await api('rooms', { data: { mode: match.mode } });
    restoreRoom(data, data.token);
    notify('Приглашение готово. Скопируйте ссылку для друга.');
    startWatching();
  } catch (error) {
    notify(error.status ? error.message : 'Не удалось создать комнату. Проверьте подключение.');
  } finally {
    busy = false;
    render();
  }
});
byId('room-link').addEventListener('focus', (event) => event.target.select());

const wantedRoom = new URL(location.href).searchParams.get('room');

async function joinRoom() {
  const button = byId('join');
  button.disabled = true;
  const token = localStorage.getItem(roomStorageKey(wantedRoom));
  try {
    const data = token
      ? await api('rooms/' + wantedRoom, { token })
      : await api('rooms/' + wantedRoom + '/join', { data: {} });
    joinDialog.close();
    restoreRoom(data, data.token ?? token);
    startWatching();
  } catch (error) {
    if (error.status === 403 && token) localStorage.removeItem(roomStorageKey(wantedRoom));
    byId('join-description').textContent = error.status ? error.message : 'Соединение прервалось. Попробуйте ещё раз.';
  } finally {
    button.disabled = false;
  }
}
byId('join').addEventListener('click', joinRoom);
byId('decline').addEventListener('click', () => joinDialog.close());
joinDialog.addEventListener('close', () => {
  if (!room) leaveRoom();
});

render();
if (wantedRoom) {
  if (invitePattern.test(wantedRoom)) {
    joinDialog.showModal();
    if (localStorage.getItem(roomStorageKey(wantedRoom))) {
      byId('join-description').textContent = 'Восстанавливаем вашу партию…';
      joinRoom();
    }
  } else {
    leaveRoom();
    notify('Ссылка на комнату некорректна.');
  }
}
