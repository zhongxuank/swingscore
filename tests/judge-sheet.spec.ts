import { expect, test, type Page } from "@playwright/test";
import { createOrganiser, liveDisabled, signIn } from "./live";

/*
 * Ticket 4: a link opens only its own round and role; a wrong token shows nothing.
 * Ticket 5: double-tap scoring with heat and overall views, autosave, offline queue and submit.
 */
test.skip(liveDisabled, "live Supabase test");

async function setUpRound() {
  const organiser = await createOrganiser();
  const store = await organiser.store();
  const contest = await store.createContest("Novice Jack & Jill");
  const round = await store.addRound(contest.id, "prelim");
  await store.updateRoundSettings(round.id, { yesCount: 1, altCount: 1, maxPerHeat: 2 });
  await store.addCompetitors(contest.id, [
    { bib: "1", role: "leader" },
    { bib: "2", role: "leader" },
    { bib: "3", role: "leader" },
    { bib: "101", role: "follower", name: "Bo" }
  ]);
  // Written out by hand, so the sheet has a leader redancer whatever the default heat split does.
  const slot = (bib: string, redancer = false) => ({ bib, redancer });
  await store.saveHeats(round.id, [
    { number: 1, leaders: [slot("1"), slot("2")], followers: [slot("101")] },
    { number: 2, leaders: [slot("3"), slot("1", true)], followers: [] }
  ]);
  const lee = await store.addJudge(round.id, { name: "Lee", assignment: "leaders" });
  const cat = await store.addJudge(round.id, { name: "Cat", assignment: "both", isChief: true });
  return { organiser, store, contest, round, lee, cat };
}

async function doubleTapAt(page: Page, bib: string, fraction: number) {
  const track = page.getByTestId(`track-${bib}`);
  const box = (await track.boundingBox())!;
  await track.dblclick({ position: { x: box.width * fraction, y: box.height / 2 } });
}

