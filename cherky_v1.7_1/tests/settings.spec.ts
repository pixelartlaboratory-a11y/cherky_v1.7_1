import { expect, test, type Locator, type Page } from "@playwright/test";

const preferenceKeys = [
  "airboard:dark",
  "cholo:snap",
  "cholo:grid",
  "cholo:autofocus",
  "cholo:links",
  "cholo:card-color",
  "cholo:sound",
  "cholo:lang",
];

/** the rows of the drop-down, top to bottom */
const ROW_KEYS = ["folders", "lang", "colour", "reset", "sound", "grid"];
const ENGLISH = ["Manage folders", "App language", "Default card colour", "Reset to defaults", "Sound effects", "Show dot grid"];
/** the texts as they were asked for in Farsi (\u200c is the half-space inside a word) */
const FARSI = [
  "مدیریت پوشه\u200cها",
  "زبان برنامه",
  "رنگ پیش\u200cفرض کارت\u200cها",
  "بازگشت به تنظیمات اولیه",
  "افکت\u200cهای صوتی",
  "نمایش شبکه\u200cی نقاط",
];

async function bootstrap(page: Page, preferences: Record<string, string> = {}) {
  await page.addInitScript((prefs) => {
    if (localStorage.getItem("test:initialized")) return;
    localStorage.setItem("test:initialized", "1");
    localStorage.setItem("cherky:folder:asked", "1");
    const names = ["Quiet notes", "Launch ideas", "Reading list"];
    const boards = names.map((name, index) => ({
      id: `test-board-${index}`,
      name,
      updated: Date.now() - index * 86_400_000,
      cards: 1,
    }));
    localStorage.setItem("cholo:boards", JSON.stringify(boards));
    localStorage.setItem("cholo:last", boards[0].id);
    for (const board of boards) {
      localStorage.setItem(`cholo:board:${board.id}`, JSON.stringify({
        cards: [{
          id: `${board.id}-card`,
          x: 220,
          y: 240,
          w: 210,
          h: 90,
          text: `A thought worth keeping in ${board.name}.`,
          fontSize: 17,
          color: "#E3D1A5",
        }],
        view: { zoom: 1, panX: 0, panY: 0 },
      }));
    }
    for (const [key, value] of Object.entries(prefs)) localStorage.setItem(key, value);
  }, preferences);
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Board title", exact: true })).toHaveValue("Quiet notes");
}

async function openArchive(page: Page) {
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.locator(".archive-panel")).toBeVisible();
  await page.waitForTimeout(400);
}

async function openSettings(page: Page) {
  // (the drop-down simply appears: there is no entrance to wait for any more)
  await page.locator('[data-setting="gear"]').click();
  await expect(page.locator("[data-settings-menu]")).toBeVisible();
}

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  expect(bounds).not.toBeNull();
  return bounds!;
}

const near = (a: number, b: number, tolerance = 1.01) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tolerance);

/** the things of the panel that must never move when Settings opens or closes */
async function anchorPositions(page: Page) {
  return Promise.all([
    box(page.locator(".mp-field").first()),
    box(page.locator(".mp-list-heading").first()),
    box(page.locator("[data-row]").first()),
    box(page.locator("[data-signature]")),
  ]);
}

const rowKeysInMenu = (page: Page) => page.locator("[data-settings-menu] > [data-setting]").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.setting));

