import {
  AgentKey,
  AGENT_PROFILES,
  AgentRuntimeState,
  OfficeEvent,
  resolveAgentKey,
} from "../types";
import { generateBanter } from "../banter";
import { OFFICE_SPOTS, OfficeScene } from "./scene";
import { OfficeSoundFX } from "../sound";

export class OfficeStateMachine {
  readonly states = new Map<AgentKey, AgentRuntimeState>();
  readonly recentEvents: OfficeEvent[] = [];
  private scene: OfficeScene;
  private sound: OfficeSoundFX;
  private activeRuns = new Map<string, { implementer: AgentKey; reviewer?: AgentKey; host: AgentKey }>();
  private onStateChange: () => void;
  private jimFocusTimeout: number | null = null;
  private isRecActive = false;

  constructor(scene: OfficeScene, sound: OfficeSoundFX, onStateChange: () => void) {
    this.scene = scene;
    this.sound = sound;
    this.onStateChange = onStateChange;

    (Object.keys(AGENT_PROFILES) as AgentKey[]).forEach((key) => {
      this.states.set(key, {
        key,
        status: "idle",
        files: [],
        lastSummary: "Waiting for a brief...",
        tokens: "",
        bubbleText: "",
        bubbleKind: "normal",
        bubbleExpiresAt: 0,
        jelloPranked: false,
        jimStareUntil: 0,
      });
    });
  }

  get recActive(): boolean {
    return this.isRecActive;
  }

  get hasActiveWork(): boolean {
    return this.activeRuns.size > 0;
  }

  setBubble(
    key: AgentKey,
    text: string,
    kind: AgentRuntimeState["bubbleKind"] = "normal",
    durationMs = 10500
  ) {
    const st = this.states.get(key);
    if (!st) return;
    st.bubbleText = text;
    st.bubbleKind = kind;
    st.bubbleExpiresAt = Date.now() + durationMs;
  }

  /** Displays a live AI-generated sarcastic roast returned asynchronously by Rust */
  handleRoastLine(speakerHint: string, line: string) {
    const key = resolveAgentKey(speakerHint, speakerHint);
    this.setBubble(key, `🔥 ${line}`, "sarcastic", 11500);
    this.sound.playJimStare();
    this.onStateChange();
  }

  /** Fun button in HUD to trigger a random Office prank anytime! */
  triggerRandomPrank() {
    const roll = Math.floor(Math.random() * 5);
    if (roll === 0) {
      const revRig = this.scene.characters.get("carbon")!;
      const solRig = this.scene.characters.get("sol")!;
      this.setBubble("carbon", "Pop quiz, Sol: catch this diff!", "sarcastic", 9500);
      this.sound.playFolderThrow();
      this.scene.pranks.throwFolder(revRig.root.position, solRig.root.position, () => {
        this.setBubble("sol", "*stares directly into the camera*", "normal", 8500);
        this.triggerJimStare("sol", 2600);
      });
    } else if (roll === 1) {
      this.scene.pranks.placeJelloStapler("sol", AGENT_PROFILES.sol.deskPos);
      this.states.get("sol")!.jelloPranked = true;
      this.sound.playJelloBoing();
      this.setBubble("neon", "Whoops, Sol's stapler fell into lime Jell-O again.", "sarcastic", 9500);
      window.setTimeout(() => {
        this.setBubble("sol", "MICHAEL!! HE DID IT AGAIN!!", "alert", 9000);
      }, 1100);
    } else if (roll === 2) {
      this.scene.setServerLed("fail");
      this.scene.pranks.triggerFireDrill(4.5);
      this.sound.playFireAlarm();
      this.setBubble("opus", "TODAY, SMOKING IS GOING TO SAVE LIVES! STAY CALM!", "alert", 9500);
      this.returnHome("sol", "panicking");
      window.setTimeout(() => {
        this.scene.setServerLed("ok");
        this.returnHome("sol", "idle");
      }, 4600);
    } else if (roll === 3) {
      const solRig = this.scene.characters.get("sol")!;
      this.scene.pranks.spillCoffee(solRig.root.position);
      this.sound.playCoffeeSpill();
      this.setBubble("hydrogen", "Uh oh... I spilled espresso next to Sol's desk!", "alert", 9500);
      window.setTimeout(() => {
        this.triggerJimStare("sol", 2400);
        this.setBubble("sol", "That was my fourth mug today...", "sarcastic", 8500);
      }, 900);
    } else {
      const neonRig = this.scene.characters.get("neon")!;
      this.scene.pranks.launchPaperAirplane(neonRig.root.position);
      this.scene.pranks.spawnConfetti(neonRig.root.position);
      this.sound.playVictoryChime();
      this.setBubble("neon", "Dunder Agents Paper Airplane Championship!", "success", 9500);
    }
    this.onStateChange();
  }

