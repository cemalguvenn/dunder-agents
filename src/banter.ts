import { AgentKey, AGENT_PROFILES, OfficeEvent, PrankType } from "./types";

export interface BanterResult {
  speaker: AgentKey;
  line: string;
  kind: "normal" | "sarcastic" | "alert" | "success" | "sleep";
  prank: PrankType;
  target?: AgentKey;
  secondarySpeaker?: AgentKey;
  secondaryLine?: string;
}

const recentLines: string[] = [];
const MAX_RECENT_LINES = 18;

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickUnique(items: string[]): string {
  const fresh = items.filter((line) => !recentLines.includes(line));
  const pool = fresh.length > 0 ? fresh : items;
  const chosen = pick(pool);
  recentLines.push(chosen);
  if (recentLines.length > MAX_RECENT_LINES) {
    recentLines.shift();
  }
  return chosen;
}

export interface WorkChatterContext {
  worker: AgentKey;
  teaser: AgentKey;
  reviewer: AgentKey;
  host: AgentKey;
  taskName: string;
  stage: string;
  files: string[];
  elapsedSec: number;
}

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem >= 15 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function generateBanter(
  ev: OfficeEvent,
  implementer: AgentKey,
  reviewer?: AgentKey,
  host?: AgentKey
): BanterResult {
  const impName = AGENT_PROFILES[implementer].displayName;
  const revKey = reviewer ?? (implementer === "sol" ? "neon" : "carbon");
  const revName = AGENT_PROFILES[revKey].displayName;
  const hostKey = host ?? "neon";
  const task = ev.task_name || ev.run_id || "this ticket";
  const stage = (ev.stage || "").toLowerCase();
  const status = (ev.status || "").toUpperCase();
  const crits = ev.critical_count ?? 0;
  const imps = ev.important_count ?? 0;
  const totalIssues = crits + imps;

  if (stage === "delegate") {
    return {
      speaker: hostKey,
      target: implementer,
      kind: "normal",
      prank: "none",
      line: pick([
        `Drop everything ${impName}, "${task}" is yours. No pressure. (Lots of pressure.)`,
        `Handing "${task}" to ${impName}. Remember: no commits, no excuses.`,
        `New brief for ${impName}: "${task}". Please read the edge cases this time.`,
        `I declare DELEGATION! ${impName}, "${task}" is on your desk.`,
      ]),
      secondarySpeaker: implementer,
      secondaryLine: pick([
        "Assistant TO the Regional Manager, on it.",
        "Finally, a real engineering challenge.",
        "I was literally just about to get coffee...",
      ]),
    };
  }

  if (stage === "implement") {
    const fileHint = ev.files && ev.files.length > 0 ? ` (${ev.files[0]})` : "";
    return {
      speaker: implementer,
      kind: "normal",
      prank: "none",
      line: pick([
        `Crushing "${task}"${fileHint}. Watch a master at work.`,
        `Writing code so clean ${revName} won't even find a nitpick.`,
        `Typing at 190 WPM. Do not disturb the genius.`,
        `Refactoring${fileHint}... zero bugs, 100% confidence.`,
      ]),
    };
  }

  if (stage === "verify") {
    if (status === "FAIL") {
      return {
        speaker: implementer,
        kind: "alert",
        prank: "fire_drill",
        line: pick([
          "OH GOD, THE TESTS ARE ON FIRE! EVERYBODY STAY CALM!",
          "Verify failed?! It worked in my head! STAY CALM!",
          "Okay, tiny red flame in the test rack. Totally fine.",
          "Who put edge cases in the test suite?!",
        ]),
        secondarySpeaker: revKey,
        secondaryLine: pick([
          "Did you even run it before bragging?",
          "*stares silently into the camera*",
          "I'm grabbing the fire extinguisher... and my red pen.",
        ]),
      };
    }
    if (status === "PASS" || status === "OK") {
      return {
        speaker: implementer,
        kind: "success",
        prank: "none",
        line: pick([
          "Tests GREEN! Put that on the refrigerator!",
          "100% passing. Your move, QA.",
          "Boom! Green lights across the board.",
        ]),
      };
    }
    return {
      speaker: implementer,
      kind: "normal",
      prank: "none",
      line: pick([
        "Running verify suite... fingers crossed.",
        "Sending code to the test rack. Please be green.",
        "Moment of truth in the server closet...",
      ]),
    };
  }

  if (stage === "review") {
    if (status === "FAIL" || totalIssues > 0) {
      const issueLabel = totalIssues > 0 ? `${totalIssues} issue${totalIssues > 1 ? "s" : ""}` : "a real bug";
      return {
        speaker: revKey,
        target: implementer,
        kind: "sarcastic",
        prank: "folder_throw",
        line: pick([
          `Catch, ${impName}! Found ${issueLabel}. Did you test NaN or just vibe?`,
          `*throws folder* ${issueLabel} in "${task}". Bold choice skipping null checks.`,
          `Special delivery for ${impName}: ${issueLabel}. Frame this diff in a museum of regrets.`,
          `Oh look, ${impName} invented a brand new edge-case bug! Catch!`,
        ]),
        secondarySpeaker: implementer,
        secondaryLine: pick([
          "*looks dead into the camera*",
          "That was a feature, not a bug...",
          "Okay, fine. I'll fix it. Stop throwing folders!",
        ]),
      };
    }
    if (status === "PASS" || status === "OK") {
      return {
        speaker: revKey,
        target: implementer,
        kind: "success",
        prank: "none",
        line: pick([
          `Shockingly... ${impName}'s code is actually clean. Approved.`,
          `I looked for 5 minutes and couldn't break it. Respect, ${impName}.`,
          `Zero critical findings. Who are you and what did you do with ${impName}?`,
        ]),
      };
    }
    return {
      speaker: revKey,
      target: implementer,
      kind: "sarcastic",
      prank: "none",
      line: pick([
        `Putting on my ruthless reviewer glasses for ${impName}'s diff...`,
        `Let's see what creative bugs ${impName} hid in "${task}".`,
        `Cross-family audit time. I smell an unhandled boundary condition.`,
      ]),
    };
  }

  if (stage === "fix-1") {
    return {
      speaker: implementer,
      target: revKey,
      kind: "sarcastic",
      prank: "jim_stare",
      line: pick([
        `Fine, ${revName}, I'm patching your precious edge case. Happy now?`,
        `Fix round 1... *glances at camera* ...they always find the one line I rushed.`,
        `Patching "${task}" right now. Nobody saw that bug.`,
      ]),
    };
  }

  if (stage === "fix-2") {
    return {
      speaker: revKey,
      target: implementer,
      kind: "sarcastic",
      prank: "jello_stapler",
      line: pick([
        `Round 2?! I put ${impName}'s stapler in Jell-O until this passes.`,
        `Fix round 2 for ${impName}. Enjoy your Jell-O stapler, buddy.`,
        `Two fix rounds! HR has been notified, ${impName}.`,
      ]),
      secondarySpeaker: implementer,
      secondaryLine: pick([
        "HEY! WHO PUT MY STAPLER IN JELL-O?!",
        "MICHAEL!! HE PUT MY KEYBOARD IN JELL-O AGAIN!",
        "Not funny! Fixing the bug NOW!",
      ]),
    };
  }

  if (stage === "fallback" || status === "LIMITED") {
    return {
      speaker: implementer,
      target: revKey,
      kind: "sleep",
      prank: "quota_nap",
      line: pick([
        "Quota empty... battery at 0%... taking a power nap on the couch.",
        "Rate limit hit! Tell the boss I'm recharging at the coffee bar.",
        "Out of tokens... *snores gently*",
      ]),
      secondarySpeaker: revKey,
      secondaryLine: pick([
        `Move over ${impName}, I'm taking your chair and finishing "${task}"!`,
        "Fallback engaged! Watch how a fresh quota gets it done.",
      ]),
    };
  }

  if (stage === "final") {
    if (status === "DONE") {
      return {
        speaker: implementer,
        kind: "success",
        prank: "paper_airplane",
        line: pick([
          `"${task}" is DONE! Launching victory paper airplane!`,
          "Shipped, verified, reviewed. Coffee break time!",
          "Task complete! That's what clean engineering looks like.",
        ]),
        secondarySpeaker: hostKey,
        secondaryLine: pick([
          `Great job ${impName}! World's Best Orchestrator strikes again.`,
          "Staged and accepted. Next ticket!",
        ]),
      };
    }
    if (status === "DONE_WITH_CONCERNS") {
      return {
        speaker: hostKey,
        kind: "sarcastic",
        prank: "jim_stare",
        line: pick([
          `"${task}" is done... with "concerns." *stares at camera*`,
          `Done with concerns. Translation: ${impName} left me a note to read.`,
        ]),
      };
    }
    return {
      speaker: hostKey,
      kind: "alert",
      prank: "fire_drill",
      line: pick([
        `Status: ${status || "BLOCKED"}. Conference room, five minutes!`,
        `"${task}" hit ${status || "a wall"}. Time for management intervention.`,
      ]),
    };
  }

  return {
    speaker: implementer,
    kind: "normal",
    prank: "coffee_gossip",
    line: pick([
      "Grabbing a fresh mug of coffee...",
      "Waiting for the next brief...",
      "Did anyone else see the stapler in Jell-O?",
    ]),
  };
}

