# Second Brain 3D

**Point it at a folder of Markdown notes and walk through them in 3D, on your own computer.**

[![143 demo notes drawn as a spiral galaxy, one arm per folder](docs/milky-way.jpg)](docs/demo.mp4)

[Watch the 26-second video](docs/demo.mp4). The notes in it belong to Fennmoor, an invented maker of cargo bikes.

## Try it

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install or build.

```sh
git clone <address of this repository>
cd second-brain-3d
npm start
```

Open http://localhost:4173. You are looking at the demo notes.

## Use your own notes

```sh
npm run import -- "/path/to/your/notes"
npm start
```

Obsidian vaults work as they are, and so does any folder of `.md` files. The importer reads:

- `[[wikilinks]]` with headings, aliases and embeds, and relative links such as `[text](note.md)`
- `#tags` in the text and `tags:` in the front matter
- top-level folders, which become galaxies, arms, moons or cells

It reports links that lead nowhere. The map draws those notes as hollow rings, yellow to red the more notes are waiting for them, so you can see what you keep meaning to write.

Run the import again when your notes change. Useful options: `--exclude "Private"` leaves a folder out, `--no-excerpts` keeps the text of your notes out of the file, `--name "Atlas"` changes the name in the centre.

**Your notes stay with you.** The importer only reads the folder and writes `vault/graph.json`, which git ignores. The server answers this computer only, and the page is not allowed to contact any other address. To look at the map on your phone, `npm start -- --lan` opens it to your local network while it runs.

Notes in another format? [docs/FORMAT.md](docs/FORMAT.md) describes the JSON file; write it with any tool.

## Moving around

| | Mouse and keyboard | Touch |
| --- | --- | --- |
| Turn | drag | one finger |
| Zoom | wheel, `+` and `−` buttons | pinch |
| Move | Shift + drag, `W A S D`, `Q E` | two fingers |
| Open a note | click; double-click to fly there | tap |
| Search | `/` | tap the field |
| Pause, close | Space, Esc | buttons |

The address bar keeps the scene and the note, so a view can be bookmarked.

| | |
| --- | --- |
| ![A note open in the black hole scene, its links lit](docs/note.jpg) | ![The spine scene: rings of tags and notes around a column of light](docs/spine.jpg) |

<img src="docs/phone.jpg" alt="On a phone, the note opens in a sheet under the map" width="280">

## The problem

Graph views usually push every note into one flat cloud. Past a hundred notes it is the same tangle for everybody, and position means nothing. Here each scene gives position a meaning: distance from a black hole, a ring of Saturn, a strand of a helix. There are 13 of them over the same data, because a structure that hides in one shape shows in another.

## How it works

```mermaid
flowchart LR
  MD[Markdown folder] -->|bin/import.mjs| JSON[vault/graph.json]
  JSON --> G[graph.js<br>nodes and links]
  G --> L[layout.js<br>sectors, ranks, forces]
  L --> S[scenes/*.js<br>13 pure functions]
  S -->|Float32Array| R[renderer.js<br>WebGL particles]
  S -->|node positions| O[overlay.js<br>links and labels]
  V[view.js<br>clock, input, rest] --> R & O
  C[camera.js] --> R & O
  U[ui.js<br>search, panel] <--> V
```

- **Scenes are data.** A scene is a function that places nodes and scatters about 100,000 particles into an array. It touches neither the page nor WebGL, so all 13 are tested in Node, without a browser.
- **Particles move on the GPU.** Every orbit, stream and pulse is a function of time in one vertex shader. The CPU builds a scene once and then moves only the nodes.
- **It stops.** After 15 seconds without input the motion eases out and drawing ends completely. Any input starts it again. With "reduce motion" set in the system, nothing moves by itself.

### Same picture, new code

The scenes come from a single page of almost 700 lines I had written for one set of notes, with four folders and two node ids fixed in the code. Splitting it up and accepting any number of folders could have quietly changed the drawings. So I recorded a fingerprint of every vertex buffer the old page sent to the GPU, for a neutral test vault. `test/scenes.test.mjs` rebuilds the 13 scenes and the sky from the same vault and compares the fingerprints: all identical. Only where the old layout broke down does the new code depart from it, for example by scattering notes across a disc when there are too many for one ring. Those cases, from one note to 30 folders, have tests of their own.

### Chosen and discarded

| Chosen | Discarded | Why |
| --- | --- | --- |
| Plain WebGL, one shader | Three.js | The scenes need one kind of object, points. A library would be the largest file in the project |
| ES modules, no build | Bundler, framework | You can read what runs, and it starts with one command |
| Canvas 2D for links and labels | Text in WebGL | Sharp text at any zoom; fast enough up to about 2,000 notes |
| Labels that give way to each other | All labels, always | With 143 notes they covered the scene |
| A small front matter reader | A YAML library | Three fields are needed. The price: exotic YAML is not understood |
| Rest after 15 seconds | Endless animation | A map left open in a tab should not drain a battery |
| Three flat diagrams, two maps side by side | | Both existed in the old page. They answered questions of that one vault |

## Measured

On a cloud machine with 4 threads of an Intel Xeon at 2.1 GHz and **no graphics card**, Chromium 159, 1280 × 800, demo notes. 100% is one core, all browser processes together.

| | CPU | Frames per second |
| --- | --- | --- |
| Empty page | 0.3% | 0 |
| Black hole, moving | 120% | 28 |
| Black hole, at rest | 0.9% | 0 |
| Cosmic web, moving | 114% | 20 |
| Cosmic web, at rest | 0.1% | 0 |

The moving figures are a worst case, since the processor is also doing the work of the graphics card. Repeat them on Linux with `node tools/measure-cpu.mjs black-hole cosmic-web`.

| Notes (two links each) | From opening to first picture |
| --- | --- |
| 143 (demo) | 0.5 s |
| 1,000 | 1.2 s |
| 2,000 | 2.3 s |
| 5,000 | 8.5 s |

## Limits

- Best between 50 and 2,000 notes. At 5,000 it opens slowly and individual notes are hard to pick.
- Eight folders have a place of their own; smaller ones share the eighth. Subfolders count as part of their top folder.
- The preview is the first 320 characters as plain text, not the rendered note.
- Changes in your notes appear after a new import, not live.
- Tested in Chromium, including an emulated phone. Not yet tried on Safari, Firefox or a physical phone.
- "Open in Obsidian" follows the documented link format but has not been tried on an installed copy.

## Tests

```sh
npm install
npx playwright install chromium
npm test
```

They cover the importer (broken links, accents, notes with the same name), every scene, search, selection, the phone layout, coming to rest, and the server refusing foreign hosts.

## Author

Pietro Lizzio, software developer. Built with Claude Code.

[MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
