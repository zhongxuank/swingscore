import { deriveMarks } from "@/core/callback";
import { toOrdinals } from "@/core/ordinals";
import { finalPlacements, tallyFinal } from "@/lib/final-results";
import { roleResults } from "@/lib/chief-results";
import type { AccessStore, AccessView, CutResultRow, JudgeReview, ReviewMark, RoundScores } from "./access";
import { StoreError } from "./store";
import type { DancerRole, FinalCouple, JudgeAssignment, RoundJudge } from "./types";

/**
 * A pretend contest that lives only in the visitor's browser tab, for the public demo at /demo. It answers the same
 * calls as the database through the private-link screens, with made-up dancers and three pretend judges whose scores
 * are already in. Nothing here talks to Supabase, and everything is gone on reload.
 */

export type DemoStep = "judge" | "chief" | "final";

const CONTEST = { id: "demo-contest", name: "Demo Jack & Jill" };
const PRELIM_ID = "demo-prelim";
const FINAL_ID = "demo-final";
const YES = 5;
const ALT = 2;

interface Dancer {
  id: string;
  bib: string;
  role: DancerRole;
  name: string;
  /** How well the pretend judges think this dancer danced, 0 to 1. Shapes their made-up scores. */
  level: number;
}

const LEADERS = ["Jordan Lee", "Sam Rivera", "Kai Nakamura", "Omar Haddad", "Leo Fischer", "Ravi Menon", "Tom Becker", "Felix Grant"];
const FOLLOWERS = ["Maya Chen", "Zoe Martin", "Priya Nair", "Elena Rossi", "Hana Sato", "Lucy Evans", "Nora Lind", "Ada Brooks"];
const LEADER_LEVELS = [0.62, 0.81, 0.47, 0.9, 0.55, 0.73, 0.38, 0.68];
const FOLLOWER_LEVELS = [0.86, 0.52, 0.77, 0.44, 0.69, 0.93, 0.58, 0.35];

const DANCERS: Dancer[] = [
  ...LEADERS.map((name, i) => ({ id: `l${i + 1}`, bib: String(i + 1), role: "leader" as const, name, level: LEADER_LEVELS[i] })),
  ...FOLLOWERS.map((name, i) => ({ id: `f${i + 1}`, bib: String(101 + i), role: "follower" as const, name, level: FOLLOWER_LEVELS[i] }))
];

interface DemoJudge {
  id: string;
  name: string;
  assignment: JudgeAssignment;
  isChief: boolean;
}

/** Prelim panel: the visitor scores leaders, the chief judge breaks ties, three pretend judges fill the rest. */
const PRELIM_JUDGES: DemoJudge[] = [
  { id: "j-chief", name: "Chief", assignment: "both", isChief: true },
  { id: "j-you", name: "You (judge)", assignment: "leaders", isChief: false },
  { id: "j-mira", name: "Mira", assignment: "both", isChief: false },
  { id: "j-theo", name: "Theo", assignment: "both", isChief: false },
  { id: "j-ines", name: "Ines", assignment: "followers", isChief: false }
];
/** Final panel: three counted judges, the chief judge does not count. */
const FINAL_JUDGES: DemoJudge[] = [
  { id: "j-you", name: "You", assignment: "both", isChief: false },
  { id: "j-mira", name: "Mira", assignment: "both", isChief: false },
  { id: "j-theo", name: "Theo", assignment: "both", isChief: false }
];

const scoresRole = (assignment: JudgeAssignment, role: DancerRole) =>
  assignment === "both" || (assignment === "leaders" ? role === "leader" : role === "follower");
const rolesOf = (assignment: JudgeAssignment): DancerRole[] => (["leader", "follower"] as const).filter((r) => scoresRole(assignment, r));