/**
 * Keeps the working agent narrating their progress during long silent stretches
 * so the office stays alive with real task context.
 */
export function generateWorkProgressBanter(ctx: WorkChatterContext): BanterResult {
  const { worker, teaser, reviewer, taskName, stage, files, elapsedSec } = ctx;
  const stageLower = (stage || "implement").toLowerCase();
  const task = taskName || "this ticket";
  const fileHint = files.length > 0 ? files[0] : "";
  const fileSuffix = fileHint ? ` in ${fileHint}` : "";
  const revName = AGENT_PROFILES[reviewer].displayName;
  const workerName = AGENT_PROFILES[worker].displayName;
  const dur = formatDuration(elapsedSec);

  let lines: string[];

  if (stageLower === "review") {
    lines = [
      `Still auditing "${task}"${fileSuffix}... reading every single line.`,
      `Hmm... squinting hard at this diff for "${task}". Something feels fishy.`,
      `Checking edge cases in "${task}"${fileSuffix}. Nulls can't hide from me.`,
      `Reviewing "${task}" (${dur} in). Who named this variable?!`,
      `Cross-checking "${task}" against the spec... almost through the diff.`,
      `Hold on, tracing a weird branch in "${task}"${fileSuffix}...`,
    ];
  } else if (stageLower === "verify") {
    lines = [
      `Still waiting on the test suite for "${task}"... come on, stay green.`,
      `Watching the build logs for "${task}" scroll by (${dur})...`,
      `Running assertions on "${task}"${fileSuffix}. Don't flake on me now.`,
      `Server rack is humming loud for "${task}". Almost done verifying!`,
      `Checking every test case in "${task}"... zero regressions, please.`,
    ];
  } else if (stageLower === "fix-1" || stageLower === "fix-2") {
    lines = [
      `Patching ${revName}'s review findings in "${task}"${fileSuffix}...`,
      `Untangling that edge case in "${task}". Almost clean!`,
      `Okay, fixing the boundary check${fileSuffix}. ${revName} won't catch me twice.`,
      `Rewriting this block for "${task}" (${dur})... much cleaner now.`,
      `Squashing the last nitpick in "${task}". Hold my coffee.`,
    ];
  } else if (stageLower === "delegate") {
    lines = [
      `Reading the brief for "${task}"... mapping out the plan.`,
      `Breaking "${task}" into clean steps before I touch the code.`,
      `Scanning the codebase for "${task}"${fileSuffix}...`,
      `Warming up the keyboard for "${task}". Let's do this right.`,
    ];
  } else {
    // implement (default)
    lines = [
      `Deep in "${task}"${fileSuffix}... wiring up the core logic.`,
      `Still coding "${task}"${fileSuffix}. Don't interrupt the flow state!`,
      `Refactoring a tricky part of "${task}"... almost clicking into place.`,
      `Double-checking edge cases for "${task}" so ${revName} can't roast me.`,
      `Writing tests and cleanup for "${task}"${fileSuffix}...`,
      `Tracing dependencies for "${task}"... this rabbit hole goes deep.`,
      `Keep typing, keep shipping... "${task}" is coming together nicely.`,
    ];
    if (elapsedSec >= 45) {
      lines.push(
        `${dur} into "${task}"${fileSuffix}. The bug is fighting back, but I'm winning.`,
        `Still grinding on "${task}" (${dur}). Quality takes time, people!`,
        `Almost done with "${task}"... just one more tiny edge case to nail.`,
        `If anyone asks, "${task}" is 90% done. (The other 90% is next.)`
      );
    }
  }

  const includeChimeIn = Math.random() < 0.35;
  const chimeIns = [
    `Sounds intense, ${workerName}. Need another espresso?`,
    "Sure, sure. We'll believe it when the tests turn green.",
    "Taking notes for the documentary crew.",
    `Blink twice if "${task}" is holding you hostage.`,
    "Copy that. Keep cooking!",
  ];

  return {
    speaker: worker,
    kind: "normal",
    prank: "none",
    line: pickUnique(lines),
    secondarySpeaker: includeChimeIn ? teaser : undefined,
    secondaryLine: includeChimeIn ? pickUnique(chimeIns) : undefined,
  };
}

