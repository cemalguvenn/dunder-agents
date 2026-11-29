import {
  AgentKey,
  AGENT_PROFILES,
  AgentRuntimeState,
  OfficeEvent,
  resolveAgentKey,
} from "../types";
import {
  generateBanter,
  generateIdleOfficeBanter,
  generateLongTaskTeaseBanter,
  generateWorkProgressBanter,
} from "../banter";
import { OFFICE_SPOTS, OfficeScene } from "./scene";
import { OfficeSoundFX } from "../sound";

interface ActiveRun {
  runId: string;
  taskName: string;
  stage: string;
  implementer: AgentKey;
  reviewer: AgentKey;
  host: AgentKey;
  activeWorker: AgentKey;
  files: string[];
  startedAt: number;
  stageStartedAt: number;
  lastEventAt: number;
  chatterCount: number;
  lastBeatKind: "work" | "tease";
  lastPrankAt: number;
  lastRoastAt: number;
}

const ALL_AGENTS = Object.keys(AGENT_PROFILES) as AgentKey[];
const STALE_RUN_MS = 30 * 60 * 1000;

export class OfficeStateMachine {
  readonly states = new Map<AgentKey, AgentRuntimeState>();
  readonly recentEvents: OfficeEvent[] = [];
  private scene: OfficeScene;
  private sound: OfficeSoundFX;
  private activeRuns = new Map<string, ActiveRun>();
  private onStateChange: () => void;
  private onRequestRoast?: (speaker: string, context: string) => void;
  private jimFocusTimeout: number | null = null;
  private isRecActive = false;
  private lastTickAt = 0;
  private nextChatterAt = Date.now() + 5000;
  private runCursor = 0;
  private teaserCursor = 0;

