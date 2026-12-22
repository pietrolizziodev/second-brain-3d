// Panels, search and scene switching. Text from notes always goes through
// textContent: a note can contain anything.
import { KINDS, colorOf, fold, other, searchNodes } from './graph.js';
import { ALL, GROUPS } from './scenes/index.js';

const $ = (s) => document.querySelector(s);
function el(tag, props = {}, ...children) {
  const { data, style, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  Object.assign(e.dataset, data);
  if (style) for (const k in style) e.style.setProperty(k, style[k]);
  e.append(...children.filter((c) => c != null));
  return e;
}
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function createUI(first, view, { openNotes }) {
  let graph, counts, nodes;
  const panel = $('#panel'), search = $('#search'), results = $('#results');

  /** Fills the page with a graph; called again when the reader opens other notes. */
  function setGraph(g) {
    ({ counts, nodes } = graph = g);
    // Browsers keep page titles in the history, and some send it to other devices.
    document.title = g.opened ? 'Your notes · Second Brain 3D' : `${g.name} · Second Brain 3D`;
    $('#vault').textContent = g.name;
    $('#counts').textContent = `${plural(counts.notes, 'note')}, ${plural(counts.links, 'link')}`;
    $('#titles').checked = !g.own;
    panel.hidden = true;
    clearSearch();
    fillLegend();
    if (view.scene) remember();
    insets();
  }

  /* scenes */
  const buttons = new Map();
  GROUPS.forEach((group) => {
    const list = el('div', { className: 'group' }, el('h2', { textContent: group.name }));
    group.scenes.forEach((s) => {
      const b = el('button', { type: 'button', textContent: s.name, onclick: () => setScene(s), data: { scene: s.id } });
      buttons.set(s, b);
      list.append(b);
    });
    $('#scenes').append(list);
  });
  function setScene(scene) {
    view.setScene(scene);
    buttons.forEach((b, s) => b.setAttribute('aria-pressed', s === scene));
    const strip = $('#scenes'), b = buttons.get(scene);
    if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    $('#scene-name').textContent = scene.name;
    $('#hint').textContent = scene.hint;
    remember();
  }

  /* legend, doubling as filters */
  const fillLegend = () => $('#legend').replaceChildren(...['folder', 'note', 'tag', 'missing'].flatMap((kind) => {
    const count = nodes.filter((n) => n.kind === kind).length;
    if (!count) return [];
    const swatch = el('i', { className: kind === 'missing' ? 'hollow' : '', style: { '--c': KINDS[kind].color } });
    const b = el('button', { type: 'button', data: { kind } }, swatch, KINDS[kind].label, el('span', { textContent: count }));
    b.setAttribute('aria-pressed', 'true');
    b.onclick = () => {
      const visible = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', visible);
      nodes.forEach((n) => { if (n.kind === kind) n.visible = visible; });
      if (view.selected && !view.selected.visible) select(null); else if (view.selected) showPanel(view.selected);
      updateSearch();
      view.wake();
    };
    return b;
  }));

  /* note panel */
  const row = (n, note) => el('li', {}, el('button', { type: 'button', onclick: () => select(n, true), data: { node: n.id } },
    el('i', { className: n.kind === 'missing' ? 'hollow' : '', style: { '--c': colorOf(n) } }), el('span', { textContent: n.label }), note ? el('small', { textContent: note }) : null));
  const section = (title, items) => (items.length ? el('section', {}, el('h3', {}, title, el('span', { textContent: items.length })), el('ul', {}, ...items)) : null);

  function showPanel(n) {
    const near = (test) => n.edges.filter(test).map((e) => other(e, n)).filter((o) => o.visible).sort((a, b) => b.degree - a.degree);
    const rows = (test, folder) => near(test).map((o) => row(o, folder && o.folder));
    const body = [];
    let where = KINDS[n.kind].label;
    if (n.kind === 'note') {
      where = n.path || n.folder || 'Note';
      body.push(el('p', { className: 'excerpt', textContent: n.excerpt || 'No preview for this note.' }));
      if (n.tags.length) body.push(el('p', { className: 'tags' }, ...n.tags.map((t) => {
        const tag = graph.byId.get('tag:' + t);
        return tag ? el('button', { type: 'button', textContent: '#' + t, onclick: () => select(tag, true) }) : el('span', { textContent: '#' + t });
      })));
      if (/^(https?|obsidian):\/\//.test(n.url)) body.push(el('p', {}, el('a', { href: n.url, textContent: n.url.startsWith('obsidian') ? 'Open in Obsidian' : 'Open note', rel: 'noopener noreferrer' })));
      body.push(section('Links to', rows((e) => e.kind === 'link' && (e.a === n || e.both), true)));
      body.push(section('Linked from', rows((e) => e.kind === 'link' && (e.b === n || e.both), true)));
      body.push(section('Mentioned, not written yet', rows((e) => e.kind === 'missing')));
    } else {
      const text = { missing: 'Other notes link here, but this note does not exist yet.', root: `${plural(counts.folders, 'folder')} at the top level.` }[n.kind];
      if (text) body.push(el('p', { className: 'excerpt', textContent: text }));
      body.push(section({ missing: 'Linked from', root: 'Contains', folder: 'Notes in this folder', tag: 'Notes with this tag' }[n.kind], rows((e) => n.kind !== 'folder' || e.a === n, n.kind !== 'folder')));
    }
    $('#panel-path').textContent = where;
    $('#panel-title').textContent = n.label;
    $('#panel-body').replaceChildren(...body.filter(Boolean));
    $('#panel-body').scrollTop = 0;
    panel.hidden = false;
    insets();
  }
  function insets() {
    const box = panel.getBoundingClientRect(), sheet = matchMedia('(max-width: 760px)').matches;
    view.setInsets(panel.hidden ? {} : sheet ? { bottom: box.height } : { right: box.width });
    view.reserved = [...document.querySelectorAll('.title, .open, .search, .group, .caption, #legend, .controls')].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left - 4, r.top, r.right + 4, r.bottom]);
  }
  view.addEventListener('resize', insets);
  new ResizeObserver(insets).observe(panel);

  function select(n, fly = false) {
    view.select(n, { fly });
    if (n) showPanel(n); else { panel.hidden = true; insets(); }
    remember();
  }
  $('#panel-close').onclick = () => select(null);
  view.addEventListener('pick', (e) => select(e.detail.node, e.detail.fly));

  /* search */
  let hits = [], cursor = 0;
  function updateSearch() {
    const text = search.value.trim();
    const found = searchNodes(nodes, text);
    hits = found.hits;
    cursor = 0;
    results.replaceChildren(...hits.map((n, i) => {
      const li = el('li', { id: 'hit-' + i, onpointerdown: (e) => { e.preventDefault(); choose(n); } }, el('i', { className: n.kind === 'missing' ? 'hollow' : '', style: { '--c': colorOf(n) } }), el('span', { textContent: n.label }), el('small', { textContent: n.kind === 'note' ? n.folder : KINDS[n.kind].label }));
      li.setAttribute('role', 'option');
      return li;
    }));
    if (text && found.total > hits.length) results.append(el('li', { className: 'more', textContent: `${found.total - hits.length} more, keep typing` }));
    if (text && !hits.length) results.append(el('li', { className: 'more', textContent: 'Nothing with this name' }));
    results.hidden = !text;
    search.setAttribute('aria-expanded', !!text);
    mark();
    const q = fold(text);
    view.setHighlight(text.length > 1 && hits.length ? new Set(nodes.filter((n) => n.visible && n.search.includes(q))) : null);
  }
  function mark() {
    [...results.children].forEach((li, i) => li.setAttribute('aria-selected', i === cursor && i < hits.length));
    if (hits.length) search.setAttribute('aria-activedescendant', 'hit-' + cursor); else search.removeAttribute('aria-activedescendant');
  }
  function clearSearch() { search.value = ''; updateSearch(); }
  function choose(n) { clearSearch(); search.blur(); select(n, true); }
  search.oninput = updateSearch;
  search.onblur = () => { results.hidden = true; view.setHighlight(null); };
  search.onfocus = () => { if (search.value) updateSearch(); };
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && hits[cursor]) choose(hits[cursor]);
    else if (e.key === 'Escape') { clearSearch(); search.blur(); }
    else if (hits.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { cursor = (cursor + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mark(); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  /* the reader's own notes */
  const notice = $('#notice');
  let fading;
  function say(text, seconds) {
    clearTimeout(fading);
    notice.hidden = !text;
    notice.firstElementChild.textContent = text;
    if (seconds) fading = setTimeout(say, seconds * 1000, '');
  }
  notice.lastElementChild.onclick = () => say('');
  $('#open-notes').onclick = async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    say('');
    try {
      if (await openNotes(say)) say('These notes are in this page only. Reload it and they are gone.', 10);
    } catch (error) { say(error.message); }
    button.disabled = false;
  };

  /* picture */
  $('#save-image').onclick = () => view.snapshot({ titles: $('#titles').checked }).toBlob((blob) => {
    const link = el('a', { href: URL.createObjectURL(blob), download: `second-brain-3d-${view.scene.id}.png` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  });

  /* controls */
  const pause = $('#pause');
  pause.onclick = () => { view.setPaused(!view.paused); pause.textContent = view.paused ? 'Play' : 'Pause'; };
  pause.hidden = view.reduced.matches;
  $('#zoom-in').onclick = () => view.zoom(1.35);
  $('#zoom-out').onclick = () => view.zoom(1 / 1.35);
  $('#center').onclick = () => view.center();
  $('#show-legend').onclick = (e) => { const open = document.body.classList.toggle('legend-open'); e.currentTarget.setAttribute('aria-expanded', open); };
  addEventListener('keydown', (e) => {
    if (e.target === search || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); search.focus(); }
    else if (e.key === 'Escape') select(null);
    else if (e.key === ' ' && e.target === document.body && !pause.hidden) { e.preventDefault(); pause.click(); }
  });
  if (!view.webgl) $('#hint').after(el('p', { className: 'warning', textContent: 'This browser has no WebGL: notes and links are shown without the particles.' }));

  /* the address keeps scene and note, so reload and bookmarks work */
  function remember() {
    const note = view.selected && !graph.opened ? '/' + encodeURIComponent(view.selected.id) : '';
    history.replaceState(null, '', location.pathname + location.search + '#' + view.scene.id + note);
  }
  function restore() {
    const [scene, note] = location.hash.slice(1).split('/');
    const wanted = ALL.find((s) => s.id === scene) || ALL.find((s) => s.id === 'milky-way');
    let node = null;
    try { node = note && graph.byId.get(decodeURIComponent(note)); } catch { /* malformed address: open without a note */ }
    if (wanted !== view.scene) { view.selected = null; setScene(wanted); }
    if ((node || null) !== view.selected) select(node || null, true);
  }
  addEventListener('hashchange', restore);
  setGraph(first);
  restore();
  insets();
  return { setGraph };
}
