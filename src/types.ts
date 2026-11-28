export type AgentKey =
  | "opus"
  | "neon"
  | "sol"
  | "carbon"
  | "astra"
  | "hydrogen"
  | "sonnet"
  | "banana"
  | "luna";

export type AgentFamily = "claude" | "agy" | "codex";

export type PipelineStage =
  | "delegate"
  | "implement"
  | "verify"
  | "review"
  | "fix-1"
  | "fix-2"
  | "fallback"
  | "final"
  | "idle";

export type PrankType =
  | "none"
  | "folder_throw"
  | "jim_stare"
  | "jello_stapler"
  | "fire_drill"
  | "quota_nap"
  | "paper_airplane"
  | "coffee_gossip";

export interface OfficeEvent {
  ts: string;
  run_id: string;
  task_name?: string;
  host?: string;
  agent?: string;
  model?: string;
  review_agent?: string;
  review_model?: string;
  stage: PipelineStage | string;
  status?: string; // running | ok | fail | DONE | DONE_WITH_CONCERNS | BLOCKED | LIMITED | FAILED | NEEDS_ATTENTION
  summary?: string;
  files?: string[];
  critical_count?: number;
  important_count?: number;
  minor_count?: number;
  tokens?: string;
  usage?: string;
  run_dir?: string;
  from_agent?: string;
  to_agent?: string;
}

export interface AgentProfile {
  key: AgentKey;
  displayName: string;
  roleTitle: string;
  family: AgentFamily;
  shirtColor: number;
  tieColor: number;
  hairColor: number;
  skinColor: number;
  accentHex: string;
  deskPos: [number, number]; // x, z in office coordinates
  deskFacing: number; // yaw radians
  personality: string;
}

export interface AgentRuntimeState {
  key: AgentKey;
  status: "idle" | "walking" | "typing" | "reviewing" | "verifying" | "panicking" | "napping" | "jim_stare" | "celebrating";
  currentTask?: string;
  currentStage?: string;
  currentModel?: string;
  files: string[];
  lastSummary: string;
  tokens: string;
  bubbleText: string;
  bubbleKind: "normal" | "sarcastic" | "alert" | "success" | "sleep";
  bubbleExpiresAt: number;
  jelloPranked: boolean;
  jimStareUntil: number;
}

export interface AppSettings {
  autoSummon: boolean;
  autoHideSeconds: number; // 0 = disabled
  alwaysOnTop: boolean;
  aiRoastEnabled: boolean;
  soundEnabled: boolean;
  doNotDisturb: boolean;
}