/**
 * Escalating Office-style teasing & banter from coworkers when a task takes a long time.
 */
export function generateLongTaskTeaseBanter(ctx: WorkChatterContext): BanterResult {
  const { worker, teaser, taskName, stage, elapsedSec } = ctx;
  const workerName = AGENT_PROFILES[worker].displayName;
  const teaserName = AGENT_PROFILES[teaser].displayName;
  const task = taskName || "that ticket";
  const dur = formatDuration(elapsedSec);
  const stageLower = (stage || "implement").toLowerCase();

  const isLong = elapsedSec >= 55;

  const mediumLines = [
    `Hey ${workerName}, "${task}" still compiling or are you writing a novel?`,
    `${dur} on "${task}"... should I order dinner for the office, ${workerName}?`,
    `Psst... I think ${workerName} is stuck in an infinite loop on "${task}".`,
    `Just checking in, ${workerName}. Does "${task}" have a sequel?`,
    `${workerName} has been staring at "${task}" so long the monitor got a tan.`,
    `Breaking news: ${workerName} is STILL in ${stageLower} on "${task}".`,
    `Need a hint, ${workerName}, or are you just enjoying the keyboard sounds?`,
    `I finished two coffees while ${workerName} typed one function for "${task}".`,
  ];

  const longLines = [
    `It's been ${dur}, ${workerName}! Even Toby finishes paperwork faster than "${task}"!`,
    `Should we declare "${task}" a historic landmark? ${workerName} has lived there for ${dur}.`,
    `*whispers to camera* ${dur} later, ${workerName} is still swearing "${task}" is almost done.`,
    `Hey ${workerName}, I put a "MISSING" poster up for your PR on "${task}".`,
    `${dur} on "${task}"?! Blink twice if you accidentally deleted node_modules, ${workerName}.`,
    `At this rate, ${workerName}, we'll ship "${task}" right after the Dundies.`,
    `Quick poll: will "${task}" finish before ${workerName}'s tokens expire? (${dur} and counting!)`,
    `I'm starting a betting pool on when ${workerName} finishes "${task}". Put me down for tomorrow.`,
  ];

  const comebacks = [
    `Hey! ${teaserName}, go back to your desk! "${task}" is complicated!`,
    `Do NOT rush genius, ${teaserName}. I'm almost there!`,
    `You try fixing "${task}" without breaking five other files, ${teaserName}!`,
    `Laugh all you want, ${teaserName} — this diff is going to be a masterpiece.`,
    `*types aggressively* I heard that, ${teaserName}!`,
    `Almost done! Stop timing me, ${teaserName}!`,
    `I'm literally one edge case away on "${task}"! Back off!`,
    `Keep talking, ${teaserName}, and I'm assigning the next review to you.`,
  ];

  return {
    speaker: teaser,
    target: worker,
    kind: "sarcastic",
    prank: isLong ? pick(["paper_airplane", "jello_stapler", "jim_stare", "coffee_gossip"]) : "none",
    line: pickUnique(isLong ? longLines : mediumLines),
    secondarySpeaker: worker,
    secondaryLine: pickUnique(comebacks),
  };
}

