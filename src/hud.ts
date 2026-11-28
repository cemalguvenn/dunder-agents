import { AgentKey, AGENT_PROFILES, AppSettings } from "./types";
import { OfficeScene } from "./office/scene";
import { OfficeStateMachine } from "./office/stateMachine";

export interface HudCallbacks {
  onToggleSound: () => void;
  onTogglePin: () => void;
  onToggleRoast: () => void;
  onHideWindow: () => void;
  onStartDrag: () => void;
}

interface PlacedBubble {
  key: AgentKey;
  el: HTMLDivElement;
  left: number;
  top: number;
  width: number;
  height: number;
}

export class OfficeHUD {
  private hudRoot: HTMLElement;
  private bubblesRoot: HTMLElement;
  private scene: OfficeScene;
  private sm: OfficeStateMachine;
  private callbacks: HudCallbacks;

  private selectedAgent: AgentKey | null = null;
  private bubbleEls = new Map<AgentKey, HTMLDivElement>();
  private tagEls = new Map<AgentKey, HTMLDivElement>();
  private smoothedBubblePos = new Map<AgentKey, { x: number; y: number }>();

  private dotEl!: HTMLElement;
  private statusLabelEl!: HTMLElement;
  private recBadgeEl!: HTMLElement;
  private tickerBadgeEl!: HTMLElement;
  private tickerTextEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private pinBtn!: HTMLButtonElement;
  private roastBtn!: HTMLButtonElement;
  private soundBtn!: HTMLButtonElement;

  constructor(
    hudRoot: HTMLElement,
    bubblesRoot: HTMLElement,
    scene: OfficeScene,
    sm: OfficeStateMachine,
    callbacks: HudCallbacks
  ) {
    this.hudRoot = hudRoot;
    this.bubblesRoot = bubblesRoot;
    this.scene = scene;
    this.sm = sm;
    this.callbacks = callbacks;

    this.buildDom();
    this.buildCharacterOverlays();
  }

  private buildDom() {
    this.hudRoot.innerHTML = `
      <div class="topbar">
        <div class="brand-pill" id="drag-pill" title="Drag to reposition Dunder Agents">
          <span class="brand-dot" id="status-dot"></span>
          <span class="brand-title">DUNDER AGENTS</span>
          <span class="brand-sub" id="status-sub">IDLE</span>
        </div>
        <div class="controls-pill">
          <button class="btn active" id="btn-sound" title="Sound effects">🔊</button>
          <button class="btn" id="btn-roast" title="Live mini-LLM AI Roast (~50 tokens)">🔥 Roast</button>
          <button class="btn active" id="btn-pin" title="Always on top">📌</button>
          <button class="btn danger" id="btn-hide" title="Hide to Menu Bar">✕</button>
        </div>
      </div>

      <div class="rec-badge" id="rec-badge">
        <span class="rec-dot"></span>
        <span>REC • CAM 2</span>
      </div>

      <div class="ticker" id="ticker">
        <span class="ticker-badge" id="ticker-badge">READY</span>
        <span id="ticker-text">Listening for Claude, Codex &amp; Antigravity tasks</span>
      </div>

      <div class="inspector" id="inspector"></div>
    `;

    this.dotEl = this.hudRoot.querySelector("#status-dot")!;
    this.statusLabelEl = this.hudRoot.querySelector("#status-sub")!;
    this.recBadgeEl = this.hudRoot.querySelector("#rec-badge")!;
    this.tickerBadgeEl = this.hudRoot.querySelector("#ticker-badge")!;
    this.tickerTextEl = this.hudRoot.querySelector("#ticker-text")!;
    this.inspectorEl = this.hudRoot.querySelector("#inspector")!;
    this.pinBtn = this.hudRoot.querySelector("#btn-pin")!;
    this.roastBtn = this.hudRoot.querySelector("#btn-roast")!;
    this.soundBtn = this.hudRoot.querySelector("#btn-sound")!;

    const dragPill = this.hudRoot.querySelector<HTMLElement>("#drag-pill")!;
    dragPill.addEventListener("mousedown", (e: MouseEvent) => {
      if (e.button === 0) this.callbacks.onStartDrag();
    });

    this.soundBtn.addEventListener("click", () => this.callbacks.onToggleSound());
    this.pinBtn.addEventListener("click", () => this.callbacks.onTogglePin());
    this.roastBtn.addEventListener("click", () => this.callbacks.onToggleRoast());
    this.hudRoot.querySelector("#btn-hide")!.addEventListener("click", () => {
      this.callbacks.onHideWindow();
    });
  }

