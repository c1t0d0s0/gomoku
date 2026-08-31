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
      setTimeout(aiMove, 350);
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
    setTimeout(aiMove, 350);
  }

  function aiMove() {
    if (gameOver) return;
    const difficulty = difficultySelect.value;
    const move = getAIMove(difficulty);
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
