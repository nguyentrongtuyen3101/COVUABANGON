import { Chess } from 'chess.js';

const FILES = 'abcdefgh';

export const squareAt = (x, z) => {
  const f = Math.floor(x + 4);
  const r = Math.floor(4 - z);
  return f < 0 || f > 7 || r < 0 || r > 7 ? null : FILES[f] + (r + 1);
};
export const squarePos = (sq) => ({ x: FILES.indexOf(sq[0]) - 3.5, z: 4.5 - Number(sq[1]) });

// Dùng chung cho máy chủ và máy người chơi.
export function outcome(chess) {
  if (chess.isCheckmate()) return { winner: chess.turn() === 'w' ? 'b' : 'w', reason: 'Chiếu hết' };
  if (chess.isStalemate()) return { winner: null, reason: 'Hết nước đi' };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'Không đủ quân để chiếu hết' };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'Lặp lại thế cờ 3 lần' };
  if (chess.isDraw()) return { winner: null, reason: 'Luật 50 nước' };
  return null;
}

// Hết giờ là thua, trừ khi đối thủ chỉ còn trơ vua thì không ai thắng được.
export function flagged(chess, loser) {
  const winner = loser === 'w' ? 'b' : 'w';
  const army = chess.board().flat().filter((c) => c?.color === winner).length;
  return army > 1 ? { winner, reason: 'Hết giờ' } : { winner: null, reason: 'Hết giờ, nhưng bên kia chỉ còn vua' };
}

// Thế cờ trên giấy, cộng thêm việc nhớ từng quân gỗ cụ thể đang ở ô nào.
export class Game {
  constructor(history = []) {
    this.chess = new Chess();
    this.men = [];
    this.last = null;
    this.ply = 0;
    for (const row of this.chess.board()) {
      for (const c of row) {
        if (c) this.men.push({ id: this.men.length, type: c.type, color: c.color, square: c.square, grave: -1 });
      }
    }
    history.forEach((m) => this.play(m));
  }

  get turn() { return this.chess.turn(); }
  at(sq) { return this.men.find((m) => m.square === sq); }
  targets(sq) { return this.chess.moves({ square: sq, verbose: true }); }

  play({ from, to, promotion }) {
    const mv = this.chess.move({ from, to, promotion }); // sai luật thì ném lỗi
    if (mv.captured) {
      const victim = this.at(mv.flags.includes('e') ? to[0] + from[1] : to);
      victim.grave = this.men.filter((m) => m.grave >= 0 && m.color === victim.color).length;
      victim.square = null;
    }
    const man = this.at(from);
    man.square = to;
    if (mv.promotion) man.type = mv.promotion;
    if (mv.flags.includes('k')) this.at('h' + from[1]).square = 'f' + from[1];
    if (mv.flags.includes('q')) this.at('a' + from[1]).square = 'd' + from[1];
    this.last = { from, to };
    this.ply++;
    return mv;
  }
}
