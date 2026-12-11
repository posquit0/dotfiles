import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

let nodes, stored, liveAgents, liveTerminals, order;
function element() {
  const node = { nodes: [], handlers: {} };
  const proxy = new Proxy(node, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'then' || typeof key === 'symbol') return undefined;
    return (...args) => {
      if (key === 'id') node.id = args[0];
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
const cx = { notify() {}, stop_propagation() {}, timer: { every() {} } };
const host = {
  agents: () => liveAgents, terminals: () => liveTerminals, panes: () => [],
  focused: () => ({}), spaces: () => [], props: () => ({}), theme: () => ({}),
  shared: () => undefined, setAgentOrder: addresses => { order = addresses; },
  layout: () => ({ id: 'sidebar', size: { px: 268 } }),
};
globalThis.__offbitAgents = { host, native: { View: class {}, div: element, image: element,
  svg: element, v_flex: element, h_flex: element } };
globalThis.localStorage = {
  getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value),
  removeItem: key => stored.delete(key),
};
const source = (await readFile(new URL('../private_dot_config/private_herdr-app/private_mods/offbit-agents/main.js', import.meta.url), 'utf8'))
  .replace(/import \{([^}]+)\} from "(gpui-kit|gpui-base|herdr)";/g,
    (_, names, module) => `const {${names}} = globalThis.__offbitAgents.${module === 'herdr' ? 'host' : 'native'};`);
const { default: Agents } = await import(`data:text/javascript;base64,${Buffer.from(source + '\n//# sourceURL=offbit-agents.js').toString('base64')}`);
function setup() {
  nodes = []; stored = new Map(); liveAgents = []; liveTerminals = []; order = [];
  return createView();
}
function createView() {
  const view = new Agents();
  view.init({}, cx);
  return view;
}
function render(view) {
  nodes = [];
  return view.render(cx);
}
const agent = (address, since) => ({ address, since, status: 'working', program: {},
  tab: address, tab_name: address, space: 'space', space_name: 'Fixture', seq: 1 });

test('priority order and elapsed labels use core times even when discovered together', t => {
  t.mock.method(Date, 'now', () => 600000);
  const view = setup();
  liveAgents = [agent('older', 120000), agent('newer', 480000)];
  render(view);
  assert.deepEqual(order, ['newer', 'older']);
  assert.ok(nodes.some(node => node.nodes.includes('8m')));
  assert.ok(nodes.some(node => node.nodes.includes('2m')));
  liveAgents[0].since = 540000; // A new turn completed while this client was away.
  render(view);
  assert.deepEqual(order, ['older', 'newer']);
});

test('older cores fall back to persisted observations without resetting done to idle', () => {
  const view = setup();
  const old = { ...agent('remote/old', null), status: 'done' };
  view.track([old], 120000);
  assert.equal(view.since(old), 120000);
  const reopened = createView();
  old.status = 'idle';
  reopened.track([old], 240000);
  assert.equal(reopened.since(old), 120000);
  old.status = 'working';
  reopened.track([old], 300000);
  assert.equal(reopened.since(old), 300000);
  assert.equal(reopened.since({ ...old, since: 60000 }), 60000);
});

const helper = (address, parent) => ({ address, parent, state: 'live', status: 'working', program: {} });

test('helper fold buttons and icons persist the choice across mod reloads', () => {
  const view = setup();
  liveAgents = [{ ...agent('parent', 60000), program: { icon: 'fixture.svg', tint: true } }];
  liveTerminals = [helper('child', 'parent')];
  render(view);
  assert.ok(nodes.some(node => node.id === 'sub-child'));
  nodes.find(node => node.id === 'fold-parent').handlers.on_click({}, cx);
  const reopened = createView();
  render(reopened);
  assert.ok(!nodes.some(node => node.id === 'sub-child'));
  nodes.find(node => node.id === 'agent-fold-parent').handlers.on_click({}, cx);
  render(createView());
  assert.ok(nodes.some(node => node.id === 'sub-child'));
});

test('helper choices merge across copies and stay separate from section folds', () => {
  const first = setup(), second = createView();
  first.toggleHelpers('local', cx);
  second.toggleHelpers('remote/parent', cx);
  assert.deepEqual([...createView().helperFolds()], ['local', 'remote/parent']);
  first.toggleHelpers('local', cx);
  assert.deepEqual([...second.helperFolds()], ['remote/parent']);
  first.folded.add('sec-2');
  assert.equal(createView().folded.size, 0);
  assert.deepEqual([...createView().helperFolds()], ['remote/parent']);
});

test('missing or malformed saved helper choices leave helpers visible', () => {
  const view = setup();
  liveAgents = [agent('parent', 60000)];
  liveTerminals = [helper('child', 'parent')];
  for (const value of [undefined, '{bad json', 'null', '{}', '[null, 42]']) {
    stored.set('helpers.folded', value);
    render(view);
    assert.ok(nodes.some(node => node.id === 'sub-child'));
  }
});
