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
      /** How many heats. Each role is split as evenly as it goes, earlier heats taking the extra dancer. */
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

/** The heat counts worth offering: 1 up to the larger role divided by 10, rounded up. 13 and 12 dancers offer 1 or 2 heats. */
export function suggestedHeatCounts(leaderCount: number, followerCount: number): number[] {
  const largest = Math.max(leaderCount, followerCount);
  const most = Math.max(1, Math.ceil(largest / 10));
  return Array.from({ length: most }, (_, index) => index + 1);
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
  return problems;
}

/**
 * Splits sign-ups into heats in bib order. Each role is split as evenly as it goes over the heats (or by a
 * hand-set split). In each heat, only the role with fewer dancers is topped up with redancers, to match the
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
    sizes = { leaders: evenSplit(leaders.length, heatCount), followers: evenSplit(followers.length, heatCount) };
  } else {
    heatCount = input.heatCount;
    if (!Number.isInteger(heatCount) || heatCount < 1) throw new RangeError("heatCount must be a whole number, one or more.");
    sizes = input.sizes ?? { leaders: evenSplit(leaders.length, heatCount), followers: evenSplit(followers.length, heatCount) };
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