  private buildCharacterOverlays() {
    (Object.keys(AGENT_PROFILES) as AgentKey[]).forEach((key) => {
      const p = AGENT_PROFILES[key];

      const tag = document.createElement("div");
      tag.className = "name-tag";
      tag.textContent = p.displayName;
      tag.style.borderColor = p.accentHex;
      this.bubblesRoot.appendChild(tag);
      this.tagEls.set(key, tag);

      const bubble = document.createElement("div");
      bubble.className = "speech-bubble";
      bubble.style.display = "none";
      this.bubblesRoot.appendChild(bubble);
      this.bubbleEls.set(key, bubble);
    });
  }

  setSelectedAgent(key: AgentKey | null) {
    this.selectedAgent = key;
    this.refreshInspector();
  }

  syncSettings(settings: AppSettings) {
    this.pinBtn.classList.toggle("active", settings.alwaysOnTop);
    this.roastBtn.classList.toggle("active", settings.aiRoastEnabled);
    this.soundBtn.classList.toggle("active", settings.soundEnabled);
    this.soundBtn.textContent = settings.soundEnabled ? "🔊" : "🔇";
  }

  refreshHud() {
    const busy = this.sm.hasActiveWork;
    const latest = this.sm.recentEvents[0];
    const isAlert =
      latest &&
      ((latest.status || "").toUpperCase() === "FAIL" ||
        (latest.status || "").toUpperCase() === "FAILED" ||
        (latest.status || "").toUpperCase() === "BLOCKED");

    this.dotEl.className = "brand-dot" + (isAlert ? " alert" : busy ? " busy" : "");
    this.statusLabelEl.textContent = busy
      ? (latest?.stage || "WORKING").toUpperCase()
      : "IDLE";
    this.recBadgeEl.classList.toggle("show", this.sm.recActive);

    if (latest) {
      this.tickerBadgeEl.textContent = (latest.stage || "EVENT").toUpperCase();
      this.tickerTextEl.textContent =
        latest.summary ||
        `${latest.agent || "agent"} • ${latest.task_name || latest.run_id} (${latest.status || "running"})`;
    }

    this.refreshInspector();
  }

  private refreshInspector() {
    if (!this.selectedAgent) {
      this.inspectorEl.classList.remove("open");
      return;
    }
    const p = AGENT_PROFILES[this.selectedAgent];
    const st = this.sm.states.get(this.selectedAgent)!;
    this.inspectorEl.classList.add("open");
    this.inspectorEl.innerHTML = `
      <div class="inspector-header">
        <div>
          <div class="inspector-name" style="color:${p.accentHex}">${p.displayName}</div>
          <div class="inspector-role">${p.roleTitle}</div>
        </div>
        <button class="btn" id="close-inspector">✕</button>
      </div>
      <div class="inspector-meta">
        <strong>State:</strong> ${st.status.toUpperCase()}${st.jelloPranked ? " • 🍮 Jell-O Pranked!" : ""}<br/>
        <strong>Task:</strong> ${st.currentTask || "None"}<br/>
        <strong>Note:</strong> ${st.lastSummary}
        ${st.tokens ? `<br/><strong>Tokens:</strong> ${st.tokens}` : ""}
      </div>
      ${
        st.files.length > 0
          ? `<div class="inspector-files">${st.files.map((f) => `• ${f}`).join("<br/>")}</div>`
          : `<div class="inspector-role">${p.personality}</div>`
      }
    `;
    this.inspectorEl.querySelector("#close-inspector")?.addEventListener("click", () => {
      this.setSelectedAgent(null);
    });
  }