/**
 * Light ambient office chatter when the window is open and no tasks are running,
 * so the office never feels dead silent.
 */
export function generateIdleOfficeBanter(speaker: AgentKey, partner: AgentKey): BanterResult {
  const partnerName = AGENT_PROFILES[partner].displayName;
  const exchanges: Array<[string, string]> = [
    [
      `Hey ${partnerName}, did someone move the coffee machine again?`,
      "Only because Hydrogen drank the whole pot before 9 AM.",
    ],
    [
      "Quiet day in Scranton... suspiciously quiet.",
      "Don't jinx it, or a 14-file refactor is about to drop.",
    ],
    [
      `${partnerName}, who left a half-eaten beet on the server rack?`,
      "Do not ask questions you don't want answered.",
    ],
    [
      "Anyone seen my red stapler? I swear it was right here.",
      "*looks nervously at the breakroom fridge*",
    ],
    [
      `Bet you five tokens the next brief is "just a quick tweak", ${partnerName}.`,
      "It's NEVER just a quick tweak.",
    ],
    [
      "I just reorganized my desk by latency and priority.",
      "That's peak Regional Manager energy right there.",
    ],
    [
      `${partnerName}, are we having a Dundies award for "Cleanest Diff" this week?`,
      "Only if Carbon stops rejecting every PR for a missing null check.",
    ],
  ];

  const [first, second] = pick(exchanges);
  return {
    speaker,
    target: partner,
    kind: "normal",
    prank: "coffee_gossip",
    line: first,
    secondarySpeaker: partner,
    secondaryLine: second,
  };
}
