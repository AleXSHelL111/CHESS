const diagonals = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

function indexAt(row, col) {
  return row >= 0 && row < 8 && col >= 0 && col < 8 ? row * 8 + col : -1;
}

export const other = (color) => color === 'w' ? 'b' : 'w';
export const squareName = (index) => 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8));

export function newCheckers() {
  const board = Array.from({ length: 64 }, (_, index) => {
    const row = Math.floor(index / 8);
    if ((row + index % 8) % 2 === 0 || row === 3 || row === 4) return null;
    return row < 3 ? 'b' : 'w';
  });
  return { board, turn: 'w', chain: null, quietKings: 0, positions: {} };
}

function movesForPiece(board, from, captures, removed) {
  const piece = board[from];
  const king = piece.length === 2;
  const row = Math.floor(from / 8);
  const col = from % 8;
  const moves = [];

  for (const [dr, dc] of diagonals) {
    if (!captures && !king && dr !== (piece === 'w' ? -1 : 1)) continue;
    let victim = null;
    for (let distance = 1; distance < 8; distance++) {
      const to = indexAt(row + dr * distance, col + dc * distance);
      if (to < 0 || removed.includes(to)) break;
      if (board[to]) {
        if (!captures || victim !== null || board[to][0] === piece[0]) break;
        victim = to;
      } else {
        if (!captures || victim !== null) moves.push({ from, to, victim });
        if (!king) break;
      }
    }
  }
  return moves;
}

export function checkersMoves(state) {
  if (state.chain) {
    const { path, removed } = state.chain;
    return movesForPiece(state.board, path.at(-1), true, removed);
  }

  const ownPieces = state.board.flatMap((piece, index) => piece?.[0] === state.turn ? [index] : []);
  const captures = ownPieces.flatMap((from) => movesForPiece(state.board, from, true, []));
  return captures.length ? captures : ownPieces.flatMap((from) => movesForPiece(state.board, from, false, []));
}

export function playCheckers(state, move) {
  const board = [...state.board];
  const piece = board[move.from];
  const turn = state.turn;
  const crown = Math.floor(move.to / 8) === (turn === 'w' ? 0 : 7);
  const path = [...(state.chain?.path ?? [move.from]), move.to];
  const removed = [...(state.chain?.removed ?? [])];
  board[move.from] = null;
  board[move.to] = crown ? turn + 'k' : piece;

  if (move.victim !== null) {
    removed.push(move.victim);
    const continued = { ...state, board, chain: { path, removed } };
    if (checkersMoves(continued).length) return { state: continued };
    for (const victim of removed) board[victim] = null;
  }

  const quietKings = removed.length || piece.length === 1 ? 0 : state.quietKings + 1;
  const nextTurn = other(turn);
  const key = nextTurn + ':' + board.map((cell) => cell ?? '-').join(',');
  const positions = { ...state.positions, [key]: (state.positions[key] ?? 0) + 1 };
  const next = { board, turn: nextTurn, chain: null, quietKings, positions };
  let result = null;
  if (!checkersMoves(next).length) result = { winner: turn, reason: 'blocked' };
  else if (positions[key] >= 3 || quietKings >= 30) result = { winner: null, reason: 'draw' };

  return {
    state: next,
    record: { text: path.map(squareName).join(removed.length ? '×' : '–'), from: path[0], to: move.to },
    result,
  };
}
