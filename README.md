# Gomoku (五目並べ)

**English** | [日本語](README.ja.md)

A browser-based Gomoku (Five in a Row) web app with AI opponents, applying a subset of the Renju rules.  
Built with HTML5 Canvas and the Web Audio API, it features realistic stone-placement sounds, a beautifully rendered board, and celebratory effects.

---

## ✨ Features

- **Five AI difficulty levels**
  - Choose an opponent that matches your skill: Easy, Medium, Hard, Semi-Pro, or Pro
- **Choose your stone color**
  - Play first (Black) or second (White)
- **Renju forbidden-move detection & guide markers**
  - To offset Black's first-move advantage, the forbidden moves "double-three", "double-four", and "overline" are enforced
  - When playing as Black, forbidden intersections are marked on the board with a **red "×"** so you can see them at a glance
- **Rich effects and sound**
  - Synthesized sounds via the Web Audio API recreate the realistic "click" of a stone striking a wooden board
  - A fanfare and confetti (particle) animation when the player wins
- **Automatic language switching**
  - The UI is shown in Japanese when the browser's preferred language is Japanese, and in English otherwise
- **Responsive & high-DPI support**
  - Works on smartphones, tablets, and PCs
  - Crisp rendering on high-resolution displays such as Retina screens

---

## 📜 Rules

1. **Basic rules**
   - The game is played on a 15×15 board.
   - **Black always moves first**, and **White moves second**.
   - The first player to place **five** of their stones in an unbroken line—horizontally, vertically, or diagonally—wins.
2. **Forbidden moves (Black only)**
   - To counter Black's strong first-move advantage, the following moves are forbidden for Black only:
     - **Double-three (三三)**: A move that simultaneously creates two or more open threes
     - **Double-four (四四)**: A move that simultaneously creates two or more fours
     - **Overline (長連)**: A move that creates a line of six or more consecutive stones
   - Note: White has no forbidden moves, and a line of six or more also counts as a win for White.
   - Note: A move by Black that completes an exact five is a valid winning move even if it also forms a double-three or double-four (an overline is still not allowed).

---

## 🤖 AI Difficulty Levels

| Level | Characteristics / Algorithm |
| :--- | :--- |
| **Easy** | Takes immediate wins and blocks the opponent's five, but responds loosely to developing lines and makes occasional mistakes, so beginners can win comfortably. |
| **Medium** | Evaluates the offensive and defensive value of each intersection and always plays the highest-scoring move at that moment. |
| **Hard** | A proper AI that looks one move ahead on promising candidates, searching for moves that minimize the risk of an opponent's counterattack. |
| **Semi-Pro** | A strong AI that reads several moves ahead using whole-board evaluation including broken fours and broken threes, attack/defense search for continuous fours (VCF), and iterative-deepening alpha-beta search with a Zobrist-hash transposition table. |
| **Pro** | The strongest AI, featuring fast incremental evaluation, opening patterns such as Kagetsu and Ugetsu, complete forced-win attack/defense search with VCF + VCT (Victory by Continuous Threats), PVS (Principal Variation Search), LMR, check extensions, killer/history heuristics, and a large transposition table. |

---

## 🚀 How to Play / Getting Started

No external libraries or build tools are required. It runs in any standard web browser.

### Option 1: Open the file directly in a browser
Double-click `index.html`, or drag and drop it into your favorite browser (Chrome, Edge, Safari, Firefox, etc.).

### Option 2: Serve it with a local HTTP server
If you have Python or Node.js installed, you can also open it via a local server.

```bash
# With Python 3
python3 -m http.server 8000
```
Then open `http://localhost:8000` in your browser.

---

## 🎮 Controls

1. **Game settings**
   - Select the **Difficulty** from the dropdown at the top of the screen: Easy / Medium / Hard / Semi-Pro / Pro.
   - Select **Your stone**: Black (first) / White (second).
   - Press the **New Game** button to apply the settings and start a game.
2. **Placing stones**
   - On your turn, click (or tap) an intersection on the board to place a stone.
3. **Status display**
   - The message area above the board shows whose turn it is, the game result, forbidden-move warnings, and more.

---

## 🌐 Deployment (GitHub Pages)

Pushing to the `main` branch triggers the GitHub Actions workflow (`.github/workflows/deploy.yml`), which deploys the game to GitHub Pages.

1. In the repository's **Settings → Pages**, set **Source** to **GitHub Actions**.
2. (Optional) To embed Google Tag Manager, add a repository variable named `GTM_ID` (e.g. `GTM-XXXXXXX`) under **Settings → Secrets and variables → Actions → Variables**. If the variable is not set, the site is deployed without the tag.

---

## 📁 File Structure

```text
.
├── .github/workflows/deploy.yml  # GitHub Pages deployment workflow
├── index.html   # HTML structure of the game screen and control UI
├── style.css    # Layout and wood-grain dark theme styles
├── script.js    # Game logic, AI, rendering, sound, effects, and UI translations
├── README.md    # This document (English)
└── README.ja.md # Japanese documentation
```

---

## 🛠️ Technologies

- **HTML5** / **CSS3** (Flexbox, CSS gradients, responsive design)
- **JavaScript (Vanilla ES6+)** (no framework dependencies)
- **HTML5 Canvas API** (dynamic rendering of the board, wood grain, stones, forbidden-move markers, and confetti)
- **Web Audio API** (sound synthesis using oscillators and noise buffers)
