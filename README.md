# Second Brain 3D

**See a folder of Markdown notes in 3D, in your browser. Your notes never leave your computer.**

![Flying towards a black hole made of notes, then the same notes as a galaxy, then one note open with its links lit](docs/demo.webp)

<!-- The demo address works once GitHub Pages is switched on: Settings > Pages > Source: GitHub Actions, then run the "pages" workflow by hand. -->
**[Open the demo](https://pietrolizziodev.github.io/second-brain-3d/)**, or run it yourself with [Node.js](https://nodejs.org) 22 or newer. One command, with your notes:

```sh
npx github:pietrolizziodev/second-brain-3d "/path/to/your/notes"
```

Then open http://localhost:4173. Leave the path out to see the demo: its notes belong to Fennmoor, an invented maker of cargo bikes. Ctrl+C stops it.

## Use your own notes

**In the page.** Press **Open your notes** and choose a folder. The page reads it and draws it. Reload, and it is gone.

**From the terminal**, with the command above.

**From a copy of the project**, to find your notes there every time you start:

```sh
git clone https://github.com/pietrolizziodev/second-brain-3d.git
cd second-brain-3d
npm run import -- "/path/to/your/notes"
npm start
```

There is nothing to install or build. Run the import again when your notes change. All three ways use the same code and give the same map.

Obsidian vaults work as they are, and so does any folder of `.md` files. The importer reads:

- `[[wikilinks]]` with headings, aliases and embeds, and relative links such as `[text](note.md)`
- `#tags` in the text and `tags:` in the front matter
- top-level folders, which become galaxies, arms, moons or cells

Links that lead nowhere are drawn as hollow rings, yellow to red the more notes are waiting for them, so you can see what you keep meaning to write.

Notes in another format? [docs/FORMAT.md](docs/FORMAT.md) describes the JSON file; write it with any tool.

## Use it in your own system

| You have | Do this |
| --- | --- |
| A wiki, a database, bookmarks, a CRM | Write one JSON file in [this shape](docs/FORMAT.md) and run `npx github:pietrolizziodev/second-brain-3d --graph map.json`. Only an `id` and a `title` are required. Reload the page when the file changes |
| A website or an intranet | Copy the `web` folder to any static host and replace `web/data/graph.json` with your file. No server code, no build. Whoever can open the page can read that file, so put it behind the same login as the notes |
| A page of your own | Host `web` as above, then `<iframe src="/map/" style="width:100%;height:600px;border:0"></iframe>`. The local server refuses frames on purpose, a static host does not |
| A Node.js script | `npm install github:pietrolizziodev/second-brain-3d`, then use the importer as below |

```js
import { writeFile } from 'node:fs/promises';
import { importVault } from 'second-brain-3d';

const { graph } = await importVault('/path/to/notes', { exclude: ['Private'], excerpts: false });
await writeFile('web/data/graph.json', JSON.stringify(graph));
```

## Privacy

- Nothing is uploaded. The page may load its own files and is not allowed to contact any other address. That rule is part of the page, so it holds on the online demo too.
- Notes opened in the page stay in its memory. They are not saved, and neither the address nor the tab title mentions them.
- The terminal only reads your folder. `npm run import` writes `vault/graph.json`, which git ignores; the one-line command uses a temporary file and deletes it when you stop.
- The local server answers this computer only, unless you start it with `--lan`.
- **Save image** hides the titles when the notes are your own, unless you tick the box.

## What you see

There are 16 views of the same notes: 13 scenes in 3D and three flat diagrams. A structure that hides in one shape shows in another.

| | |
| --- | --- |
| ![A note open in the black hole scene, its links lit](docs/note.jpg) | ![The notes as a spiral galaxy, one arm per folder](docs/milky-way.jpg) |
| ![The spine scene: rings of tags and notes around a column of light](docs/spine.jpg) | ![The bubbles diagram: each folder a circle, each note a disc inside it](docs/bubbles.jpg) |

<img src="docs/phone.jpg" alt="On a phone, the note opens in a sheet under the map" width="280">

## Commands

| | |
| --- | --- |
| `npm start` | Show your imported notes, or the demo if there are none |
| `npm start -- "/path"` | Show a folder without importing it |
| `npm start -- --graph map.json` | Show a file made by your own tool |
| `npm start -- --demo` | Show the demo even if you have imported notes |
| `npm start -- --port 5000` | Use another port |
| `npm start -- --lan` | Let other devices on your network open the map while it runs |
| `npm run import -- "/path"` | Import a folder and report links that lead nowhere |
| `… --exclude "Private"` | Leave a folder or file out; can be repeated |
| `… --no-excerpts` | Keep the text of your notes out of the file |
| `… --name "Atlas"` | Change the name in the centre |

| In the page | Mouse and keyboard | Touch |
| --- | --- | --- |
| Turn a scene, move a diagram | drag | one finger |
| Zoom | wheel, `+` and `−` buttons | pinch |
| Move | Shift + drag, `W A S D`, `Q E` | two fingers |
| Open a note | click; double-click to fly there | tap |
| Search | `/` | tap the field |
| Pause, close | Space, Esc | buttons |

The address keeps the scene and, for the demo and imported notes, the open note, so a view can be bookmarked.

## Limits

- Best between 50 and 2,000 notes. At 5,000 it opens slowly and individual notes are hard to pick.
- Eight folders have a place of their own; with more, the smaller ones share the eighth. Subfolders count as part of their top folder.
- The preview is the first 320 characters as plain text, not the rendered note.
- Changes in your notes appear after opening or importing them again, not live.
- Opening a folder needs a browser that allows it. Chrome, Edge, Firefox and Safari do on a computer; many phones do not, and the page then says so and keeps the demo.
- Tested in Chromium, including an emulated phone. Not yet tried on Safari, Firefox or a physical phone.
- "Open in Obsidian" follows the documented link format but has not been tried on an installed copy.

## Tests

```sh
npm install
npx playwright install chromium
npm test
```

How it works, what I chose and discarded, and what I measured: [docs/DESIGN.md](docs/DESIGN.md).

## Author

Pietro Lizzio, software developer: [LinkedIn](https://www.linkedin.com/in/pietrolizziodev). Built with Claude Code. Questions or problems: [open an issue](https://github.com/pietrolizziodev/second-brain-3d/issues).

Another project of mine: [agent-office-3d](https://github.com/pietrolizziodev/agent-office-3d).

[MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