for (const width of [1440, 768, 390, 320]) {
  test(`the drop-down is a column of search-bar rows that floats without moving the panel at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await bootstrap(page);
    await openArchive(page);

    // the dark / light button is always there, round, with no words — even while Settings is shut
    await expect(page.locator("[data-settings-menu]")).toHaveCount(0);
    const theme = page.locator('[data-setting="theme"]');
    await expect(theme).toBeVisible();
    expect((await theme.innerText()).trim()).toBe("");

    const before = await anchorPositions(page);
    const buttonsBefore = await Promise.all([box(page.locator('[data-setting="gear"]')), box(theme), box(page.getByRole("button", { name: "Archive", exact: true }))]);
    await openSettings(page);
    expect(await anchorPositions(page)).toEqual(before);

    // the rows: the buttons, the thin line, the switches — in this order, with these words
    expect(await rowKeysInMenu(page)).toEqual(ROW_KEYS);
    expect(await page.locator("[data-settings-menu] [data-row-title]").allInnerTexts()).toEqual(ENGLISH);
    await expect(page.locator("[data-settings-menu] [data-settings-divider]")).toHaveCount(1);

    const field = await box(page.locator(".mp-field").first());
    const gear = await box(page.locator('[data-setting="gear"]'));
    const reset = await box(page.locator('[data-setting="reset"]'));
    const sound = await box(page.locator('[data-setting="sound"]'));
    const divider = await box(page.locator("[data-settings-divider]"));
    expect(divider.y).toBeGreaterThan(reset.y + reset.height);
    expect(divider.y + divider.height).toBeLessThan(sound.y);
    expect(divider.height).toBeLessThanOrEqual(1.01);

    // the top button sits exactly where the search bar is (the same place, the same size) — the others follow it down
    const first = await box(page.locator('[data-setting="folders"]'));
    near(first.x, field.x);
    near(first.y, field.y);
    near(first.width, field.width);
    near(first.height, field.height);
    expect(first.y).toBeGreaterThan(gear.y + gear.height);

    let previousBottom = -Infinity;
    const iconRights: number[] = [];
    const iconCentres: number[] = [];
    for (const key of ROW_KEYS) {
      const row = page.locator(`[data-settings-menu] > [data-setting="${key}"]`);
      const r = await box(row);
      // the same left edge, width, height and roundness as the search bar — but no fill of its own: the words, the icon and the line
      // round it are drawn in the light colour, over the dimmed page
      near(r.x, field.x);
      near(r.width, field.width);
      near(r.height, field.height);
      expect(r.x + r.width).toBeLessThanOrEqual(width);
      const radius = await row.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
      expect(radius).toBeGreaterThanOrEqual(r.height / 2);
      await expect(row).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(row).toHaveCSS("color", "rgb(23, 23, 25)");
      await expect(row).toHaveCSS("border-top-color", "rgb(23, 23, 25)");
      expect(r.y).toBeGreaterThan(previousBottom);
      // (the room between two buttons: 16 px, then more again on either side of the thin line)
      if (previousBottom > -Infinity) expect(r.y - previousBottom).toBeGreaterThanOrEqual(16);
      previousBottom = r.y + r.height;

      // the words at the left (aligned left), the icon at the right — on the two switch rows the "icon" is a circle: as wide as the icons
      // above it, standing in the very same box, so that it is exactly under them; ticked when on, empty when off
      const title = row.locator("[data-row-title]");
      const t = await box(title);
      expect(t.x - r.x).toBeLessThanOrEqual(24);
      expect(await title.evaluate((el) => getComputedStyle(el).textAlign)).toBe("left");
      expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      const icon = row.locator("[data-row-icon]");
      const i = await box(icon);
      expect(i.x).toBeGreaterThan(t.x);
      expect(r.x + r.width - (i.x + i.width)).toBeLessThanOrEqual(24);
      iconRights.push(i.x + i.width);
      iconCentres.push(i.x + i.width / 2);
      if (key === "sound" || key === "grid") {
        // (no track and knob any more)
        await expect(row.locator("[data-row-switch]")).toHaveCount(0);
        const circle = row.locator("[data-row-check]");
        await expect(circle).toHaveCount(1);
        const c = await box(circle);
        // a circle: as wide as it is high, fully rounded, 18 px — the width of the icons of the other rows (their svg is 18 px)
        near(c.width, c.height);
        near(c.width, 18);
        expect(await circle.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThanOrEqual(c.width / 2);
        // centred in the icon box, like every icon
        near(c.x + c.width / 2, i.x + i.width / 2);
        near(c.y + c.height / 2, i.y + i.height / 2);
        // (the settings are on at the first visit: ticked — a filled circle with a tick inside it)
        await expect(circle).toHaveAttribute("data-on", "true");
        await expect(circle.locator("[data-row-tick]")).toHaveCount(1);
        await expect(circle).toHaveCSS("background-color", "rgb(23, 23, 25)");
      } else {
        await expect(row.locator("[data-row-switch], [data-row-check]")).toHaveCount(0);
        // (the drawn icons are 18 px wide — the language row's is the letters "EN" in a 24 px box, so it is left out of this)
        if (key !== "lang") near((await box(icon.locator("svg").first())).width, 18);
      }
    }
    // every row's icon (or circle) is in one column: the same right edge and the same centre line, whatever the row holds
    for (const x of iconRights) near(x, iconRights[0]);
    for (const x of iconCentres) near(x, iconCentres[0]);

    // the dark / light button: not one of the rows, round, level with the gear and just at its left — and while the drop-down is open it
    // loses its fill too, so both round buttons are drawn as lines of the light colour like the rows under them
    await expect(page.locator('[role="menu"] [data-setting="theme"]')).toHaveCount(0);
    const th = await box(theme);
    near(th.width, th.height);
    expect(await theme.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThanOrEqual(th.width / 2);
    expect(th.x + th.width).toBeLessThan(gear.x);
    near(th.y + th.height / 2, gear.y + gear.height / 2);
    expect(gear.x - (th.x + th.width)).toBeGreaterThanOrEqual(12);
    expect(gear.x - (th.x + th.width)).toBeLessThanOrEqual(16);
    for (const round of [theme, page.locator('[data-setting="gear"]')]) {
      await expect(round).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(round).toHaveCSS("border-top-color", "rgb(23, 23, 25)");
      await expect(round).toHaveCSS("color", "rgb(23, 23, 25)");
    }
    // …and they did not move when the drop-down opened: only the rows came in below them
    expect(await Promise.all([box(page.locator('[data-setting="gear"]')), box(theme), box(page.getByRole("button", { name: "Archive", exact: true }))])).toEqual(buttonsBefore);
    const archive = await box(page.getByRole("button", { name: "Archive", exact: true }));
    expect(th.x).toBeGreaterThan(archive.x + archive.width);

    // the colour row opens the colours under itself, with nothing drawn around them — no frame, no fill — and nothing else moves
    await page.locator('[data-setting="colour"]').click();
    expect(await anchorPositions(page)).toEqual(before);
    const strip = page.locator("[data-setting-palette]");
    await expect(strip).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(strip).toHaveCSS("border-top-width", "0px");
    const stripBox = await box(strip);
    const colour = await box(page.locator('[data-setting="colour"]'));
    expect(stripBox.y).toBeGreaterThan(colour.y + colour.height);
    near(stripBox.x, field.x);
    near(stripBox.width, field.width);
    const swatches = page.locator("[data-setting-colour], [data-setting-wheel]");
    await expect(swatches).toHaveCount(7);
    for (const swatch of await swatches.all()) {
      const s = await box(swatch);
      expect(s.x).toBeGreaterThanOrEqual(stripBox.x + 1.5);
      expect(s.x + s.width).toBeLessThanOrEqual(stripBox.x + stripBox.width - 1.5);
    }
    await page.locator('[data-setting="colour"]').click();
    await expect(page.locator("[data-setting-palette]")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(page.locator("[data-settings-scrim]")).toHaveCount(0);
    expect(await anchorPositions(page)).toEqual(before);
    await expect(page.locator(".archive-panel")).toBeVisible();
    await expect(theme).toBeVisible();
  });
}

test("the backdrop follows the theme (lighter on the light page, darker on the dark one), is well blurred, prevents click-through, and leaves the dark / light button usable", async ({ page }) => {
  await bootstrap(page);
  await openArchive(page);
  await openSettings(page);
  const scrim = page.locator("[data-settings-scrim]");
  // the light page: the shade is a pale, lighter veil, well blurred — and the rows are drawn in the app's dark colour on it
  await expect(scrim).toHaveCSS("background-color", "rgba(255, 255, 255, 0.49)");
  await expect(scrim).toHaveCSS("backdrop-filter", "blur(6.4px)");
  // …over the PANEL and nothing more: the same left edge, width and height as the archive panel — the rest of the page is not covered
  const panelBox = await box(page.locator(".archive-panel"));
  const scrimBox = await box(scrim);
  near(scrimBox.x, panelBox.x);
  near(scrimBox.y, panelBox.y);
  near(scrimBox.width, panelBox.width);
  near(scrimBox.height, panelBox.height);
  expect(scrimBox.x + scrimBox.width).toBeLessThan(1440 - 100);
  // the page beside the panel (its dimmed board) has no shade and no blur over it: the only full-screen thing there is the catcher, which
  // is not to be seen (and the shade is not what a tap lands on)
  const catcher = page.locator("[data-settings-catcher]");
  await expect(catcher).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(catcher).toHaveCSS("backdrop-filter", "none");
  expect(await box(catcher)).toEqual({ x: 0, y: 0, width: 1440, height: 900 });
  expect(await page.evaluate(([x, y]) => {
    // every element at that point that draws a veil or a blur (the archive's own dimming of the board is not one of ours)
    return document.elementsFromPoint(x, y).filter((el) => el.hasAttribute("data-settings-scrim")).length;
  }, [1400, 450])).toBe(0);
  await expect(page.locator('[data-setting="colour"]')).toHaveCSS("color", "rgb(23, 23, 25)");
  await expect(page.locator("[data-settings-divider]")).toHaveCSS("border-top-color", "rgba(23, 23, 25, 0.5)");

  // the round button beside the gear stays above the shade: it works while the drop-down is open, and the drop-down stays open
  await page.locator('[data-setting="theme"]').click();
  await expect(page.locator("html")).toHaveClass(/dark-ui/);
  // the dark page: the shade is deeper and darker (and just as blurred) — and the rows are drawn in the pale card colour
  await expect(scrim).toHaveCSS("background-color", "rgba(6, 6, 8, 0.51)");
  await expect(scrim).toHaveCSS("backdrop-filter", "blur(6.4px)");
  near((await box(scrim)).width, panelBox.width);
  await expect(page.locator('[data-setting="colour"]')).toHaveCSS("color", "rgb(216, 213, 204)");
  await expect(page.locator("[data-settings-divider]")).toHaveCSS("border-top-color", "rgba(216, 213, 204, 0.5)");
  await expect(page.locator("[data-settings-menu]")).toBeVisible();
  await expect(page.locator('[data-setting="theme"]')).toHaveAttribute("aria-label", "Light mode");

  // a tap on the shade only puts the drop-down away: it does not reach what is behind it (a tap on the empty part of the panel would
  // otherwise put the whole panel away, and a tap on the dimmed board beside it too)
  await page.mouse.click(200, 650);
  await expect(scrim).toHaveCount(0);
  await expect(page.locator("[data-settings-menu]")).toHaveCount(0);
  await expect(page.locator(".archive-panel")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Board title", exact: true })).toHaveValue("Quiet notes");
});

test("the two switch rows keep their frame still — no press-in, no transition — and their circle is ticked when on, empty when off, at once", async ({ page }) => {
  await bootstrap(page);
  await openArchive(page);
  await openSettings(page);
  const scale = (row: Locator) => row.evaluate((el) => {
    const s = getComputedStyle(el).scale;
    return s === "none" ? 1 : parseFloat(s);
  });
  for (const key of ["sound", "grid"]) {
    const row = page.locator(`[data-setting="${key}"]`);
    // (the other rows press in a little and change softly; these two do neither)
    await expect(row).toHaveCSS("transition-duration", "0s");
    const before = await box(row);
    const checked = await row.getAttribute("aria-checked");
    const centre = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    // held down: the frame is exactly as it was
    expect(await scale(row)).toBe(1);
    expect(await box(row)).toEqual(before);
    await page.mouse.up();
    // let go: the setting has turned (on → off), and the frame still has not moved or changed size
    const now = checked === "true" ? "false" : "true";
    await expect(row).toHaveAttribute("aria-checked", now);
    expect(await scale(row)).toBe(1);
    expect(await box(row)).toEqual(before);
    // the circle is empty now — a ring only, no tick, no fill — and it has the same size and place as when it was ticked
    const circle = row.locator("[data-row-check]");
    await expect(circle).toHaveAttribute("data-on", now);
    await expect(circle.locator("[data-row-tick]")).toHaveCount(now === "true" ? 1 : 0);
    await expect(circle).toHaveCSS("background-color", now === "true" ? "rgb(23, 23, 25)" : "rgba(0, 0, 0, 0)");
    await expect(circle).toHaveCSS("transition-duration", "0s");
    near((await box(circle)).width, 18);
    // …and turned on again it is ticked again
    await row.click();
    await expect(row).toHaveAttribute("aria-checked", checked ?? "true");
    await expect(circle.locator("[data-row-tick]")).toHaveCount(checked === "true" ? 1 : 0);
    expect(await box(row)).toEqual(before);
  }
  // …whereas a plain row still presses in, so the difference is real
  const folders = page.locator('[data-setting="lang"]');
  await expect(folders).not.toHaveCSS("transition-duration", "0s");
});

test("the drop-down and its shade are put on the page and taken off it at once: no entrance, no exit", async ({ page }) => {
  await bootstrap(page);
  await openArchive(page);
  await openSettings(page);
  const scrim = page.locator("[data-settings-scrim]");
  const first = page.locator('[data-setting="folders"]');
  // nothing animates its way in: no row drops in, the shade does not fade in, the gear does not turn round
  for (const el of [first, page.locator('[data-setting="grid"]'), scrim, page.locator('[data-setting="gear"] > span')]) {
    await expect(el).toHaveCSS("animation-name", "none");
  }
  expect(await first.evaluate((el) => parseFloat(getComputedStyle(el).animationDuration))).toBe(0);
  expect(await scrim.evaluate((el) => parseFloat(getComputedStyle(el).animationDuration))).toBe(0);

  // put away: it leaves the page at once (nothing is left on it to fade out), and the rows are put back as they were
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-settings-open]")).toHaveAttribute("data-settings-open", "false");
  await expect(scrim).toHaveCount(0);
  await expect(page.locator("[data-settings-menu]")).toHaveCount(0);
  await expect(page.locator("[data-settings-closing]")).toHaveCount(0);

  // opened again straight after, it begins from the rows (no colours left open from before)
  await openSettings(page);
  await expect(page.locator("[data-setting-palette]")).toHaveCount(0);
});

test("dark mode, sound, the grid, and the card colour are remembered after a reload", async ({ page }) => {
  await bootstrap(page);
  await openArchive(page);
  await page.locator('[data-setting="theme"]').click();
  await openSettings(page);
  await page.locator('[data-setting="grid"]').click();
  await page.locator('[data-setting="sound"]').click();
  await expect(page.locator('[data-setting="grid"]')).toHaveAttribute("aria-checked", "false");
  await expect(page.locator('[data-setting="sound"]')).toHaveAttribute("aria-checked", "false");
  await page.locator('[data-setting="colour"]').click();
  await page.locator('[data-setting-colour="#756052"]').click();
  // (a colour of the usual row puts the colours away)
  await expect(page.locator("[data-setting-palette]")).toHaveCount(0);
  await expect(page.locator('[data-setting="colour"] svg')).toHaveAttribute("fill", "#756052");
  await page.reload();
  await openArchive(page);
  await expect(page.locator("html")).toHaveClass(/dark-ui/);
  await expect(page.locator('[data-setting="theme"]')).toHaveAttribute("aria-label", "Light mode");
  await openSettings(page);
  await expect(page.locator('[data-setting="grid"]')).toHaveAttribute("aria-checked", "false");
  await expect(page.locator('[data-setting="sound"]')).toHaveAttribute("aria-checked", "false");
  await expect(page.locator('[data-setting="colour"] svg')).toHaveAttribute("fill", "#756052");
});

for (const color of ["#756052", "#3478E0"]) {
  test(`one tap on "Reset to defaults" restores everything, including ${color}, without losing boards`, async ({ page }) => {
    await bootstrap(page, {
      "airboard:dark": "1",
      "cholo:grid": "0",
      "cholo:snap": "0",
      "cholo:autofocus": "0",
      "cholo:links": "0",
      "cholo:card-color": color,
      "cholo:sound": "0",
    });
    await openArchive(page);
    await openSettings(page);
    await expect(page.locator('[data-setting="grid"]')).toHaveAttribute("aria-checked", "false");
    await expect(page.locator('[data-setting="sound"]')).toHaveAttribute("aria-checked", "false");
    await page.locator('[data-setting="lang"]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", "fa");
    await page.locator('[data-setting="reset"]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).not.toHaveClass(/dark-ui/);
    await expect(page.locator('[data-setting="theme"]')).toHaveAttribute("aria-label", "Dark mode");
    await expect(page.locator('[data-setting="grid"]')).toHaveAttribute("aria-checked", "true");
    await expect(page.locator('[data-setting="sound"]')).toHaveAttribute("aria-checked", "true");
    await expect(page.locator('[data-setting="colour"] svg')).toHaveAttribute("fill", "#D8D5CC");
    // (the tick says it was done; the drop-down stays open)
    await expect(page.locator('[data-setting="reset"]')).toHaveAttribute("data-done", "true");
    await expect(page.locator("[data-settings-menu]")).toBeVisible();
    expect(await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), preferenceKeys)).toEqual(preferenceKeys.map(() => null));
    await expect(page.locator("[data-row]")).toHaveCount(3);
    expect(await page.evaluate(() => {
      const board = JSON.parse(localStorage.getItem("cholo:board:test-board-0")!);
      return { text: board.cards[0].text, color: board.cards[0].color };
    })).toEqual({ text: "A thought worth keeping in Quiet notes.", color: "#E3D1A5" });

    // a card made now is in the first-visit colour; the card that was there keeps its own
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(page.locator(".archive-panel")).toHaveCount(0);
    await page.mouse.dblclick(900, 450, { delay: 80 });
    await expect(page.locator("[data-card]")).toHaveCount(2);
    await expect(page.locator('[data-card="test-board-0-card"] > div > div').first()).toHaveCSS("background-color", "rgb(227, 209, 165)");
    await expect(page.locator('[data-card]:not([data-card="test-board-0-card"]) > div > div').first()).toHaveCSS("background-color", "rgb(216, 213, 204)");

    await page.reload();
    await openArchive(page);
    await openSettings(page);
    await expect(page.locator('[data-setting="colour"] svg')).toHaveAttribute("fill", "#D8D5CC");
    await expect(page.locator('[data-setting="grid"]')).toHaveAttribute("aria-checked", "true");
    await expect(page.locator('[data-setting="sound"]')).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("html")).not.toHaveClass(/dark-ui/);
  });
}

test("the bright colours can be chosen from the strip and stay within the frame on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await bootstrap(page);
  await openArchive(page);
  await openSettings(page);
  await page.locator('[data-setting="colour"]').click();
  await page.locator("[data-setting-wheel]").click();
  const blue = page.locator('[data-setting-colour="#3478E0"]');
  await blue.click();
  await expect(blue).toHaveAttribute("aria-checked", "true");
  // (a bright colour keeps the strip open, to be tried one after another)
  await expect(page.locator("[data-setting-palette]")).toBeVisible();
  await expect(page.locator('[data-setting="colour"] svg')).toHaveAttribute("fill", "#3478E0");
  await expect(page.locator('[data-setting="sound"]')).toBeVisible();
  await expect(page.locator('[data-setting="grid"]')).toBeVisible();
  await page.locator('[data-setting="reset"]').click();
  await expect(page.locator('[data-setting="colour"] svg')).toHaveAttribute("fill", "#D8D5CC");
  await expect(page.locator("[data-setting-palette]")).toHaveCount(0);
});

test("in Farsi the rows carry the requested words, in order, with the words still at the left and the icons at the right", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await bootstrap(page);
  await openArchive(page);
  await openSettings(page);
  await page.locator('[data-setting="lang"]').click();
  await expect(page.locator(".archive-panel")).toHaveAttribute("dir", "rtl");
  expect(await page.locator("[data-settings-menu] [data-row-title]").allInnerTexts()).toEqual(FARSI);
  expect(await rowKeysInMenu(page)).toEqual(ROW_KEYS);
  for (const key of ROW_KEYS) {
    const row = page.locator(`[data-settings-menu] > [data-setting="${key}"]`);
    const title = row.locator("[data-row-title]");
    const r = await box(row);
    const t = await box(title);
    // (the words are not cut off, they begin at the left edge, and the icon — or, on the two switch rows, the switch that has taken its
    // place — is at the right edge: whatever the language reads)
    expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(t.x - r.x).toBeLessThanOrEqual(24);
    const end = await box(row.locator("[data-row-icon]"));
    expect(end.x).toBeGreaterThan(t.x);
    expect(r.x + r.width - (end.x + end.width)).toBeLessThanOrEqual(24);
  }
  // (the round buttons keep their places too: the dark / light button at the left of the gear)
  const gear = await box(page.locator('[data-setting="gear"]'));
  const theme = await box(page.locator('[data-setting="theme"]'));
  expect(theme.x + theme.width).toBeLessThan(gear.x);
});

test("Manage folders opens the folder page and closes only the settings overlay", async ({ page }) => {
  await bootstrap(page);
  await openArchive(page);
  await openSettings(page);
  await page.locator('[data-setting="folders"]').click();
  await expect(page.locator("[data-folder-page]")).toBeVisible();
  await expect(page.locator("[data-settings-scrim]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await expect(page.locator(".archive-panel")).toBeVisible();
});

test("a minute of quiet puts the drop-down away (and a touch in between starts the count again), and the panel does not move", async ({ page }) => {
  await page.clock.install();
  await bootstrap(page);
  await openArchive(page);
  const before = await anchorPositions(page);
  await openSettings(page);

  // the old limit was five seconds: it is a full minute now, so it is still there well after that has passed
  await page.clock.fastForward(7000);
  await expect(page.locator("[data-settings-scrim]")).toHaveCount(1);
  await expect(page.locator("[data-settings-menu]")).toHaveCount(1);

  // …and a touch while it is open starts the count again
  await page.locator('[data-setting="sound"]').click();
  await page.clock.fastForward(30_000);
  await expect(page.locator("[data-settings-menu]")).toHaveCount(1);
  await page.clock.fastForward(32_000);
  await expect(page.locator("[data-settings-scrim]")).toHaveCount(0);
  await expect(page.locator("[data-settings-menu]")).toHaveCount(0);
  expect(await anchorPositions(page)).toEqual(before);
});

test("a tap anywhere that is not one of the drop-down's own buttons puts it away", async ({ page }) => {
  await bootstrap(page);
  await openArchive(page);
  await openSettings(page);
  await expect(page.locator(".archive-panel")).toBeVisible();

  // the board, the dimmed part of the panel, the empty corner — and the round button of the corner of the page, which sits above the
  // shade: whatever is tapped that is not the drop-down's own gear, theme button, rows or colours, the drop-down goes
  for (const [x, y] of [[900, 600], [120, 650], [20, 850], [70, 300]]) {
    await page.mouse.click(x, y);
    await expect(page.locator("[data-settings-menu]")).toHaveCount(0);
    await expect(page.locator(".archive-panel")).toBeVisible();
    await page.locator('[data-setting="gear"]').click();
    await expect(page.locator("[data-settings-menu]")).toBeVisible();
  }

  // a tap on one of the rows (the switches, the colours) keeps it open
  await page.locator('[data-setting="sound"]').click();
  await expect(page.locator("[data-settings-menu]")).toHaveCount(1);
  await page.locator('[data-setting="colour"]').click();
  await page.locator('[data-setting-colour="#F3F0E8"]').click();
  await expect(page.locator("[data-settings-menu]")).toHaveCount(1);
});

test("first-visit folder setup and skipping to the board still work, and the drop-down is there", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-folder-page]")).toBeVisible();
  await page.locator("[data-skip]").click();
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await openArchive(page);
  await expect(page.getByRole("textbox", { name: "Search cards", exact: true })).toBeVisible();
  await openSettings(page);
  expect(await rowKeysInMenu(page)).toEqual(ROW_KEYS);
});