  constructor(
    scene: OfficeScene,
    sound: OfficeSoundFX,
    onStateChange: () => void,
    onRequestRoast?: (speaker: string, context: string) => void
  ) {
    this.scene = scene;
    this.sound = sound;
    this.onStateChange = onStateChange;
    this.onRequestRoast = onRequestRoast;

    ALL_AGENTS.forEach((key) => {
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
    const now = Date.now();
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
    const stage = (ev.stage || "").toLowerCase();
    const status = (ev.status || "").toUpperCase();
    const taskName = ev.task_name || existing?.taskName || runId;
    const files = ev.files && ev.files.length > 0 ? ev.files : existing?.files ?? [];
    const activeWorker: AgentKey = stage === "review" ? reviewer : implementer;
    const sameStage = existing && existing.stage === stage;

    const runRecord: ActiveRun = {
      runId,
      taskName,
      stage,
      implementer,
      reviewer,
      host,
      activeWorker,
      files,
      startedAt: existing?.startedAt ?? now,
      stageStartedAt: sameStage ? existing.stageStartedAt : now,
      lastEventAt: now,
      chatterCount: sameStage ? existing.chatterCount : 0,
      lastBeatKind: sameStage ? existing.lastBeatKind : "tease",
      lastPrankAt: existing?.lastPrankAt ?? 0,
      lastRoastAt: existing?.lastRoastAt ?? 0,
    };
    this.activeRuns.set(runId, runRecord);

    // Schedule next ambient chatter right after this event's bubbles fade out
    this.nextChatterAt = now + 11500 + Math.random() * 2500;

    const impState = this.states.get(implementer)!;
    impState.currentTask = taskName;
    impState.currentStage = ev.stage;
    if (ev.model) impState.currentModel = ev.model;
    if (files.length > 0) impState.files = files;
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

    const impDesk = AGENT_PROFILES[implementer].deskPos;

    switch (stage) {
      case "delegate": {
        this.scene.pranks.clearJelloStapler(implementer);
        this.scene.pranks.clearStickyNote(implementer);
        impState.jelloPranked = false;
        this.moveAgent(host, impDesk[0] + 0.85, impDesk[1] + 0.65, -Math.PI / 2, "walking");
        this.returnHome(implementer, "typing");
        this.sound.playTypingBurst();
        window.setTimeout(() => {
          if (!this.isAgentBusy(host)) this.returnHome(host, "idle");
        }, 3000);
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
        this.activeRuns.set(runId, {
          ...runRecord,
          implementer: backup,
          reviewer: host,
          activeWorker: backup,
          stageStartedAt: now,
          chatterCount: 0,
        });
        this.returnHome(backup, "typing");
        break;
      }

      case "final": {
        this.activeRuns.delete(runId);
        if (status === "DONE") {
          this.scene.setServerLed("ok");
          this.scene.pranks.clearJelloStapler(implementer);
          this.scene.pranks.clearStickyNote(implementer);
          this.scene.pranks.clearJelloStapler(reviewer);
          this.scene.pranks.clearStickyNote(reviewer);
          impState.jelloPranked = false;
          this.states.get(reviewer)!.jelloPranked = false;
          const rig = this.scene.characters.get(implementer);
          if (rig) {
            rig.status = "celebrating";
            impState.status = "celebrating";
            this.scene.pranks.launchPaperAirplane(rig.root.position);
            this.scene.pranks.spawnConfetti(rig.root.position);
            this.sound.playVictoryChime();
          }
          window.setTimeout(() => {
            if (!this.isAgentBusy(implementer)) {
              this.moveAgent(
                implementer,
                OFFICE_SPOTS.coffeeBar.x + 0.8,
                OFFICE_SPOTS.coffeeBar.z + 0.2,
                -Math.PI / 2,
                "idle"
              );
            }
            if (!this.isAgentBusy(reviewer)) {
              this.returnHome(reviewer, "idle");
            }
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

  /**
   * Periodic heartbeat called from the scene render loop (automatically paused when hidden).
   * Keeps working agents narrating their progress and coworkers teasing/pranking during long tasks,
   * and maintains light banter when idle so the office is never silent.
   */
  tick(now = Date.now()) {
    if (now - this.lastTickAt < 900) return;
    this.lastTickAt = now;

    // Expire abandoned runs (>30m without events) so they never leak
    let expiredAny = false;
    for (const [id, run] of this.activeRuns.entries()) {
      if (now - run.lastEventAt > STALE_RUN_MS) {
        this.activeRuns.delete(id);
        this.returnHome(run.activeWorker, "idle");
        expiredAny = true;
      }
    }
    if (expiredAny) this.onStateChange();

    if (this.isRecActive) return;
    if (now < this.nextChatterAt) return;

    if (this.activeRuns.size > 0) {
      this.runActiveWorkChatter(now);
      this.nextChatterAt = now + 9500 + Math.random() * 3500;
    } else {
      this.runIdleChatter();
      this.nextChatterAt = now + 13500 + Math.random() * 5500;
    }
  }

  private isAgentBusy(key: AgentKey): boolean {
    for (const run of this.activeRuns.values()) {
      if (run.activeWorker === key) return true;
    }
    return false;
  }

  private pickCoworker(exclude: AgentKey[], preferred?: AgentKey): AgentKey {
    const idlePool = ALL_AGENTS.filter(
      (k) => !exclude.includes(k) && !this.isAgentBusy(k) && this.states.get(k)?.status !== "napping"
    );
    const pool = idlePool.length > 0 ? idlePool : ALL_AGENTS.filter((k) => !exclude.includes(k));

    if (preferred && pool.includes(preferred) && Math.random() < 0.4) {
      return preferred;
    }
    const chosen = pool[this.teaserCursor % pool.length];
    this.teaserCursor = (this.teaserCursor + 1) % pool.length;
    return chosen;
  }

  private runActiveWorkChatter(now: number) {
    const runs = Array.from(this.activeRuns.values());
    const run = runs[this.runCursor % runs.length];
    this.runCursor = (this.runCursor + 1) % runs.length;

    const elapsedSec = Math.max(1, Math.floor((now - run.stageStartedAt) / 1000));
    const preferredTeaser = run.activeWorker === run.implementer ? run.reviewer : run.host;
    const teaser = this.pickCoworker([run.activeWorker], preferredTeaser);

    const ctx = {
      worker: run.activeWorker,
      teaser,
      reviewer: run.reviewer,
      host: run.host,
      taskName: run.taskName,
      stage: run.stage,
      files: run.files,
      elapsedSec,
    };

    // Decide whether the working agent talks about their work or coworkers tease/prank them.
    // Early in a task: mostly worker progress; as it drags on: more teasing & pranks, alternating smoothly.
    let shouldTease: boolean;
    if (elapsedSec < 22) {
      shouldTease = run.lastBeatKind === "work" && Math.random() < 0.35;
    } else if (elapsedSec < 55) {
      shouldTease = run.lastBeatKind === "work" ? Math.random() < 0.72 : Math.random() < 0.3;
    } else {
      shouldTease = run.lastBeatKind === "work" ? true : Math.random() < 0.45;
    }

    run.chatterCount++;

    if (!shouldTease) {
      run.lastBeatKind = "work";
      const banter = generateWorkProgressBanter(ctx);
      this.setBubble(banter.speaker, banter.line, banter.kind, 8800);

      const workerSt = this.states.get(run.activeWorker);
      if (workerSt?.status === "typing" && Math.random() < 0.4) {
        this.sound.playTypingBurst();
      }

      if (banter.secondarySpeaker && banter.secondaryLine) {
        const sec = banter.secondarySpeaker;
        const secLine = banter.secondaryLine;
        window.setTimeout(() => {
          this.setBubble(sec, secLine, "normal", 7500);
        }, 1700);
      }
      return;
    }

    // Tease / bully / prank beat!
    run.lastBeatKind = "tease";
    const canPrank = elapsedSec >= 35 && now - run.lastPrankAt >= 30000;

    if (canPrank) {
      run.lastPrankAt = now;
      this.triggerLongTaskPrank(run, teaser, elapsedSec);

      // If AI Roast is enabled, also fire an occasional live mini-LLM roast during very long tasks
      if (this.onRequestRoast && elapsedSec >= 45 && now - run.lastRoastAt >= 65000) {
        run.lastRoastAt = now;
        const workerName = AGENT_PROFILES[run.activeWorker].displayName;
        this.onRequestRoast(
          teaser,
          `${workerName} has been stuck in ${run.stage} on "${run.taskName}" for ${elapsedSec} seconds without finishing`
        );
      }
      return;
    }

    const banter = generateLongTaskTeaseBanter(ctx);
    this.setBubble(banter.speaker, banter.line, banter.kind, 9000);
    if (banter.secondarySpeaker && banter.secondaryLine) {
      const sec = banter.secondarySpeaker;
      const secLine = banter.secondaryLine;
      window.setTimeout(() => {
        this.setBubble(sec, secLine, "normal", 8000);
      }, 1600);
    }
  }

  /**
   * Playful, non-disruptive physical office pranks targeted at an agent whose task is dragging on.
   * Never overwrites the working agent's active working status.
   */
  private triggerLongTaskPrank(run: ActiveRun, teaser: AgentKey, elapsedSec: number) {
    const worker = run.activeWorker;
    const workerName = AGENT_PROFILES[worker].displayName;
    const teaserName = AGENT_PROFILES[teaser].displayName;
    const workerDesk = AGENT_PROFILES[worker].deskPos;
    const workerState = this.states.get(worker)!;
    const workerRig = this.scene.characters.get(worker);
    const teaserRig = this.scene.characters.get(teaser);
    const minsLabel = elapsedSec >= 60 ? `${Math.floor(elapsedSec / 60)}m+` : `${elapsedSec}s`;

    const roll = Math.floor(Math.random() * 6);

    if (roll === 0 && !workerState.jelloPranked) {
      // Sneak a Jell-O stapler onto the slow worker's desk
      this.scene.pranks.placeJelloStapler(worker, workerDesk);
      workerState.jelloPranked = true;
      this.sound.playJelloBoing();
      this.setBubble(
        teaser,
        `${minsLabel} on "${run.taskName}"... I put ${workerName}'s stapler in Jell-O while they weren't looking.`,
        "sarcastic",
        9200
      );
      window.setTimeout(() => {
        this.setBubble(worker, `HEY!! ${teaserName.toUpperCase()}! I'M STILL WORKING HERE!`, "alert", 8200);
      }, 1400);
    } else if (roll === 1 && teaserRig) {
      // Launch a paper airplane to distract the working agent
      this.scene.pranks.launchPaperAirplane(teaserRig.root.position);
      this.sound.playVictoryChime();
      this.setBubble(
        teaser,
        `Incoming paper airplane, ${workerName}! Wake up, "${run.taskName}" isn't gonna ship itself!`,
        "sarcastic",
        9000
      );
      window.setTimeout(() => {
        this.setBubble(worker, `Stop throwing planes at my monitor, ${teaserName}!`, "normal", 7800);
      }, 1500);
    } else if (roll === 2) {
      // Slap a sticky note on their monitor
      this.scene.pranks.stickNoteOnMonitor(worker, workerDesk);
      this.setBubble(
        teaser,
        `Left a sticky note on ${workerName}'s monitor: "ARE WE DONE YET? (${minsLabel})"`,
        "sarcastic",
        9200
      );
      window.setTimeout(() => {
        this.setBubble(worker, `*rips sticky note off* I'm literally in the middle of "${run.taskName}"!`, "normal", 8000);
      }, 1600);
    } else if (roll === 3 && workerRig) {
      // Spill coffee next to their desk while bringing a "refill"
      const spiller: AgentKey = !this.isAgentBusy("hydrogen") && worker !== "hydrogen" ? "hydrogen" : teaser;
      this.scene.pranks.spillCoffee(workerRig.root.position);
      this.sound.playCoffeeSpill();
      this.setBubble(
        spiller,
        `Brought ${workerName} an emergency espresso for ${minsLabel} on "${run.taskName}"—WHOOPS, spilled it!`,
        "alert",
        9000
      );
      window.setTimeout(() => {
        this.setBubble(worker, "Great, now my shoes are wet AND this bug still isn't fixed!", "sarcastic", 8000);
      }, 1500);
    } else if (roll === 4 && teaserRig && workerRig) {
      // Toss a folder across the office at them
      this.sound.playFolderThrow();
      this.setBubble(
        teaser,
        `Special delivery, ${workerName}! Here's a calendar so you can track "${run.taskName}"!`,
        "sarcastic",
        9000
      );
      this.scene.pranks.throwFolder(teaserRig.root.position, workerRig.root.position, () => {
        this.setBubble(worker, "*stares dead into the camera* I'm surrounded by comedians.", "normal", 8200);
        this.triggerJimStare(worker, 2400);
      });
    } else {
      // Walk over to peer over the working agent's shoulder, heckle, then stroll back
      if (!this.isAgentBusy(teaser)) {
        this.moveAgent(teaser, workerDesk[0] + 0.85, workerDesk[1] + 0.65, -Math.PI / 2, "walking");
        window.setTimeout(() => {
          if (!this.isAgentBusy(teaser)) this.returnHome(teaser, "idle");
        }, 4600);
      }
      this.setBubble(
        teaser,
        `*leans over ${workerName}'s desk* Still on "${run.taskName}" after ${minsLabel}? Have you tried turning it off and on?`,
        "sarcastic",
        9200
      );
      window.setTimeout(() => {
        this.setBubble(worker, `Personal space, ${teaserName}! Let me finish "${run.taskName}"!`, "normal", 8000);
      }, 1600);
    }

    this.onStateChange();
  }

  private runIdleChatter() {
    const idleAgents = ALL_AGENTS.filter((k) => {
      const st = this.states.get(k);
      return st && st.status === "idle";
    });
    if (idleAgents.length < 2) return;

    const speaker = idleAgents[this.teaserCursor % idleAgents.length];
    this.teaserCursor = (this.teaserCursor + 1) % idleAgents.length;
    const partner = idleAgents[(this.teaserCursor + 1) % idleAgents.length];
    if (speaker === partner) return;

    const banter = generateIdleOfficeBanter(speaker, partner);
    this.setBubble(banter.speaker, banter.line, banter.kind, 8500);
    if (banter.secondarySpeaker && banter.secondaryLine) {
      const sec = banter.secondarySpeaker;
      const line = banter.secondaryLine;
      window.setTimeout(() => {
        if (!this.hasActiveWork) {
          this.setBubble(sec, line, "normal", 7500);
        }
      }, 1700);
    }

    // Occasionally have an idle agent stroll to the coffee bar and back
    if (Math.random() < 0.3) {
      this.moveAgent(
        speaker,
        OFFICE_SPOTS.coffeeBar.x + 0.8,
        OFFICE_SPOTS.coffeeBar.z + 0.2,
        -Math.PI / 2,
        "idle"
      );
      window.setTimeout(() => {
        if (!this.isAgentBusy(speaker)) {
          this.returnHome(speaker, "idle");
        }
      }, 6000);
    }
  }
}
