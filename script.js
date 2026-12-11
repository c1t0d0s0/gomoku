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

  function stoneLabel(color) {
    return color === BLACK ? '黒' : '白';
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
      case 'overline': return '長連';
      case 'double-three': return '三三';
      case 'double-four': return '四四';
      default: return '禁じ手';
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
      setStatus('コンピュータが考えています…');
      aiThinking = true;
      const session = gameSessionId;
      setTimeout(() => aiMove(session), 350);
    } else {
      setStatus(`あなたの番です（${stoneLabel(humanColor)}）`);
    }
  }

  function handleWin(color) {
    gameOver = true;
    drawBoard();
    if (color === humanColor) {
      setStatus('あなたの勝ちです！おめでとうございます！');
      playFanfare();
      startConfetti();
    } else {
      setStatus('コンピュータの勝ちです。もう一度挑戦しましょう。');
    }
  }

  function handleDraw() {
    gameOver = true;
    setStatus('引き分けです。');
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
      setStatus(`そこは禁じ手（${forbiddenLabel(forbidden)}）のため置けません。あなたの番です（${stoneLabel(humanColor)}）`);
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
    setStatus('コンピュータが考えています…');
    aiThinking = true;
    const session = gameSessionId;
    setTimeout(() => aiMove(session), 350);
  }

  async function aiMove(session) {
    if (gameOver || session !== gameSessionId) return;
    const difficulty = difficultySelect.value;
    const move = difficulty === 'semipro'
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
    setStatus(`あなたの番です（${stoneLabel(humanColor)}）`);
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
  board = createBoard();
  resizeCanvases();
  newGame();
})();
