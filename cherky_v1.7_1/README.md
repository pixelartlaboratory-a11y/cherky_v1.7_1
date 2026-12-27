# cherky | Watch your mind

The Cherky application — its board, cards, folders and languages — with the requested updates to the **Settings** drop-down and to the **storage folder**.

## The Settings drop-down

* **The shade covers the panel only.** When Settings opens, the lighter (light page) or darker (dark page), blurred veil is drawn over the archive panel — exactly its width, top to bottom. The rest of the page is left as it was: no veil, no blur. A tap on it still puts the drop-down away, and only that (an invisible, full-screen catcher does this; it draws nothing). **The veil is light enough that what is under it is plainly to be seen** — white at 49 % on the light page (was 76 %), near-black at 51 % on the dark one (was 80 %), with the blur at 6.4 px (was 8).

## The text-size slider (the card's font setting)

The thin pill that drops down under a selected card's button bar has **no "−" and "+" at its ends any more** — it is nothing but the track and its round handle. The track runs the whole width of the pill, stopping only the 10 px the handle needs to stay inside it (it used to stop 28 px short at each end, for the two signs). Nothing else changed: the handle is still gently magnetic to the three marked sizes (17, 26 and 35), still latches on them with its soft touch, and sliding it still hides the rest of the card's button bar until the finger lets go.
* **The top button is where the search bar is.** The first row (*Manage folders*) sits exactly on the search bar — same place, same width, same height — and the other rows follow it down, 16 px apart.
* **The two toggles are circles.** *Sound effects* and *Show dot grid* end in a circle as wide as the icons of the rows above it (18 px), standing in the very same box, so it is exactly under them. **Ticked** (a filled circle with a tick) when the setting is on, **empty** (just the ring) when it is off.
* **The toggle rows keep their frame still.** Unlike the other rows they do not press in when tapped and have no transition of their own; the circle changes at once.
* **No opening or closing animation.** The drop-down and its shade appear and go at once: no fade, no rows dropping in one after another, no gear-to-cross turn.

## The storage folder

On the folder page (the first visit, or *Manage folders* in Settings):

* **Create a new folder** — the device's own chooser opens so the person can pick *where*, and the app then **makes a new folder there** and links it:
  * the folder is called `cherky` (or `cherky 2`, `cherky 3` … when that name is taken in that place) and is created inside the chosen place;
  * a chosen folder that is still empty is taken to be the folder the person has just made in the chooser: it is linked as it is, and nothing is made inside it;
  * in an app shell (APK) whose bridge has `createFolder(name)` the shell is asked to make the folder itself (see `src/lib/nativeFS.ts`); a shell that has only `pickFolder()` gets its chooser, as before;
  * the page tells what was done ("Folder “cherky” created and linked — your boards are saved there as .md files.") for a moment, then the new board opens.
* **Link an existing folder** — as before: a folder that already holds boards is linked and its boards are loaded.
* **Every board is a `.md` file in the linked folder.** The boards the person already has are written there the moment the folder is linked; every board made afterwards gets its own file, the same file is written again whenever the board changes (a renamed board's file is renamed), and nothing in the folder is ever deleted by the app except a file of its own that has been renamed. The files are ordinary Markdown — a front-matter block, the title, the text of every card (the positions, colours and links are kept in comments a Markdown viewer does not show) — so they open in any editor or viewer **without the app**, and the app can open them again.
* **Nothing is lost on the way.**
  * A change made in the last moment before the page is put away or closed is written to its file at once, instead of waiting for the 0.6 s timer.
  * A board that was changed while the browser had taken the folder's permission away (Chrome does this after it has been closed and opened again) is written as soon as the folder is allowed again — and, when the permission is still there, as the app opens.
* On a browser that cannot keep a folder linked (Firefox, Safari) the page says so, in the person's language.

## Run it

```
npm install
npm run dev
```

## Tests

`npx playwright test`

* `tests/settings.spec.ts` — rows, order, words, framing, colours and spacing at 320, 390, 768 and 1440 px; the first row exactly on the search bar; the shade covering the panel only (light and dark page) with nothing over the rest of the page; the ticked / empty circles, in one column with the icons; the switch rows' frame staying still; no entrance or exit animation; saved preferences; reset; Farsi wording; the minute of quiet; taps anywhere else; first-visit setup.
* `tests/folder.spec.ts` — the device's chooser cannot be driven from a test, so `showDirectoryPicker` is replaced by one that returns a real directory handle (in the browser's private file system); everything after the choice is the app's own code. It checks: Create a new folder makes a new folder in the chosen place and writes every board there as `.md` (and leaves the person's own files alone); an empty chosen folder is used as it is; a board made afterwards gets its file, with its card and — when renamed — its new name; the folder is still linked after a reload; a change just before `pagehide` is written at once; the shell bridge is asked to *make* the folder; changes made while the permission was gone are written after *Reconnect*; Link an existing folder still loads boards.
