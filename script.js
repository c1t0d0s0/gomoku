(() => {
  const BOARD_SIZE = 15;
  // board cells hold a color, not a role - black always moves first in
  // gomoku, so the human/AI role is assigned to a color, not the other
  // way around
  const EMPTY = 0, BLACK = 1, WHITE = 2;

  const boardCanvas = document.getElementById('board');
  const boardCtx = boardCanvas.getContext('2d');
  const confettiCanvas = document.getElementById('confetti');
  const confettiCtx = confettiCanvas.getContext('2d');
  const statusEl = document.getElementById('status');
  const difficultySelect = document.getElementById('difficulty');
  const playerColorSelect = document.getElementById('playerColor');
  const newGameBtn = document.getElementById('newGameBtn');

  let board = [];
  let humanColor = BLACK;
  let aiColor = WHITE;
  let currentPlayer = BLACK;
  let gameOver = false;
  let aiThinking = false;
  let gameSessionId = 0;
  let cellSize = 0;
  let padding = 0;
  let dpr = 1;

  // ---------- i18n ----------
  // Japanese for browsers whose preferred language is Japanese,
  // English for everything else
  const MESSAGES = {
    ja: {
      title: '五目並べ',
      difficulty: '難易度',
      easy: '初級',
      medium: '中級',
      hard: '上級',
      semipro: 'セミプロ級',
      pro: 'プロ級',
      yourStone: 'あなたの石',
      blackFirst: '黒（先手）',
      whiteSecond: '白（後手）',
      newGame: '新しいゲーム',
      black: '黒',
      white: '白',
      overline: '長連',
      doubleThree: '三三',
      doubleFour: '四四',
      forbidden: '禁じ手',
      aiThinking: 'コンピュータが考えています…',
      yourTurn: (stone) => `あなたの番です（${stone}）`,
      youWin: 'あなたの勝ちです！おめでとうございます！',
      aiWins: 'コンピュータの勝ちです。もう一度挑戦しましょう。',
      draw: '引き分けです。',
      forbiddenMove: (reason, stone) =>
        `そこは禁じ手（${reason}）のため置けません。あなたの番です（${stone}）`,
    },
    en: {
      title: 'Gomoku',
      difficulty: 'Difficulty',
      easy: 'Easy',
      medium: 'Medium',
      hard: 'Hard',
      semipro: 'Semi-Pro',
      pro: 'Pro',
      yourStone: 'Your stone',
      blackFirst: 'Black (first)',
      whiteSecond: 'White (second)',
      newGame: 'New Game',
      black: 'Black',
      white: 'White',
      overline: 'overline',
      doubleThree: 'double-three',
      doubleFour: 'double-four',
      forbidden: 'forbidden move',
      aiThinking: 'The computer is thinking…',
      yourTurn: (stone) => `Your turn (${stone})`,
      youWin: 'You win! Congratulations!',
      aiWins: 'The computer wins. Try again!',
      draw: "It's a draw.",
      forbiddenMove: (reason, stone) =>
        `You can't play there: forbidden move (${reason}). Your turn (${stone})`,
    },
  };

  function detectLang() {
    const langs = navigator.languages && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    return String(langs[0]).toLowerCase().startsWith('ja') ? 'ja' : 'en';
  }

  const lang = detectLang();
  const msg = MESSAGES[lang];

  function applyTranslations() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const text = msg[el.dataset.i18n];
      if (typeof text === 'string') el.textContent = text;
    });
  }

  function stoneLabel(color) {
    return color === BLACK ? msg.black : msg.white;
  }

  // ---------- Audio ----------
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playClickSound() {
    const ctx = ensureAudio();
    const now = ctx.currentTime;

    // short filtered noise burst for the "kachi" wood-on-wood click
    const bufferSize = Math.floor(ctx.sampleRate * 0.05);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 3);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 2800;
    bandpass.Q.value = 1.2;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.9, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    noise.connect(bandpass).connect(noiseGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.06);

    // a very short tonal tick to give it a solid "thunk"
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(900, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.04);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.5, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  function playFanfare() {
    const ctx = ensureAudio();
    const startTime = ctx.currentTime + 0.05;
    const notes = [
      { f: 523.25, t: 0.00, d: 0.15 }, // C5
      { f: 659.25, t: 0.15, d: 0.15 }, // E5
      { f: 783.99, t: 0.30, d: 0.15 }, // G5
      { f: 1046.50, t: 0.45, d: 0.35 }, // C6
      { f: 783.99, t: 0.80, d: 0.12 }, // G5
      { f: 1046.50, t: 0.92, d: 0.45 }, // C6
    ];
    notes.forEach(n => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = n.f;
      const gain = ctx.createGain();
      const t0 = startTime + n.t;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.d);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + n.d + 0.02);
    });
  }

  // ---------- Board setup / drawing ----------
  function createBoard() {
    return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(EMPTY));
  }

  function resizeCanvases() {
    const wrapper = boardCanvas.parentElement;
    const rect = wrapper.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;

    [boardCanvas, confettiCanvas].forEach(c => {
      c.width = rect.width * dpr;
      c.height = rect.height * dpr;
    });

    cellSize = (rect.width) / (BOARD_SIZE + 1);
    padding = cellSize;

    drawBoard();
  }

  function drawWoodBackground(ctx, w, h) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#d9a86a');
    grad.addColorStop(0.5, '#c8955a');
    grad.addColorStop(1, '#b9824a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // wood grain streaks
    ctx.save();
    ctx.globalAlpha = 0.18;
    for (let i = 0; i < 40; i++) {
      const y = (i / 40) * h + Math.sin(i * 12.9898) * 6;
      ctx.strokeStyle = i % 2 === 0 ? '#5c3a1e' : '#8a5a2f';
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += w / 10) {
        const wob = Math.sin((x / w) * 6 + i) * 4;
        ctx.lineTo(x, y + wob);
      }
      ctx.stroke();
    }
    ctx.restore();

    // subtle vignette
    const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) / 2.2, w / 2, h / 2, Math.max(w, h) / 1.1);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }

  function drawBoard() {
    const w = boardCanvas.width;
    const h = boardCanvas.height;
    boardCtx.save();
    boardCtx.scale(dpr, dpr);
    const cw = w / dpr, ch = h / dpr;

    drawWoodBackground(boardCtx, cw, ch);

    // grid lines
    boardCtx.strokeStyle = 'rgba(40, 24, 10, 0.75)';
    boardCtx.lineWidth = 1.2;
    for (let i = 0; i < BOARD_SIZE; i++) {
      const pos = padding + i * cellSize;
      boardCtx.beginPath();
      boardCtx.moveTo(padding, pos);
      boardCtx.lineTo(padding + (BOARD_SIZE - 1) * cellSize, pos);
      boardCtx.stroke();

      boardCtx.beginPath();
      boardCtx.moveTo(pos, padding);
      boardCtx.lineTo(pos, padding + (BOARD_SIZE - 1) * cellSize);
      boardCtx.stroke();
    }

    // star points
    const starPoints = [3, 7, 11];
    boardCtx.fillStyle = 'rgba(40, 24, 10, 0.85)';
    starPoints.forEach(sx => {
      starPoints.forEach(sy => {
        const x = padding + sx * cellSize;
        const y = padding + sy * cellSize;
        boardCtx.beginPath();
        boardCtx.arc(x, y, 3, 0, Math.PI * 2);
        boardCtx.fill();
      });
    });

    // stones
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        if (board[y][x] !== EMPTY) {
          drawStone(x, y, board[y][x]);
        }
      }
    }

    // forbidden-move markers - only meaningful while a human is playing
    // Black, so they can see the 三三/四四/長連 intersections in advance
    if (!gameOver && humanColor === BLACK) {
      for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
          if (board[y][x] === EMPTY && getForbiddenReason(x, y, BLACK)) {
            drawForbiddenMark(x, y);
          }
        }
      }
    }

    boardCtx.restore();
  }

  function drawForbiddenMark(x, y) {
    const cx = padding + x * cellSize;
    const cy = padding + y * cellSize;
    const r = cellSize * 0.22;

    boardCtx.save();
    boardCtx.strokeStyle = 'rgba(200, 30, 30, 0.85)';
    boardCtx.lineWidth = 2;
    boardCtx.beginPath();
    boardCtx.moveTo(cx - r, cy - r);
    boardCtx.lineTo(cx + r, cy + r);
    boardCtx.moveTo(cx + r, cy - r);
    boardCtx.lineTo(cx - r, cy + r);
    boardCtx.stroke();
    boardCtx.restore();
  }

  function drawStone(x, y, color) {
    const cx = padding + x * cellSize;
    const cy = padding + y * cellSize;
    const r = cellSize * 0.42;

    boardCtx.save();
    boardCtx.shadowColor = 'rgba(0,0,0,0.5)';
    boardCtx.shadowBlur = 4;
    boardCtx.shadowOffsetY = 2;

    const grad = boardCtx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    if (color === BLACK) {
      grad.addColorStop(0, '#555');
      grad.addColorStop(1, '#0a0a0a');
    } else {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, '#c9c9c9');
    }
    boardCtx.fillStyle = grad;
    boardCtx.beginPath();
    boardCtx.arc(cx, cy, r, 0, Math.PI * 2);
    boardCtx.fill();
    boardCtx.restore();
  }

  // ---------- Coordinate mapping ----------
  function pixelToCell(clientX, clientY) {
    const rect = boardCanvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const col = Math.round((x - padding) / cellSize);
    const row = Math.round((y - padding) / cellSize);
    if (col < 0 || col >= BOARD_SIZE || row < 0 || row >= BOARD_SIZE) return null;
    return { x: col, y: row };
  }

  // ---------- Game logic ----------
  const DIRECTIONS = [
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 1, dy: 1 },
    { dx: 1, dy: -1 },
  ];

  function inBounds(x, y) {
    return x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE;
  }

  function checkWin(x, y, player) {
    for (const { dx, dy } of DIRECTIONS) {
      let count = 1;
      let cx = x + dx, cy = y + dy;
      while (inBounds(cx, cy) && board[cy][cx] === player) {
        count++;
        cx += dx; cy += dy;
      }
      cx = x - dx; cy = y - dy;
      while (inBounds(cx, cy) && board[cy][cx] === player) {
        count++;
        cx -= dx; cy -= dy;
      }
      if (count >= 5) return true;
    }
    return false;
  }

  function isBoardFull() {
    return board.every(row => row.every(c => c !== EMPTY));
  }

  function getCandidateMoves(range = 2) {
    const candidates = new Set();
    let any = false;
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        if (board[y][x] !== EMPTY) {
          any = true;
          for (let dy = -range; dy <= range; dy++) {
            for (let dx = -range; dx <= range; dx++) {
              const nx = x + dx, ny = y + dy;
              if (inBounds(nx, ny) && board[ny][nx] === EMPTY) {
                candidates.add(ny * BOARD_SIZE + nx);
              }
            }
          }
        }
      }
    }
    if (!any) {
      const mid = Math.floor(BOARD_SIZE / 2);
      return [{ x: mid, y: mid }];
    }
    return Array.from(candidates).map(v => ({ x: v % BOARD_SIZE, y: Math.floor(v / BOARD_SIZE) }));
  }

  // Count consecutive same-color stones through (x, y) along one axis
  // (both directions), and whether each flanking cell is empty.
  function scanLine(x, y, dx, dy, color) {
    let count = 1;
    let cx = x + dx, cy = y + dy;
    while (inBounds(cx, cy) && board[cy][cx] === color) {
      count++;
      cx += dx; cy += dy;
    }
    const frontOpen = inBounds(cx, cy) && board[cy][cx] === EMPTY;

    cx = x - dx; cy = y - dy;
    while (inBounds(cx, cy) && board[cy][cx] === color) {
      count++;
      cx -= dx; cy -= dy;
    }
    const backOpen = inBounds(cx, cy) && board[cy][cx] === EMPTY;

    return { count, openEnds: (frontOpen ? 1 : 0) + (backOpen ? 1 : 0) };
  }

  // Score a single line direction for `player` if a stone were placed at (x, y).
  function lineScore(x, y, dx, dy, player) {
    const { count, openEnds } = scanLine(x, y, dx, dy, player);
    if (count >= 5) return 100000;
    if (count === 4) return openEnds === 2 ? 10000 : openEnds === 1 ? 1000 : 0;
    if (count === 3) return openEnds === 2 ? 1000 : openEnds === 1 ? 100 : 0;
    if (count === 2) return openEnds === 2 ? 100 : openEnds === 1 ? 10 : 0;
    if (count === 1) return openEnds === 2 ? 10 : 0;
    return 0;
  }

  // Renju forbidden-move rules (禁じ手), which apply only to Black - the
  // rule set exists specifically to offset Black's first-move advantage,
  // so White plays under no such restriction.
  //   長連 overline: a line of 6 or more - always forbidden, even though
  //     it contains a run of exactly 5.
  //   三三 double-three: the move creates 2+ open threes (both ends free,
  //     so each could become an open four next move).
  //   四四 double-four: the move creates 2+ fours that could each reach
  //     five with one more stone.
  // An exact five is always a legal winning move, overriding a double
  // three/four formed at the same time - but not an overline.
  function getForbiddenReason(x, y, color) {
    if (color !== BLACK) return null;
    if (board[y][x] !== EMPTY) return null;

    board[y][x] = color;
    const lines = DIRECTIONS.map(({ dx, dy }) => scanLine(x, y, dx, dy, color));
    board[y][x] = EMPTY;

    if (lines.some(l => l.count >= 6)) return 'overline';
    if (lines.some(l => l.count === 5)) return null;

    const openThrees = lines.filter(l => l.count === 3 && l.openEnds === 2).length;
    if (openThrees >= 2) return 'double-three';

    const fours = lines.filter(l => l.count === 4 && l.openEnds >= 1).length;
    if (fours >= 2) return 'double-four';

    return null;
  }

  function forbiddenLabel(reason) {
    switch (reason) {
      case 'overline': return msg.overline;
      case 'double-three': return msg.doubleThree;
      case 'double-four': return msg.doubleFour;
      default: return msg.forbidden;
    }
  }

  // Moves `color` may legally make right now (Black's forbidden
  // intersections removed; White has none).
  function getLegalMoves(color) {
    let candidates = getCandidateMoves();
    if (color !== BLACK) return candidates;

    candidates = candidates.filter(({ x, y }) => !getForbiddenReason(x, y, BLACK));
    if (candidates.length === 0) {
      // extremely unlikely: every nearby cell happens to be forbidden -
      // widen the search to the whole board rather than stall the game
      candidates = [];
      for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
          if (board[y][x] === EMPTY && !getForbiddenReason(x, y, BLACK)) {
            candidates.push({ x, y });
          }
        }
      }
    }
    return candidates;
  }

  function evaluateCell(x, y, player) {
    if (board[y][x] !== EMPTY) return 0;
    board[y][x] = player;
    let total = 0;
    for (const { dx, dy } of DIRECTIONS) {
      total += lineScore(x, y, dx, dy, player);
    }
    board[y][x] = EMPTY;
    return total;
  }

  function findImmediateWin(player) {
    for (const { x, y } of getLegalMoves(player)) {
      board[y][x] = player;
      const win = checkWin(x, y, player);
      board[y][x] = EMPTY;
      if (win) return { x, y };
    }
    return null;
  }

  function getAIMove(difficulty) {
    const candidates = getLegalMoves(aiColor);

    if (difficulty === 'easy') {
      // always finish its own winning line, and always stop an opponent
      // move that would win outright - anything less reads as broken,
      // not "easy". Its weakness is that it never looks further ahead
      // than that, so it still falls for forks and developing threats.
      const win = findImmediateWin(aiColor);
      if (win) return win;
      const block = findImmediateWin(humanColor);
      if (block) return block;

      // weighted random pick with only partial defensive awareness: it
      // reacts to a growing threat like an open three (so it doesn't let
      // the opponent build an unstoppable open four for free) but the
      // weighting is soft and non-optimal, unlike medium's deterministic
      // best-score pick - so it's still noticeably beatable, e.g. via
      // simultaneous threats in two directions.
      const weighted = candidates.map(({ x, y }) => ({
        x, y,
        weight: evaluateCell(x, y, aiColor) + evaluateCell(x, y, humanColor) * 0.5 + 1,
      }));
      const totalWeight = weighted.reduce((sum, c) => sum + c.weight, 0);
      let pick = Math.random() * totalWeight;
      for (const c of weighted) {
        pick -= c.weight;
        if (pick <= 0) return { x: c.x, y: c.y };
      }
      return weighted[weighted.length - 1];
    }

    // medium & hard: always take a winning move
    const win = findImmediateWin(aiColor);
    if (win) return win;

    // always block opponent's immediate win
    const block = findImmediateWin(humanColor);
    if (block) return block;

    const defenseWeight = difficulty === 'hard' ? 1.1 : 0.8;

    const scored = candidates.map(({ x, y }) => {
      const attack = evaluateCell(x, y, aiColor);
      const defense = evaluateCell(x, y, humanColor);
      return { x, y, score: attack + defense * defenseWeight };
    });
    scored.sort((a, b) => b.score - a.score);

    if (difficulty === 'medium' || scored.length <= 1) {
      return scored[0];
    }

    // hard: look one move ahead on the top candidates to avoid
    // moves that hand the opponent a strong follow-up
    const topN = scored.slice(0, Math.min(6, scored.length));
    let best = null;
    for (const move of topN) {
      board[move.y][move.x] = aiColor;
      if (checkWin(move.x, move.y, aiColor)) {
        board[move.y][move.x] = EMPTY;
        return move;
      }
      const opponentReplies = getLegalMoves(humanColor);
      let opponentBest = 0;
      for (const r of opponentReplies) {
        const a = evaluateCell(r.x, r.y, humanColor);
        const d = evaluateCell(r.x, r.y, aiColor);
        const s = a + d * defenseWeight;
        if (s > opponentBest) opponentBest = s;
      }
      board[move.y][move.x] = EMPTY;
      const netScore = move.score - opponentBest * 0.5;
      if (!best || netScore > best.netScore) {
        best = { x: move.x, y: move.y, netScore };
      }
    }
    return best;
  }

  // ---------- Semi-Pro AI Engine ----------
  // Uses full-board gap-aware pattern evaluation (broken fours, broken open
  // threes, combo threats), Zobrist transposition table, VCF (Victory by
  // Continuous Fours) offensive & defensive search, and iterative-deepening
  // alpha-beta search with cooperative main-thread yielding.
  const SP_WIN_SCORE = 50000000;
  const SP_MATE_THRESHOLD = 40000000;
  const SP_TT_SIZE = 1 << 17;
  const SP_TT_MASK = SP_TT_SIZE - 1;
  const SP_TT_EXACT = 1;
  const SP_TT_LOWER = 2;
  const SP_TT_UPPER = 3;

  // Precompute all 72 lines of length >= 5 on the 15x15 board
  const ALL_LINES = (() => {
    const lines = [];
    // Horizontal
    for (let y = 0; y < BOARD_SIZE; y++) {
      const line = [];
      for (let x = 0; x < BOARD_SIZE; x++) line.push({ x, y });
      lines.push(line);
    }
    // Vertical
    for (let x = 0; x < BOARD_SIZE; x++) {
      const line = [];
      for (let y = 0; y < BOARD_SIZE; y++) line.push({ x, y });
      lines.push(line);
    }
    // Main diagonals (dx = 1, dy = 1)
    for (let y0 = 0; y0 <= BOARD_SIZE - 5; y0++) {
      const line = [];
      for (let x = 0, y = y0; x < BOARD_SIZE && y < BOARD_SIZE; x++, y++) line.push({ x, y });
      lines.push(line);
    }
    for (let x0 = 1; x0 <= BOARD_SIZE - 5; x0++) {
      const line = [];
      for (let x = x0, y = 0; x < BOARD_SIZE && y < BOARD_SIZE; x++, y++) line.push({ x, y });
      lines.push(line);
    }
    // Anti-diagonals (dx = 1, dy = -1)
    for (let y0 = 4; y0 < BOARD_SIZE; y0++) {
      const line = [];
      for (let x = 0, y = y0; x < BOARD_SIZE && y >= 0; x++, y--) line.push({ x, y });
      lines.push(line);
    }
    for (let x0 = 1; x0 <= BOARD_SIZE - 5; x0++) {
      const line = [];
      for (let x = x0, y = BOARD_SIZE - 1; x < BOARD_SIZE && y >= 0; x++, y--) line.push({ x, y });
      lines.push(line);
    }
    return lines;
  })();

  // Deterministic Zobrist hashing tables (two 32-bit halves per cell & color)
  const ZOBRIST_LO = new Uint32Array(BOARD_SIZE * BOARD_SIZE * 2);
  const ZOBRIST_HI = new Uint32Array(BOARD_SIZE * BOARD_SIZE * 2);
  (() => {
    let seed = 0x9e3779b9;
    function nextRand() {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return seed >>> 0;
    }
    for (let i = 0; i < ZOBRIST_LO.length; i++) {
      ZOBRIST_LO[i] = nextRand();
      ZOBRIST_HI[i] = nextRand();
    }
  })();

  const spTtKeyHi = new Uint32Array(SP_TT_SIZE);
  const spTtDepth = new Int8Array(SP_TT_SIZE);
  const spTtFlag = new Uint8Array(SP_TT_SIZE);
  const spTtScore = new Int32Array(SP_TT_SIZE);
  const spTtMove = new Int16Array(SP_TT_SIZE);

  // Reusable scratch buffer for segment scanning (zero allocation in hot loops)
  const segBits = new Uint8Array(BOARD_SIZE);
  const segCoordsX = new Int8Array(BOARD_SIZE);
  const segCoordsY = new Int8Array(BOARD_SIZE);

  function yieldToMain() {
    if (typeof window !== 'undefined' && 'scheduler' in window && 'yield' in window.scheduler) {
      return window.scheduler.yield();
    }
    return new Promise(resolve => setTimeout(resolve, 0));
  }

  function computeBoardHash() {
    let lo = 0, hi = 0;
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const c = board[y][x];
        if (c !== EMPTY) {
          const idx = (y * BOARD_SIZE + x) * 2 + (c - 1);
          lo = (lo ^ ZOBRIST_LO[idx]) >>> 0;
          hi = (hi ^ ZOBRIST_HI[idx]) >>> 0;
        }
      }
    }
    return { lo, hi };
  }

  // Check whether filling `emptyIdx` in `segBits[0..segLen-1]` creates a
  // valid 5-in-a-row (exact 5 for Black, >= 5 for White).
  function isValidFiveInSeg(segLen, emptyIdx, color) {
    let run = 1;
    for (let k = emptyIdx - 1; k >= 0 && segBits[k] === 1; k--) run++;
    for (let k = emptyIdx + 1; k < segLen && segBits[k] === 1; k++) run++;
    return color === BLACK ? run === 5 : run >= 5;
  }

  // Accumulate pattern counts for `color` over a single opponent-free segment
  // stored in `segBits[0..segLen-1]`.
  function scoreSegment(segLen, color, stats) {
    if (segLen < 5) return;

    // 1. Check for existing FIVE
    let run = 0;
    for (let i = 0; i < segLen; i++) {
      if (segBits[i] === 1) {
        run++;
      } else {
        if (run >= 5 && (color === WHITE || run === 5)) stats.fives++;
        run = 0;
      }
    }
    if (run >= 5 && (color === WHITE || run === 5)) stats.fives++;
    if (stats.fives > 0) return;

    // 2. Check all 5-windows for FOURS (distinct winning squares)
    let winMask = 0;
    for (let i = 0; i <= segLen - 5; i++) {
      const s = segBits[i] + segBits[i + 1] + segBits[i + 2] + segBits[i + 3] + segBits[i + 4];
      if (s === 4) {
        let e = i;
        if (segBits[i] === 0) e = i;
        else if (segBits[i + 1] === 0) e = i + 1;
        else if (segBits[i + 2] === 0) e = i + 2;
        else if (segBits[i + 3] === 0) e = i + 3;
        else e = i + 4;

        if (color === WHITE || isValidFiveInSeg(segLen, e, BLACK)) {
          winMask |= (1 << e);
        }
      }
    }
    if (winMask !== 0) {
      let winCount = 0;
      let m = winMask;
      while (m) {
        m &= m - 1;
        winCount++;
      }
      if (winCount >= 2) stats.openFours++;
      else stats.rushFours++;
      return;
    }

    // 3. Check 6-windows for OPEN_THREE (consecutive & broken)
    let usedMask = 0;
    for (let i = 0; i <= segLen - 6; i++) {
      const w6 =
        (segBits[i] << 5) |
        (segBits[i + 1] << 4) |
        (segBits[i + 2] << 3) |
        (segBits[i + 3] << 2) |
        (segBits[i + 4] << 1) |
        segBits[i + 5];
      if (w6 === 28 || w6 === 14 || w6 === 22 || w6 === 26) {
        // Avoid double-counting 0011100 (001110 at i and 011100 at i+1)
        if (w6 === 14 && i + 6 < segLen && segBits[i + 6] === 0) continue;
        stats.openThrees++;
        usedMask |= (0x3f << i);
      }
    }

    // 4. Check 5-windows for SLEEP_THREE
    for (let i = 0; i <= segLen - 5; i++) {
      if ((usedMask & (0x1f << i)) !== 0) continue;
      const s = segBits[i] + segBits[i + 1] + segBits[i + 2] + segBits[i + 3] + segBits[i + 4];
      if (s === 3) {
        stats.sleepThrees++;
        usedMask |= (0x1f << i);
      }
    }

    // 5. Check 6-windows for OPEN_TWO
    for (let i = 0; i <= segLen - 6; i++) {
      if ((usedMask & (0x3f << i)) !== 0) continue;
      const w6 =
        (segBits[i] << 5) |
        (segBits[i + 1] << 4) |
        (segBits[i + 2] << 3) |
        (segBits[i + 3] << 2) |
        (segBits[i + 4] << 1) |
        segBits[i + 5];
      if (w6 === 12 || w6 === 10 || w6 === 20 || w6 === 18) {
        if (w6 === 10 && i + 6 < segLen && segBits[i + 6] === 0) continue;
        stats.openTwos++;
        usedMask |= (0x3f << i);
      }
    }

    // 6. Check 5-windows for SLEEP_TWO
    for (let i = 0; i <= segLen - 5; i++) {
      if ((usedMask & (0x1f << i)) !== 0) continue;
      const s = segBits[i] + segBits[i + 1] + segBits[i + 2] + segBits[i + 3] + segBits[i + 4];
      if (s === 2) {
        stats.sleepTwos++;
        usedMask |= (0x1f << i);
      }
    }
  }

  function collectColorStats(color) {
    const opp = color === BLACK ? WHITE : BLACK;
    const stats = {
      fives: 0,
      openFours: 0,
      rushFours: 0,
      openThrees: 0,
      sleepThrees: 0,
      openTwos: 0,
      sleepTwos: 0,
    };

    for (let l = 0; l < ALL_LINES.length; l++) {
      const line = ALL_LINES[l];
      let segLen = 0;
      for (let i = 0; i < line.length; i++) {
        const c = board[line[i].y][line[i].x];
        if (c === opp) {
          if (segLen >= 5) scoreSegment(segLen, color, stats);
          segLen = 0;
        } else {
          segBits[segLen++] = c === color ? 1 : 0;
        }
      }
      if (segLen >= 5) scoreSegment(segLen, color, stats);
    }
    return stats;
  }

  // Full-board static evaluation from `sideToMove`'s perspective,
  // heavily incorporating tempo (immediate 4s and open 3s).
  function evaluateBoardSemiPro(sideToMove) {
    const opp = sideToMove === BLACK ? WHITE : BLACK;
    const me = collectColorStats(sideToMove);
    const op = collectColorStats(opp);

    if (me.fives > 0) return SP_WIN_SCORE;
    if (op.fives > 0) return -SP_WIN_SCORE;

    // If side to move already has any four, it wins on this turn
    if (me.openFours > 0 || me.rushFours > 0) return 5000000;

    // Opponent has an unstoppable double/open four
    if (op.openFours > 0 || op.rushFours >= 2) return -4000000;

    // Opponent has a single rush four -> sideToMove must block
    if (op.rushFours === 1) {
      let pen = -35000;
      if (op.openThrees >= 1) pen -= 120000; // opponent has four-three threat
      return pen + shapeScore(me) - shapeScore(op);
    }

    // No fours on either side; sideToMove with an open three creates an unstoppable open four
    if (me.openThrees >= 1) return 300000 + me.openThrees * 50000 + shapeScore(me) - shapeScore(op);

    // Opponent has double open three
    if (op.openThrees >= 2) return -250000 + shapeScore(me) - shapeScore(op);

    // Opponent has a single open three
    if (op.openThrees === 1) return -45000 + shapeScore(me) - shapeScore(op);

    return Math.round(shapeScore(me) * 1.15) - shapeScore(op);
  }

  function shapeScore(s) {
    let score =
      s.openFours * 100000 +
      s.rushFours * 15000 +
      s.openThrees * 8000 +
      s.sleepThrees * 1000 +
      s.openTwos * 600 +
      s.sleepTwos * 80;
    if (s.rushFours >= 1 && s.openThrees >= 1) score += 120000;
    if (s.openThrees >= 2) score += 80000;
    if (s.openTwos >= 2) score += 450;
    return score;
  }

  // Fast 4-direction tactical evaluator for placing `color` at empty cell (x, y).
  // Used for move ordering, threat detection, and pruning.
  function evaluatePointSemiPro(x, y, color) {
    const opp = color === BLACK ? WHITE : BLACK;
    board[y][x] = color;

    let fives = 0;
    let openFours = 0;
    let rushFours = 0;
    let openThrees = 0;
    let sleepThrees = 0;
    let openTwos = 0;
    let sleepTwos = 0;

    for (let d = 0; d < 4; d++) {
      const dx = DIRECTIONS[d].dx;
      const dy = DIRECTIONS[d].dy;

      // Walk backwards up to 4 cells until wall or opponent
      let startOff = 0;
      for (let k = 1; k <= 4; k++) {
        const nx = x - dx * k;
        const ny = y - dy * k;
        if (!inBounds(nx, ny) || board[ny][nx] === opp) break;
        startOff = -k;
      }

      // Build segment from startOff up to +4
      let segLen = 0;
      let centerIdx = -startOff;
      for (let k = startOff; k <= 4; k++) {
        const nx = x + dx * k;
        const ny = y + dy * k;
        if (!inBounds(nx, ny) || board[ny][nx] === opp) break;
        segBits[segLen++] = board[ny][nx] === color ? 1 : 0;
      }

      if (segLen < 5) continue;

      // Check consecutive run through centerIdx
      let run = 1;
      for (let k = centerIdx - 1; k >= 0 && segBits[k] === 1; k--) run++;
      for (let k = centerIdx + 1; k < segLen && segBits[k] === 1; k++) run++;
      if (run >= 5 && (color === WHITE || run === 5)) {
        fives++;
        continue;
      }

      // Check 5-windows containing centerIdx for FOURS
      let winMask = 0;
      const iMin5 = Math.max(0, centerIdx - 4);
      const iMax5 = Math.min(segLen - 5, centerIdx);
      for (let i = iMin5; i <= iMax5; i++) {
        const s = segBits[i] + segBits[i + 1] + segBits[i + 2] + segBits[i + 3] + segBits[i + 4];
        if (s === 4) {
          let e = i;
          if (segBits[i] === 0) e = i;
          else if (segBits[i + 1] === 0) e = i + 1;
          else if (segBits[i + 2] === 0) e = i + 2;
          else if (segBits[i + 3] === 0) e = i + 3;
          else e = i + 4;

          if (color === WHITE || isValidFiveInSeg(segLen, e, BLACK)) {
            winMask |= (1 << e);
          }
        }
      }
      if (winMask !== 0) {
        let winCount = 0;
        let m = winMask;
        while (m) {
          m &= m - 1;
          winCount++;
        }
        if (winCount >= 2) openFours++;
        else rushFours++;
        continue;
      }

      // Check 6-windows containing centerIdx for OPEN_THREE
      let foundOpenThree = false;
      const iMin6 = Math.max(0, centerIdx - 5);
      const iMax6 = Math.min(segLen - 6, centerIdx);
      for (let i = iMin6; i <= iMax6; i++) {
        const w6 =
          (segBits[i] << 5) |
          (segBits[i + 1] << 4) |
          (segBits[i + 2] << 3) |
          (segBits[i + 3] << 2) |
          (segBits[i + 4] << 1) |
          segBits[i + 5];
        if (w6 === 28 || w6 === 14 || w6 === 22 || w6 === 26) {
          foundOpenThree = true;
          break;
        }
      }
      if (foundOpenThree) {
        openThrees++;
        continue;
      }

      // Check 5-windows for SLEEP_THREE
      let foundSleepThree = false;
      for (let i = iMin5; i <= iMax5; i++) {
        const s = segBits[i] + segBits[i + 1] + segBits[i + 2] + segBits[i + 3] + segBits[i + 4];
        if (s === 3) {
          foundSleepThree = true;
          break;
        }
      }
      if (foundSleepThree) {
        sleepThrees++;
        continue;
      }

      // Check 6-windows for OPEN_TWO
      let foundOpenTwo = false;
      for (let i = iMin6; i <= iMax6; i++) {
        const w6 =
          (segBits[i] << 5) |
          (segBits[i + 1] << 4) |
          (segBits[i + 2] << 3) |
          (segBits[i + 3] << 2) |
          (segBits[i + 4] << 1) |
          segBits[i + 5];
        if (w6 === 12 || w6 === 10 || w6 === 20 || w6 === 18) {
          foundOpenTwo = true;
          break;
        }
      }
      if (foundOpenTwo) {
        openTwos++;
        continue;
      }

      // Check 5-windows for SLEEP_TWO
      for (let i = iMin5; i <= iMax5; i++) {
        const s = segBits[i] + segBits[i + 1] + segBits[i + 2] + segBits[i + 3] + segBits[i + 4];
        if (s === 2) {
          sleepTwos++;
          break;
        }
      }
    }

    board[y][x] = EMPTY;

    let score = 0;
    if (fives > 0) score += 1000000;
    else if (openFours > 0 || rushFours >= 2) score += 120000;
    else if (rushFours >= 1 && openThrees >= 1) score += 95000;
    else if (openThrees >= 2) score += 70000;
    else {
      score +=
        rushFours * 14000 +
        openThrees * 9000 +
        sleepThrees * 1200 +
        openTwos * 650 +
        sleepTwos * 90;
      if (openTwos >= 2) score += 500;
    }

    return { score, fives, openFours, rushFours, openThrees };
  }

  // Given that `color` was just placed at (x, y), return all distinct empty
  // squares within ±4 along the 4 axes where `color` could immediately win.
  function findFourWinSquaresAt(x, y, color) {
    const opp = color === BLACK ? WHITE : BLACK;
    const wins = [];
    const seen = new Set();

    for (let d = 0; d < 4; d++) {
      const dx = DIRECTIONS[d].dx;
      const dy = DIRECTIONS[d].dy;

      let startOff = 0;
      for (let k = 1; k <= 4; k++) {
        const nx = x - dx * k;
        const ny = y - dy * k;
        if (!inBounds(nx, ny) || board[ny][nx] === opp) break;
        startOff = -k;
      }

      let segLen = 0;
      let centerIdx = -startOff;
      for (let k = startOff; k <= 4; k++) {
        const nx = x + dx * k;
        const ny = y + dy * k;
        if (!inBounds(nx, ny) || board[ny][nx] === opp) break;
        segBits[segLen] = board[ny][nx] === color ? 1 : 0;
        segCoordsX[segLen] = nx;
        segCoordsY[segLen] = ny;
        segLen++;
      }

      if (segLen < 5) continue;

      const iMin5 = Math.max(0, centerIdx - 4);
      const iMax5 = Math.min(segLen - 5, centerIdx);
      for (let i = iMin5; i <= iMax5; i++) {
        const s = segBits[i] + segBits[i + 1] + segBits[i + 2] + segBits[i + 3] + segBits[i + 4];
        if (s === 4) {
          let e = i;
          if (segBits[i] === 0) e = i;
          else if (segBits[i + 1] === 0) e = i + 1;
          else if (segBits[i + 2] === 0) e = i + 2;
          else if (segBits[i + 3] === 0) e = i + 3;
          else e = i + 4;

          if (color === WHITE || isValidFiveInSeg(segLen, e, BLACK)) {
            const wx = segCoordsX[e];
            const wy = segCoordsY[e];
            const key = wy * BOARD_SIZE + wx;
            if (!seen.has(key)) {
              seen.add(key);
              wins.push({ x: wx, y: wy });
            }
          }
        }
      }
    }
    return wins;
  }

  // VCF (Victory by Continuous Fours / 四追い) solver.
  // Returns { x, y } of the winning first move for `attacker`, or null.
  function searchVCF(attacker, maxDepth, maxNodes) {
    const state = { nodes: 0, maxNodes };
    return vcfNode(attacker, maxDepth, state, null);
  }

  function vcfNode(attacker, depth, state, forcedMove) {
    if (depth <= 0 || state.nodes >= state.maxNodes) return null;
    state.nodes++;

    const defender = attacker === BLACK ? WHITE : BLACK;
    const candidates = forcedMove ? [forcedMove] : getLegalMoves(attacker);

    const fourMoves = [];
    for (let i = 0; i < candidates.length; i++) {
      const m = candidates[i];
      if (board[m.y][m.x] !== EMPTY) continue;
      if (attacker === BLACK && forcedMove && getForbiddenReason(m.x, m.y, BLACK)) continue;

      const ev = evaluatePointSemiPro(m.x, m.y, attacker);
      if (ev.fives > 0) return m;
      if (ev.openFours > 0 || ev.rushFours >= 2) return m;
      if (ev.rushFours > 0) {
        fourMoves.push({ x: m.x, y: m.y, score: ev.score });
      }
    }

    if (fourMoves.length === 0) return null;
    fourMoves.sort((a, b) => b.score - a.score);

    for (let i = 0; i < fourMoves.length; i++) {
      if (state.nodes >= state.maxNodes) return null;
      const m = fourMoves[i];
      board[m.y][m.x] = attacker;

      const winSquares = findFourWinSquaresAt(m.x, m.y, attacker);
      if (winSquares.length >= 2) {
        board[m.y][m.x] = EMPTY;
        return m;
      }

      if (winSquares.length === 1) {
        const def = winSquares[0];
        // If defender is Black and the only blocking square is forbidden, attacker wins!
        if (defender === BLACK && getForbiddenReason(def.x, def.y, BLACK)) {
          board[m.y][m.x] = EMPTY;
          return m;
        }

        board[def.y][def.x] = defender;
        // If defender's forced block wins immediately, this branch fails
        if (!checkWin(def.x, def.y, defender)) {
          // Check if defender's block created a counter-four
          const counterWins = findFourWinSquaresAt(def.x, def.y, defender);
          if (counterWins.length === 0) {
            const sub = vcfNode(attacker, depth - 1, state, null);
            if (sub) {
              board[def.y][def.x] = EMPTY;
              board[m.y][m.x] = EMPTY;
              return m;
            }
          } else if (counterWins.length === 1) {
            // Attacker must block defender's counter-four AND keep forcing
            const sub = vcfNode(attacker, depth - 1, state, counterWins[0]);
            if (sub) {
              board[def.y][def.x] = EMPTY;
              board[m.y][m.x] = EMPTY;
              return m;
            }
          }
        }
        board[def.y][def.x] = EMPTY;
      }

      board[m.y][m.x] = EMPTY;
    }

    return null;
  }

  // Generate ordered candidate moves for alpha-beta at `color`'s turn.
  function generateOrderedMoves(color, limit, ttMoveCode) {
    const opp = color === BLACK ? WHITE : BLACK;
    const legal = getLegalMoves(color);

    const winMoves = [];
    const blockFiveMoves = [];
    const scored = [];

    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      const atk = evaluatePointSemiPro(m.x, m.y, color);
      if (atk.fives > 0) {
        winMoves.push(m);
        continue;
      }
      const def = evaluatePointSemiPro(m.x, m.y, opp);
      if (def.fives > 0) {
        blockFiveMoves.push({ x: m.x, y: m.y, score: atk.score + def.score });
      }

      const code = m.y * BOARD_SIZE + m.x;
      const centerBonus = 7 - Math.max(Math.abs(m.x - 7), Math.abs(m.y - 7));
      let priority = atk.score + Math.round(def.score * 0.95) + centerBonus;
      if (code === ttMoveCode) priority += 2000000;

      scored.push({ x: m.x, y: m.y, score: priority });
    }

    if (winMoves.length > 0) return winMoves;
    if (blockFiveMoves.length > 0) {
      blockFiveMoves.sort((a, b) => b.score - a.score);
      return blockFiveMoves;
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.length > limit ? scored.slice(0, limit) : scored;
  }

  function alphaBetaSemiPro(depth, ply, alpha, beta, sideToMove, hashLo, hashHi, state) {
    if (state.aborted) return 0;
    state.nodes++;
    if ((state.nodes & 511) === 0 && performance.now() >= state.hardDeadline) {
      state.aborted = true;
      return 0;
    }

    const alphaOrig = alpha;
    const ttIdx = (hashLo ^ (sideToMove === BLACK ? 0x5a5a5a5a : 0xa5a5a5a5)) & SP_TT_MASK;
    let ttMoveCode = -1;

    if (spTtFlag[ttIdx] !== 0 && spTtKeyHi[ttIdx] === hashHi) {
      ttMoveCode = spTtMove[ttIdx];
      if (spTtDepth[ttIdx] >= depth) {
        let ttVal = spTtScore[ttIdx];
        if (ttVal > SP_MATE_THRESHOLD) ttVal -= ply;
        else if (ttVal < -SP_MATE_THRESHOLD) ttVal += ply;

        if (spTtFlag[ttIdx] === SP_TT_EXACT) return ttVal;
        if (spTtFlag[ttIdx] === SP_TT_LOWER && ttVal > alpha) alpha = ttVal;
        else if (spTtFlag[ttIdx] === SP_TT_UPPER && ttVal < beta) beta = ttVal;
        if (alpha >= beta) return ttVal;
      }
    }

    if (depth <= 0) {
      return evaluateBoardSemiPro(sideToMove);
    }

    const opp = sideToMove === BLACK ? WHITE : BLACK;
    const branchLimit = depth >= 4 ? 12 : depth >= 2 ? 10 : 8;
    const moves = generateOrderedMoves(sideToMove, branchLimit, ttMoveCode);

    if (moves.length === 0) {
      return 0;
    }

    let bestScore = -SP_WIN_SCORE * 2;
    let bestMoveCode = -1;

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const cellIdx = m.y * BOARD_SIZE + m.x;
      const zIdx = cellIdx * 2 + (sideToMove - 1);

      board[m.y][m.x] = sideToMove;
      let score;
      if (checkWin(m.x, m.y, sideToMove)) {
        score = SP_WIN_SCORE - ply;
      } else {
        const nextLo = (hashLo ^ ZOBRIST_LO[zIdx]) >>> 0;
        const nextHi = (hashHi ^ ZOBRIST_HI[zIdx]) >>> 0;
        score = -alphaBetaSemiPro(depth - 1, ply + 1, -beta, -alpha, opp, nextLo, nextHi, state);
      }
      board[m.y][m.x] = EMPTY;

      if (state.aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMoveCode = cellIdx;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    if (!state.aborted) {
      let storeScore = bestScore;
      if (storeScore > SP_MATE_THRESHOLD) storeScore += ply;
      else if (storeScore < -SP_MATE_THRESHOLD) storeScore -= ply;

      spTtKeyHi[ttIdx] = hashHi;
      spTtDepth[ttIdx] = depth;
      spTtScore[ttIdx] = storeScore;
      spTtMove[ttIdx] = bestMoveCode;
      if (bestScore <= alphaOrig) spTtFlag[ttIdx] = SP_TT_UPPER;
      else if (bestScore >= beta) spTtFlag[ttIdx] = SP_TT_LOWER;
      else spTtFlag[ttIdx] = SP_TT_EXACT;
    }

    return bestScore;
  }

  function countStonesOnBoard() {
    let count = 0;
    let lastX = -1, lastY = -1;
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        if (board[y][x] !== EMPTY) {
          count++;
          lastX = x;
          lastY = y;
        }
      }
    }
    return { count, lastX, lastY };
  }

  async function getSemiProMove(session) {
    // 1. Opening book for move 1 & move 2
    const { count, lastX, lastY } = countStonesOnBoard();
    const mid = Math.floor(BOARD_SIZE / 2);
    if (count === 0) return { x: mid, y: mid };
    if (count === 1) {
      // Respond diagonally adjacent toward the center
      const dx = lastX <= mid ? 1 : -1;
      const dy = lastY <= mid ? 1 : -1;
      const rx = lastX + dx;
      const ry = lastY + dy;
      if (inBounds(rx, ry) && board[ry][rx] === EMPTY) return { x: rx, y: ry };
    }

    // 2. Immediate win or immediate block
    const win = findImmediateWin(aiColor);
    if (win) return win;
    const block = findImmediateWin(humanColor);
    if (block) return block;

    let yieldDeadline = performance.now() + 50;

    // 3. Offensive VCF (四追い) search
    const vcfWin = searchVCF(aiColor, 10, 4000);
    if (vcfWin) return vcfWin;

    if (performance.now() >= yieldDeadline) {
      await yieldToMain();
      if (session !== gameSessionId) return null;
      yieldDeadline = performance.now() + 50;
    }

    // 4. Defensive VCF check: if opponent has a forced VCF, prioritize moves that refute it
    const oppVcf = searchVCF(humanColor, 8, 2500);
    let rootCandidates = generateOrderedMoves(aiColor, 16, -1);
    if (rootCandidates.length === 0) return null;
    if (rootCandidates.length === 1) return rootCandidates[0];

    if (oppVcf) {
      const refutations = [];
      for (let i = 0; i < rootCandidates.length; i++) {
        const m = rootCandidates[i];
        board[m.y][m.x] = aiColor;

        // If our move creates a four, opponent must answer it first
        const ourWins = findFourWinSquaresAt(m.x, m.y, aiColor);
        let stillHasVcf = false;
        if (ourWins.length >= 2) {
          stillHasVcf = false;
        } else if (ourWins.length === 1) {
          const d = ourWins[0];
          if (humanColor === BLACK && getForbiddenReason(d.x, d.y, BLACK)) {
            stillHasVcf = false;
          } else {
            board[d.y][d.x] = humanColor;
            stillHasVcf = checkWin(d.x, d.y, humanColor) || !!searchVCF(humanColor, 6, 1200);
            board[d.y][d.x] = EMPTY;
          }
        } else {
          stillHasVcf = !!searchVCF(humanColor, 6, 1200);
        }

        board[m.y][m.x] = EMPTY;
        if (!stillHasVcf) refutations.push(m);

        if (performance.now() >= yieldDeadline) {
          await yieldToMain();
          if (session !== gameSessionId) return null;
          yieldDeadline = performance.now() + 50;
        }
      }
      if (refutations.length > 0) {
        rootCandidates = refutations;
        if (rootCandidates.length === 1) return rootCandidates[0];
      }
    }

    // 5. Iterative-deepening Alpha-Beta search with Zobrist TT
    spTtFlag.fill(0);
    const { lo: rootLo, hi: rootHi } = computeBoardHash();
    const startTime = performance.now();
    const hardDeadline = startTime + 900;

    let bestMove = rootCandidates[0];
    let bestScore = -SP_WIN_SCORE * 2;
    const maxDepth = 5;

    for (let depth = 2; depth <= maxDepth; depth++) {
      const state = { nodes: 0, hardDeadline, aborted: false };
      let iterBestMove = null;
      let iterBestScore = -SP_WIN_SCORE * 2;
      let alpha = -SP_WIN_SCORE * 2;
      const beta = SP_WIN_SCORE * 2;

      // Put previous iteration's best move first for maximum beta cutoffs
      if (bestMove) {
        const idx = rootCandidates.findIndex(m => m.x === bestMove.x && m.y === bestMove.y);
        if (idx > 0) {
          const [prevBest] = rootCandidates.splice(idx, 1);
          rootCandidates.unshift(prevBest);
        }
      }

      for (let i = 0; i < rootCandidates.length; i++) {
        const m = rootCandidates[i];
        const cellIdx = m.y * BOARD_SIZE + m.x;
        const zIdx = cellIdx * 2 + (aiColor - 1);

        board[m.y][m.x] = aiColor;
        let score;
        if (checkWin(m.x, m.y, aiColor)) {
          score = SP_WIN_SCORE;
        } else {
          const nextLo = (rootLo ^ ZOBRIST_LO[zIdx]) >>> 0;
          const nextHi = (rootHi ^ ZOBRIST_HI[zIdx]) >>> 0;
          score = -alphaBetaSemiPro(depth - 1, 1, -beta, -alpha, humanColor, nextLo, nextHi, state);
        }
        board[m.y][m.x] = EMPTY;

        if (state.aborted) break;

        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
        if (score > alpha) alpha = score;

        if (performance.now() >= yieldDeadline) {
          await yieldToMain();
          if (session !== gameSessionId) return null;
          yieldDeadline = performance.now() + 50;
        }
      }

      if (!state.aborted && iterBestMove) {
        bestMove = iterBestMove;
        bestScore = iterBestScore;
        if (bestScore >= SP_MATE_THRESHOLD) break;
      } else {
        // If aborted mid-iteration, still accept a clear winning move if found
        if (iterBestMove && iterBestScore >= SP_MATE_THRESHOLD) {
          bestMove = iterBestMove;
        }
        break;
      }

      // Stop if we've used > 45% of our time budget (next depth would likely time out)
      if (performance.now() - startTime > 400) break;
    }

    return bestMove;
  }

  // ---------- Pro AI Engine ----------
  // Designed to be unbeatable by casual/intermediate human players:
  //   1. O(1) incremental 72-line pattern evaluation & O(1) neighbor-mask candidate gen
  //   2. Opening book (花月 / 浦月 / diagonal counter-play)
  //   3. Deep VCF (continuous fours) + VCT (continuous fours & open threes)
  //      for both offensive forced wins and defensive refutation
  //   4. Iterative-deepening Principal Variation Search (PVS) with LMR,
  //      threat extensions, killer/history ordering, aspiration windows,
  //      and a 512K-entry Zobrist transposition table
  const PRO_TT_SIZE = 1 << 19;
  const PRO_TT_MASK = PRO_TT_SIZE - 1;
  const proTtKeyHi = new Uint32Array(PRO_TT_SIZE);
  const proTtDepth = new Int8Array(PRO_TT_SIZE);
  const proTtFlag = new Uint8Array(PRO_TT_SIZE);
  const proTtScore = new Int32Array(PRO_TT_SIZE);
  const proTtMove = new Int16Array(PRO_TT_SIZE);

  // Precompute which of the 72 ALL_LINES pass through each cell (0..224)
  const CELL_LINES = (() => {
    const map = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => []);
    for (let l = 0; l < ALL_LINES.length; l++) {
      const line = ALL_LINES[l];
      for (let i = 0; i < line.length; i++) {
        map[line[i].y * BOARD_SIZE + line[i].x].push(l);
      }
    }
    return map;
  })();

  // Precompute Chebyshev-distance-2 neighbor indices for every cell (0..224)
  const CELL_NEIGHBORS = (() => {
    const list = new Array(BOARD_SIZE * BOARD_SIZE);
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const nb = [];
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx, ny = y + dy;
            if (inBounds(nx, ny)) nb.push(ny * BOARD_SIZE + nx);
          }
        }
        list[y * BOARD_SIZE + x] = nb;
      }
    }
    return list;
  })();

  // Precompute cells within ±4 along the 4 axes of each cell (at most 32 cells)
  const CELL_RAYS = (() => {
    const list = new Array(BOARD_SIZE * BOARD_SIZE);
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const rays = [];
        for (let d = 0; d < 4; d++) {
          const dx = DIRECTIONS[d].dx;
          const dy = DIRECTIONS[d].dy;
          for (let k = -4; k <= 4; k++) {
            if (k === 0) continue;
            const nx = x + dx * k, ny = y + dy * k;
            if (inBounds(nx, ny)) rays.push(ny * BOARD_SIZE + nx);
          }
        }
        list[y * BOARD_SIZE + x] = rays;
      }
    }
    return list;
  })();

  // Incremental line-stat tables (7 counters per line per color)
  const proLineB = new Int8Array(ALL_LINES.length * 7);
  const proLineW = new Int8Array(ALL_LINES.length * 7);
  const proTotB = new Int16Array(7);
  const proTotW = new Int16Array(7);
  const proNeighbors = new Uint8Array(BOARD_SIZE * BOARD_SIZE);

  // Incremental per-cell tactical score cache (eliminates redundant point evals)
  const proCellScoreB = new Int32Array(BOARD_SIZE * BOARD_SIZE);
  const proCellScoreW = new Int32Array(BOARD_SIZE * BOARD_SIZE);
  const proCellFlagsB = new Uint8Array(BOARD_SIZE * BOARD_SIZE); // 1:five 2:open4 4:rush4 8:open3
  const proCellFlagsW = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  const proCellDirtyStamp = new Uint32Array(BOARD_SIZE * BOARD_SIZE);
  let proDirtyGen = 1;

  // Undo stacks per ply (up to 64 plies)
  const proUndoBuf = new Int8Array(64 * 56);
  const proUndoCellStart = new Int32Array(65);
  const proUndoCellIdx = new Int16Array(64 * 48);
  const proUndoCellSB = new Int32Array(64 * 48);
  const proUndoCellSW = new Int32Array(64 * 48);
  const proUndoCellFB = new Uint8Array(64 * 48);
  const proUndoCellFW = new Uint8Array(64 * 48);

  const proKiller1 = new Int16Array(64);
  const proKiller2 = new Int16Array(64);
  const proHistory = new Int32Array(BOARD_SIZE * BOARD_SIZE * 2);

  let proHashLo = 0;
  let proHashHi = 0;
  let proPosB = 0;
  let proPosW = 0;

  function updateProCellScore(idx) {
    const x = idx % BOARD_SIZE;
    const y = (idx - x) / BOARD_SIZE;
    const evB = evaluatePointSemiPro(x, y, BLACK);
    proCellScoreB[idx] = evB.score;
    proCellFlagsB[idx] =
      (evB.fives > 0 ? 1 : 0) |
      (evB.openFours > 0 ? 2 : 0) |
      (evB.rushFours > 0 ? 4 : 0) |
      (evB.openThrees > 0 ? 8 : 0);

    const evW = evaluatePointSemiPro(x, y, WHITE);
    proCellScoreW[idx] = evW.score;
    proCellFlagsW[idx] =
      (evW.fives > 0 ? 1 : 0) |
      (evW.openFours > 0 ? 2 : 0) |
      (evW.rushFours > 0 ? 4 : 0) |
      (evW.openThrees > 0 ? 8 : 0);
  }

  const proTmpStats = {
    fives: 0, openFours: 0, rushFours: 0,
    openThrees: 0, sleepThrees: 0, openTwos: 0, sleepTwos: 0,
  };

  function computeLineStatsInto(lineIdx, color, outArr, outOff) {
    const opp = color === BLACK ? WHITE : BLACK;
    const line = ALL_LINES[lineIdx];
    proTmpStats.fives = 0;
    proTmpStats.openFours = 0;
    proTmpStats.rushFours = 0;
    proTmpStats.openThrees = 0;
    proTmpStats.sleepThrees = 0;
    proTmpStats.openTwos = 0;
    proTmpStats.sleepTwos = 0;

    let segLen = 0;
    for (let i = 0; i < line.length; i++) {
      const c = board[line[i].y][line[i].x];
      if (c === opp) {
        if (segLen >= 5) scoreSegment(segLen, color, proTmpStats);
        segLen = 0;
      } else {
        segBits[segLen++] = c === color ? 1 : 0;
      }
    }
    if (segLen >= 5) scoreSegment(segLen, color, proTmpStats);

    outArr[outOff] = proTmpStats.fives;
    outArr[outOff + 1] = proTmpStats.openFours;
    outArr[outOff + 2] = proTmpStats.rushFours;
    outArr[outOff + 3] = proTmpStats.openThrees;
    outArr[outOff + 4] = proTmpStats.sleepThrees;
    outArr[outOff + 5] = proTmpStats.openTwos;
    outArr[outOff + 6] = proTmpStats.sleepTwos;
  }

  function initProIncrementalState() {
    proTotB.fill(0);
    proTotW.fill(0);
    proNeighbors.fill(0);
    proHashLo = 0;
    proHashHi = 0;
    proPosB = 0;
    proPosW = 0;

    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const c = board[y][x];
        if (c !== EMPTY) {
          const idx = y * BOARD_SIZE + x;
          const zIdx = idx * 2 + (c - 1);
          proHashLo = (proHashLo ^ ZOBRIST_LO[zIdx]) >>> 0;
          proHashHi = (proHashHi ^ ZOBRIST_HI[zIdx]) >>> 0;
          const posVal = 7 - Math.max(Math.abs(x - 7), Math.abs(y - 7));
          if (c === BLACK) proPosB += posVal;
          else proPosW += posVal;
          const nb = CELL_NEIGHBORS[idx];
          for (let i = 0; i < nb.length; i++) proNeighbors[nb[i]]++;
        }
      }
    }

    for (let l = 0; l < ALL_LINES.length; l++) {
      const off = l * 7;
      computeLineStatsInto(l, BLACK, proLineB, off);
      computeLineStatsInto(l, WHITE, proLineW, off);
      for (let k = 0; k < 7; k++) {
        proTotB[k] += proLineB[off + k];
        proTotW[k] += proLineW[off + k];
      }
    }

    proCellScoreB.fill(0);
    proCellScoreW.fill(0);
    proCellFlagsB.fill(0);
    proCellFlagsW.fill(0);
    proUndoCellStart[0] = 0;
    for (let idx = 0; idx < BOARD_SIZE * BOARD_SIZE; idx++) {
      if (proNeighbors[idx] === 0) continue;
      const x = idx % BOARD_SIZE;
      const y = (idx - x) / BOARD_SIZE;
      if (board[y][x] === EMPTY) updateProCellScore(idx);
    }
  }

  function proMakeMove(x, y, color, ply, updateCells = true) {
    const idx = y * BOARD_SIZE + x;
    board[y][x] = color;

    const zIdx = idx * 2 + (color - 1);
    proHashLo = (proHashLo ^ ZOBRIST_LO[zIdx]) >>> 0;
    proHashHi = (proHashHi ^ ZOBRIST_HI[zIdx]) >>> 0;

    const posVal = 7 - Math.max(Math.abs(x - 7), Math.abs(y - 7));
    if (color === BLACK) proPosB += posVal;
    else proPosW += posVal;

    const nb = CELL_NEIGHBORS[idx];
    let uPtr = proUndoCellStart[ply];
    const gen = ++proDirtyGen;

    for (let i = 0; i < nb.length; i++) {
      const nIdx = nb[i];
      const wasZero = proNeighbors[nIdx] === 0;
      proNeighbors[nIdx]++;
      if (updateCells && wasZero) {
        const nx = nIdx % BOARD_SIZE;
        const ny = (nIdx - nx) / BOARD_SIZE;
        if (board[ny][nx] === EMPTY) {
          proCellDirtyStamp[nIdx] = gen;
          proUndoCellIdx[uPtr] = nIdx;
          proUndoCellSB[uPtr] = proCellScoreB[nIdx];
          proUndoCellSW[uPtr] = proCellScoreW[nIdx];
          proUndoCellFB[uPtr] = proCellFlagsB[nIdx];
          proUndoCellFW[uPtr] = proCellFlagsW[nIdx];
          uPtr++;
          updateProCellScore(nIdx);
        }
      }
    }

    if (updateCells) {
      const rays = CELL_RAYS[idx];
      for (let i = 0; i < rays.length; i++) {
        const rIdx = rays[i];
        if (proNeighbors[rIdx] === 0 || proCellDirtyStamp[rIdx] === gen) continue;
        const rx = rIdx % BOARD_SIZE;
        const ry = (rIdx - rx) / BOARD_SIZE;
        if (board[ry][rx] !== EMPTY) continue;
        proCellDirtyStamp[rIdx] = gen;
        proUndoCellIdx[uPtr] = rIdx;
        proUndoCellSB[uPtr] = proCellScoreB[rIdx];
        proUndoCellSW[uPtr] = proCellScoreW[rIdx];
        proUndoCellFB[uPtr] = proCellFlagsB[rIdx];
        proUndoCellFW[uPtr] = proCellFlagsW[rIdx];
        uPtr++;
        updateProCellScore(rIdx);
      }
    }
    proUndoCellStart[ply + 1] = uPtr;

    const lines = CELL_LINES[idx];
    const undoBase = ply * 56;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const off = l * 7;
      const uOff = undoBase + i * 14;
      for (let k = 0; k < 7; k++) {
        const oldB = proLineB[off + k];
        const oldW = proLineW[off + k];
        proUndoBuf[uOff + k] = oldB;
        proUndoBuf[uOff + 7 + k] = oldW;
        proTotB[k] -= oldB;
        proTotW[k] -= oldW;
      }
      computeLineStatsInto(l, BLACK, proLineB, off);
      computeLineStatsInto(l, WHITE, proLineW, off);
      for (let k = 0; k < 7; k++) {
        proTotB[k] += proLineB[off + k];
        proTotW[k] += proLineW[off + k];
      }
    }
  }

  function proUnmakeMove(x, y, color, ply) {
    const idx = y * BOARD_SIZE + x;
    board[y][x] = EMPTY;

    const zIdx = idx * 2 + (color - 1);
    proHashLo = (proHashLo ^ ZOBRIST_LO[zIdx]) >>> 0;
    proHashHi = (proHashHi ^ ZOBRIST_HI[zIdx]) >>> 0;

    const posVal = 7 - Math.max(Math.abs(x - 7), Math.abs(y - 7));
    if (color === BLACK) proPosB -= posVal;
    else proPosW -= posVal;

    const nb = CELL_NEIGHBORS[idx];
    for (let i = 0; i < nb.length; i++) proNeighbors[nb[i]]--;

    const uStart = proUndoCellStart[ply];
    const uEnd = proUndoCellStart[ply + 1];
    for (let u = uEnd - 1; u >= uStart; u--) {
      const cIdx = proUndoCellIdx[u];
      proCellScoreB[cIdx] = proUndoCellSB[u];
      proCellScoreW[cIdx] = proUndoCellSW[u];
      proCellFlagsB[cIdx] = proUndoCellFB[u];
      proCellFlagsW[cIdx] = proUndoCellFW[u];
    }

    const lines = CELL_LINES[idx];
    const undoBase = ply * 56;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const off = l * 7;
      const uOff = undoBase + i * 14;
      for (let k = 0; k < 7; k++) {
        const oldB = proUndoBuf[uOff + k];
        const oldW = proUndoBuf[uOff + 7 + k];
        proTotB[k] += oldB - proLineB[off + k];
        proTotW[k] += oldW - proLineW[off + k];
        proLineB[off + k] = oldB;
        proLineW[off + k] = oldW;
      }
    }
  }

  // O(1) incremental full-board evaluation from `sideToMove`'s perspective.
  function evaluateProIncremental(sideToMove) {
    const me = sideToMove === BLACK ? proTotB : proTotW;
    const op = sideToMove === BLACK ? proTotW : proTotB;
    const myPos = sideToMove === BLACK ? proPosB : proPosW;
    const opPos = sideToMove === BLACK ? proPosW : proPosB;

    if (me[0] > 0) return SP_WIN_SCORE;
    if (op[0] > 0) return -SP_WIN_SCORE;

    // Immediate winning four for side to move
    if (me[1] > 0 || me[2] > 0) return 5000000;

    // Opponent has unstoppable open four or double four
    if (op[1] > 0 || op[2] >= 2) return -4000000;

    const meShape =
      me[1] * 100000 + me[2] * 16000 + me[3] * 9000 +
      me[4] * 1200 + me[5] * 800 + me[6] * 90 +
      (me[2] >= 1 && me[3] >= 1 ? 140000 : 0) +
      (me[3] >= 2 ? 90000 : 0) +
      (me[4] >= 2 ? 2200 : 0) +
      (me[5] >= 2 ? 1800 : 0) +
      (me[4] + me[5] >= 3 ? 2500 : 0) +
      myPos * 12;

    const opShape =
      op[1] * 100000 + op[2] * 16000 + op[3] * 9000 +
      op[4] * 1200 + op[5] * 800 + op[6] * 90 +
      (op[2] >= 1 && op[3] >= 1 ? 140000 : 0) +
      (op[3] >= 2 ? 90000 : 0) +
      (op[4] >= 2 ? 2200 : 0) +
      (op[5] >= 2 ? 1800 : 0) +
      (op[4] + op[5] >= 3 ? 2500 : 0) +
      opPos * 12;

    if (op[2] === 1) {
      // Single rush four: sideToMove must spend 1 tempo to block; only lethal if paired with open three (四三)
      const pen = op[3] >= 1 ? -300000 : -3000;
      return pen + meShape - opShape;
    }

    if (me[3] >= 1) return 350000 + me[3] * 60000 + meShape - opShape;
    if (op[3] >= 2) return -300000 + meShape - opShape;
    if (op[3] === 1) return -4000 + meShape - opShape;

    return Math.round(meShape * 1.15) - opShape;
  }

  // Fast legal move list using incremental `proNeighbors` (no Set allocation).
  function getProLegalCells(color) {
    const cells = [];
    for (let idx = 0; idx < BOARD_SIZE * BOARD_SIZE; idx++) {
      if (proNeighbors[idx] === 0) continue;
      const x = idx % BOARD_SIZE;
      const y = (idx - x) / BOARD_SIZE;
      if (board[y][x] !== EMPTY) continue;
      if (color === BLACK && getForbiddenReason(x, y, BLACK)) continue;
      cells.push({ x, y, idx });
    }
    if (cells.length === 0) {
      for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
          if (board[y][x] === EMPTY && (color !== BLACK || !getForbiddenReason(x, y, BLACK))) {
            cells.push({ x, y, idx: y * BOARD_SIZE + x });
          }
        }
      }
    }
    return cells;
  }

  // Given `color` just played at (x, y) creating one or more OPEN_THREEs,
  // find all empty squares on those open-three 6-windows that can block them.
  function findOpenThreeBlocksAt(x, y, color) {
    const opp = color === BLACK ? WHITE : BLACK;
    const blocks = [];
    const seen = new Set();

    for (let d = 0; d < 4; d++) {
      const dx = DIRECTIONS[d].dx;
      const dy = DIRECTIONS[d].dy;

      let startOff = 0;
      for (let k = 1; k <= 5; k++) {
        const nx = x - dx * k;
        const ny = y - dy * k;
        if (!inBounds(nx, ny) || board[ny][nx] === opp) break;
        startOff = -k;
      }

      let segLen = 0;
      let centerIdx = -startOff;
      for (let k = startOff; k <= 5; k++) {
        const nx = x + dx * k;
        const ny = y + dy * k;
        if (!inBounds(nx, ny) || board[ny][nx] === opp) break;
        segBits[segLen] = board[ny][nx] === color ? 1 : 0;
        segCoordsX[segLen] = nx;
        segCoordsY[segLen] = ny;
        segLen++;
      }

      if (segLen < 6) continue;

      const iMin6 = Math.max(0, centerIdx - 5);
      const iMax6 = Math.min(segLen - 6, centerIdx);
      for (let i = iMin6; i <= iMax6; i++) {
        const w6 =
          (segBits[i] << 5) |
          (segBits[i + 1] << 4) |
          (segBits[i + 2] << 3) |
          (segBits[i + 3] << 2) |
          (segBits[i + 4] << 1) |
          segBits[i + 5];
        if (w6 === 28 || w6 === 14 || w6 === 22 || w6 === 26) {
          // For 0011100, only the two immediately adjacent zeros actually block the open four
          const isDoubleOpen =
            (w6 === 14 && i + 6 < segLen && segBits[i + 6] === 0) ||
            (w6 === 28 && i - 1 >= 0 && segBits[i - 1] === 0);
          for (let j = i; j < i + 6; j++) {
            if (segBits[j] === 0) {
              if (isDoubleOpen) {
                const adjLeft = j > 0 && segBits[j - 1] === 1;
                const adjRight = j + 1 < segLen && segBits[j + 1] === 1;
                if (!adjLeft && !adjRight) continue;
              }
              const bx = segCoordsX[j];
              const by = segCoordsY[j];
              const key = by * BOARD_SIZE + bx;
              if (!seen.has(key)) {
                seen.add(key);
                blocks.push({ x: bx, y: by });
              }
            }
          }
        }
      }
    }
    return blocks;
  }

  // Deep VCT (Victory by Continuous Threats: Fours + Open Threes) solver.
  // Sound: an open-three branch only succeeds if attacker wins against EVERY
  // legal blocking square AND every legal defender counter-four.
  function searchVCT(attacker, maxDepth, maxNodes, maxOpenThrees, deadline = Infinity) {
    const state = { nodes: 0, maxNodes, deadline, timedOut: false };
    const move = vctNode(attacker, maxDepth, maxOpenThrees, state, null);
    return { move, timedOut: state.timedOut };
  }

  function vctNode(attacker, depth, openThreeBudget, state, forcedMove) {
    if (depth <= 0 || state.nodes >= state.maxNodes) return null;
    if ((state.nodes & 63) === 0 && performance.now() >= state.deadline) {
      state.timedOut = true;
      return null;
    }
    state.nodes++;

    const defender = attacker === BLACK ? WHITE : BLACK;
    const candidates = forcedMove ? [forcedMove] : getLegalMoves(attacker);

    const fourMoves = [];
    const openThreeMoves = [];

    for (let i = 0; i < candidates.length; i++) {
      const m = candidates[i];
      if (board[m.y][m.x] !== EMPTY) continue;
      if (attacker === BLACK && forcedMove && getForbiddenReason(m.x, m.y, BLACK)) continue;

      const ev = evaluatePointSemiPro(m.x, m.y, attacker);
      if (ev.fives > 0) return m;
      if (ev.openFours > 0 || ev.rushFours >= 2) return m;
      if (ev.rushFours > 0) {
        fourMoves.push({ x: m.x, y: m.y, score: ev.score + (ev.openThrees > 0 ? 50000 : 0) });
      } else if (
        !forcedMove &&
        openThreeBudget > 0 &&
        depth >= 3 &&
        ev.openThrees > 0
      ) {
        openThreeMoves.push({ x: m.x, y: m.y, score: ev.score, isDoubleThree: ev.openThrees >= 2 });
      }
    }

    // 1. Try Rush Fours first (single forced reply -> fastest & sharpest)
    fourMoves.sort((a, b) => b.score - a.score);
    for (let i = 0; i < fourMoves.length; i++) {
      if (state.nodes >= state.maxNodes || state.timedOut) return null;
      const m = fourMoves[i];
      board[m.y][m.x] = attacker;

      const winSquares = findFourWinSquaresAt(m.x, m.y, attacker);
      if (winSquares.length >= 2) {
        board[m.y][m.x] = EMPTY;
        return m;
      }

      if (winSquares.length === 1) {
        const def = winSquares[0];
        if (defender === BLACK && getForbiddenReason(def.x, def.y, BLACK)) {
          board[m.y][m.x] = EMPTY;
          return m;
        }
        board[def.y][def.x] = defender;
        if (!checkWin(def.x, def.y, defender)) {
          const counterWins = findFourWinSquaresAt(def.x, def.y, defender);
          if (counterWins.length === 0) {
            const sub = vctNode(attacker, depth - 1, openThreeBudget, state, null);
            if (sub) {
              board[def.y][def.x] = EMPTY;
              board[m.y][m.x] = EMPTY;
              return m;
            }
          } else if (counterWins.length === 1) {
            const sub = vctNode(attacker, depth - 1, openThreeBudget, state, counterWins[0]);
            if (sub) {
              board[def.y][def.x] = EMPTY;
              board[m.y][m.x] = EMPTY;
              return m;
            }
          }
        }
        board[def.y][def.x] = EMPTY;
      }
      board[m.y][m.x] = EMPTY;
    }

    // 2. Try Open Threes (only if defender currently has no open three / four)
    if (openThreeMoves.length > 0 && openThreeBudget > 0 && depth >= 3 && !state.timedOut) {
      const defStats = collectColorStats(defender);
      if (defStats.openFours === 0 && defStats.rushFours === 0 && defStats.openThrees === 0) {
        openThreeMoves.sort((a, b) => b.score - a.score);
        const maxTry = Math.min(openThreeMoves.length, 5);

        // Pre-collect defender's counter-four moves on current board
        const defLegal = getLegalMoves(defender);
        const defCounterFours = [];
        for (let j = 0; j < defLegal.length; j++) {
          const dm = defLegal[j];
          const dev = evaluatePointSemiPro(dm.x, dm.y, defender);
          if (dev.fives > 0 || dev.openFours > 0 || dev.rushFours > 0) {
            defCounterFours.push(dm);
          }
        }

        for (let i = 0; i < maxTry; i++) {
          if (state.nodes >= state.maxNodes || state.timedOut) return null;
          const m = openThreeMoves[i];

          // A Double Open Three (三三 for White) is immediately winning if defender has no counter-four!
          if (m.isDoubleThree && defCounterFours.length === 0) {
            return m;
          }

          board[m.y][m.x] = attacker;

          const replyMap = new Map();
          if (!m.isDoubleThree) {
            const blocks = findOpenThreeBlocksAt(m.x, m.y, attacker);
            for (const bCell of blocks) {
              if (defender === BLACK && getForbiddenReason(bCell.x, bCell.y, BLACK)) continue;
              replyMap.set(bCell.y * BOARD_SIZE + bCell.x, bCell);
            }
          }
          for (const cf of defCounterFours) {
            if (cf.x === m.x && cf.y === m.y) continue;
            if (defender === BLACK && getForbiddenReason(cf.x, cf.y, BLACK)) continue;
            replyMap.set(cf.y * BOARD_SIZE + cf.x, cf);
          }

          const replies = Array.from(replyMap.values());
          if (replies.length === 0) {
            board[m.y][m.x] = EMPTY;
            return m;
          }
          if (replies.length > 6) {
            board[m.y][m.x] = EMPTY;
            continue;
          }

          let allRepliesDefeated = true;
          for (let r = 0; r < replies.length; r++) {
            if (state.nodes >= state.maxNodes || state.timedOut) {
              allRepliesDefeated = false;
              break;
            }
            const rep = replies[r];
            board[rep.y][rep.x] = defender;

            let wonBranch = false;
            if (!checkWin(rep.x, rep.y, defender)) {
              const counterWins = findFourWinSquaresAt(rep.x, rep.y, defender);
              if (counterWins.length === 0) {
                wonBranch = !!vctNode(attacker, depth - 2, openThreeBudget - 1, state, null);
              } else if (counterWins.length === 1) {
                wonBranch = !!vctNode(attacker, depth - 2, openThreeBudget - 1, state, counterWins[0]);
              }
            }

            board[rep.y][rep.x] = EMPTY;
            if (!wonBranch) {
              allRepliesDefeated = false;
              break;
            }
          }

          board[m.y][m.x] = EMPTY;
          if (allRepliesDefeated) return m;
        }
      }
    }

    return null;
  }

  // Generate ordered candidate moves for Pro PVS search using O(1) cached cell scores.
  function generateProMoves(color, limit, ttMoveCode, ply) {
    const atkScores = color === BLACK ? proCellScoreB : proCellScoreW;
    const defScores = color === BLACK ? proCellScoreW : proCellScoreB;
    const atkFlags = color === BLACK ? proCellFlagsB : proCellFlagsW;
    const defFlags = color === BLACK ? proCellFlagsW : proCellFlagsB;

    const winMoves = [];
    const blockFiveMoves = [];
    const scored = [];
    const k1 = proKiller1[ply];
    const k2 = proKiller2[ply];
    const histOff = (color - 1) * BOARD_SIZE * BOARD_SIZE;

    for (let idx = 0; idx < BOARD_SIZE * BOARD_SIZE; idx++) {
      if (proNeighbors[idx] === 0) continue;
      const x = idx % BOARD_SIZE;
      const y = (idx - x) / BOARD_SIZE;
      if (board[y][x] !== EMPTY) continue;

      const af = atkFlags[idx];
      const df = defFlags[idx];

      if ((af & 1) !== 0) {
        if (color === BLACK && getForbiddenReason(x, y, BLACK)) continue;
        winMoves.push({ x, y, idx, tactical: true, isFour: true });
        continue;
      }
      if ((df & 1) !== 0) {
        if (color === BLACK && getForbiddenReason(x, y, BLACK)) continue;
        blockFiveMoves.push({
          x, y, idx,
          score: atkScores[idx] + defScores[idx],
          tactical: true,
          isFour: (af & 6) !== 0,
        });
        continue;
      }

      const centerBonus = 7 - Math.max(Math.abs(x - 7), Math.abs(y - 7));
      const defWeight = color === WHITE ? 1.08 : 0.98;
      let priority = atkScores[idx] + Math.round(defScores[idx] * defWeight) + centerBonus * 4;
      if (idx === ttMoveCode) priority += 4000000;
      else if (idx === k1) priority += 3000;
      else if (idx === k2) priority += 2000;
      priority += Math.min(proHistory[histOff + idx] >> 2, 1500);

      const isFour = (af & 6) !== 0;
      const tactical = ((af & 14) !== 0) || ((df & 10) !== 0);

      scored.push({ x, y, idx, score: priority, tactical, isFour });
    }

    if (winMoves.length > 0) return winMoves;
    if (blockFiveMoves.length > 0) {
      blockFiveMoves.sort((a, b) => b.score - a.score);
      return blockFiveMoves;
    }

    scored.sort((a, b) => b.score - a.score);

    // Filter forbidden moves lazily only for Black's top candidates
    const result = [];
    for (let i = 0; i < scored.length; i++) {
      const m = scored[i];
      if (result.length >= limit && (!m.tactical || result.length >= limit + 3)) break;
      if (color === BLACK && (atkFlags[m.idx] & 14) !== 0 && getForbiddenReason(m.x, m.y, BLACK)) {
        continue;
      }
      result.push(m);
    }

    if (result.length === 0) {
      const fallback = getProLegalCells(color);
      return fallback.slice(0, limit).map(m => ({ ...m, score: 0, tactical: false, isFour: false }));
    }
    return result;
  }

  // Principal Variation Search (PVS) with LMR, threat extensions, and Zobrist TT.
  function pvsPro(depth, ply, alpha, beta, sideToMove, extensions, state) {
    if (state.aborted) return 0;
    state.nodes++;
    if ((state.nodes & 1023) === 0 && performance.now() >= state.hardDeadline) {
      state.aborted = true;
      return 0;
    }

    const alphaOrig = alpha;
    const ttIdx = (proHashLo ^ (sideToMove === BLACK ? 0x5a5a5a5a : 0xa5a5a5a5)) & PRO_TT_MASK;
    let ttMoveCode = -1;

    if (proTtFlag[ttIdx] !== 0 && proTtKeyHi[ttIdx] === proHashHi) {
      ttMoveCode = proTtMove[ttIdx];
      if (proTtDepth[ttIdx] >= depth) {
        let ttVal = proTtScore[ttIdx];
        if (ttVal > SP_MATE_THRESHOLD) ttVal -= ply;
        else if (ttVal < -SP_MATE_THRESHOLD) ttVal += ply;

        if (proTtFlag[ttIdx] === SP_TT_EXACT) return ttVal;
        if (proTtFlag[ttIdx] === SP_TT_LOWER && ttVal > alpha) alpha = ttVal;
        else if (proTtFlag[ttIdx] === SP_TT_UPPER && ttVal < beta) beta = ttVal;
        if (alpha >= beta) return ttVal;
      }
    }

    if (depth <= 0) {
      return evaluateProIncremental(sideToMove);
    }

    const opp = sideToMove === BLACK ? WHITE : BLACK;
    const branchLimit = depth >= 5 ? 12 : depth >= 3 ? 10 : 8;
    const moves = generateProMoves(sideToMove, branchLimit, ttMoveCode, ply);

    if (moves.length === 0) return 0;

    let bestScore = -SP_WIN_SCORE * 2;
    let bestMoveCode = -1;
    const histOff = (sideToMove - 1) * BOARD_SIZE * BOARD_SIZE;

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const ext = (m.isFour && extensions < 1 && ply < 10) ? 1 : 0;
      const nextDepth = depth - 1 + ext;

      // Skip updating cell score cache when moving into a leaf (nextDepth <= 0)
      proMakeMove(m.x, m.y, sideToMove, ply, nextDepth > 0);

      let score;
      if (checkWin(m.x, m.y, sideToMove)) {
        score = SP_WIN_SCORE - ply;
      } else if (i === 0) {
        score = -pvsPro(nextDepth, ply + 1, -beta, -alpha, opp, extensions + ext, state);
      } else {
        const reduce = (depth >= 4 && i >= 6 && !m.tactical && ext === 0) ? 1 : 0;
        score = -pvsPro(nextDepth - reduce, ply + 1, -alpha - 1, -alpha, opp, extensions + ext, state);
        if (!state.aborted && score > alpha && (reduce > 0 || score < beta)) {
          score = -pvsPro(nextDepth, ply + 1, -beta, -alpha, opp, extensions + ext, state);
        }
      }

      proUnmakeMove(m.x, m.y, sideToMove, ply);
      if (state.aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMoveCode = m.idx;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!m.tactical) {
          if (proKiller1[ply] !== m.idx) {
            proKiller2[ply] = proKiller1[ply];
            proKiller1[ply] = m.idx;
          }
          proHistory[histOff + m.idx] += depth * depth;
        }
        break;
      }
    }

    if (!state.aborted) {
      let storeScore = bestScore;
      if (storeScore > SP_MATE_THRESHOLD) storeScore += ply;
      else if (storeScore < -SP_MATE_THRESHOLD) storeScore -= ply;

      proTtKeyHi[ttIdx] = proHashHi;
      proTtDepth[ttIdx] = depth;
      proTtScore[ttIdx] = storeScore;
      proTtMove[ttIdx] = bestMoveCode;
      if (bestScore <= alphaOrig) proTtFlag[ttIdx] = SP_TT_UPPER;
      else if (bestScore >= beta) proTtFlag[ttIdx] = SP_TT_LOWER;
      else proTtFlag[ttIdx] = SP_TT_EXACT;
    }

    return bestScore;
  }

  // Opening book for first 3 moves (天元 -> 花月 / 浦月 / diagonal counter)
  function getProOpeningMove() {
    const mid = Math.floor(BOARD_SIZE / 2);
    const stones = [];
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        if (board[y][x] !== EMPTY) stones.push({ x, y, c: board[y][x] });
      }
    }

    if (stones.length === 0) return { x: mid, y: mid };

    if (stones.length === 1) {
      const s = stones[0];
      const dx = s.x <= mid ? 1 : -1;
      const dy = s.y <= mid ? 1 : -1;
      const rx = s.x + dx;
      const ry = s.y + dy;
      if (inBounds(rx, ry) && board[ry][rx] === EMPTY) return { x: rx, y: ry };
    }

    // Move 3 (Black's 2nd move): form classic 花月 or 浦月 around center
    if (stones.length === 2 && aiColor === BLACK && board[mid][mid] === BLACK) {
      const w = stones.find(s => s.c === WHITE);
      if (w) {
        const dx = w.x - mid;
        const dy = w.y - mid;
        if (Math.abs(dx) + Math.abs(dy) === 1) {
          // Orthogonal reply -> 花月 (diagonal adjacent to White)
          const cand = dx === 0 ? { x: mid + 1, y: w.y } : { x: w.x, y: mid + 1 };
          if (inBounds(cand.x, cand.y) && board[cand.y][cand.x] === EMPTY) return cand;
        } else if (Math.abs(dx) === 1 && Math.abs(dy) === 1) {
          // Diagonal reply -> 浦月 (orthogonal adjacent to both)
          const cand = { x: w.x, y: mid };
          if (inBounds(cand.x, cand.y) && board[cand.y][cand.x] === EMPTY) return cand;
        }
      }
    }

    return null;
  }

  async function getProMove(session) {
    // 1. Opening book
    const bookMove = getProOpeningMove();
    if (bookMove) return bookMove;

    // 2. Immediate win or immediate block
    const win = findImmediateWin(aiColor);
    if (win) return win;
    const block = findImmediateWin(humanColor);
    if (block) return block;

    const totalStart = performance.now();
    let yieldDeadline = totalStart + 50;

    // 3. Deep offensive VCF (continuous fours)
    const vcfWin = searchVCF(aiColor, 16, 10000);
    if (vcfWin) return vcfWin;

    if (performance.now() >= yieldDeadline) {
      await yieldToMain();
      if (session !== gameSessionId) return null;
      yieldDeadline = performance.now() + 50;
    }

    // 4. Offensive VCT (continuous fours + open threes, strict 180ms cap)
    const vctRes = searchVCT(aiColor, 9, 4000, 2, performance.now() + 180);
    if (vctRes.move) return vctRes.move;

    if (performance.now() >= yieldDeadline) {
      await yieldToMain();
      if (session !== gameSessionId) return null;
      yieldDeadline = performance.now() + 50;
    }

    // 5. Build root candidates via incremental state
    initProIncrementalState();
    let rootCandidates = generateProMoves(aiColor, 16, -1, 0);
    if (rootCandidates.length === 0) return null;
    if (rootCandidates.length === 1) return rootCandidates[0];

    // 6. Defensive VCF / VCT check: if opponent has a forced win, prioritize refutations
    const oppVcfMove = searchVCF(humanColor, 12, 3500);
    const oppHasVcf = !!oppVcfMove;
    const defDeadline = performance.now() + (oppHasVcf ? 450 : 250);
    const oppVctMove = !oppHasVcf ? searchVCT(humanColor, 7, 2000, 1, defDeadline).move : null;
    const oppHasVct = !!oppVctMove;

    if (oppHasVcf || oppHasVct) {
      // Ensure the opponent's threat trigger square itself is among candidates
      const trigger = oppVcfMove || oppVctMove;
      if (
        trigger &&
        board[trigger.y][trigger.x] === EMPTY &&
        (aiColor !== BLACK || !getForbiddenReason(trigger.x, trigger.y, BLACK)) &&
        !rootCandidates.some(m => m.x === trigger.x && m.y === trigger.y)
      ) {
        rootCandidates.unshift({
          x: trigger.x,
          y: trigger.y,
          idx: trigger.y * BOARD_SIZE + trigger.x,
          score: 500000,
          tactical: true,
          isFour: false,
        });
      }

      const refutations = [];
      for (let i = 0; i < rootCandidates.length; i++) {
        if (performance.now() >= defDeadline) break;
        const m = rootCandidates[i];
        board[m.y][m.x] = aiColor;

        const ourWins = findFourWinSquaresAt(m.x, m.y, aiColor);
        let oppStillWins = false;
        if (ourWins.length >= 2) {
          oppStillWins = false;
        } else if (ourWins.length === 1) {
          const d = ourWins[0];
          if (humanColor === BLACK && getForbiddenReason(d.x, d.y, BLACK)) {
            oppStillWins = false;
          } else {
            board[d.y][d.x] = humanColor;
            oppStillWins = checkWin(d.x, d.y, humanColor) ||
              (oppHasVcf
                ? !!searchVCF(humanColor, 8, 1200)
                : !!searchVCT(humanColor, 5, 800, 1, defDeadline).move);
            board[d.y][d.x] = EMPTY;
          }
        } else {
          oppStillWins = oppHasVcf
            ? !!searchVCF(humanColor, 8, 1200)
            : !!searchVCT(humanColor, 5, 800, 1, defDeadline).move;
        }

        board[m.y][m.x] = EMPTY;
        if (!oppStillWins) refutations.push(m);

        if (performance.now() >= yieldDeadline) {
          await yieldToMain();
          if (session !== gameSessionId) return null;
          yieldDeadline = performance.now() + 50;
        }
      }

      if (refutations.length > 0) {
        rootCandidates = refutations;
        if (rootCandidates.length === 1) return rootCandidates[0];
      }
    }

    // 7. Iterative-deepening PVS with Zobrist TT & incremental cell scores
    proTtFlag.fill(0);
    proKiller1.fill(-1);
    proKiller2.fill(-1);
    proHistory.fill(0);
    initProIncrementalState();

    const searchStart = performance.now();
    const hardDeadline = totalStart + 1800;
    const softBudget = 850;

    let bestMove = rootCandidates[0];
    let bestScore = 0;
    const maxDepth = 8;

    for (let depth = 2; depth <= maxDepth; depth++) {
      const state = { nodes: 0, hardDeadline, aborted: false };
      let iterBestMove = null;
      let iterBestScore = -SP_WIN_SCORE * 2;
      let alpha = -SP_WIN_SCORE * 2;
      const beta = SP_WIN_SCORE * 2;

      // Put previous iteration's PV move first
      if (bestMove) {
        const idx = rootCandidates.findIndex(m => m.x === bestMove.x && m.y === bestMove.y);
        if (idx > 0) {
          const [prevBest] = rootCandidates.splice(idx, 1);
          rootCandidates.unshift(prevBest);
        }
      }

      for (let i = 0; i < rootCandidates.length; i++) {
        const m = rootCandidates[i];
        proMakeMove(m.x, m.y, aiColor, 0, depth > 1);

        let score;
        if (checkWin(m.x, m.y, aiColor)) {
          score = SP_WIN_SCORE;
        } else if (i === 0) {
          score = -pvsPro(depth - 1, 1, -beta, -alpha, humanColor, 0, state);
        } else {
          score = -pvsPro(depth - 1, 1, -alpha - 1, -alpha, humanColor, 0, state);
          if (!state.aborted && score > alpha && score < beta) {
            score = -pvsPro(depth - 1, 1, -beta, -alpha, humanColor, 0, state);
          }
        }

        proUnmakeMove(m.x, m.y, aiColor, 0);
        if (state.aborted) break;

        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
        if (score > alpha) alpha = score;

        if (performance.now() >= yieldDeadline) {
          await yieldToMain();
          if (session !== gameSessionId) return null;
          yieldDeadline = performance.now() + 50;
        }
      }

      if (!state.aborted && iterBestMove) {
        bestMove = iterBestMove;
        bestScore = iterBestScore;
        if (bestScore >= SP_MATE_THRESHOLD) break;
      } else {
        if (iterBestMove && iterBestScore >= SP_MATE_THRESHOLD) {
          bestMove = iterBestMove;
        }
        break;
      }

      if (performance.now() - searchStart > softBudget) break;
    }

    return bestMove;
  }

  // ---------- Confetti ----------
  let confettiParticles = [];
  let confettiAnimating = false;

  function startConfetti() {
    const rect = confettiCanvas.getBoundingClientRect();
    const colors = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#f4ead9'];
    confettiParticles = [];
    for (let i = 0; i < 140; i++) {
      confettiParticles.push({
        x: Math.random() * rect.width,
        y: -Math.random() * rect.height,
        size: 4 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        speedY: 2 + Math.random() * 3,
        speedX: (Math.random() - 0.5) * 2,
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 10,
        life: 0,
        maxLife: 300 + Math.random() * 120,
      });
    }
    if (!confettiAnimating) {
      confettiAnimating = true;
      requestAnimationFrame(animateConfetti);
    }
  }

  function animateConfetti() {
    const rect = confettiCanvas.getBoundingClientRect();
    confettiCtx.save();
    confettiCtx.scale(dpr, dpr);
    confettiCtx.clearRect(0, 0, rect.width, rect.height);

    let aliveCount = 0;
    for (const p of confettiParticles) {
      p.life++;
      if (p.life > p.maxLife) continue;
      p.x += p.speedX;
      p.y += p.speedY;
      p.rotation += p.rotationSpeed;
      if (p.y > rect.height + 20) continue;
      aliveCount++;

      confettiCtx.save();
      confettiCtx.translate(p.x, p.y);
      confettiCtx.rotate((p.rotation * Math.PI) / 180);
      confettiCtx.fillStyle = p.color;
      confettiCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      confettiCtx.restore();
    }
    confettiCtx.restore();

    if (aliveCount > 0) {
      requestAnimationFrame(animateConfetti);
    } else {
      confettiAnimating = false;
      confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }
  }

  // ---------- Game flow ----------
  function setStatus(text) {
    statusEl.textContent = text;
  }

  function newGame() {
    gameSessionId++;
    board = createBoard();
    humanColor = playerColorSelect.value === 'white' ? WHITE : BLACK;
    aiColor = humanColor === BLACK ? WHITE : BLACK;
    currentPlayer = BLACK; // black always moves first in gomoku
    gameOver = false;
    aiThinking = false;
    confettiParticles = [];
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    drawBoard();

    if (currentPlayer === aiColor) {
      setStatus(msg.aiThinking);
      aiThinking = true;
      const session = gameSessionId;
      setTimeout(() => aiMove(session), 350);
    } else {
      setStatus(msg.yourTurn(stoneLabel(humanColor)));
    }
  }

  function handleWin(color) {
    gameOver = true;
    drawBoard();
    if (color === humanColor) {
      setStatus(msg.youWin);
      playFanfare();
      startConfetti();
    } else {
      setStatus(msg.aiWins);
    }
  }

  function handleDraw() {
    gameOver = true;
    setStatus(msg.draw);
  }

  function placeStone(x, y, color) {
    board[y][x] = color;
    drawBoard();
    playClickSound();
  }

  function playerMove(x, y) {
    if (gameOver || aiThinking || currentPlayer !== humanColor) return;
    if (board[y][x] !== EMPTY) return;

    const forbidden = getForbiddenReason(x, y, humanColor);
    if (forbidden) {
      setStatus(msg.forbiddenMove(forbiddenLabel(forbidden), stoneLabel(humanColor)));
      return;
    }

    placeStone(x, y, humanColor);

    if (checkWin(x, y, humanColor)) {
      handleWin(humanColor);
      return;
    }
    if (isBoardFull()) {
      handleDraw();
      return;
    }

    currentPlayer = aiColor;
    setStatus(msg.aiThinking);
    aiThinking = true;
    const session = gameSessionId;
    setTimeout(() => aiMove(session), 350);
  }

  async function aiMove(session) {
    if (gameOver || session !== gameSessionId) return;
    const difficulty = difficultySelect.value;
    const move = difficulty === 'pro'
      ? await getProMove(session)
      : difficulty === 'semipro'
        ? await getSemiProMove(session)
        : getAIMove(difficulty);
    if (gameOver || session !== gameSessionId) return;
    aiThinking = false;
    if (!move) {
      handleDraw();
      return;
    }

    placeStone(move.x, move.y, aiColor);

    if (checkWin(move.x, move.y, aiColor)) {
      handleWin(aiColor);
      return;
    }
    if (isBoardFull()) {
      handleDraw();
      return;
    }

    currentPlayer = humanColor;
    setStatus(msg.yourTurn(stoneLabel(humanColor)));
  }

  // ---------- Event bindings ----------
  boardCanvas.addEventListener('click', (e) => {
    ensureAudio();
    const cell = pixelToCell(e.clientX, e.clientY);
    if (cell) playerMove(cell.x, cell.y);
  });

  newGameBtn.addEventListener('click', () => {
    ensureAudio();
    newGame();
  });

  difficultySelect.addEventListener('change', () => {
    newGame();
  });

  playerColorSelect.addEventListener('change', () => {
    newGame();
  });

  window.addEventListener('resize', resizeCanvases);

  // ---------- Init ----------
  applyTranslations();
  board = createBoard();
  resizeCanvases();
  newGame();
})();
