// Lets the reader choose a folder and hands it to the importer. Two ways, both
// read-only: a folder handle (Chrome, Edge) or a folder upload field, which
// despite its name uploads nothing (Firefox, Safari).

export const UNSUPPORTED = 'This browser cannot open a folder. On a computer, Chrome, Edge, Firefox and Safari can. The demo is still here.';

const fromHandle = (handle) => ({
  name: handle.name,
  async entries() {
    const out = [];
    for await (const e of handle.values()) out.push(e.kind === 'directory' ? fromHandle(e) : { name: e.name, text: async () => (await e.getFile()).text() });
    return out;
  },
});

/** Rebuilds the tree from a flat list of files, each carrying its path. */
function fromFiles(files) {
  const make = (name) => ({ name, inside: new Map(), entries() { return [...this.inside.values()]; } });
  const top = make(files[0].webkitRelativePath.split('/')[0]);
  for (const file of files) {
    const parts = file.webkitRelativePath.split('/').slice(1), name = parts.pop();
    let at = top;
    for (const p of parts) { if (!at.inside.has(p)) at.inside.set(p, make(p)); at = at.inside.get(p); }
    at.inside.set(name, { name, text: () => file.text() });
  }
  return top;
}

const askForFiles = () => new Promise((resolve) => {
  const input = Object.assign(document.createElement('input'), { type: 'file', webkitdirectory: true });
  input.onchange = () => resolve([...input.files]);
  input.oncancel = () => resolve(null);
  input.click();
});

/** The chosen folder, or null if the reader changed their mind. Call it from a click. */
export async function chooseFolder() {
  if (window.showDirectoryPicker) {
    try { return fromHandle(await window.showDirectoryPicker({ mode: 'read' })); } catch (e) {
      if (e.name === 'AbortError') return null;
      throw e;
    }
  }
  if (!('webkitdirectory' in HTMLInputElement.prototype)) throw new Error(UNSUPPORTED);
  const files = await askForFiles();
  if (!files) return null;
  if (!files.length) throw new Error('This folder is empty.');
  // Older phones have the field but let you pick single files only: those carry no path.
  if (!files[0].webkitRelativePath) throw new Error(UNSUPPORTED);
  return fromFiles(files);
}
