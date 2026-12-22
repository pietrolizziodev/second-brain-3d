import { buildGraph } from './graph.js';
import { View } from './view.js';
import { createUI } from './ui.js';

try {
  const response = await fetch('data/graph.json');
  if (!response.ok) throw new Error(`Could not load data/graph.json (${response.status}).`);
  const graph = buildGraph(await response.json());
  const view = new View(document.querySelector('#stage'), graph, { capture: new URLSearchParams(location.search).has('capture') });
  createUI(graph, view);
  // For the console and the tests: `secondBrain.view.running` tells whether anything is being drawn.
  window.secondBrain = { graph, view };
} catch (error) {
  const box = document.querySelector('#error');
  box.hidden = false;
  box.querySelector('p').textContent = error.message;
  console.error(error);
}
