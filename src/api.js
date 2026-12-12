import { colorFor, modes, newMatch, playAction } from './game.js';

const roomLifetime = 7 * 24 * 60 * 60 * 1000;
const idPattern = /^[a-f0-9]{20}$/;
const tokenPattern = /^[a-f0-9]{48}$/;
const watchInterval = 180;
const watchChecks = 14;

function randomHex(byteCount) {
  return Array.from(crypto.getRandomValues(new Uint8Array(byteCount)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
}

function problem(message, status) {
  return json({ message }, status);
}

async function bodyOf(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0;
  let text = '';
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const value = JSON.parse(text + decoder.decode());
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function newLobby(modeVersion = 0) {
  return { started: false, accepted: [false, false], modeVersion };
}

function roomGame(room) {
  const saved = JSON.parse(room.match);
  if (saved.lobby) return saved;
  const lobby = newLobby();
  if (room.guest) {
    lobby.started = true;
    lobby.accepted = [true, true];
  }
  return { match: saved, lobby };
}

function publicState(room, player) {
  return { id: room.id, ...roomGame(room), version: room.version, ready: Boolean(room.guest), player };
}

function getRoom(db, id) {
  return db.prepare('SELECT * FROM rooms WHERE id = ? AND updated >= ?')
    .bind(id, Date.now() - roomLifetime).first();
}

async function createRoom(db, data) {
  if (!modes.includes(data?.mode)) return problem('Выберите режим игры.', 400);
  const id = randomHex(10);
  const host = randomHex(24);
  const match = JSON.stringify({ match: newMatch(data.mode), lobby: newLobby() });
  const updated = Date.now();
  await db.prepare('INSERT INTO rooms (id, host, match, version, updated) VALUES (?, ?, ?, 0, ?)')
    .bind(id, host, match, updated).run();
  if (Math.random() < 0.02) {
    await db.prepare('DELETE FROM rooms WHERE updated < ?').bind(updated - roomLifetime).run();
  }
  return json({ ...publicState({ id, match, version: 0 }, 0), token: host }, 201);
}

function unchanged() {
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

async function watchRoom(db, room, player, request) {
  const version = request.headers.get('x-room-version');
  if (String(room.version) !== version) return json(publicState(room, player));
  const query = db.prepare('SELECT version FROM rooms WHERE id = ? AND updated >= ?');
  for (let check = 0; check < watchChecks; check++) {
    if (request.signal.aborted) return unchanged();
    await new Promise((resolve) => setTimeout(resolve, watchInterval));
    if (request.signal.aborted) return unchanged();
    const latest = await query.bind(room.id, Date.now() - roomLifetime).first();
    if (!latest) return problem('Срок приглашения истёк.', 404);
    if (latest.version !== room.version) {
      const current = await getRoom(db, room.id);
      return current ? json(publicState(current, player)) : problem('Срок приглашения истёк.', 404);
    }
  }
  return unchanged();
}

async function saveGame(db, room, player, game) {
  const packed = JSON.stringify(game);
  const version = room.version + 1;
  const updated = await db.prepare('UPDATE rooms SET match = ?, version = ?, updated = ? WHERE id = ? AND version = ?')
    .bind(packed, version, Date.now(), room.id, room.version).run();
  return updated.meta.changes ? json(publicState({ ...room, match: packed, version }, player)) : null;
}

async function acceptReady(db, room, player, action) {
  if (typeof action.accepted !== 'boolean') return problem('Укажите готовность.', 400);
  for (let attempt = 0; room && attempt < 4; attempt++) {
    const game = roomGame(room);
    const { lobby } = game;
    if (action.modeVersion !== lobby.modeVersion) return problem('Режим изменился. Подтвердите готовность заново.', 409);
    if (lobby.accepted[player] === action.accepted) return json(publicState(room, player));
    if (lobby.started) return problem('Партия уже началась.', 409);
    lobby.accepted[player] = action.accepted;
    lobby.started = lobby.accepted.every(Boolean);
    const saved = await saveGame(db, room, player, game);
    if (saved) return saved;
    // Both players can confirm the same mode concurrently.
    room = await getRoom(db, room.id);
  }
  return problem('Комната изменилась. Попробуйте ещё раз.', 409);
}

export async function roomApi(request, url, db) {
  const post = request.method === 'POST';
  if (url.pathname === '/api/rooms' && post) return createRoom(db, await bodyOf(request));

  const [, api, rooms, id, operation, extra] = url.pathname.split('/');
  if (api !== 'api' || rooms !== 'rooms' || extra !== undefined || !idPattern.test(id)) {
    return problem('Комната не найдена.', 404);
  }

  const room = await getRoom(db, id);
  if (!room) return problem('Комната не найдена или срок приглашения истёк.', 404);
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  const player = tokenPattern.test(token) && token === room.host ? 0
    : tokenPattern.test(token) && token === room.guest ? 1 : null;

  if (operation === 'join' && post) {
    if (player !== null) return json(publicState(room, player));
    if (room.guest) return problem('В комнате уже есть два игрока.', 409);
    const guest = randomHex(24);
    const result = await db.prepare('UPDATE rooms SET guest = ?, version = version + 1, updated = ? WHERE id = ? AND guest IS NULL')
      .bind(guest, Date.now(), id).run();
    if (!result.meta.changes) return problem('В комнате уже есть два игрока.', 409);
    return json({ ...publicState(await getRoom(db, id), 1), token: guest });
  }

  if (player === null) return problem('Присоединитесь к комнате по приглашению.', 403);
  if (operation === 'watch' && request.method === 'GET') return watchRoom(db, room, player, request);
  if (operation === undefined && request.method === 'GET') {
    return url.searchParams.get('version') === String(room.version) ? unchanged() : json(publicState(room, player));
  }
  if (operation !== 'action' || !post) return problem('Запрос не найден.', 404);
  const action = await bodyOf(request);
  if (action?.type === 'ready') {
    if (!room.guest) return problem('Дождитесь, пока друг присоединится.', 409);
    return acceptReady(db, room, player, action);
  }
  if (action?.version !== room.version) return problem('Позиция уже изменилась. Попробуйте ещё раз.', 409);
  const { match, lobby } = roomGame(room);
  if (action.type === 'mode') {
    if (!modes.includes(action.mode)) return problem('Выберите режим игры.', 400);
    if (lobby.started || match.stage > 0) return problem('Режим уже зафиксирован.', 409);
    if (match.mode === action.mode) return json(publicState(room, player));
    return await saveGame(db, room, player, { match: newMatch(action.mode), lobby: newLobby(room.version + 1) })
      ?? problem('Комната изменилась. Попробуйте ещё раз.', 409);
  }
  if (!room.guest) return problem('Дождитесь, пока друг присоединится.', 409);
  if (!lobby.started) return problem('Партия начнётся после подтверждения обоих игроков.', 409);
  if (!['move', 'resign', 'draw', 'next'].includes(action.type)) return problem('Действие недоступно.', 400);

  const next = playAction(match, action, colorFor(player, match.stage));
  if (!next) return problem('Этот ход или действие недоступны.', 422);
  return await saveGame(db, room, player, {
    match: next,
    lobby: action.type === 'next' ? newLobby(room.version + 1) : lobby,
  }) ?? problem('Позиция уже изменилась. Попробуйте ещё раз.', 409);
}
