import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

let nodes, calls, stored, liveSpaces, modProps, jobs, zoom;
function element() {
  const node = { nodes: [], handlers: {} };
  const proxy = new Proxy(node, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'then' || typeof key === 'symbol') return undefined;
    return (...args) => {
      if (key === 'id') node.key = args[0];
      else if (key === 'child') node.nodes.push(args[0]);
      else if (key === 'children') node.nodes.push(...args[0]);
      else if (key === 'when' && args[0]) args[1](proxy);
      else if (key.startsWith('on_')) node.handlers[key] = args.at(-1);
      return proxy;
    };
  }});
  nodes.push(node);
  return proxy;
}
const cx = {
  notify() {}, stop_propagation() {}, focus_handle: () => ({ focus() {} }),
  timer: { after: (_ms, fn) => { jobs.push(fn); return {}; } },
};
const host = {
  spaces: () => liveSpaces, panes: () => [], props: () => modProps, checking: () => false,
  theme: () => ({}), window: () => ({}), shared: () => undefined,
  layout: () => ({}), settings: () => ({ zoom }),
  run: (...args) => calls.push(args), openOverlay: spec => calls.push(['openOverlay', spec]),
  closeOverlay: id => calls.push(['closeOverlay', id]),
};
const native = { View: class {}, div: element, svg: element, image: element,
  h_flex: element, v_flex: element, ScrollHandle: { new: () => ({
    x: 0, width: 200, offset() { return { x: this.x, y: 0 }; },
    viewport_size() { return { width: this.width, height: 40 }; },
    scroll_to_item(index) { calls.push(['scroll', index]); },
  }) } };
globalThis.__offbitTabs = { host, native };
globalThis.localStorage = { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) };
const source = (await readFile(new URL('../private_dot_config/private_herdr-app/private_mods/offbit-tabs/main.js', import.meta.url), 'utf8'))
  .replace(/import \{([^}]+)\} from "(gpui-kit|gpui-base|herdr)";/g,
    (_, names, module) => `const {${names}} = globalThis.__offbitTabs.${module === 'herdr' ? 'host' : 'native'};`);
const { default: Tabs } = await import(`data:text/javascript;base64,${Buffer.from(source + '\n//# sourceURL=offbit-tabs.js').toString('base64')}`);
function setup(count = 4) {
  nodes = []; calls = []; stored = new Map(); modProps = {}; jobs = []; zoom = 1;
  liveSpaces = [{ id: 'space', active: true, tabs: Array.from({ length: count }, (_, i) => ({
    id: `t${i}`, name: `Tab ${i}`, named: true, active: i === 0,
  })) }];
  return createView();
}
function createView() {
  const view = new Tabs(); view.init({}, cx); return view;
}
function render(view) { nodes = []; view.render(cx); }
function flush() { const pending = jobs.splice(0); pending.forEach(fn => fn(cx)); }
const node = key => nodes.find(n => n.key === key);
function measure(view, widths = [100, 100, 100, 100]) {
  render(view);
  liveSpaces[0].tabs.forEach((tab, i) => node(`tab-${tab.id}`).handlers.on_size_change({ width: widths[i] * zoom }, cx));
  flush();
  render(view);
}

test('counts include partial tabs and gaps, at any zoom, and disappear when all fit', () => {
  const view = setup();
  zoom = 2;
  view.scroll.width = 203; // Two 100px tabs and their 3px gap fit exactly.
  measure(view);
  assert.deepEqual(view.edges, { left: [], right: ['t2', 't3'] });
  assert.equal(node('tabs-more-left'), undefined);
  assert.ok(node('tabs-more-right').nodes.includes('2 ›'));
  node('tabs-more-right').handlers.on_click();
  assert.deepEqual(calls.at(-1), ['openOverlay', { mod: 'offbit-tabs', kind: 'popup', width: 240,
    height: 72, props: { hidden: ['t2', 't3'] } }]);
  view.scroll.x = 50;
  view.scroll.width = 100;
  node('tab-scroll').handlers.on_size_change({}, cx); flush(); render(view);
  assert.deepEqual(view.edges, { left: ['t0'], right: ['t1', 't2', 't3'] });
  view.scroll.x = 0; view.scroll.width = 409;
  node('tab-scroll').handlers.on_size_change({}, cx); flush(); render(view);
  assert.equal(node('tabs-more-right'), undefined);
  assert.equal(node('tabs-more-left'), undefined);
});

test('counts follow renamed, reordered and removed tabs, including a tab wider than its viewport', () => {
  const view = setup(3);
  measure(view, [250, 80, 80]);
  view.scroll.x = 50; view.scroll.width = 100;
  view.measure(cx); flush();
  assert.deepEqual(view.edges, { left: ['t0'], right: ['t0', 't1', 't2'] });
  liveSpaces[0].tabs = [liveSpaces[0].tabs[2], liveSpaces[0].tabs[1]];
  view.scroll.x = 0;
  measure(view, [80, 80]);
  assert.deepEqual(view.edges, { left: [], right: ['t1'] });
  assert.ok(!view.widths.has('t0'));
  measure(view, [30, 30]);
  assert.deepEqual(view.edges, { left: [], right: [] });
  liveSpaces[0].tabs = [];
  render(view); flush(); render(view);
  assert.deepEqual(view.edges, { left: [], right: [] });
});

test('popup selects by mouse or keyboard, clamps after deletion and escapes without selecting', () => {
  setup();
  modProps = { hidden: ['t1', 't2', 't3'], overlay: 'popup' };
  const menu = createView();
  render(menu);
  node('hidden-tabs').handlers.on_key_down({ key: 'down' }, cx);
  render(menu);
  node('hidden-tabs').handlers.on_key_down({ key: 'enter' }, cx);
  assert.deepEqual(calls.slice(-2), [['closeOverlay', 'popup'], ['tab.select', { id: 't2' }]]);
  node('hidden-tab-t3').handlers.on_click();
  assert.deepEqual(calls.at(-1), ['tab.select', { id: 't3' }]);
  liveSpaces[0].tabs = liveSpaces[0].tabs.slice(0, 2);
  render(menu);
  node('hidden-tabs').handlers.on_key_down({ key: 'enter' }, cx);
  assert.deepEqual(calls.at(-1), ['tab.select', { id: 't1' }]);
  calls = [];
  node('hidden-tabs').handlers.on_key_down({ key: 'escape' }, cx);
  assert.deepEqual(calls, [['closeOverlay', 'popup']]);
  liveSpaces[0].tabs = [];
  render(menu); calls = [];
  node('hidden-tabs').handlers.on_key_down({ key: 'enter' }, cx);
  assert.deepEqual(calls, []);
});

test('long menus scroll the selected row and wrap keyboard navigation', () => {
  setup(12);
  modProps = { hidden: liveSpaces[0].tabs.map(tab => tab.id), overlay: 'popup' };
  const menu = createView(); render(menu);
  node('hidden-tabs').handlers.on_key_down({ key: 'up' }, cx);
  assert.deepEqual(calls.at(-1), ['scroll', 11]);
  node('hidden-tabs').handlers.on_key_down({ key: 'down' }, cx);
  assert.deepEqual(calls.at(-1), ['scroll', 0]);
});