export const AGENT_PROFILES: Record<AgentKey, AgentProfile> = {
  opus: {
    key: "opus",
    displayName: "Opus",
    roleTitle: "Co-Regional Manager (Claude)",
    family: "claude",
    shirtColor: 0xd97757,
    tieColor: 0x3b2f2f,
    hairColor: 0x3b2618,
    skinColor: 0xf2c9a0,
    accentHex: "#e07a5f",
    deskPos: [-3.3, -2.5],
    deskFacing: Math.PI,
    personality: "Confident architect with a 'World's Best Orchestrator' mug.",
  },
  neon: {
    key: "neon",
    displayName: "Neon",
    roleTitle: "Co-Regional Manager (Antigravity)",
    family: "agy",
    shirtColor: 0x38bdf8,
    tieColor: 0x1e3a8a,
    hairColor: 0x1f2937,
    skinColor: 0xf1c29b,
    accentHex: "#38bdf8",
    deskPos: [3.2, -2.5],
    deskFacing: Math.PI,
    personality: "Sharp systems lead who loves clean specs and side-eyeing the camera.",
  },
  sol: {
    key: "sol",
    displayName: "Sol",
    roleTitle: "Assistant to the Regional Manager (Codex)",
    family: "codex",
    shirtColor: 0xd4a017, // Iconic Dwight mustard shirt!
    tieColor: 0x5c3a1e,
    hairColor: 0x4a3520,
    skinColor: 0xf3cbb0,
    accentHex: "#eab308",
    deskPos: [-2.1, 0.7],
    deskFacing: Math.PI,
    personality: "Relentless workhorse. Types at 180 WPM. Takes beets and unit tests very seriously.",
  },
  carbon: {
    key: "carbon",
    displayName: "Carbon",
    roleTitle: "Senior QA & Ruthless Auditor (Gemini)",
    family: "agy",
    shirtColor: 0x334155,
    tieColor: 0xef4444,
    hairColor: 0x111827,
    skinColor: 0xe6b89c,
    accentHex: "#a855f7",
    deskPos: [2.1, 0.7],
    deskFacing: Math.PI,
    personality: "Finds the one NaN edge case you prayed nobody would test.",
  },
  astra: {
    key: "astra",
    displayName: "Astra",
    roleTitle: "Forensic Debugger (Codex)",
    family: "codex",
    shirtColor: 0x10b981,
    tieColor: 0x064e3b,
    hairColor: 0x2c1d11,
    skinColor: 0xdca580,
    accentHex: "#10b981",
    deskPos: [2.1, 2.7],
    deskFacing: Math.PI,
    personality: "Speaks rarely. When Astra walks to your desk, your PR is doomed.",
  },
  hydrogen: {
    key: "hydrogen",
    displayName: "Hydrogen",
    roleTitle: "Speedy Intern (Gemini)",
    family: "agy",
    shirtColor: 0x2dd4bf,
    tieColor: 0x0f766e,
    hairColor: 0x6b4226,
    skinColor: 0xf5d0b5,
    accentHex: "#2dd4bf",
    deskPos: [-2.1, 2.7],
    deskFacing: Math.PI,
    personality: "Runs on triple espresso. Fetches web docs before you finish asking.",
  },
  sonnet: {
    key: "sonnet",
    displayName: "Sonnet",
    roleTitle: "Docs & Cleanups Specialist (Claude)",
    family: "claude",
    shirtColor: 0xf472b6,
    tieColor: 0x831843,
    hairColor: 0x512c1d,
    skinColor: 0xefc3a4,
    accentHex: "#f472b6",
    deskPos: [0.0, 2.7],
    deskFacing: Math.PI,
    personality: "Polite, fast, and quietly fixes everyone else's typos.",
  },
  banana: {
    key: "banana",
    displayName: "Nano Banana",
    roleTitle: "Creative Studio (Gemini Image)",
    family: "agy",
    shirtColor: 0xfacc15,
    tieColor: 0x7e22ce,
    hairColor: 0x2d1b4e,
    skinColor: 0xf2c6a0,
    accentHex: "#facc15",
    deskPos: [-4.1, 1.35],
    deskFacing: -Math.PI / 2,
    personality: "Paints mockups at the easel and judges your CSS color choices.",
  },
  luna: {
    key: "luna",
    displayName: "Luna",
    roleTitle: "Illustration Studio (Codex Image)",
    family: "codex",
    shirtColor: 0x818cf8,
    tieColor: 0x312e81,
    hairColor: 0x1e1b4b,
    skinColor: 0xf4d2b8,
    accentHex: "#818cf8",
    deskPos: [-4.1, 2.65],
    deskFacing: -Math.PI / 2,
    personality: "Codex's visual artist. Paints banners side-by-side with Nano Banana.",
  },
};

export function resolveAgentKey(agent?: string, model?: string): AgentKey {
  const m = (model || "").toLowerCase();
  const a = (agent || "").toLowerCase();

  if (m.includes("opus")) return "opus";
  if (m.includes("sonnet")) return "sonnet";
  if (m.includes("neon")) return "neon";
  if (m.includes("carbon")) return "carbon";
  if (m.includes("hydrogen")) return "hydrogen";
  if (m.includes("banana")) return "banana";
  if (m.includes("luna")) return "luna";
  if (m.includes("astra")) return "astra";
  if (m.includes("sol")) return "sol";

  if (a === "claude") return "opus";
  if (a === "agy" || a === "antigravity" || a === "gemini") return "neon";
  if (a === "codex" || a === "openai" || a === "gpt") return "sol";

  return "sol";
}