/** A small repeatable pseudo-random number in [0, 1) from a text seed, so the pretend judges are the same each visit. */
function noise(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Made-up scores in tenths (roughly 55.0 to 95.0), all different within one sheet. */
function pretendSheet(judgeId: string, entries: Array<{ id: string; level: number }>): Map<string, number> {
  const used = new Set<number>();
  const sheet = new Map<string, number>();
  for (const entry of entries) {
    let tenths = Math.round(550 + 400 * (0.7 * entry.level + 0.3 * noise(`${judgeId}:${entry.id}`)));
    while (used.has(tenths)) tenths += 1;
    used.add(tenths);
    sheet.set(entry.id, tenths);
  }
  return sheet;
}

interface ScoreRow {
  tenths: number;
  clientAt: string;
}

interface State {
  yes: number;
  alt: number;
  /** judgeId -> competitorId -> score */
  prelimScores: Map<string, Map<string, ScoreRow>>;
  /** `${judgeId}:${role}` */
  prelimSubmitted: Set<string>;
  cuts: Map<DancerRole, { cut: number; alternates: number; decidedAt: string; results: CutResultRow[] }>;
  couples: FinalCouple[];
  /** judgeId -> coupleId -> score */
  finalScores: Map<string, Map<string, ScoreRow>>;
  finalSubmitted: Set<string>;
  placements: Array<{ coupleId: string; place: number }>;
}

function initialState(): State {
  const at = new Date().toISOString();
  const prelimScores = new Map<string, Map<string, ScoreRow>>();
  const prelimSubmitted = new Set<string>();
  for (const judge of PRELIM_JUDGES) {
    if (judge.id === "j-you") continue;
    const sheet = new Map<string, ScoreRow>();
    for (const role of rolesOf(judge.assignment)) {
      const dancers = DANCERS.filter((d) => d.role === role);
      for (const [id, tenths] of pretendSheet(judge.id, dancers)) sheet.set(id, { tenths, clientAt: at });
      prelimSubmitted.add(`${judge.id}:${role}`);
    }
    prelimScores.set(judge.id, sheet);
  }
  return {
    yes: YES,
    alt: ALT,
    prelimScores,
    prelimSubmitted,
    cuts: new Map(),
    couples: [],
    finalScores: new Map(),
    finalSubmitted: new Set(),
    placements: []
  };
}

/** The token for each demo step. A fresh suffix per visit keeps one visit's unsent scores out of the next. */
export function demoTokens(): Record<DemoStep, string> {
  const visit = Math.random().toString(36).slice(2, 8);
  return { judge: `demo-judge-${visit}`, chief: `demo-chief-${visit}`, final: `demo-final-${visit}` };
}

function stepOf(token: string): DemoStep | null {
  const match = /^demo-(judge|chief|final)-/.exec(token);
  return match ? (match[1] as DemoStep) : null;
}

export interface DemoAccess extends AccessStore {
  /** Where the visitor is up to, for the demo page's step guide. */
  progress(): { judged: boolean; cutDecided: boolean; finalJudged: boolean };
}

export function createDemoAccess(): DemoAccess {
  const state = initialState();

  const prelimRound = (): AccessView["round"] => ({
    id: PRELIM_ID,
    stage: "prelim",
    kind: "callback",
    status: "scoring",
    position: 1,
    yesCount: state.yes,
    altCount: state.alt,
    maxPerHeat: 4,
    chiefJudgeCounts: false
  });

  const heats = (): AccessView["heats"] =>
    DANCERS.map((d) => {
      const index = Number(d.id.slice(1)) - 1;
      return { role: d.role, heatNumber: Math.floor(index / 4) + 1, slot: (index % 4) + 1, competitorId: d.id, redancer: false };
    });

  const competitors = (): AccessView["competitors"] => DANCERS.map(({ id, bib, role, name }) => ({ id, bib, role, name }));

  const judgeFor = (step: DemoStep): DemoJudge => (step === "chief" ? PRELIM_JUDGES[0] : PRELIM_JUDGES[1]);

  const baseView = (judge: DemoJudge, roles: DancerRole[]): Omit<AccessView, "round"> => ({
    kind: "judge",
    contest: CONTEST,
    judge: { id: judge.id, name: judge.name, assignment: judge.assignment, isChief: judge.isChief },
    roles,
    competitors: competitors(),
    heats: [],
    scores: [],
    submitted: [],
    couples: [],
    finalScores: [],
    finalSubmitted: false,
    cuts: [],
    results: [],
    placements: []
  });

  function stepFor(token: string): DemoStep {
    const step = stepOf(token);
    if (!step) throw new StoreError("not_found", "This link cannot score.");
    return step;
  }

  function roundScores(): RoundScores {
    return {
      judges: PRELIM_JUDGES.map(({ id, name, assignment, isChief }) => ({ id, name, assignment, isChief })),
      submissions: [...state.prelimSubmitted].map((key) => {
        const [judgeId, role] = key.split(":");
        return { judgeId, role: role as DancerRole };
      }),
      scores: [...state.prelimScores].flatMap(([judgeId, sheet]) => [...sheet].map(([competitorId, s]) => ({ judgeId, competitorId, tenths: s.tenths }))),
      cuts: [...state.cuts].map(([role, c]) => ({ role, cut: c.cut, alternates: c.alternates, decidedAt: c.decidedAt }))
    };
  }

  function chiefView(): AccessView {
    return { ...baseView(PRELIM_JUDGES[0], ["leader", "follower"]), round: prelimRound(), heats: heats(), ...ownPrelim("j-chief") };
  }

  function ownPrelim(judgeId: string) {
    const sheet = state.prelimScores.get(judgeId) ?? new Map<string, ScoreRow>();
    return {
      scores: [...sheet].map(([competitorId, s]) => ({ competitorId, tenths: s.tenths, clientAt: s.clientAt })),
      submitted: (["leader", "follower"] as const).filter((role) => state.prelimSubmitted.has(`${judgeId}:${role}`))
    };
  }

  /** Pairs the dancers who went through into couples and fills in the pretend judges' final sheets. */
  function buildFinal() {
    const advancing = (role: DancerRole) =>
      (state.cuts.get(role)?.results ?? []).filter((r) => r.status === "advancing").sort((a, b) => a.rank - b.rank).map((r) => r.competitorId);
    const leaders = advancing("leader");
    const followers = advancing("follower");
    // A fixed shuffle of the followers stands in for the organiser's partner draw.
    const drawn = [...followers].sort((a, b) => noise(`draw:${a}`) - noise(`draw:${b}`));
    const count = Math.min(leaders.length, drawn.length);
    state.couples = Array.from({ length: count }, (_, i) => ({ id: `c${i + 1}`, roundId: FINAL_ID, number: i + 1, leaderId: leaders[i], followerId: drawn[i] }));
    const level = new Map(DANCERS.map((d) => [d.id, d.level]));
    const at = new Date().toISOString();
    state.finalScores = new Map();
    state.finalSubmitted = new Set();
    state.placements = [];
    for (const judge of FINAL_JUDGES) {
      if (judge.id === "j-you") continue;
      const entries = state.couples.map((c) => ({ id: c.id, level: ((level.get(c.leaderId) ?? 0) + (level.get(c.followerId) ?? 0)) / 2 }));
      const sheet = new Map<string, ScoreRow>();
      for (const [id, tenths] of pretendSheet(`final:${judge.id}`, entries)) sheet.set(id, { tenths, clientAt: at });
      state.finalScores.set(judge.id, sheet);
      state.finalSubmitted.add(judge.id);
    }
  }

  /** Decides one role's cut and, once both are decided, sets up the final. */
  function storeCut(role: DancerRole, cut: number, alternates: number, results: CutResultRow[]) {
    state.cuts.set(role, { cut, alternates, decidedAt: new Date().toISOString(), results });
    if (state.cuts.size === 2) buildFinal();
  }

  /** For a visitor who skips ahead to the final: fills any missing sheet of theirs with sample scores and decides the default cut. */
  function ensureFinal() {
    if (state.couples.length > 0) return;
    const at = new Date().toISOString();
    if (!state.prelimSubmitted.has("j-you:leader")) {
      const sheet = state.prelimScores.get("j-you") ?? new Map<string, ScoreRow>();
      for (const [id, tenths] of pretendSheet("j-you", DANCERS.filter((d) => d.role === "leader"))) if (!sheet.has(id)) sheet.set(id, { tenths, clientAt: at });
      // Make sure the visitor's sheet has no equal scores before submitting it for them.
      const used = new Set<number>();
      for (const [id, s] of sheet) {
        let t = s.tenths;
        while (used.has(t)) t = t >= 1000 ? 0 : t + 1;
        used.add(t);
        sheet.set(id, { tenths: t, clientAt: at });
      }
      state.prelimScores.set("j-you", sheet);
      state.prelimSubmitted.add("j-you:leader");
    }
    const view = chiefView();
    const data = roundScores();
    for (const role of ["leader", "follower"] as const) {
      if (state.cuts.has(role)) continue;
      const r = roleResults(view, data, role, state.yes, Math.min(state.alt, 3));
      storeCut(role, state.yes, Math.min(state.alt, 3), r.rows);
    }
  }

  function finalView(): AccessView {
    ensureFinal();
    const sheet = state.finalScores.get("j-you") ?? new Map<string, ScoreRow>();
    return {
      ...baseView(FINAL_JUDGES[0], ["leader", "follower"]),
      round: { id: FINAL_ID, stage: "final", kind: "final", status: "scoring", position: 2, yesCount: null, altCount: null, maxPerHeat: null, chiefJudgeCounts: false },
      couples: state.couples.map((c) => ({ id: c.id, number: c.number, leaderId: c.leaderId, followerId: c.followerId })),
      finalScores: [...sheet].map(([coupleId, s]) => ({ coupleId, tenths: s.tenths, clientAt: s.clientAt })),
      finalSubmitted: state.finalSubmitted.has("j-you")
    };
  }

  function publishFinal() {
    const judges: RoundJudge[] = FINAL_JUDGES.map((j) => ({ id: j.id, roundId: FINAL_ID, name: j.name, assignment: j.assignment, isChief: j.isChief, isMock: false }));
    const at = new Date().toISOString();
    const submissions = [...state.finalSubmitted].map((judgeId) => ({ judgeId, role: null, submittedAt: at }));
    const scores = [...state.finalScores].flatMap(([judgeId, sheet]) => [...sheet].map(([coupleId, s]) => ({ judgeId, coupleId, tenths: s.tenths })));
    const tally = tallyFinal(state.couples, judges, submissions, scores, false);
    if (!tally.result) return;
    // A tie Relative Placement cannot split is placed in couple order here; a real organiser chooses.
    const tieOrders = Object.fromEntries(tally.result.unresolved.map((tie) => [tie.places[0], tie.entryIds]));
    state.placements = finalPlacements(tally.result, tieOrders) ?? [];
  }

  function callbackReview(me: DemoJudge): JudgeReview | null {
    const decided = rolesOf(me.assignment).filter((role) => state.cuts.has(role));
    if (decided.length === 0) return null;
    const bib = new Map(DANCERS.map((d) => [d.id, d]));
    const marks: Array<{ judgeId: string; competitorId: string; mark: ReviewMark }> = [];
    for (const [judgeId, sheet] of state.prelimScores) {
      for (const role of decided) {
        if (!state.prelimSubmitted.has(`${judgeId}:${role}`)) continue;
        const ranked = [...sheet]
          .filter(([id]) => bib.get(id)?.role === role)
          .sort((a, b) => b[1].tenths - a[1].tenths || a[0].localeCompare(b[0], undefined, { numeric: true }));
        ranked.forEach(([competitorId], index) => {
          const pos = index + 1;
          const mark: ReviewMark = pos <= state.yes ? "yes" : pos <= state.yes + state.alt ? (`alt${Math.min(pos - state.yes, 3)}` as ReviewMark) : "no";
          marks.push({ judgeId, competitorId, mark });
        });
      }
    }
    return {
      kind: "callback",
      roles: decided,
      judges: PRELIM_JUDGES.map((j) => ({ id: j.id, name: j.name, isChief: j.isChief, isYou: j.id === me.id, isMock: false })),
      entries: decided.flatMap((role) =>
        [...state.cuts.get(role)!.results]
          .sort((a, b) => a.rank - b.rank)
          .map((r) => ({ competitorId: r.competitorId, bib: bib.get(r.competitorId)!.bib, name: bib.get(r.competitorId)!.name, role, rank: r.rank, status: r.status, alternateOrder: r.alternateOrder }))
      ),
      marks
    };
  }

  function finalReview(): JudgeReview | null {
    if (state.placements.length === 0) return null;
    const person = new Map(DANCERS.map((d) => [d.id, d]));
    const coupleOf = new Map(state.couples.map((c) => [c.id, c]));
    const placings: Array<{ judgeId: string; coupleId: string; place: number }> = [];
    for (const [judgeId, sheet] of state.finalScores) {
      if (!state.finalSubmitted.has(judgeId)) continue;
      const converted = toOrdinals(Object.fromEntries([...sheet].map(([id, s]) => [id, s.tenths])));
      if (!converted.ok) continue;
      for (const [coupleId, place] of Object.entries(converted.ordinals)) placings.push({ judgeId, coupleId, place });
    }
    return {
      kind: "final",
      judges: FINAL_JUDGES.map((j) => ({ id: j.id, name: j.name, isChief: j.isChief, isYou: j.id === "j-you", isMock: false, counts: true })),
      couples: state.placements.map((p) => {
        const c = coupleOf.get(p.coupleId)!;
        const l = person.get(c.leaderId)!;
        const f = person.get(c.followerId)!;
        return { coupleId: p.coupleId, place: p.place, leaderBib: l.bib, leaderName: l.name, followerBib: f.bib, followerName: f.name };
      }),
      placings
    };
  }

  const checkScore = (tenths: number | null) => {
    if (tenths !== null && (tenths < 0 || tenths > 1000 || !Number.isInteger(tenths))) throw new StoreError("invalid", "Scores run from 0.0 to 100.0.");
  };

  const setScore = (sheet: Map<string, ScoreRow>, id: string, tenths: number | null, changedAt: string) => {
    const existing = sheet.get(id);
    if (existing && existing.clientAt > changedAt) return;
    if (tenths === null) sheet.delete(id);
    else sheet.set(id, { tenths, clientAt: changedAt });
  };

  return {
    progress() {
      return { judged: state.prelimSubmitted.has("j-you:leader"), cutDecided: state.cuts.size === 2, finalJudged: state.finalSubmitted.has("j-you") };
    },

    async load(token) {
      const step = stepOf(token);
      if (!step) return null;
      if (step === "final") return finalView();
      if (step === "chief") return chiefView();
      const judge = judgeFor("judge");
      return { ...baseView(judge, rolesOf(judge.assignment)), round: prelimRound(), heats: heats(), ...ownPrelim(judge.id) };
    },

    async saveScore(token, competitorId, tenths, changedAt) {
      const step = stepFor(token);
      if (step === "final") throw new StoreError("invalid", "This round is not a callback round.");
      const judge = judgeFor(step);
      checkScore(tenths);
      const dancer = DANCERS.find((d) => d.id === competitorId);
      if (!dancer || !scoresRole(judge.assignment, dancer.role)) throw new StoreError("invalid", "That dancer is not on this sheet.");
      if (state.prelimSubmitted.has(`${judge.id}:${dancer.role}`)) throw new StoreError("invalid", "This sheet is already submitted.");
      const sheet = state.prelimScores.get(judge.id) ?? new Map<string, ScoreRow>();
      setScore(sheet, competitorId, tenths, changedAt);
      state.prelimScores.set(judge.id, sheet);
    },

    async submitSheet(token, role) {
      const step = stepFor(token);
      if (step === "final") throw new StoreError("invalid", "This round is not a callback round.");
      const judge = judgeFor(step);
      if (!scoresRole(judge.assignment, role)) throw new StoreError("invalid", "This judge does not score that role.");
      const sheet = state.prelimScores.get(judge.id) ?? new Map<string, ScoreRow>();
      const missing = DANCERS.filter((d) => d.role === role && !sheet.has(d.id)).length;
      if (missing > 0) throw new StoreError("invalid", `${missing} dancers still need a score.`);
      const { ties } = deriveMarks(
        Object.fromEntries([...sheet].filter(([id]) => DANCERS.find((d) => d.id === id)?.role === role).map(([id, s]) => [id, s.tenths])),
        state.yes,
        state.alt
      );
      if (ties.length > 0) throw new StoreError("invalid", "Some equal scores would earn different marks. Change them first.");
      state.prelimSubmitted.add(`${judge.id}:${role}`);
    },

    async setCallbackCounts(token, yes, alternates) {
      if (stepFor(token) !== "chief") throw new StoreError("not_found", "Only the chief judge can do that.");
      if (!Number.isInteger(yes) || !Number.isInteger(alternates) || yes < 0 || alternates < 0) throw new StoreError("invalid", "Counts must be whole numbers.");
      state.yes = yes;
      state.alt = alternates;
    },

    async loadRoundScores(token) {
      return stepOf(token) === "chief" ? roundScores() : null;
    },

    async decideCut(token, role, cut, alternates, results) {
      if (stepFor(token) !== "chief") throw new StoreError("not_found", "Only the chief judge can do that.");
      storeCut(role, cut, alternates, results);
    },

    async saveFinalScore(token, coupleId, tenths, changedAt) {
      if (stepFor(token) !== "final") throw new StoreError("invalid", "This round is not a final.");
      checkScore(tenths);
      if (!state.couples.some((c) => c.id === coupleId)) throw new StoreError("invalid", "That couple is not on this sheet.");
      if (state.finalSubmitted.has("j-you")) throw new StoreError("invalid", "This sheet is already submitted.");
      const sheet = state.finalScores.get("j-you") ?? new Map<string, ScoreRow>();
      setScore(sheet, coupleId, tenths, changedAt);
      state.finalScores.set("j-you", sheet);
    },

    async submitFinalSheet(token) {
      if (stepFor(token) !== "final") throw new StoreError("invalid", "This round is not a final.");
      const sheet = state.finalScores.get("j-you") ?? new Map<string, ScoreRow>();
      const missing = state.couples.filter((c) => !sheet.has(c.id)).length;
      if (missing > 0) throw new StoreError("invalid", `${missing} couples still need a score.`);
      if (new Set([...sheet.values()].map((s) => s.tenths)).size !== sheet.size) throw new StoreError("invalid", "Two couples have the same score. Change one first.");
      state.finalSubmitted.add("j-you");
      publishFinal();
    },

    async loadReview(token) {
      const step = stepOf(token);
      if (!step) return null;
      if (step === "final") return finalReview();
      return callbackReview(judgeFor(step));
    }
  };
}
