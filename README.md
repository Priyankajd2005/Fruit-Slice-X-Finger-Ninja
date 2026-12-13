# 🍉 Fruit Slice – Ultimate Edition

A polished, responsive, neon-arcade browser fruit slicing game built with pure **HTML5**, **CSS3**, **JavaScript**, and the **HTML5 Canvas API**. Designed for silky-smooth gameplay across desktop mouse controls and mobile touch gestures.

![Fruit Slice Ultimate Edition Preview](./assets/preview.svg)

## 🌐 Live Demo

- **Live Demo:** `[Add your Render Static Site URL here — e.g. https://fruit-slice-ultimate.onrender.com]`

---

## ✨ Features

- **Three Distinct Game Modes:**
  - **Classic Mode:** 3 lives, escalating wave speed, missed fruits cost 1 life, and slicing a bomb triggers Game Over.
  - **Time Attack:** 60-second high-speed countdown blitz. Bombs deduct `-10` points without stopping the clock.
  - **Zen Mode:** Relaxing endless gameplay with zero bombs and zero lives lost. Save your score anytime from the Pause menu.
- **Realistic Slicing Physics & Juice VFX:**
  - Continuous line-segment-to-circle collision detection so fast swipes never miss.
  - Fruits split along your exact slice angle into two spinning halves with exposed cross-section flesh.
  - Dynamic juice splatters, gravity-driven droplets, slash flashes, and camera shake.
- **Combos & Critical Hits:**
  - Chain 3+ fruits in a single swipe burst for bonus combo points and rising harmonic chimes.
  - Fast center-cuts and lucky strikes trigger **Critical Slices (+10 pts)** with electric cyan shockwaves.
- **Zero-Dependency Web Audio Engine:**
  - Synthesized slice, whoosh, combo, critical, bomb warning, explosion, UI click, and adaptive background music with independent **SFX** and **Music** mute toggles.
- **Persistent Hall of Blades:**
  - Tracks best scores, highest combos, total fruits sliced, and top 10 runs per mode using `localStorage`.
- **Premium Glassmorphism Arcade UI:**
  - Complete 6-screen flow: Welcome, Mode Selection, Gameplay HUD, Pause, Game Over, and High Scores.
  - Mobile-safe touch handling (`touch-action: none`, `overscroll-behavior: none`) to prevent accidental scrolling while swiping.

---

## 📸 Screenshots

> _Preview graphic included in `./assets/preview.svg`. Replace or add live gameplay captures below after deployment:_

| Welcome & Arcade Hub | Gameplay & Combos |
| :---: | :---: |
| ![Welcome Screen](./assets/preview.svg) | ![Gameplay Icon](./assets/favicon.svg) |

---

## 🎮 How to Play

1. **Choose a Mode:** Click **Play Now** on the Welcome screen and pick **Classic**, **Time Attack**, or **Zen Mode**.
2. **Slice Fruits:**
   - **Desktop:** Click and drag your mouse across airborne fruits.
   - **Mobile / Tablet:** Swipe your finger across fruits.
3. **Build Combos:** Slice 3 or more fruits in one quick sweep to earn Combo Bonus points.
4. **Avoid Bombs:** Bombs glow with a pulsing red warning ring and sparking fuse — avoid them in **Classic** (instant Game Over) and **Time Attack** (`-10` points).
5. **Pause Anytime:** Click the **Pause** button in the top-right HUD or press `Esc` / `P` on your keyboard.

---

## 🛠️ Installation & Local Development

No build step, package manager, or backend server is required.

```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/fruit-slice-ultimate.git

# 2. Enter the project directory
cd fruit-slice-ultimate

# 3. Open index.html directly in your browser, or serve locally:
npx serve .
# or with Python:
python -m http.server 8080
```

Then visit `http://localhost:8080` in your browser.

---

## 🚀 Deploy on Render (Static Site)

1. Push this repository to **GitHub**.
2. Log in to [Render](https://render.com) and click **New + → Static Site**.
3. Connect your GitHub repository.
4. Configure the Static Site settings:
   - **Build Command:** _(leave blank)_
   - **Publish Directory:** `.`
5. Click **Create Static Site**. Your game will be live in seconds!

---

## 🧰 Technologies Used

- **HTML5** — Semantic screen architecture & high-DPI Canvas elements
- **CSS3** — Dark neon gradients, glassmorphism (`backdrop-filter`), CSS Grid/Flexbox, responsive `100dvh` layout
- **Vanilla JavaScript (ES6+)** — `requestAnimationFrame` delta-time physics loop, Pointer Events API, `localStorage` persistence
- **Web Audio API** — Procedural sound effects & adaptive synth soundtrack

---

## 📁 Project Structure

```text
fruit-slice-ultimate/
├── assets/
│   ├── favicon.svg
│   └── preview.svg
├── .gitignore
├── index.html
├── LICENSE
├── README.md
└── style.css / script.js
```

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for details.