  private moveAgent(
    key: AgentKey,
    x: number,
    z: number,
    facingYaw: number,
    status: AgentRuntimeState["status"]
  ) {
    const rig = this.scene.characters.get(key);
    const st = this.states.get(key);
    if (!rig || !st) return;
    rig.targetPos.set(x, 0, z);
    rig.facingYaw = facingYaw;
    rig.status = status;
    st.status = status;
  }

  private returnHome(key: AgentKey, status: AgentRuntimeState["status"] = "idle") {
    const p = AGENT_PROFILES[key];
    const rig = this.scene.characters.get(key);
    if (rig) {
      this.moveAgent(key, rig.homePos.x, rig.homePos.z, p.deskFacing, status);
    } else {
      this.moveAgent(key, p.deskPos[0], p.deskPos[1] + 0.55, p.deskFacing, status);
    }
  }

  private triggerJimStare(key: AgentKey, durationMs = 2800) {
    const rig = this.scene.characters.get(key);
    const st = this.states.get(key);
    if (!rig || !st) return;
    const prevStatus = rig.status;
    rig.status = "jim_stare";
    st.status = "jim_stare";
    st.jimStareUntil = Date.now() + durationMs;
    this.isRecActive = true;
    this.sound.playJimStare();
    this.scene.focusCharacter(key, 1.45);
    this.onStateChange();

    if (this.jimFocusTimeout) window.clearTimeout(this.jimFocusTimeout);
    this.jimFocusTimeout = window.setTimeout(() => {
      this.isRecActive = false;
      this.scene.focusCharacter(null);
      if (rig.status === "jim_stare") {
        rig.status = prevStatus === "jim_stare" ? "typing" : prevStatus;
        st.status = rig.status;
      }
      this.onStateChange();
    }, durationMs);
  }

