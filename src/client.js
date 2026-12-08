import { colorFor, newMatch, other, playAction, position, seriesScore, squareName } from './game.js';
import { icon } from './icons.js';
import { chessPiece } from './pieces.js';

const byId = (id) => document.getElementById(id);
const board = byId('board');
const modeOptions = byId('mode-options');
const gameNames = { chess: 'Шахматы', checkers: 'Шашки' };
const pieceNames = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
const colorNames = { w: 'Белые', b: 'Чёрные' };
const resultNames = { mate: 'Мат', blocked: 'Нет доступных ходов', resignation: 'Соперник сдался', stalemate: 'Пат', agreement: 'Ничья по соглашению', draw: 'Ничья' };
const invitePattern = /^[a-f0-9]{20}$/;
const roomStorageKey = (id) => 'dva-hoda:room:' + id;
const manage = byId('manage-dialog');
const joinDialog = byId('join-dialog');
const promotionDialog = byId('promotion-dialog');

let match = newMatch('chess');
let view = position(match);
let selected = null;
let focusSquare = 60;
let flipped = false;
let room = null;
let busy = false;
let connectionLost = false;
let pollTimer;
let noticeTimer;
let pendingMode = null;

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
  return !busy && !match.result && (!room || (room.ready && colorFor(room.player, match.stage) === view.turn));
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
  const current = !match.result && (!room || room.ready) && view.turn === color;
  element.innerHTML = '<div class="player-avatar ' + (color === 'b' ? 'dark' : '') + '">' + icon('player')
    + '</div><div class="player-copy"><div class="player-name">' + name + '</div><div class="player-color">' + subtitle
    + '</div></div>' + (current ? '<span class="turn-tag">Ходит</span>' : '');
}

function renderBoard() {
  const restoreFocus = board.contains(document.activeElement);
  const ownColor = perspective();
  const canPlay = mayMove();
  const last = view.chain
    ? { from: view.chain.path[0], to: view.chain.path.at(-1) }
    : match.moves.at(-1);
  const legalFrom = new Set(canPlay ? view.legal.map((move) => move.from) : []);
  const possible = new Map(canPlay ? view.legal.filter((move) => move.from === selected).map((move) => [move.to, move]) : []);
  const cells = [];

  board.setAttribute('aria-label', match.game === 'chess' ? 'Шахматная доска' : 'Шашечная доска');
  for (let visual = 0; visual < 64; visual++) {
    const index = ownColor === 'w' ? visual : 63 - visual;
    const name = squareName(index);
    const piece = view.board[index];
    const checker = match.game === 'checkers';
    const removed = view.chain?.removed.includes(index);
    const target = possible.get(index);
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.dataset.index = index;
    cell.dataset.square = name;
    cell.tabIndex = focusSquare === index ? 0 : -1;
    cell.className = 'square';
    cell.classList.toggle('dark', (Math.floor(index / 8) + index % 8) % 2 === 1);
    cell.classList.toggle('last', last?.from === index || last?.to === index);
    cell.classList.toggle('selected', selected === index);
    cell.classList.toggle('can-play', legalFrom.has(index) || Boolean(target));
    cell.classList.toggle('check', view.check === index);
    cell.classList.toggle('target', Boolean(target));
    cell.classList.toggle('occupied', Boolean(piece));
    cell.classList.toggle('capture', target?.victim != null);
    let label = name;
    if (piece) {
      const pieceName = checker ? (piece.length === 2 ? 'дамка' : 'шашка') : pieceNames[piece[1]];
      label += ', ' + pieceName + (piece[0] === 'w' ? ', белые' : ', чёрные');
    }
    if (target) label += ', доступный ход';
    cell.setAttribute('aria-label', label);
    if (selected === index) cell.setAttribute('aria-pressed', 'true');

    const rank = visual % 8 === 0 ? '<span aria-hidden="true" class="coordinate rank">' + name[1] + '</span>' : '';
    const file = visual >= 56 ? '<span aria-hidden="true" class="coordinate file">' + name[0] + '</span>' : '';
    let figure = '';
    if (piece && !removed) {
      figure = checker ? '<span aria-hidden="true" class="checker ' + (piece[0] === 'b' ? 'black' : '') + '">'
        + (piece.length === 2 ? icon('crown') : '') + '</span>' : chessPiece(piece);
    }
    cell.innerHTML = rank + file + figure;
    cells.push(cell);
  }
  board.replaceChildren(...cells);
  if (restoreFocus) board.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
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
  if (match.result) {
    const result = document.createElement('p');
    result.textContent = statusText();
    actions.append(result, actionButton(nextLabel(), () => sendAction({ type: 'next' }), true));
  } else if (room?.ready && match.drawOffer === other(colorFor(room.player, match.stage))) {
    const offer = document.createElement('p');
    offer.textContent = 'Друг предлагает ничью.';
    actions.append(offer, actionButton('Принять ничью', () => sendAction({ type: 'draw' }), true));
  }
}

