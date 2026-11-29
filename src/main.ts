import "./style.css";
import { AppSettings, OfficeEvent } from "./types";
import { OfficeScene } from "./office/scene";
import { OfficeStateMachine } from "./office/stateMachine";
import { OfficeHUD } from "./hud";
import { OfficeSoundFX } from "./sound";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

const isTauri = () => Boolean(window.__TAURI_INTERNALS__);
const SETTINGS_STORAGE_KEY = "dunder-agents:settings:v1";

function loadStoredSettings(): Partial<AppSettings> {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function saveStoredSettings(settings: AppSettings) {
  try {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        alwaysOnTop: settings.alwaysOnTop,
        aiRoastEnabled: settings.aiRoastEnabled,
        soundEnabled: settings.soundEnabled,
      })
    );
  } catch {
    // Ignore storage quota or private mode errors
  }
}

async function bootstrap() {
  const canvasHost = document.getElementById("canvas-host")!;
  const bubblesLayer = document.getElementById("bubbles-layer")!;
  const hudLayer = document.getElementById("hud-layer")!;

  const stored = loadStoredSettings();
  const settings: AppSettings = {
    autoSummon: true,
    autoHideSeconds: 12,
    alwaysOnTop: stored.alwaysOnTop ?? true,
    aiRoastEnabled: stored.aiRoastEnabled ?? false,
    soundEnabled: stored.soundEnabled ?? true,
    doNotDisturb: false,
  };

  const sound = new OfficeSoundFX();
  sound.enabled = settings.soundEnabled;

  let hud!: OfficeHUD;
  const scene = new OfficeScene(canvasHost, (selected) => {
    hud?.setSelectedAgent(selected);
  });

  async function syncTauriWindow(cmd: string, args?: Record<string, unknown>) {
    if (!isTauri()) return;
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke(cmd, args);
  }

  const sm = new OfficeStateMachine(
    scene,
    sound,
    () => {
      hud?.refreshHud();
    },
    (speaker, context) => {
      if (settings.aiRoastEnabled) {
        void syncTauriWindow("request_roast", { speaker, context });
      }
    }
  );

  hud = new OfficeHUD(hudLayer, bubblesLayer, scene, sm, {
    onToggleSound: () => {
      settings.soundEnabled = !settings.soundEnabled;
      sound.enabled = settings.soundEnabled;
      saveStoredSettings(settings);
      hud.syncSettings(settings);
    },
    onTogglePin: async () => {
      settings.alwaysOnTop = !settings.alwaysOnTop;
      saveStoredSettings(settings);
      hud.syncSettings(settings);
      if (isTauri()) {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        await getCurrentWindow().setAlwaysOnTop(settings.alwaysOnTop);
      }
    },
    onToggleRoast: async () => {
      settings.aiRoastEnabled = !settings.aiRoastEnabled;
      saveStoredSettings(settings);
      hud.syncSettings(settings);
      await syncTauriWindow("set_ai_roast", { enabled: settings.aiRoastEnabled });
    },
    onHideWindow: async () => {
      scene.setPaused(true);
      if (isTauri()) {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        await getCurrentWindow().hide();
      }
    },
    onStartDrag: async () => {
      if (isTauri()) {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        await getCurrentWindow().startDragging();
      }
    },
  });

  if (isTauri()) {
    try {
      const savedRoast = await syncTauriWindow("get_ai_roast");
      if (typeof savedRoast === "boolean") {
        settings.aiRoastEnabled = savedRoast;
        saveStoredSettings(settings);
      }
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().setAlwaysOnTop(settings.alwaysOnTop);
    } catch {
      // Fall back to localStorage values
    }
  }

  hud.syncSettings(settings);

  // Connect live Tauri Rust watcher & AI Roast events
  if (isTauri()) {
    const { listen } = await import("@tauri-apps/api/event");
    await listen<OfficeEvent>("office-event", (event) => {
      sm.handleEvent(event.payload);
    });
    await listen<{ speaker: string; line: string }>("roast-line", (event) => {
      sm.handleRoastLine(event.payload.speaker, event.payload.line);
    });
    await listen<boolean>("office-visible", (event) => {
      scene.setPaused(!event.payload);
    });
  }

  scene.start(() => {
    sm.tick();
    hud.updateProjectedOverlays();
  });
}

bootstrap();