test("organiser makes a judge link, and a wrong link shows nothing", async ({ page, browser }) => {
  const { organiser, contest, round } = await setUpRound();
  try {
    await signIn(page, organiser.email, `/contests/${contest.id}/rounds/${round.id}`);
    const links = page.getByRole("region", { name: "Private links" });
    await links.getByRole("button", { name: "Make link for Lee" }).click();
    const url = await links.getByRole("textbox", { name: "Link for Lee" }).inputValue();
    expect(url).toMatch(/\/l\/[A-Za-z0-9_-]{43}$/);

    const judge = await (await browser.newContext()).newPage();
    await judge.goto(url);
    await expect(judge.getByRole("heading", { name: "Judge: Lee" })).toBeVisible();
    await expect(judge.getByLabel("Bib 101")).toHaveCount(0);

    await judge.goto(`${url.slice(0, -2)}xx`);
    await expect(judge.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();

    // Making a new link stops the old one.
    await links.getByRole("button", { name: "Make new link for Lee" }).click();
    await expect(links.getByRole("textbox", { name: "Link for Lee" })).not.toHaveValue(url);
    await judge.goto(url);
    await expect(judge.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
  } finally {
    await organiser.remove();
  }
});

test("judge scores by double tap, keeps scoring offline, and submits", async ({ browser }) => {
  const { organiser, store, round, lee } = await setUpRound();
  try {
    const { token } = await store.createAccessLink(round.id, { kind: "judge", judgeId: lee.id });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`/l/${token}`);
    await expect(page.getByRole("status")).toHaveText("All saved");

    // Heat 1 has bibs 1 and 2. Double tap sets a score near the tap; a double tap elsewhere replaces it.
    await doubleTapAt(page, "1", 0.9);
    await expect(page.getByTestId("score-1")).toHaveText(/^(8[5-9]|9[0-5])\.\d$/);
    await doubleTapAt(page, "1", 0.5);
    await expect(page.getByTestId("score-1")).toHaveText(/^(4[5-9]|5[0-5])\.\d$/);
    await doubleTapAt(page, "1", 0.9);
    await expect(page.getByTestId("score-1")).toHaveText(/^(8[5-9]|9[0-5])\.\d$/);
    const slider = page.getByRole("slider", { name: "Score for bib 1" });
    const before1 = Number(await page.getByTestId("score-1").textContent());
    await slider.focus();
    await slider.press("ArrowRight");
    await expect(page.getByTestId("score-1")).toHaveText((before1 + 0.1).toFixed(1));
    await slider.press("ArrowLeft");
    await expect(page.getByTestId("score-1")).toHaveText(before1.toFixed(1));
    await doubleTapAt(page, "2", 0.6);
    await expect(page.getByRole("status")).toHaveText("All saved");

    // Heat 2: bib 3 plus bib 1 as a redancer, who cannot be scored here.
    await page.getByRole("button", { name: "Heat 2", exact: true }).click();
    await expect(page.getByLabel("Bib 1, redancer")).toContainText("scored in heat 1");
    await expect(page.getByTestId("track-1")).toHaveCount(0);

    // Lose the connection, keep scoring, reload offline-saved state, then reconnect.
    await context.setOffline(true);
    await doubleTapAt(page, "3", 0.3);
    await expect(page.getByRole("status")).toHaveText(/Offline · 1 waiting/);
    await context.setOffline(false);
    await expect(page.getByRole("status")).toHaveText("All saved", { timeout: 20_000 });

    const before = (await page.getByTestId("score-3").textContent())!;
    await page.reload();
    await page.getByRole("button", { name: "Heat 2", exact: true }).click();
    await expect(page.getByTestId("score-3")).toHaveText(before);

    // Overall view ranks everyone once.
    await page.getByRole("button", { name: "Overall" }).click();
    await expect(page.getByRole("list", { name: "Leaders sheet" }).getByRole("listitem")).toHaveCount(3);
    await expect(page.getByRole("list", { name: "Leaders sheet" }).getByRole("listitem").first()).toHaveAttribute("aria-label", "Bib 1");
    // Ranked puts the highest first (bib 1 holds about 90, bib 2 about 60, bib 3 about 30).
    await page.getByRole("button", { name: "Ranked by score" }).click();
    await expect(page.getByRole("list", { name: "Leaders sheet" }).getByRole("listitem").first()).toHaveAttribute("aria-label", "Bib 1");
    await expect(page.getByRole("list", { name: "Leaders sheet" }).getByRole("listitem").last()).toHaveAttribute("aria-label", "Bib 3");

    await page.getByRole("button", { name: "Submit leaders" }).click();
    await page.getByRole("button", { name: "Tap again to submit leaders" }).click();
    await expect(page.getByText("Leaders submitted.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Leaders submitted.")).toBeVisible();
    // Locked: keys and gestures change nothing, and there is no Clear button.
    const locked = page.getByRole("slider", { name: "Score for bib 1" });
    const lockedScore = (await page.getByTestId("score-1").textContent())!;
    await locked.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Delete");
    const box = (await page.getByTestId("track-1").boundingBox())!;
    await page.mouse.dblclick(box.x + box.width * 0.2, box.y + box.height / 2);
    await expect(page.getByTestId("score-1")).toHaveText(lockedScore);
    await expect(page.getByRole("button", { name: "Clear 1" })).toHaveCount(0);
  } finally {
    await organiser.remove();
  }
});

test("offline scores made before a reload still reach the database after reconnecting", async ({ browser }) => {
  const { organiser, store, round, cat } = await setUpRound();
  try {
    const { token } = await store.createAccessLink(round.id, { kind: "judge", judgeId: cat.id });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`/l/${token}`);
    await expect(page.getByRole("list", { name: "Leaders sheet" })).toBeVisible();
    await context.setOffline(true);
    await doubleTapAt(page, "1", 0.8);
    await doubleTapAt(page, "2", 0.4);
    await expect(page.getByRole("status")).toHaveText(/Offline · 2 waiting/);

    // A fresh page in the same browser picks the waiting scores back up.
    await context.setOffline(false);
    const again = await context.newPage();
    await page.close();
    await again.goto(`/l/${token}`);
    await expect(again.getByRole("status")).toHaveText("All saved", { timeout: 20_000 });
    await again.reload();
    await expect(again.getByTestId("score-1")).not.toHaveText("–");
    await expect(again.getByTestId("score-2")).not.toHaveText("–");
  } finally {
    await organiser.remove();
  }
});

