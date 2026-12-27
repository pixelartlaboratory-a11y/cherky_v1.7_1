import { expect, test, type Page } from "@playwright/test";

/**
 * "Create a new folder" and the .md files in the linked folder.
 *
 * The device's own folder chooser cannot be driven from a test, so `window.showDirectoryPicker` is replaced by a stand-in that hands out a
 * REAL directory handle — a folder called "Documents" inside the browser's private file system. Everything after the choice (making the
 * new folder inside it, linking it, remembering it, writing the files) is the app's own code, working on real directory handles.
 */

type Scenario = "filled" | "empty" | "native" | "locking";

/** the three boards the person already has before the folder is linked */
const BOARDS = ["Quiet notes", "Launch ideas", "Reading list"];

async function bootstrap(page: Page, scenario: Scenario, { asked = false } = {}) {
  await page.addInitScript(
    ([kind, names, askedAlready]) => {
      const w = window as unknown as Record<string, unknown>;
      if (!localStorage.getItem("test:initialized")) {
        localStorage.setItem("test:initialized", "1");
        if (askedAlready) localStorage.setItem("cherky:folder:asked", "1");
        const boards = (names as string[]).map((name, index) => ({ id: `test-board-${index}`, name, updated: Date.now() - index * 86_400_000, cards: 1 }));
        localStorage.setItem("cholo:boards", JSON.stringify(boards));
        localStorage.setItem("cholo:last", boards[0].id);
        for (const board of boards) {
          localStorage.setItem(
            `cholo:board:${board.id}`,
            JSON.stringify({
              cards: [{ id: `${board.id}-card`, x: 220, y: 240, w: 210, h: 90, text: `A thought worth keeping in ${board.name}.`, fontSize: 17, color: "#E3D1A5" }],
              view: { zoom: 1, panX: 0, panY: 0 },
            }),
          );
        }
      }
      if (kind === "native") {
        // an app shell's bridge, kept in memory: what it was asked for is in __calls, the files it was given are in __store
        const store: Record<string, string> = (w.__store as Record<string, string>) ?? {};
        const calls: string[] = (w.__calls as string[]) ?? [];
        w.__store = store;
        w.__calls = calls;
        w.CherkyFS = {
          pickFolder: async () => (calls.push("pick"), { ok: true, token: "picked", name: "Picked" }),
          createFolder: async (name: string) => (calls.push(`create:${name}`), { ok: true, token: "made", name }),
          openFolder: async (token: string) => ({ ok: true, name: token === "made" ? "cherky" : "Picked" }),
          list: async () => ({ ok: true, files: Object.entries(store).map(([name, text]) => ({ name, text })) }),
          write: async (_token: string, name: string, text: string) => ((store[name] = text), { ok: true }),
        };
        return;
      }
      // the chooser: "Documents" is the place the person picks — empty, or with a note of their own in it
      w.showDirectoryPicker = async () => {
        const root = await navigator.storage.getDirectory();
        const place = await root.getDirectoryHandle("Documents", { create: true });
        if (kind === "filled") {
          const w2 = await (await place.getFileHandle("keep.txt", { create: true })).createWritable();
          await w2.write("mine");
          await w2.close();
        }
        if (kind !== "locking") return place;
        // "locking": the same folder, but the browser can be made to take its permission away (window.__locked) and give it back again —
        // as Chrome does for a folder after the browser has been closed and opened again
        const lockable = (h: FileSystemDirectoryHandle): FileSystemDirectoryHandle =>
          new Proxy(h, {
            get(target, key) {
              if (key === "queryPermission") return async () => ((w.__locked as boolean) ? "prompt" : "granted");
              if (key === "requestPermission") return async () => ((w.__locked as boolean) ? "denied" : "granted");
              if (key === "getDirectoryHandle") return async (...a: [string, FileSystemGetDirectoryOptions?]) => lockable(await target.getDirectoryHandle(...a));
              const v = (target as unknown as Record<string | symbol, unknown>)[key];
              return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
            },
          });
        return lockable(place);
      };
    },
    [scenario, BOARDS, asked] as const,
  );
  await page.goto("/");
}

/** what is in a folder of the private file system: file name → its text (a sub-folder → null) */
async function listDir(page: Page, ...path: string[]): Promise<Record<string, string | null>> {
  return page.evaluate(async (p) => {
    try {
      let d = await navigator.storage.getDirectory();
      for (const seg of p) d = await d.getDirectoryHandle(seg);
      const out: Record<string, string | null> = {};
      for await (const e of (d as unknown as { values(): AsyncIterable<{ name: string; kind: string; getFile(): Promise<File> }> }).values()) {
        out[e.name] = e.kind === "file" ? await (await e.getFile()).text() : null;
      }
      return out;
    } catch {
      return {};
    }
  }, path);
}

