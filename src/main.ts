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

async function bootstrap() {
  const canvasHost = document.getElementById("canvas-host")!;
  const bubblesLayer = document.getElementById("bubbles-layer")!;
  const hudLayer = document.getElementById("hud-layer")!;

  const settings: AppSettings = {
    autoSummon: true,
    autoHideSeconds: 12,
    alwaysOnTop: true,
    aiRoastEnabled: false,
    soundEnabled: true,
    doNotDisturb: false,
  };

  const sound = new OfficeSoundFX();
  sound.enabled = settings.soundEnabled;

  let hud!: OfficeHUD;
  const scene = new OfficeScene(canvasHost, (selected) => {
    hud?.setSelectedAgent(selected);
  });

  const sm = new OfficeStateMachine(scene, sound, () => {
    hud?.refreshHud();
  });

  async function syncTauriWindow(cmd: string, args?: Record<string, unknown>) {
    if (!isTauri()) return;
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke(cmd, args);
  }

  hud = new OfficeHUD(hudLayer, bubblesLayer, scene, sm, {
    onToggleSound: () => {
      settings.soundEnabled = !settings.soundEnabled;
      sound.enabled = settings.soundEnabled;
      hud.syncSettings(settings);
    },
    onTogglePin: async () => {
      settings.alwaysOnTop = !settings.alwaysOnTop;
      hud.syncSettings(settings);
      if (isTauri()) {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        await getCurrentWindow().setAlwaysOnTop(settings.alwaysOnTop);
      }
    },
    onToggleRoast: async () => {
      settings.aiRoastEnabled = !settings.aiRoastEnabled;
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
    hud.updateProjectedOverlays();
  });
}

bootstrap();