function render({ history = true } = {}) {
  const ownColor = perspective();
  renderPlayer(byId('top-player'), other(ownColor));
  renderPlayer(byId('bottom-player'), ownColor);
  renderBoard();
  if (history) renderHistory();
  for (const button of modeOptions.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === match.mode));
    button.disabled = Boolean(room) || busy;
  }
  const linkVisible = Boolean(room && room.player === 0 && !room.ready);
  byId('online-description').textContent = connectionLost ? 'Соединение потеряно. Подключаемся…'
    : room?.ready ? 'Друг в комнате. Играйте онлайн.'
    : room ? 'Ссылка готова. Ждём вашего друга.' : 'Пригласите друга по ссылке.';
  byId('invite-label').textContent = room ? (room.ready ? 'Друг присоединился' : 'Скопировать ссылку') : 'Создать приглашение';
  byId('invite').disabled = busy || Boolean(room?.ready);
  byId('invite-link-line').hidden = !linkVisible;
  if (linkVisible) byId('room-link').value = inviteUrl(room.id);
  byId('exit-room').hidden = !room;
  byId('exit-room').disabled = busy;
  byId('game-status').textContent = statusText();
}

function updateMatch(next) {
  match = next;
  view = position(match);
  selected = view.chain?.path.at(-1) ?? null;
  render();
}

function restoreRoom(data, token) {
  if (room?.id === data.id && room.version > data.version) return;
  room = { id: data.id, token, player: data.player, version: data.version, ready: data.ready };
  localStorage.setItem(roomStorageKey(data.id), token);
  const url = new URL(location.href);
  if (url.searchParams.get('room') !== data.id) history.replaceState(null, '', inviteUrl(data.id));
  updateMatch(data.match);
}

function inviteUrl(id) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', id);
  return url.href;
}

function leaveRoom() {
  clearTimeout(pollTimer);
  room = null;
  busy = false;
  connectionLost = false;
  flipped = false;
  const url = new URL(location.href);
  url.searchParams.delete('room');
  history.replaceState(null, '', url.href);
  updateMatch(newMatch(match.mode));
}

async function api(path, { data, token } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (data !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch('./api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    headers,
    body: data === undefined ? undefined : JSON.stringify(data),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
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

function schedulePoll() {
  clearTimeout(pollTimer);
  if (room) pollTimer = setTimeout(poll, 1200);
}

async function poll() {
  const current = room;
  if (!current) return;
  if (busy) {
    schedulePoll();
    return;
  }
  try {
    const data = await api('rooms/' + current.id + '?version=' + current.version, { token: current.token });
    if (room?.id !== current.id) return;
    const recovered = connectionLost;
    connectionLost = false;
    if (data && room.version < data.version) restoreRoom(data, current.token);
    else if (recovered) render({ history: false });
  } catch (error) {
    if (room?.id !== current.id) return;
    if ([403, 404].includes(error.status)) {
      leaveRoom();
      notify(error.message);
    } else if (!connectionLost) {
      connectionLost = true;
      render({ history: false });
    }
  } finally {
    schedulePoll();
  }
}

async function sendAction(action) {
  if (busy) return;
  if (!room) {
    const next = playAction(match, action, view.turn);
    if (next) updateMatch(next);
    return;
  }

  const current = room;
  busy = true;
  render();
  try {
    const response = await api('rooms/' + current.id + '/action', {
      token: current.token, data: { ...action, version: current.version },
    });
    if (room?.id === current.id) restoreRoom(response, current.token);
  } catch (error) {
    if (room?.id === current.id) notify(error.status ? error.message : 'Связь прервалась. Проверяем состояние партии.');
  } finally {
    busy = false;
    render();
    schedulePoll();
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
  pendingMode = null;
  if (match.result) {
    showManage(statusText(), [[nextLabel(), () => sendAction({ type: 'next' }), true]]);
  } else if (room?.ready) {
    const color = colorFor(room.player, match.stage);
    const entries = match.drawOffer === color ? [] : [[match.drawOffer ? 'Принять ничью' : 'Предложить ничью', () => sendAction({ type: 'draw' })]];
    entries.push(['Сдаться', () => showManage('Соперник выиграет эту партию.', [['Подтвердить', () => sendAction({ type: 'resign' }), true]])]);
    showManage(match.drawOffer === color ? 'Предложение ничьей отправлено.' : 'Выберите действие.', entries);
  } else if (room) {
    showManage('Партия начнётся, когда друг откроет приглашение и присоединится.', []);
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
  if (!mode || mode === match.mode || room || busy) return;
  if (!match.result && (match.moves.length || view.chain || match.stage)) {
    pendingMode = mode;
    showManage('Смена режима завершит текущую партию.', [['Сменить режим', () => updateMatch(newMatch(pendingMode)), true]]);
  } else {
    updateMatch(newMatch(mode));
  }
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
    schedulePoll();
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
    schedulePoll();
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