const names = (page: Page, ...path: string[]) => listDir(page, ...path).then((d) => Object.keys(d).sort());

async function openFolderPage(page: Page) {
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.locator(".archive-panel")).toBeVisible();
  await page.waitForTimeout(400);
  await page.locator('[data-setting="gear"]').click();
  await page.locator('[data-setting="folders"]').click();
  await expect(page.locator("[data-folder-page]")).toBeVisible();
}

const titleBox = (page: Page) => page.getByRole("textbox", { name: "Board title", exact: true });

test("Create a new folder makes a NEW folder inside the chosen place, links it, and writes every board there as a .md file", async ({ page }) => {
  await bootstrap(page, "filled");
  await expect(page.locator("[data-folder-page]")).toBeVisible();
  // (a few quiet words say what the button does)
  await expect(page.locator("[data-folder-hint]")).toContainText("Pick a place on your device");

  await page.locator("[data-create-folder]").click();
  // what was done is told on the page for a moment (the new folder's name) — and then the page gives way to the new board
  await expect(page.locator("[data-folder-page] [role=status]")).toContainText("Folder “cherky” created and linked — your boards are saved there as .md files.");
  await expect(page.locator("[data-folder-name]")).toHaveText("cherky");
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);

  // the person's own file is untouched, and a new folder stands beside it
  await expect.poll(() => names(page, "Documents")).toEqual(["cherky", "keep.txt"]);
  expect((await listDir(page, "Documents"))["keep.txt"]).toBe("mine");
  // …with every board in it as its own .md file
  await expect.poll(() => names(page, "Documents", "cherky")).toEqual(["Launch ideas.md", "Quiet notes.md", "Reading list.md"]);

  // a plain Markdown file — it reads without the app: a front-matter block, the title, the text of the card
  const quiet = (await listDir(page, "Documents", "cherky"))["Quiet notes.md"]!;
  expect(quiet).toMatch(/^---\napp: cherky\n/);
  expect(quiet).toContain('title: "Quiet notes"');
  expect(quiet).toContain("# Quiet notes");
  expect(quiet).toContain("A thought worth keeping in Quiet notes.");
});

test("a chosen folder that is still empty (made in the chooser) is the new folder as it is — nothing is made inside it", async ({ page }) => {
  await bootstrap(page, "empty");
  await page.locator("[data-create-folder]").click();
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await expect.poll(() => names(page, "Documents")).toEqual(["Launch ideas.md", "Quiet notes.md", "Reading list.md"]);
});

test("a board made afterwards gets its own .md file — with its cards, its title, and the new name when it is renamed", async ({ page }) => {
  await bootstrap(page, "filled");
  await page.locator("[data-create-folder]").click();
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await expect.poll(() => names(page, "Documents", "cherky")).toHaveLength(3);

  // a new, untouched board is not worth a file; naming it and writing a card is
  await titleBox(page).fill("My trip");
  await titleBox(page).press("Enter");
  await page.mouse.dblclick(760, 520);
  await page.keyboard.type("Pack the tent");
  await expect.poll(async () => (await listDir(page, "Documents", "cherky"))["My trip.md"] ?? "", { timeout: 5000 }).toContain("Pack the tent");
  const trip = (await listDir(page, "Documents", "cherky"))["My trip.md"]!;
  expect(trip).toContain("# My trip");

  // renamed: the same file carries the new name (the old one is not left behind)
  await page.keyboard.press("Escape");
  await titleBox(page).fill("Our trip");
  await titleBox(page).press("Enter");
  await expect.poll(() => names(page, "Documents", "cherky"), { timeout: 5000 }).toEqual(["Launch ideas.md", "Our trip.md", "Quiet notes.md", "Reading list.md"]);
  expect((await listDir(page, "Documents", "cherky"))["Our trip.md"]).toContain("Pack the tent");
});