  handleEvent(ev: OfficeEvent) {
    this.recentEvents.unshift(ev);
    if (this.recentEvents.length > 40) this.recentEvents.pop();

    const runId = ev.run_id || "default";
    const existing = this.activeRuns.get(runId);
    const implementer =
      ev.agent || ev.model
        ? resolveAgentKey(ev.agent, ev.model)
        : existing?.implementer ?? "sol";
    const reviewer =
      ev.review_agent || ev.review_model
        ? resolveAgentKey(ev.review_agent, ev.review_model)
        : existing?.reviewer ?? (implementer === "sol" ? "neon" : "carbon");
    const host = ev.host ? resolveAgentKey(ev.host) : existing?.host ?? "neon";

    this.activeRuns.set(runId, { implementer, reviewer, host });

    const impState = this.states.get(implementer)!;
    impState.currentTask = ev.task_name || runId;
    impState.currentStage = ev.stage;
    if (ev.model) impState.currentModel = ev.model;
    if (ev.files && ev.files.length > 0) impState.files = ev.files;
    if (ev.tokens) impState.tokens = ev.tokens;
    if (ev.summary) impState.lastSummary = ev.summary;

    const banter = generateBanter(ev, implementer, reviewer, host);
    // Longer, super readable speech bubbles (10.5s primary, 9s secondary)!
    this.setBubble(banter.speaker, banter.line, banter.kind, 10500);
    if (banter.secondarySpeaker && banter.secondaryLine) {
      const sec = banter.secondarySpeaker;
      const line = banter.secondaryLine;
      window.setTimeout(() => {
        this.setBubble(sec, line, "normal", 9000);
      }, 1400);
    }

    const stage = (ev.stage || "").toLowerCase();
    const status = (ev.status || "").toUpperCase();
    const impDesk = AGENT_PROFILES[implementer].deskPos;

    switch (stage) {
      case "delegate": {
        this.scene.pranks.clearJelloStapler(implementer);
        this.scene.pranks.clearStickyNote(implementer);
        impState.jelloPranked = false;
        this.moveAgent(host, impDesk[0] + 0.85, impDesk[1] + 0.65, -Math.PI / 2, "walking");
        this.returnHome(implementer, "typing");
        this.sound.playTypingBurst();
        window.setTimeout(() => this.returnHome(host, "idle"), 3000);
        break;
      }

      case "implement": {
        this.returnHome(implementer, "typing");
        this.scene.setServerLed("running");
        this.sound.playTypingBurst();
        break;
      }

      case "verify": {
        this.moveAgent(
          implementer,
          OFFICE_SPOTS.serverRack.x - 0.9,
          OFFICE_SPOTS.serverRack.z + 0.2,
          Math.PI / 2,
          status === "FAIL" ? "panicking" : "verifying"
        );
        if (status === "FAIL") {
          this.scene.setServerLed("fail");
          this.scene.pranks.triggerFireDrill(5.0);
          this.sound.playFireAlarm();
        } else if (status === "PASS" || status === "OK") {
          this.scene.setServerLed("ok");
          this.sound.playVictoryChime();
        } else {
          this.scene.setServerLed("running");
        }
        break;
      }

      case "review": {
        const revKey = reviewer;
        this.returnHome(implementer, "idle");
        this.returnHome(revKey, "reviewing");

        if (status === "FAIL" || (ev.critical_count ?? 0) + (ev.important_count ?? 0) > 0) {
          const revRig = this.scene.characters.get(revKey);
          const impRig = this.scene.characters.get(implementer);
          if (revRig && impRig) {
            this.sound.playFolderThrow();
            this.scene.pranks.throwFolder(revRig.root.position, impRig.root.position, () => {
              this.triggerJimStare(implementer, 2800);
            });
          }
        }
        break;
      }

      case "fix-1": {
        this.returnHome(implementer, "typing");
        this.scene.pranks.stickNoteOnMonitor(implementer, impDesk);
        this.sound.playTypingBurst();
        this.triggerJimStare(implementer, 2200);
        break;
      }

      case "fix-2": {
        this.returnHome(implementer, "typing");
        impState.jelloPranked = true;
        this.scene.pranks.placeJelloStapler(implementer, impDesk);
        this.sound.playJelloBoing();
        break;
      }

      case "fallback": {
        this.moveAgent(
          implementer,
          OFFICE_SPOTS.napCouch.x + 0.55,
          OFFICE_SPOTS.napCouch.z,
          Math.PI / 2,
          "napping"
        );
        this.scene.pranks.startQuotaNapParticles(OFFICE_SPOTS.napCouch, 8.0);
        this.sound.playQuotaSleep();
        const backup = ev.to_agent ? resolveAgentKey(ev.to_agent) : reviewer;
        this.activeRuns.set(runId, { implementer: backup, reviewer: host, host });
        this.returnHome(backup, "typing");
        break;
      }

      case "final": {
        this.activeRuns.delete(runId);
        if (status === "DONE") {
          this.scene.setServerLed("ok");
          this.scene.pranks.clearJelloStapler(implementer);
          this.scene.pranks.clearStickyNote(implementer);
          impState.jelloPranked = false;
          const rig = this.scene.characters.get(implementer);
          if (rig) {
            rig.status = "celebrating";
            impState.status = "celebrating";
            this.scene.pranks.launchPaperAirplane(rig.root.position);
            this.scene.pranks.spawnConfetti(rig.root.position);
            this.sound.playVictoryChime();
          }
          window.setTimeout(() => {
            this.moveAgent(
              implementer,
              OFFICE_SPOTS.coffeeBar.x + 0.8,
              OFFICE_SPOTS.coffeeBar.z + 0.2,
              -Math.PI / 2,
              "idle"
            );
            this.returnHome(reviewer, "idle");
            this.onStateChange();
          }, 3600);
        } else if (status === "LIMITED") {
          this.moveAgent(
            implementer,
            OFFICE_SPOTS.napCouch.x + 0.55,
            OFFICE_SPOTS.napCouch.z,
            Math.PI / 2,
            "napping"
          );
          this.scene.pranks.startQuotaNapParticles(OFFICE_SPOTS.napCouch, 8.0);
          this.sound.playQuotaSleep();
        } else {
          this.scene.setServerLed("fail");
          this.scene.pranks.triggerFireDrill(3.8);
          const rig = this.scene.characters.get(implementer);
          if (rig) this.scene.pranks.spillCoffee(rig.root.position);
          this.sound.playCoffeeSpill();
          this.returnHome(implementer, "panicking");
        }
        break;
      }
    }

    this.onStateChange();
  }
}
