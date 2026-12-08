import { Chess } from 'chess.js';
import { checkersMoves, newCheckers, other, playCheckers, squareName } from './checkers.js';

export const modes = ['chess', 'checkers', 'series'];
export { other, squareName };

function gameFor(mode, stage) {
  return mode === 'checkers' || stage === 1 ? 'checkers' : 'chess';
}

export function newMatch(mode, stage = 0, results = []) {
  const game = gameFor(mode, stage);
  return {
    mode, stage, game, results,
    moves: [],
    checkers: game === 'checkers' ? newCheckers() : null,
    drawOffer: null,
    result: null,
  };
}

function chessPosition(moves) {
  const chess = new Chess();
  for (const record of moves) chess.move(record.text);
  return chess;
}

function chessResult(chess) {
  if (chess.isCheckmate()) return { winner: other(chess.turn()), reason: 'mate' };
  if (chess.isStalemate()) return { winner: null, reason: 'stalemate' };
  if (chess.isDraw()) return { winner: null, reason: 'draw' };
  return null;
}

function squareIndex(square) {
  return (8 - Number(square[1])) * 8 + 'abcdefgh'.indexOf(square[0]);
}

function chessMove(move) {
  return { from: squareIndex(move.from), to: squareIndex(move.to), promotion: move.promotion, text: move.san };
}

export function position(match, includeMoves = true) {
  if (match.game === 'checkers') {
    const { board, turn, chain } = match.checkers;
    return { board, turn, chain, check: -1, legal: includeMoves && !match.result ? checkersMoves(match.checkers) : [] };
  }
  const chess = chessPosition(match.moves);
  const board = chess.board().flat().map((piece) => piece ? piece.color + piece.type : null);
  const turn = chess.turn();
  return {
    board,
    turn,
    chain: null,
    check: chess.isCheck() ? board.indexOf(turn + 'k') : -1,
    legal: includeMoves && !match.result ? chess.moves({ verbose: true }).map(chessMove) : [],
  };
}

export function colorFor(player, stage) {
  return (player + stage) % 2 === 0 ? 'w' : 'b';
}

export function seriesScore(match) {
  const completed = match.result ? [...match.results, match.result] : match.results;
  const score = [0, 0];
  completed.forEach((result, stage) => {
    if (result.winner === null) {
      score[0] += 0.5;
      score[1] += 0.5;
    } else {
      score[colorFor(0, stage) === result.winner ? 0 : 1]++;
    }
  });
  return score;
}

export function playAction(match, action, actor) {
  if (action.type === 'next' && match.result) {
    return match.mode === 'series' && match.stage === 0
      ? newMatch('series', 1, [match.result])
      : newMatch(match.mode);
  }
  if (match.result) return null;

  if (action.type === 'resign') {
    return { ...match, drawOffer: null, result: { winner: other(actor), reason: 'resignation' } };
  }
  if (action.type === 'draw') {
    if (match.drawOffer === actor) return null;
    if (match.drawOffer === other(actor)) {
      return { ...match, drawOffer: null, result: { winner: null, reason: 'agreement' } };
    }
    return { ...match, drawOffer: actor };
  }
  if (action.type === 'agree-draw') {
    return { ...match, drawOffer: null, result: { winner: null, reason: 'agreement' } };
  }
  if (action.type !== 'move') return null;

  if (match.game === 'checkers') {
    if (match.checkers.turn !== actor) return null;
    const move = checkersMoves(match.checkers).find(({ from, to }) => from === action.from && to === action.to);
    if (!move) return null;
    const { state, record, result } = playCheckers(match.checkers, move);
    return {
      ...match, checkers: state, drawOffer: match.drawOffer === actor ? actor : null,
      moves: record ? [...match.moves, record] : match.moves, result: result ?? null,
    };
  }

  const chess = chessPosition(match.moves);
  if (chess.turn() !== actor) return null;
  if (![action.from, action.to].every((index) => Number.isInteger(index) && index >= 0 && index < 64)) return null;
  if (action.promotion !== undefined && !['q', 'r', 'b', 'n'].includes(action.promotion)) return null;
  let move;
  try {
    move = chess.move({ from: squareName(action.from), to: squareName(action.to), promotion: action.promotion });
  } catch {
    return null;
  }
  return {
    ...match,
    moves: [...match.moves, chessMove(move)],
    drawOffer: match.drawOffer === actor ? actor : null,
    result: chessResult(chess),
  };
}
