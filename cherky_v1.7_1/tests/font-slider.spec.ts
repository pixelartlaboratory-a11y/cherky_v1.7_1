import { expect, test, type Page, type Locator } from "@playwright/test";

/**
 * The text-size slider: the thin pill that drops down under the button bar of a selected card (touch / mouse UI), with its track and its
 * round handle. The "−" and "+" that used to stand at its two ends are gone.
 *
 * The slider only shows in the app's touch / mouse mode (`Engine.touchUi`), which is what a coarse pointer gets — so the test runs with
 * a touch-like device. What is checked: no "−" or "+" is drawn in it; the track runs the whole width of the pill, stopping only the
 * little room the round handle needs to stay inside it; the handle can still be slid, and still catches on the three marked sizes.
 */

const BOOT = () => {
  localStorage.setItem("test:initialized", "1");
  localStorage.setItem("cherky:folder:asked", "1");
  const boards = [{ id: "b0", name: "Quiet notes", updated: Date.now(), cards: 1 }];
  localStorage.setItem("cholo:boards", JSON.stringify(boards));
  localStorage.setItem("cholo:last", "b0");
  localStorage.setItem(
    "cholo:board:b0",
    JSON.stringify({
      cards: [{ id: "c0", x: 700, y: 300, w: 210, h: 90, text: "A thought worth keeping.", fontSize: 17, color: "#E3D1A5" }],
      view: { zoom: 1, panX: 0, panY: 0 },
    }),
  );
};

async function openSlider(page: Page): Promise<Locator> {
  await page.locator('[data-card="c0"]').click();
  const font = page.locator('[data-card-action="font"]');
  await expect(font).toBeVisible();
  await font.click();
  const slider = page.locator('[role="slider"][aria-label="Text size"]');
  await expect(slider).toBeVisible();
  return slider;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(BOOT);
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Board title", exact: true })).toHaveValue("Quiet notes");
});

test("the text-size slider has no “−” or “+” at its ends: nothing but the track and the handle", async ({ page }) => {
  const slider = await openSlider(page);

  // no minus, no plus: not one svg is drawn inside the slider (the track, the dots and the handle are plain divs)
  expect(await slider.locator("svg").count()).toBe(0);

  // the room at the ends is only what the round handle (18 px) needs: 10 px, not the 28 px the "−" and "+" used to take
  const g = await slider.evaluate((el) => {
    const pill = el.getBoundingClientRect();
    const kids = [...(el as HTMLElement).children] as HTMLElement[];
    const track = kids.find((c) => Math.abs(parseFloat(c.style.left) - 10) < 0.01 && Math.abs(parseFloat(c.style.height) - 2) < 0.01);
    return {
      pill: { x: pill.x, width: pill.width, height: pill.height },
      trackLeft: track ? parseFloat(track.style.left) : null,
      trackWidth: track ? track.getBoundingClientRect().width : null,
      handles: kids.filter((c) => Math.abs(parseFloat(c.style.width) - 18) < 0.01).map((c) => c.getBoundingClientRect()),
    };
  });
  expect(g.trackLeft).toBe(10);
  expect(Math.abs(g.trackWidth! + 20 - g.pill.width)).toBeLessThanOrEqual(1.01);
  // the pill is a pill, and the handle lies inside it even at the end of the track
  expect(g.pill.height).toBeGreaterThan(20);
  for (const h of g.handles) {
    expect(h.x).toBeGreaterThanOrEqual(g.pill.x);
    expect(h.x + h.width).toBeLessThanOrEqual(g.pill.x + g.pill.width);
  }
});

test("the handle can still be slid, and still catches on the three marked sizes", async ({ page }) => {
  const slider = await openSlider(page);
  const first = Number(await slider.getAttribute("aria-valuenow"));

  /** where the track and its three marked sizes are, on the screen, right now (the slider goes with its card, and the card grows as its text does) */
  const geometry = () =>
    slider.evaluate((el) => {
      const pill = el.getBoundingClientRect();
      const trackL = pill.x + 10;
      const trackW = pill.width - 20;
      const span = Number(el.getAttribute("aria-valuemax")) - Number(el.getAttribute("aria-valuemin"));
      const dot = (size: number) => trackL + ((size - Number(el.getAttribute("aria-valuemin"))) / span) * trackW;
      return { y: pill.y + pill.height / 2, left: trackL, right: trackL + trackW, dots: [17, 26, 35].map(dot) };
    });

  /** one drag, to this x on the screen */
  const dragTo = async (x: number) => {
    const g = await geometry();
    await page.mouse.move(Math.round(g.right - 6), Math.round(g.y));
    await page.mouse.down();
    await page.mouse.move(Math.round(x), Math.round(g.y), { steps: 8 });
    await page.mouse.up();
    return Number(await slider.getAttribute("aria-valuenow"));
  };

  // (a drag to the very end of the track: the size is the largest there is — the magnetism only holds close to a dot)
  expect(await dragTo((await geometry()).right)).toBeGreaterThan(first);
  // (a drag to the other end: the smallest there is)
  expect(await dragTo((await geometry()).left)).toBe(11);
  // (a drag that stops on one of the three marked sizes is held there — the handle catches the dot)
  const dots = await geometry();
  expect(await dragTo(dots.dots[0])).toBe(17);
  expect(await dragTo(dots.dots[1])).toBe(26);
  expect(await dragTo(dots.dots[2])).toBe(35);
});
