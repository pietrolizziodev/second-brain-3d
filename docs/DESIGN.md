# Design

How Second Brain 3D works, what was chosen and discarded, and what was measured. To use it, start from the [README](../README.md).

## The problem

Graph views usually push every note into one flat cloud. Past a hundred notes it is the same tangle for everybody, and position means nothing. Here each scene gives position a meaning: distance from a black hole, a ring of Saturn, a strand of a helix, a stop on a line. There are 16 of them over the same data, because a structure that hides in one shape shows in another.

## How it works

```mermaid
flowchart LR
  D[Folder on disk] -->|lib/import.mjs| I[importer.js<br>links, tags, folders]
  B[Folder chosen in the page] -->|folder.js| I
  I --> G[graph.js<br>nodes and links]
  G --> L[layout.js<br>sectors, ranks, forces]
  L --> S[scenes/*.js<br>16 pure functions]
  S -->|Float32Array| R[renderer.js<br>WebGL particles]
  S -->|node positions| O[overlay.js<br>links and labels]
  V[view.js<br>clock, input, rest] --> R & O
  C[camera.js] --> R & O
  U[ui.js<br>search, panel] <--> V
```

From the terminal the importer's result goes through a file, `vault/graph.json`; in the page it stays in memory.

- **Scenes are data.** A scene is a function that places nodes and scatters particles into an array: from 1,600 for the lightest diagram to 86,000 for the cosmic web with the demo notes, plus 6,800 for the sky. It touches neither the page nor WebGL, so all 16 are tested in Node, without a browser.
- **Particles move on the GPU.** Every orbit, stream and pulse is a function of time in one vertex shader. The CPU builds a scene once and then moves only the nodes.
- **It stops.** After 15 seconds without input the motion eases out and drawing ends completely. Any input starts it again. With "reduce motion" set in the system, nothing moves by itself.

### One importer, three ways in

The importer knows nothing about disks. It asks for a folder with a name and entries, and for files with a name and text. A few lines adapt three sources to that shape: Node's file system, the folder handle of Chrome and Edge, and the folder upload field of Firefox and Safari. The upload field uploads nothing, despite its name: it gives the page a list of files to read.

Files are read 64 at a time. The first version read them one by one and let the page redraw in between, so each small file waited for a frame.

A test opens the demo folder in the page and runs the import command on it, then compares the two graphs: they must be identical. Nobody can click a system dialog in a test, so the folder handle in that test comes from the browser's private storage.

### Nothing leaves the page

The local server sends a content security policy, but a static host such as GitHub Pages does not. So the same rule is also written in the page itself. A test hosts the `web` folder without any header, under a sub-path, and checks that requests to another address are refused.

### Diagrams

A flat diagram fills a rectangle of fixed size, wide on a desktop and tall on a phone. More notes mean a finer drawing, not a wider one: columns split, bus lines turn round and come back, discs shrink. The tests build every diagram with 1 to 2,000 notes and no folders to 30, and check that everything stays in the rectangle and nothing sits on top of anything else.

Discs in a bubble are laid out like the seeds of a sunflower. The formula alone lets discs of different sizes overlap, so each one moves outwards until it is free. Comparing it with all the others took 31 seconds for 5,000 discs; with a grid that only looks at the discs nearby it takes 0.2 seconds.

### Same picture, new code

The 13 scenes in 3D come from a single page of almost 700 lines I had written for one set of notes, with four folders and two node ids fixed in the code. Splitting it up and accepting any number of folders could have quietly changed the drawings. So I recorded a fingerprint of every vertex buffer the old page sent to the GPU, for a neutral test vault. `test/scenes.test.mjs` rebuilds the 13 scenes and the sky from the same vault and compares the fingerprints: all identical. Only where the old layout broke down does the new code depart from it, for example by scattering notes across a disc when there are too many for one ring. Those cases, from one note to 30 folders, have tests of their own.

### Pictures and videos

`tools/capture.mjs` records everything in `docs` from the demo notes. The page runs on a simulated clock, one screenshot per frame, so the videos are smooth even without a graphics card. Because the clock decides everything, four browsers can share a video: each plays it from the start and records only its own part.

## Chosen and discarded

| Chosen | Discarded | Why |
| --- | --- | --- |
| Plain WebGL, one shader | Three.js | The scenes need one kind of object, points. A library would be the largest file in the project |
| ES modules, no build | Bundler, framework | You can read what runs, and it starts with one command |
| Canvas 2D for links and labels | Text in WebGL | Sharp text at any zoom; fast enough up to about 2,000 notes |
| Labels that give way to each other | All labels, always | With 143 notes they covered the scene |
| A small front matter reader | A YAML library | Three fields are needed. The price: exotic YAML is not understood |
| Rest after 15 seconds | Endless animation | A map left open in a tab should not drain a battery |
| Notes opened in the page are forgotten on reload | Keeping them in browser storage | On a shared computer the next person would find them |
| Flat diagrams next to the 3D scenes | 3D only | Order, folders and size are easier to read from the front |
| One map at a time | Two maps side by side | It answered a question about one particular vault |

## Measured

On a cloud machine with 4 threads of an Intel Xeon at 2.1 GHz and **no graphics card**, Chromium 159, 1280 × 800, demo notes. 100% is one core, all browser processes together.

| | CPU | Frames per second |
| --- | --- | --- |
| Empty page | 0.5% | 0 |
| Black hole, moving | 121% | 40 |
| Black hole, at rest | 0.9% | 0 |
| Cosmic web, moving | 116% | 25 |
| Cosmic web, at rest | 0.0% | 0 |
| Bubbles, moving | 124% | 48 |
| Bubbles, at rest | 0.2% | 0 |

The moving figures are a worst case, since the processor is also doing the work of the graphics card. Repeat them on Linux with `node tools/measure-cpu.mjs black-hole cosmic-web bubbles`.

| Notes (two links each) | Imported: from opening to first picture | Opened in the page: from the choice of folder to first picture |
| --- | --- | --- |
| 143 (demo) | 0.4 s | 0.7 s |
| 1,000 | 1.0 s | 3.1 s |
| 2,000 | 1.6 s | 5.8 s |
| 5,000 | 5.9 s | 14.8 s |

Each figure is the middle one of three runs. For the last column the folder was in the browser's private storage instead of on the disk.

## What the tests cover

The importer (broken links, accents, notes with the same name), every scene and diagram, search, selection, opening a folder in the page, saving a picture, the page under a sub-path, the phone layout, coming to rest, and the server refusing foreign hosts.
