import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initTabPanels } from '../tab-panels.js';

function mockChrome(t, supportsClose = true) {
  const on = {};
  const calls = [];
  const event = name => ({ addListener: fn => { on[name] = fn; } });
  const record = method => async options => { calls.push([method, options]); };
  const sidePanel = { setOptions: record('set'), open: record('open') };
  if (supportsClose) {
    Object.assign(sidePanel, { close: record('close'), onOpened: event('opened'), onClosed: event('closed') });
  }
  globalThis.chrome = {
    runtime: { onInstalled: event('install'), onStartup: event('startup') },
    tabs: {
      query: async () => [{ id: 7 }, { id: 8 }, { id: -1 }, {}],
      onCreated: event('create'), onReplaced: event('replace'), onActivated: event('activate'), onUpdated: event('update'),
    },
    windows: { onRemoved: event('removeWindow') },
    sidePanel,
  };
  t.after(() => { delete globalThis.chrome; });
  return { on, calls, openPanel: initTabPanels() };
}

const enabled = tabId => ['set', { tabId, path: 'panel.html', enabled: true }];

test('existing and new tabs get contextual entries; an explicit open keeps the menu gesture', async t => {
  const { on, calls, openPanel } = mockChrome(t);
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url)));
  assert.equal(manifest.side_panel?.default_path, undefined);
  await on.install();
  await on.startup();
  await on.create({ id: 9 });
  await on.replace(10, 9);
  assert.deepEqual(calls.splice(0), [enabled(7), enabled(8), enabled(7), enabled(8), enabled(9), enabled(10)]);

  let registered;
  chrome.sidePanel.setOptions = options => {
    calls.push(['set', options]);
    return new Promise(resolve => { registered = resolve; });
  };
  const opened = openPanel({ id: 8, windowId: 1 });
  assert.deepEqual(calls, [enabled(8), ['open', { tabId: 8 }]]);
  registered();
  await opened;
});

test('navigation closes only its own tab, including a new video URL or a load without URL permission', async t => {
  const { on, calls } = mockChrome(t);
  const tab = { url: 'https://example.test/watch?v=1', active: false, windowId: 1 };
  await on.update(8, { title: 'New title' }, tab);
  await on.update(8, { status: 'loading' }, tab); // reload of the same readable URL
  await on.update(7, { status: 'complete' }, {});
  assert.deepEqual(calls, []);
  await on.update(8, { url: 'https://example.test/watch?v=2' }, tab);
  await on.update(7, { status: 'loading' }, { active: false, windowId: 1 });
  await on.activate({ tabId: 8, windowId: 1 });
  assert.deepEqual(calls, [['close', { tabId: 8 }], ['close', { tabId: 7 }]]);
});

test('switching tabs finishes an interrupted close, but respects explicit reopens in the same window', async t => {
  const { on, calls, openPanel } = mockChrome(t);
  const tab = { id: 8, active: true, windowId: 1 };
  const navigate = () => on.update(tab.id, { url: 'https://example.test/next' }, tab);
  const leave = () => on.activate({ tabId: 9, windowId: 1 });
  const close = ['close', { tabId: 8 }];
  await navigate();
  await on.activate({ tabId: 12, windowId: 2 });
  await leave();
  await leave();
  assert.deepEqual(calls.splice(0), [close, close]);

  await navigate();
  await openPanel(tab);
  await leave();
  assert.deepEqual(calls.splice(0), [close, enabled(8), ['open', { tabId: 8 }]]);
  for (const event of [on.closed, on.opened]) {
    await navigate();
    event({ tabId: tab.id, windowId: tab.windowId });
    await leave();
    assert.deepEqual(calls.splice(0), [close]);
  }
});

test('Chrome 140 resets the navigated tab and leaves its native open command available', async t => {
  const { on, calls } = mockChrome(t, false);
  await on.update(8, { status: 'loading' }, { active: false });
  await on.update(7, { url: 'https://example.test/next' }, { active: true });
  assert.deepEqual(calls, [
    ['set', { tabId: 8, enabled: false }], enabled(8),
    ['set', { tabId: 7, enabled: false }], enabled(7),
  ]);
});
