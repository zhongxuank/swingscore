import { expect, test } from "@playwright/test";
import { createOrganiser, liveDisabled, signIn } from "./live";

// Ticket 3 "done when": 70 leaders and 80 followers in 4 heats, with redancers only for the leaders.
test.skip(liveDisabled, "live Supabase test");

const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => String(from + i));

test("organiser enters competitors, a panel and builds prelim heats with redancers", async ({ page }) => {
  test.setTimeout(90_000);
  const organiser = await createOrganiser();
  try {
    await signIn(page, organiser.email);
    await page.getByLabel("New contest name").fill("Newcomer Jack & Jill");
    await page.getByRole("button", { name: "Create contest" }).click();
    await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);

    // 70 leaders written with L, 80 followers as bare bibs with the default role set to followers.
    await page.getByLabel("Paste competitors").fill(range(1, 70).map((bib) => `${bib} L`).join("\n"));
    await page.getByRole("button", { name: "Add 70 competitors" }).click();
    await expect(page.getByText("70 leaders, 0 followers")).toBeVisible();
    await page.getByLabel("Paste competitors").fill(range(101, 80).join("\n"));
    await page.getByLabel("Rows with no role are").selectOption("follower");
    await page.getByRole("button", { name: "Add 80 competitors" }).click();
    await expect(page.getByText("70 leaders, 80 followers")).toBeVisible();

    // A duplicate bib is flagged in the preview, and only the good row can be added.
    await page.getByLabel("Paste competitors").fill("200 L\n5 L");
    await expect(page.getByLabel("Competitors preview")).toContainText("Bib 5 is already used.");
    await expect(page.getByRole("button", { name: "Add 1 competitor" })).toBeEnabled();
    await page.getByLabel("Paste competitors").fill("");
    await expect(page.getByText("70 leaders, 80 followers")).toBeVisible();

    // Judges go on the contest's list once, then the prelim ticks who judges it.
    const judges = page.getByRole("region", { name: "Judges" });
    await judges.getByRole("button", { name: "+ Add new judge" }).click();
    for (const [index, name] of ["Cat", "Lee", "Lou", "Fay", "Flo"].entries()) {
      await page.getByLabel("New judge's name").fill(name);
      await page.getByLabel("New judge's name").press("Enter");
      await expect(judges.getByText(`${index + 1} on the list`)).toBeVisible();
    }
    await page.getByLabel("New judge's name").press("Escape");
    await expect(judges.getByText("5 on the list")).toBeVisible();

    await page.getByRole("button", { name: "+ Add Prelim" }).click();
    const form = page.getByRole("group", { name: "New Prelim" });
    await form.getByLabel("Yes per judge").fill("9");
    await form.getByLabel("Alternates per judge").fill("3");
    const tick = (name: string) => form.getByRole("listitem").filter({ hasText: name }).getByRole("checkbox").first().check();
    await expect(form.getByLabel("Panel problems")).toContainText("Add a chief judge.");
    await tick("Cat");
    await form.getByLabel("Role for Cat").selectOption("chief");
    await tick("Lee");
    await expect(form.getByLabel("Panel problems")).toContainText("Add 2 more judges for followers.");
    for (const name of ["Lou", "Fay", "Flo"]) await tick(name);
    await form.getByLabel("Role for Lou").selectOption("leaders");
    await form.getByLabel("Role for Fay").selectOption("followers");
    await form.getByLabel("Role for Flo").selectOption("followers");
    await expect(form.getByText("Panel is complete.")).toBeVisible();
    await form.getByRole("button", { name: "Add Prelim" }).click();
    await page.getByRole("link", { name: /1\. Prelim/ }).click();
    const panel = page.getByRole("region", { name: "Panel" });
    await expect(panel.getByText("Panel is complete.")).toBeVisible();

    const heats = page.getByRole("region", { name: "Heats" });
    await heats.getByRole("button", { name: /^4 heats/ }).click();
    await heats.getByRole("button", { name: "Save heats" }).click();
    await expect(heats.getByText("4 saved heats.")).toBeVisible();

    const checkHeats = async () => {
      const heat4Leaders = heats.getByRole("list", { name: "Heat 4 leaders" }).getByRole("listitem");
      await expect(heat4Leaders).toHaveCount(20);
      await expect(heat4Leaders.filter({ hasText: "(redancer)" })).toHaveCount(10);
      await expect(heats.getByRole("list", { name: "Heat 4 followers" }).getByRole("listitem")).toHaveCount(20);
      await expect(heats.getByRole("list", { name: "Heat 4 followers" }).getByRole("listitem").filter({ hasText: "(redancer)" })).toHaveCount(0);
      await expect(heats.getByRole("list", { name: "Heat 1 leaders" }).getByRole("listitem").first()).toHaveText("1");
    };
    await checkHeats();

    await page.reload();
    await checkHeats();
    await expect(page.getByRole("region", { name: "Panel" }).getByText("Panel is complete.")).toBeVisible();

    // Removing a competitor marks the heats out of date.
    await page.goto(page.url().replace(/\/rounds\/.*$/, ""));
    await page.getByRole("button", { name: "Remove leader 70" }).click();
    await expect(page.getByText("69 leaders, 80 followers")).toBeVisible();
    await page.getByRole("link", { name: /1\. Prelim/ }).click();
    await expect(page.getByText("Competitors have changed since these heats were saved.")).toBeVisible();
    await page.getByRole("button", { name: /^4 heats/ }).click();
    await page.getByRole("button", { name: "Replace saved heats" }).click();
    await expect(page.getByText("Competitors have changed since")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Heat 4 leaders" }).getByRole("listitem").filter({ hasText: "(redancer)" })).toHaveCount(11);
  } finally {
    await organiser.remove();
  }
});
