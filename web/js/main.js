import { buildGraph } from './graph.js';
import { View } from './view.js';
import { createUI } from './ui.js';
import { chooseFolder } from './folder.js';
import { importFolder } from './importer.js';

const DEMO = 'Fennmoor'; // the notes that ship with the project; any others belong to the reader
const nextFrame = () => new Promise((r) => setTimeout(r));

try {
  const response = await fetch('data/graph.json');
  if (!response.ok) throw new Error(`Could not load data/graph.json (${response.status}).`);
  const data = await response.json(), graph = Object.assign(buildGraph(data), { own: data.name !== DEMO });
  const view = new View(document.querySelector('#stage'), graph, { capture: new URLSearchParams(location.search).has('capture') });

  /** Reads a folder in this page and shows it. Returns false if none was chosen. */
  async function openNotes(report) {
    const folder = await chooseFolder();
    if (!folder) return false;
    let painted = 0;
    const { graph: data } = await importFolder(folder, {
      async onProgress(done, total) {
        if (performance.now() - painted < 100) return;
        report(`Reading ${done} of ${total} notes…`);
        await nextFrame();
        painted = performance.now();
      },
    });
    report('Drawing…');
    await nextFrame();
    // `opened`: these notes live in this page only, so the address must not mention them.
    const graph = Object.assign(buildGraph(data), { own: true, opened: true });
    view.setGraph(graph);
    ui.setGraph(graph);
    window.secondBrain = { data, graph, view };
    return true;
  }
  const ui = createUI(graph, view, { openNotes });
  // For the console and the tests: `secondBrain.view.running` tells whether anything is being drawn.
  window.secondBrain = { data, graph, view };
} catch (error) {
  const box = document.querySelector('#error');
  box.hidden = false;
  box.querySelector('p').textContent = error.message;
  console.error(error);
}