test("the folder is remembered: after a reload it is still linked, and boards are still written to it", async ({ page }) => {
  await bootstrap(page, "filled");
  await page.locator("[data-create-folder]").click();
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await expect.poll(() => names(page, "Documents", "cherky")).toHaveLength(3);

  await page.reload();
  await expect(titleBox(page)).toBeVisible();
  await openFolderPage(page);
  await expect(page.locator("[data-folder-name]")).toHaveText("cherky");
  await page.locator("[data-skip]").click(); // ("Back to the board")
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  // (the archive panel the page was opened from is shut again, so that the board can be written on)
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.locator(".archive-panel")).toHaveCount(0);

  await titleBox(page).fill("After the reload");
  await titleBox(page).press("Enter");
  await page.mouse.dblclick(760, 520);
  await page.keyboard.type("Still saved");
  await expect.poll(async () => (await listDir(page, "Documents", "cherky"))["After the reload.md"] ?? "", { timeout: 5000 }).toContain("Still saved");
});

test("a change made just before the page is put away is written at once, not lost to the half-second wait", async ({ page }) => {
  await bootstrap(page, "filled");
  await page.locator("[data-create-folder]").click();
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await expect.poll(() => names(page, "Documents", "cherky")).toHaveLength(3);

  await titleBox(page).fill("Last words");
  await titleBox(page).press("Enter");
  // (the files are written 0.6 s after a change: the page is closed inside that moment)
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(async () => (await names(page, "Documents", "cherky")).includes("Last words.md"), { timeout: 450 }).toBe(true);
});

test("in an app shell with a bridge, Create a new folder asks the shell to MAKE the folder (and not merely to pick one)", async ({ page }) => {
  await bootstrap(page, "native");
  await page.locator("[data-create-folder]").click();
  await expect(page.locator("[data-folder-page] [role=status]")).toContainText("Folder “cherky” created and linked");
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => Object.keys((window as unknown as { __store: Record<string, string> }).__store).sort())).toEqual(["Launch ideas.md", "Quiet notes.md", "Reading list.md"]);
  expect(await page.evaluate(() => (window as unknown as { __calls: string[] }).__calls)).toEqual(["create:cherky"]);
});

test("Link an existing folder still loads the boards that are in it", async ({ page }) => {
  await bootstrap(page, "filled", { asked: false });
  // the folder already holds a board of cherky's (written by the app earlier)
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const place = await root.getDirectoryHandle("Documents", { create: true });
    const w = await (await place.getFileHandle("Trip.md", { create: true })).createWritable();
    await w.write(
      ["---", "app: cherky", "format: 1", 'title: "Trip"', 'saved: "2025-01-01T00:00:00.000Z"', "cards: 1", "---", "", "# Trip", "", "## Cards", "",
        '<!-- cholo:card {"id":"c1","x":200,"y":200,"w":210,"h":90,"fontSize":17,"layer":"fg","color":"#E3D1A5","groupId":null,"stack":0,"z":1,"marks":[]} -->',
        "Book the ferry", "<!-- /cholo:card -->", ""].join("\n"),
    );
    await w.close();
  });
  await page.getByRole("button", { name: "Link an existing folder" }).click();
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.locator("[data-row]").filter({ hasText: "Trip" }).first()).toBeVisible();
});

test("what was written while the folder could not be reached is not lost: it goes into the file as soon as the folder is allowed again", async ({ page }) => {
  await bootstrap(page, "locking"); // (the place chosen is empty, so it is the folder itself)
  await page.locator("[data-create-folder]").click();
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await expect.poll(() => names(page, "Documents")).toHaveLength(3);

  // a board of its own, with a card, written while everything works
  await titleBox(page).fill("Offline board");
  await titleBox(page).press("Enter");
  await page.mouse.dblclick(760, 520);
  await page.keyboard.type("typed before");
  await expect.poll(async () => (await listDir(page, "Documents"))["Offline board.md"] ?? "", { timeout: 6000 }).toContain("typed before");

  // the browser takes the folder's permission away; the person goes on writing (the app keeps everything it has in its own storage)
  await page.evaluate(() => ((window as unknown as { __locked: boolean }).__locked = true));
  await page.keyboard.type(" and typed offline");
  await page.waitForTimeout(2800); // (1.5 s until the board is put away, 0.6 s until its file is written — and this time it cannot be)
  expect((await listDir(page, "Documents"))["Offline board.md"]).not.toContain("typed offline");

  // the folder is allowed again: "Reconnect" — and the file now holds what was written in between
  await page.evaluate(() => ((window as unknown as { __locked: boolean }).__locked = false));
  await page.keyboard.press("Escape");
  await openFolderPage(page);
  await page.getByRole("button", { name: "Reconnect" }).click();
  await expect(page.locator("[data-folder-page]")).toHaveCount(0);
  await expect.poll(async () => (await listDir(page, "Documents"))["Offline board.md"] ?? "", { timeout: 6000 }).toContain("typed before and typed offline");
});