  /**
   * Projects 2.5D character tags and dynamically stacks speech bubbles so they
   * NEVER overlap each other — stacking cleanly vertically with smooth gliding.
   */
  updateProjectedOverlays() {
    const now = Date.now();
    const minTop = 52; // stay below topbar
    const maxBottom = window.innerHeight - 54; // stay above bottom ticker
    const padX = 10;
    const padY = 10;

    // 1. Update foot name tags & collect active bubbles
    const active: Array<{
      key: AgentKey;
      el: HTMLDivElement;
      anchorX: number;
      anchorY: number;
      expiresAt: number;
      remaining: number;
    }> = [];

    (Object.keys(AGENT_PROFILES) as AgentKey[]).forEach((key) => {
      const st = this.sm.states.get(key)!;
      const tag = this.tagEls.get(key)!;
      const bubble = this.bubbleEls.get(key)!;

      const footPos = this.scene.projectToScreen(key, -0.08);
      if (footPos) {
        tag.style.left = `${footPos.x}px`;
        tag.style.top = `${footPos.y}px`;
      }

      const remaining = st.bubbleExpiresAt - now;
      if (st.bubbleText && remaining > 0) {
        const headPos = this.scene.projectToScreen(key, 1.52);
        if (headPos) {
          // Ensure content & display are set before measuring dimensions
          const nextClass = `speech-bubble ${st.bubbleKind}`;
          if (bubble.className !== nextClass) bubble.className = nextClass;
          const nextHtml = `<span class="bubble-speaker">${AGENT_PROFILES[key].displayName}</span>${escapeHtml(st.bubbleText)}`;
          if (bubble.innerHTML !== nextHtml) bubble.innerHTML = nextHtml;
          bubble.style.display = "block";
          bubble.style.opacity = remaining < 650 ? String(Math.max(0, remaining / 650)) : "1";

          active.push({
            key,
            el: bubble,
            anchorX: headPos.x,
            anchorY: headPos.y,
            expiresAt: st.bubbleExpiresAt,
            remaining,
          });
        }
      } else {
        bubble.style.display = "none";
        this.smoothedBubblePos.delete(key);
      }
    });

    if (active.length === 0) return;

    // 2. Sort bottom-to-top (higher anchorY first) so lower characters keep their spot
    //    and colliding bubbles stack cleanly upward above them without jitter.
    active.sort((a, b) => b.anchorY - a.anchorY || a.key.localeCompare(b.key));

    const placed: PlacedBubble[] = [];

    for (const item of active) {
      const w = item.el.offsetWidth || 180;
      const h = item.el.offsetHeight || 48;

      const clampedCenterX = Math.max(w / 2 + 12, Math.min(window.innerWidth - w / 2 - 12, item.anchorX));
      const left = clampedCenterX - w / 2;
      // Since CSS transform is translate(-50%, -100%), bubble bottom sits at `bottomY`
      let top = item.anchorY - h;
      top = Math.max(minTop, Math.min(maxBottom - h, top));

      // Push upward whenever colliding with an already-placed bubble
      let attempts = 0;
      while (attempts < 10) {
        const blocker = placed.find(
          (p) =>
            left < p.left + p.width + padX &&
            left + w + padX > p.left &&
            top < p.top + p.height + padY &&
            top + h + padY > p.top
        );
        if (!blocker) break;
        const above = blocker.top - h - padY;
        if (above >= minTop) {
          top = above;
        } else {
          // If no room above topbar, stack cleanly directly below the blocker
          top = Math.min(maxBottom - h, blocker.top + blocker.height + padY);
          break;
        }
        attempts++;
      }

      placed.push({ key: item.key, el: item.el, left, top, width: w, height: h });

      // Smoothly glide toward resolved position so bubbles never snap abruptly
      const targetX = left + w / 2;
      const targetBottomY = top + h;
      const prev = this.smoothedBubblePos.get(item.key);
      const sx = prev ? prev.x + (targetX - prev.x) * 0.22 : targetX;
      const sy = prev ? prev.y + (targetBottomY - prev.y) * 0.22 : targetBottomY;
      this.smoothedBubblePos.set(item.key, { x: sx, y: sy });

      item.el.style.left = `${sx}px`;
      item.el.style.top = `${sy}px`;
    }
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
