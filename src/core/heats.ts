export interface HeatSlot {
  bib: string;
  /** A dancer brought back from an earlier heat to fill the floor. Redancers are not judged. */
  redancer: boolean;
}

export interface Heat {
  /** 1-based. */
  number: number;
  leaders: HeatSlot[];
  followers: HeatSlot[];
}

/** How many dancers of each role are judged in each heat, heat 1 first. */
export interface HeatSizes {
  leaders: number[];
  followers: number[];
}

export type HeatInput = {
  leaders: readonly string[];
  followers: readonly string[];
} & (
  | {
      /** How many heats. Without `sizes`, the split is `defaultHeatSizes`. */
      heatCount: number;
      /** Optional hand-set split, which replaces the even one. Each list has one number per heat and adds up to that role's dancers. */
      sizes?: HeatSizes;
    }
  | {
      /** Dancers per role on the floor at once. The number of heats follows the larger role. */
      maxPerHeat: number;
    }
);

const byBib = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** Splits `total` dancers over `heatCount` heats as evenly as possible, earlier heats taking the extra one: 13 over 2 is 7, 6. */
export function evenSplit(total: number, heatCount: number): number[] {
  const base = Math.floor(total / heatCount);
  const extra = total % heatCount;
  return Array.from({ length: heatCount }, (_, index) => base + (index < extra ? 1 : 0));
}

/**
 * Fills earlier heats up to the larger heat size, the last heat taking the rest: 13 over 2 is 7, 6 and 13 over 3 is
 * 5, 5, 3. Falls back to an even split when filling would leave the last heat empty (9 over 4).
 */
export function fillSplit(total: number, heatCount: number): number[] {
  const full = Math.ceil(total / heatCount);
  const last = total - full * (heatCount - 1);
  if (heatCount === 1 || last < 1) return evenSplit(total, heatCount);
  return [...Array.from({ length: heatCount - 1 }, () => full), last];
}

/**
 * The fewest heats that work when there is more than one heat. Redancers come from the smaller role's other
 * dancers, so no heat can hold more of the larger role than the smaller role has: 5 leaders and 13 followers need
 * at least 3 heats (5, 5, 3 followers). One heat always works, because the emcee rotates dancers by hand.
 */
export function minMultiHeatCount(leaderCount: number, followerCount: number): number {
  const smaller = Math.min(leaderCount, followerCount);
  const larger = Math.max(leaderCount, followerCount);
  if (smaller === 0) return 2;
  return Math.max(2, Math.ceil(larger / smaller));
}

/** Why a number of heats can't work, in plain words, or null when it can. */
export function heatCountProblem(leaderCount: number, followerCount: number, heatCount: number): string | null {
  if (heatCount === 1) return null;
  const min = minMultiHeatCount(leaderCount, followerCount);
  if (heatCount >= min) return null;
  const [smallRole, small, bigRole] = leaderCount <= followerCount ? ["leaders", leaderCount, "followers"] : ["followers", followerCount, "leaders"];
  return `With ${small} ${smallRole}, a heat can hold at most ${small} ${bigRole}, so use 1 heat or at least ${min}.`;
}

/**
 * The default split. The larger role fills the earlier heats (13 over 2 is 7, 6). The smaller role matches the larger
 * role heat by heat until it runs out, so redancers, who have already danced, only appear once it has: 12 leaders
 * against 7, 6 followers is 7, 5, with one redancer in heat 2. With 5 leaders against 5, 5, 3 followers, all 5
 * leaders dance in heat 1 and heats 2 and 3 are all redancers. Use at least `minMultiHeatCount` heats.
 */
export function defaultHeatSizes(leaderCount: number, followerCount: number, heatCount: number): HeatSizes {
  if (heatCount === 1) return { leaders: [leaderCount], followers: [followerCount] };
  const leadersLarger = leaderCount >= followerCount;
  const larger = fillSplit(Math.max(leaderCount, followerCount), heatCount);
  let left = Math.min(leaderCount, followerCount);
  const smaller = larger.map((size) => {
    const take = Math.min(size, left);
    left -= take;
    return take;
  });
  return leadersLarger ? { leaders: larger, followers: smaller } : { leaders: smaller, followers: larger };
}

/**
 * The heat counts worth offering: 1, then 2 up to the larger role divided by 10, rounded up, moved up to the fewest
 * heats that work. 13 and 12 dancers offer 1 or 2 heats; 5 leaders and 13 followers offer 1 or 3.
 */
export function suggestedHeatCounts(leaderCount: number, followerCount: number): number[] {
  const largest = Math.max(leaderCount, followerCount);
  const most = Math.ceil(largest / 10);
  if (most < 2) return [1];
  const from = minMultiHeatCount(leaderCount, followerCount);
  const to = Math.min(largest, Math.max(most, from));
  return [1, ...Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index)];
}