test("sort by score, long press then drag fine-adjusts, and Clear removes a score", async ({ browser }) => {
  const { organiser, store, round, lee } = await setUpRound();
  try {
    const { token } = await store.createAccessLink(round.id, { kind: "judge", judgeId: lee.id });
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/l/${token}`);
    await page.getByRole("button", { name: "Overall" }).click();
    await doubleTapAt(page, "1", 0.3);
    await doubleTapAt(page, "2", 0.8);
    const items = page.getByRole("list", { name: "Leaders sheet" }).getByRole("listitem");
    await expect(items.first()).toHaveAttribute("aria-label", "Bib 1");
    await page.getByRole("button", { name: "Ranked by score" }).click();
    await expect(items.first()).toHaveAttribute("aria-label", "Bib 2");
    await expect(items.last()).toHaveAttribute("aria-label", "Bib 3");

    // To do shows only the unscored row.
    await page.getByRole("button", { name: "To do" }).click();
    await expect(items).toHaveCount(1);
    await expect(items.first()).toHaveAttribute("aria-label", "Bib 3");
    await page.getByRole("button", { name: "Ranked by score" }).click();

    // Long press on bib 2, then drag 60px right: +1.0 at 6px per 0.1.
    const before = Number(await page.getByTestId("score-2").textContent());
    const box = (await page.getByTestId("track-2").boundingBox())!;
    const y = box.y + box.height / 2;
    const x = box.x + box.width * 0.3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.move(x + 30, y, { steps: 5 });
    await page.mouse.move(x + 60, y, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByTestId("score-2")).toHaveText((before + 1).toFixed(1));
    await expect(page.getByRole("status")).toHaveText("All saved");

    // The Clear button stays after an adjustment; tapping it clears the score.
    await page.getByRole("button", { name: "Clear 2" }).click();
    await expect(page.getByTestId("score-2")).toHaveText("–");
    await expect(page.getByRole("button", { name: "Clear 2" })).toHaveCount(0);

    // A long press on an unscored row does nothing.
    const unscored = (await page.getByTestId("track-3").boundingBox())!;
    await page.mouse.move(unscored.x + 100, unscored.y + 20);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await expect(page.getByTestId("score-3")).toHaveText("–");
  } finally {
    await organiser.remove();
  }
});

test("chief judge sees leaders and followers side by side on a wide screen, and a Names toggle", async ({ browser }) => {
  const { organiser, store, round, cat } = await setUpRound();
  try {
    const { token } = await store.createAccessLink(round.id, { kind: "judge", judgeId: cat.id });
    const context = await browser.newContext({ viewport: { width: 1000, height: 600 }, hasTouch: false, isMobile: false });
    const page = await context.newPage();
    await page.goto(`/l/${token}`);
    await expect(page.getByRole("list", { name: "Leaders sheet" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Followers sheet" })).toBeVisible();
    // Judge links currently carry no names (the database function returns them to emcee links only), so only the bib shows.
    await expect(page.getByRole("listitem", { name: "Bib 101" })).toContainText("101");
    await expect(page.getByRole("button", { name: "Submit leaders" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit followers" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Names" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Names" }).click();
    await expect(page.getByRole("button", { name: "Names" })).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Leaders only" }).click();
    await expect(page.getByRole("list", { name: "Followers sheet" })).toHaveCount(0);
  } finally {
    await organiser.remove();
  }
});
