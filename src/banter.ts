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

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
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
