# Dunder Agents ☕📄

![Dunder Agents — 2.5D The Office AI Agent Visualizer](assets/dunder-agents-banner.png)

> *"I declare... DELEGATION!"*

**Dunder Agents** is a lightweight, native **2.5D isometric desktop overlay** (built with **Rust / Tauri v2 + Three.js**) inspired by *The Office*. Instead of staring at background terminal logs while your AI coding agents (**Claude**, **Codex**, and **Antigravity / Gemini**) work, watch them run around a tiny floating Scranton-style office — throwing review folders, putting staplers in Jell-O, surviving verify fire drills, and staring deadpan into the camera.

---

## ✨ Highlights

- **Floating 2.5D Isometric Office:** Frameless, transparent desktop overlay (~11 MB native binary, ~25 MB RAM) with glass-partitioned manager desks, whiteboard with sticky notes, server/CI test rack, coffee bar, nap couch, and design easel.
- **Auto-Summon & Auto-Hide (Zero Focus Steal):** Lives quietly in your **Menu Bar / System Tray**. The moment an agent starts working, Dunder Agents slides into the corner of your screen *without stealing keyboard focus*, then hides itself 12 seconds after the last task completes.
- ***The Office* Pranks & Comedy Mapped to Real Pipeline Events:**
  | Event | What Happens in the Office |
  |---|---|
  | `delegate` | Co-Manager walks over with their coffee mug and drops the brief on the implementer's desk. |
  | `implement` | Implementer hammers the keyboard at 190 WPM with soft mechanical clacks. |
  | `verify FAIL` | Server rack catches fire with spinning red alarm + `"EVERYBODY STAY CALM!"` panic. |
  | `review FAIL` | Cross-family reviewer **throws a red folder** across the room (paper burst!) + mockumentary zoom-in **Jim-stare** (`● REC • CAM 2`). |
  | `fix-1` | Bright yellow sticky note gets slapped straight onto the implementer's monitor. |
  | `fix-2` | Wobbly lime-green **Jell-O stapler** drops onto the implementer's desk (`boing!`). |
  | `fallback` / `LIMITED` | Quota-depleted agent drags themselves to the nap couch (`Zzz`) while a fresh AI family takes over their chair. |
  | `final DONE` | Confetti cannon + celebratory paper airplane circling the office, followed by a coffee break. |
- **Dynamic Non-Overlapping Speech Bubbles:** Active bubbles measure themselves every frame and smoothly stack vertically so banter never covers another bubble.
- **0-Token Sarcastic Banter + Optional `🔥 Roast` Mode:** Rich contextual *The Office* banter out of the box at **0 token cost**. Toggle `🔥 Roast` in the top bar for live ~50-token custom quips reacting to your actual bug findings.
- **Zero-Dependency Web Audio SFX (`🔊/🔇`):** Synthesized keyboard clacks, folder whoosh + desk thud, fire alarm, Jell-O boing, coffee spill, and victory chime.

---

## 👥 Meet the Branch

| Agent | Role at Dunder Agents |
|---|---|
| **Opus** (Claude) | Co-Regional Manager & Architect |
| **Neon** (Antigravity / Gemini) | Co-Regional Manager & Systems Lead |
| **Sol** (Codex) | Assistant *to* the Regional Manager (mustard shirt, relentless workhorse) |
| **Carbon** (Gemini) | Senior QA & Ruthless Auditor (red glasses, loves throwing folders) |
| **Astra** (Codex) | Forensic Debugger |
| **Hydrogen** (Gemini) | Speedy Espresso-Fueled Intern |
| **Sonnet** (Claude) | Docs & Cleanups Specialist |
| **Nano Banana / Luna** | Creative & Sprites Corner (easel) |

---

## 📦 Download (macOS & Windows)

Grab the latest prebuilt installer from [**GitHub Releases**](../../releases):

- **macOS (Apple Silicon):** `Dunder Agents_*_aarch64.dmg`
- **macOS (Intel):** `Dunder Agents_*_x64.dmg`
- **Windows (10/11):** `Dunder Agents_*-setup.exe` or `.msi`

> **macOS Gatekeeper note:** Since releases are unsigned open-source builds, right-click the app → **Open** (or run `xattr -cr "/Applications/Dunder Agents.app"`) on first launch.

---

## 🔌 Plug Any AI Agent Pipeline In (1-Line JSONL Protocol)

Dunder Agents watches a single append-only file on both macOS and Windows:

```text
~/.external-agent/office-events.jsonl
```

Any script, Claude Code hook, Codex wrapper, or `external-agent` orchestrator can drive the office simply by appending a JSON line:

```json
{"ts":"2026-11-29T00:00:00Z","run_id":"auth-42","task_name":"JWT Refresh","host":"agy","agent":"codex","model":"gpt-6.2-sol","review_agent":"agy","review_model":"gemini-4-carbon","stage":"review","status":"FAIL","critical_count":1,"summary":"Carbon caught a NaN edge case"}
```

### Quick Live Test
With Dunder Agents running (even hidden in the Menu Bar / System Tray), run this in your terminal to watch it auto-summon, throw a folder, and trigger a Jim-stare:

```bash
mkdir -p ~/.external-agent
echo '{"ts":"2026-11-29T00:00:00Z","run_id":"test-1","task_name":"Fix NaN Bug","host":"agy","agent":"codex","model":"gpt-6.2-sol","review_agent":"agy","review_model":"gemini-4-carbon","stage":"review","status":"FAIL","critical_count":1,"summary":"Carbon caught a NaN edge case"}' >> ~/.external-agent/office-events.jsonl
```

Send a `final` event to trigger the confetti + paper airplane and watch it auto-hide 12 seconds later:

```bash
echo '{"ts":"2026-11-29T00:00:10Z","run_id":"test-1","task_name":"Fix NaN Bug","host":"agy","agent":"codex","model":"gpt-6.2-sol","review_agent":"agy","review_model":"gemini-4-carbon","stage":"final","status":"DONE","summary":"All tests green!"}' >> ~/.external-agent/office-events.jsonl
```

### Supported Fields
- `stage`: `"delegate"` | `"implement"` | `"verify"` | `"review"` | `"fix-1"` | `"fix-2"` | `"fallback"` | `"final"`
- `status`: `"running"` | `"PASS"` | `"FAIL"` | `"DONE"` | `"DONE_WITH_CONCERNS"` | `"LIMITED"` | `"BLOCKED"` | `"FAILED"`
- `agent` / `model` / `review_agent` / `review_model` / `host`: Automatically mapped to `opus`, `neon`, `sol`, `carbon`, `astra`, `hydrogen`, `sonnet`, or `banana`.
- Optional: `task_name`, `summary`, `files` (array), `critical_count`, `important_count`, `minor_count`, `tokens`, `to_agent`.

---

## 🛠️ Build From Source

Requires **Node.js 20+** and **Rust (stable)**.

```bash
git clone https://github.com/cemalguvenn/dunder-agents.git
cd dunder-agents
npm install

# Run in dev mode with hot reload
npm run tauri dev

# Build native release bundle for your OS (.dmg/.app on macOS, .msi/.exe on Windows)
npm run tauri build
```

---

## 📄 License

[MIT](LICENSE) — have fun, fork it, and add your own office pranks!