/** Returns what is wrong with a hand-set split, in plain words. An empty list means it can be used. */
export function checkHeatSizes(sizes: HeatSizes, heatCount: number, leaderCount: number, followerCount: number): string[] {
  const problems: string[] = [];
  for (const [role, list, total] of [
    ["leaders", sizes.leaders, leaderCount],
    ["followers", sizes.followers, followerCount]
  ] as const) {
    if (list.length !== heatCount) problems.push(`Give a number of ${role} for each of the ${heatCount} heats.`);
    else if (list.some((size) => !Number.isInteger(size) || size < 0)) problems.push(`Heat sizes for ${role} must be whole numbers, zero or more.`);
    else {
      const sum = list.reduce((a, b) => a + b, 0);
      if (sum !== total) problems.push(`The ${role} add up to ${sum}, but there are ${total}.`);
    }
  }
  if (problems.length === 0 && heatCount > 1) {
    for (const [role, list, otherRole, otherTotal] of [
      ["leaders", sizes.leaders, "followers", followerCount],
      ["followers", sizes.followers, "leaders", leaderCount]
    ] as const) {
      list.forEach((size, index) => {
        if (otherTotal > 0 && size > otherTotal) {
          problems.push(`Heat ${index + 1} has ${size} ${role}, but there are only ${otherTotal} ${otherRole} to dance with them.`);
        }
      });
    }
  }
  return problems;
}

/**
 * Splits sign-ups into heats in bib order, by `defaultHeatSizes` or a hand-set split. In each heat, only the role with fewer dancers is topped up with redancers, to match the
 * other role in that heat. Redancers come from that role's dancers in other heats, chosen by fewest redances
 * so far, then dancers who have already had their own heat, then bib order, so nobody redances twice before everyone else has redanced once. A single heat
 * never gets redancers: the emcee rotates dancers in and out by hand.
 */
export function buildHeats(input: HeatInput): Heat[] {
  const leaders = [...input.leaders].sort(byBib);
  const followers = [...input.followers].sort(byBib);
  const largest = Math.max(leaders.length, followers.length);
  if (largest === 0) return [];

  let heatCount: number;
  let sizes: HeatSizes;
  if ("maxPerHeat" in input) {
    if (!Number.isInteger(input.maxPerHeat) || input.maxPerHeat < 1) {
      throw new RangeError("maxPerHeat must be a whole number, one or more.");
    }
    heatCount = Math.ceil(largest / input.maxPerHeat);
    if (heatCount > 1) heatCount = Math.max(heatCount, minMultiHeatCount(leaders.length, followers.length));
    sizes = defaultHeatSizes(leaders.length, followers.length, heatCount);
  } else {
    heatCount = input.heatCount;
    if (!Number.isInteger(heatCount) || heatCount < 1) throw new RangeError("heatCount must be a whole number, one or more.");
    const countProblem = heatCountProblem(leaders.length, followers.length, heatCount);
    if (countProblem && !input.sizes) throw new RangeError(countProblem);
    sizes = input.sizes ?? defaultHeatSizes(leaders.length, followers.length, heatCount);
    const problems = checkHeatSizes(sizes, heatCount, leaders.length, followers.length);
    if (problems.length > 0) throw new RangeError(problems.join(" "));
  }

  const leaderHeats = cut(leaders, sizes.leaders);
  const followerHeats = cut(followers, sizes.followers);
  const targets = leaderHeats.map((fresh, index) => (heatCount === 1 ? 0 : Math.max(fresh.length, followerHeats[index].length)));

  const leaderSlots = topUp(leaders, leaderHeats, targets);
  const followerSlots = topUp(followers, followerHeats, targets);
  return Array.from({ length: heatCount }, (_, index) => ({
    number: index + 1,
    leaders: leaderSlots[index],
    followers: followerSlots[index]
  }));
}

function cut(sorted: string[], sizes: number[]): string[][] {
  let start = 0;
  return sizes.map((size) => {
    const heat = sorted.slice(start, start + size);
    start += size;
    return heat;
  });
}

function topUp(sorted: string[], heats: string[][], targets: number[]): HeatSlot[][] {
  const redances = new Map<string, number>(sorted.map((bib) => [bib, 0]));
  const homeHeat = new Map<string, number>(heats.flatMap((heat, index) => heat.map((bib) => [bib, index] as const)));
  return heats.map((fresh, index) => {
    const slots: HeatSlot[] = fresh.map((bib) => ({ bib, redancer: false }));
    const needed = targets[index] - fresh.length;
    if (needed <= 0) return slots;
    const freshSet = new Set(fresh);
    const chosen = sorted
      .filter((bib) => !freshSet.has(bib))
      .sort((a, b) => {
        const later = (bib: string) => (homeHeat.get(bib)! > index ? 1 : 0);
        return redances.get(a)! - redances.get(b)! || later(a) - later(b) || byBib(a, b);
      })
      .slice(0, needed);
    for (const bib of chosen) {
      redances.set(bib, redances.get(bib)! + 1);
      slots.push({ bib, redancer: true });
    }
    return slots;
  });
}
