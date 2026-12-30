import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {build} from 'esbuild';

const here = (p) => new URL(p, import.meta.url).pathname;
const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

/** Bundles a source file. `stubs` maps the end of an import path to the text of a stand-in module. */
async function bundle(entry, stubs = {}) {
    const plugin = {name: 'stubs', setup: (b) => {
        b.onResolve({filter: /.*/}, (a) => {
            const name = Object.keys(stubs).find((k) => a.path.endsWith(k));
            return name ? {path: name, namespace: 'stub'} : null;
        });
        b.onLoad({filter: /.*/, namespace: 'stub'}, (a) => ({contents: stubs[a.path]}));
    }};
    const out = await build({entryPoints: [here(entry)], bundle: true, write: false, format: 'iife', plugins: [plugin],
        define: {__DATA_VERSION__: '"t"', __CHROMIUM_MV3__: 'false', __CHROMIUM_MV2__: 'false', __FIREFOX_MV2__: 'false', __THUNDERBIRD__: 'false', __PLUS__: 'false', __TEST__: 'false', __DEBUG__: 'false', __LOG__: 'false', __WATCH__: 'false'}});
    return out.outputFiles[0].text;
}

function event() {
    const listeners = [];
    return {addListener: (f) => listeners.push(f), fire: (...args) => listeners.map((f) => f(...args))};
}

/** Just enough of the extension API. `sent` records messages to tabs; `answer` replies to them. */
function fakeApi(stored, {url = 'https://www.example.com/a', answer = () => Promise.resolve(null)} = {}) {
    const store = {...stored};
    const api = {
        sent: [], scripts: [], injected: [],
        storage: {onChanged: event(), local: {
            get: async (keys) => (keys === null ? {...store} : Object.fromEntries([keys].flat().filter((k) => k in store).map((k) => [k, structuredClone(store[k])]))),
            set: async (v) => {
                Object.assign(store, structuredClone(v));
                api.storage.onChanged.fire(Object.fromEntries(Object.entries(v).map(([k, newValue]) => [k, {newValue}])), 'local');
            },
            remove: async () => {},
        }},
        scripting: {
            getRegisteredContentScripts: async () => api.scripts,
            unregisterContentScripts: async () => (api.scripts = []),
            registerContentScripts: async (s) => (api.scripts = s),
            executeScript: async (a) => api.injected.push(a),
        },
        tabs: {query: async () => [{id: 7, url}], sendMessage: (id, m) => (api.sent.push(m), answer(m))},
        runtime: {onMessage: event(), onInstalled: event(), onStartup: event(), getURL: (p) => p, getManifest: () => ({version: '1.1.0'}), sendMessage: async (m) => (api.sent.push(m), answer(m))},
        commands: {onCommand: event()},
    };
    api.settings = () => store.settings;
    return api;
}

const background = await bundle('../src/background.ts');

async function runBackground(settings, options) {
    const api = fakeApi({settings, dataVersion: 't'}, options);
    new Function('browser', 'globalThis', background)(api, {browser: api});
    await tick();
    return api;
}

const script = (api, id) => api.scripts.find((s) => s.id === id);

test('settings from 1.0 carry over', async () => {
    const mod = await build({entryPoints: [here('../src/shared.ts')], bundle: true, write: false, format: 'esm'});
    const {withDefaults} = await import(`data:text/javascript,${encodeURIComponent(mod.outputFiles[0].text)}`);
    const never = withDefaults({mode: 'off', brightness: 90, sites: {'a.example': 'off', 'b.example': 'force'}});
    assert.equal(never.enabled, false);
    assert.equal(never.mode, 'on');
    assert.equal(never.brightness, 90);
    assert.deepEqual(never.sites, {'a.example': 'off', 'b.example': 'force'});
    assert.deepEqual(never.light, {});
    assert.deepEqual([withDefaults({mode: 'auto'}).enabled, withDefaults({mode: 'auto'}).mode], [true, 'auto']);
    assert.deepEqual([withDefaults({enabled: false, mode: 'auto'}).enabled, withDefaults({enabled: false, mode: 'auto'}).mode], [false, 'auto']);
    assert.equal(withDefaults(undefined).enabled, true);
});

test('with no choice made the scripts are registered as before', async () => {
    const api = await runBackground(undefined);
    assert.deepEqual(api.scripts.map((s) => s.id), ['cover', 'proxy', 'engine']);
    assert.ok(api.scripts.every((s) => !('excludeMatches' in s)));
    assert.deepEqual(script(api, 'cover').css, ['cover-always.css']);
});

test('a site switched off gets nothing; a site turned light gets the engine but no dark cover', async () => {
    const api = await runBackground({sites: {'off.example': 'off', 'force.example': 'force'}, light: {'light.example': true}});
    const off = ['*://off.example/*', '*://www.off.example/*'];
    assert.deepEqual(script(api, 'engine').excludeMatches, off);
    assert.deepEqual(script(api, 'proxy').excludeMatches, off);
    assert.deepEqual(script(api, 'cover').excludeMatches, [...off, '*://light.example/*', '*://www.light.example/*']);
});

test('the master switch takes every script away and gives the earlier choice back', async () => {
    const api = await runBackground({mode: 'auto'});
    await api.storage.local.set({settings: {...api.settings(), enabled: false}});
    await tick();
    assert.deepEqual(api.scripts, []);
    assert.equal(api.injected.length, 0);
    await api.storage.local.set({settings: {...api.settings(), enabled: true}});
    await tick();
    assert.deepEqual(script(api, 'cover').css, ['cover.css']);
    assert.ok(api.injected.length > 0);
});

test('the shortcut switches this site and keeps its Light choice', async () => {
    const api = await runBackground({light: {'example.com': true}});
    api.commands.onCommand.fire('toggle-site');
    await tick();
    assert.equal(api.settings().sites['example.com'], 'off');
    assert.deepEqual(api.settings().light, {'example.com': true});
    api.commands.onCommand.fire('toggle-site');
    await tick();
    assert.deepEqual(api.settings().sites, {});
    assert.deepEqual(api.settings().light, {'example.com': true});
});

test('the shortcut does nothing while Gloam is off for all of Safari', async () => {
    const api = await runBackground({mode: 'off'});
    api.commands.onCommand.fire('toggle-site');
    await tick();
    assert.deepEqual(api.settings(), {mode: 'off'});
});

test('a frame of a site turned light is told whether the page was inverted', async () => {
    const api = await runBackground({light: {'example.com': true}}, {answer: async () => ({state: 'lightened'})});
    const ask = (m) => new Promise((reply) => api.runtime.onMessage.fire(m, {tab: {id: 7, url: 'https://example.com/'}, frameId: 3}, reply));
    assert.equal((await ask({t: 'inverted', light: true})).inverted, true);
    assert.equal((await ask({t: 'inverted'})).site, null);
    api.runtime.onMessage.fire({t: 'turned', state: 'lightened'}, {tab: {id: 7}, frameId: 0}, () => {});
    assert.deepEqual(api.sent.at(-1), {t: 'top', inverted: true});
});

const popup = await bundle('../src/popup.ts');

function element(extra = {}) {
    const on = {};
    return {checked: false, disabled: false, hidden: false, textContent: '', value: '', ...extra,
        addEventListener: (name, f) => (on[name] = f), fire: (name) => on[name]()};
}

/** Opens the popup over stand-ins for its elements. */
async function openPopup(settings, options) {
    const api = fakeApi({settings}, options);
    const byId = Object.fromEntries(['all-on', 'all-status', 'site-on', 'host', 'status', 'tones', 'force', 'reset', 'brightness', 'contrast', 'sepia'].map((id) => [id, element()]));
    const radios = {tone: ['dark', 'light'].map((value) => element({value})), mode: ['auto', 'on'].map((value) => element({value}))};
    const outputs = {};
    const document = {
        getElementById: (id) => byId[id],
        querySelector: (q) => (outputs[q] ??= element()),
        querySelectorAll: (q) => radios[q.match(/name=(\w+)/)[1]],
    };
    new Function('browser', 'globalThis', 'document', 'matchMedia', popup)(api, {browser: api}, document, () => ({matches: false}));
    await tick();
    return {api, byId, radios, $: (id) => byId[id]};
}

test('the popup is drawn and takes clicks while the page never answers', async () => {
    const {api, $, radios} = await openPopup({mode: 'auto'}, {answer: () => new Promise(() => {})});
    assert.equal($('host').textContent, 'example.com');
    assert.equal($('all-on').checked, true);
    assert.equal($('all-status').textContent, 'Gloam is on.');
    assert.equal($('site-on').checked, true);
    assert.equal($('tones').hidden, false);
    radios.tone[1].checked = true;
    radios.tone[1].fire('change');
    await tick();
    assert.deepEqual(api.settings().light, {'example.com': true});
    await tick(1050);
    assert.equal($('status').textContent, 'The page is busy. Reload it if nothing changes.');
});

test('a shortcut pressed while the popup is open is shown, and kept by the next choice', async () => {
    const {api, $, radios} = await openPopup(undefined, {answer: async () => ({state: 'darkened'})});
    await api.storage.local.set({settings: {sites: {'example.com': 'off'}, enabled: true}});
    assert.equal($('site-on').checked, false);
    radios.mode[0].fire('change');
    await tick();
    assert.deepEqual([api.settings().sites, api.settings().mode], [{'example.com': 'off'}, 'auto']);
});

test('two changes at once are both kept', async () => {
    const {api, $, radios} = await openPopup(undefined, {answer: async () => ({state: 'darkened'})});
    $('all-on').checked = false;
    $('all-on').fire('change');
    radios.mode[0].fire('change');
    await tick();
    assert.deepEqual([api.settings().enabled, api.settings().mode], [false, 'auto']);
});

test('an answer from before a change is dropped, and a late one still counts', async () => {
    const replies = [];
    const {$, radios} = await openPopup(undefined, {answer: () => new Promise((resolve) => replies.push(resolve))});
    radios.tone[1].checked = true;
    radios.tone[1].fire('change');
    replies[0]({state: 'darkened'});
    await tick();
    assert.equal($('status').textContent, 'Checking this page.');
    await tick(2000);
    replies.at(-1)({state: 'lightened'});
    await tick();
    assert.equal($('status').textContent, 'Turned light by Gloam.');
});

test('the master switch in the popup keeps the earlier choice and explains the dimmed site switch', async () => {
    const {api, $} = await openPopup({mode: 'auto'}, {answer: async () => ({state: 'off'})});
    $('all-on').checked = false;
    $('all-on').fire('change');
    await tick();
    assert.deepEqual([api.settings().enabled, api.settings().mode], [false, 'auto']);
    assert.equal($('all-status').textContent, 'Gloam is off for every site.');
    assert.equal($('site-on').disabled, true);
    assert.equal($('tones').hidden, true);
    assert.equal($('status').textContent, 'Turn on All of Safari to change this site.');
});

test('a page Safari protects says so', async () => {
    const {$} = await openPopup(undefined, {url: 'about:blank'});
    assert.equal($('site-on').disabled, true);
    assert.equal($('tones').hidden, true);
    assert.equal($('status').textContent, 'Safari does not let extensions change this page.');
});

const content = await bundle('../src/content.ts', {
    '/defaults': 'export const DEFAULT_THEME = {};',
    '/dynamic-theme': 'export const createOrUpdateDynamicTheme = () => page.log.push("darken"); export const removeDynamicTheme = () => page.log.push("undarken");',
    '/dynamic-theme/csp': 'export const learnPolicy = () => page.policy;',
    '/utils/url': 'export const isURLInList = () => false;',
    './guard': 'export const startGuard = () => {}; export const stopGuard = () => {};',
    './invert': 'export const invert = (theme, fixes, isTop, ground) => page.log.push(`invert ${isTop ? "page" : "frame"} [${ground ?? ""}]`); export const stopInverting = () => page.log.push("uninvert");',
    './native': 'export const pageIsDark = (root, themeOnly, baseCounts) => { page.asked = [themeOnly, baseCounts]; return page.dark; }; export const groundFor = () => "ground"; export const asJudged = () => false; export const looksTheSame = () => false; export const rememberLook = () => {};',
});

/** Runs the content script on a stand-in page. `dark` is whether the page as its author painted it is dark. */
async function openPage(settings, {dark = true, systemDark = false, frame = false, topInverted = false, policy = Promise.resolve()} = {}) {
    const api = fakeApi({settings}, {answer: async (m) => (m.t === 'inverted' ? {inverted: topInverted} : null)});
    class HTMLElement {}
    const root = Object.assign(new HTMLElement(), {dataset: {}, offsetHeight: 1});
    const window = {setTimeout: (f) => (page.timer = f, 1)};
    window.top = frame ? {} : window;
    const page = {log: [], dark, policy};
    const env = {
        browser: api, globalThis: {browser: api}, window, page, HTMLElement,
        document: {documentElement: root, body: {}, head: {querySelectorAll: () => []}, readyState: 'loading', addEventListener() {}},
        location: {hostname: 'example.com', href: 'https://example.com/', ancestorOrigins: frame ? ['https://example.com'] : []},
        matchMedia: () => ({matches: systemDark, addEventListener() {}}),
        innerWidth: 800, innerHeight: 600, addEventListener() {}, clearTimeout() {},
        navigator: {userActivation: {isActive: true}},
        MutationObserver: class { constructor(f) { page.changed = f; } observe() {} disconnect() {} },
    };
    new Function(...Object.keys(env), content)(...Object.values(env));
    await tick();
    return {api, page, state: () => root.dataset.gloam};
}

const light = {light: {'example.com': true}};

test('a dark page of a site turned light is inverted, even with the Mac light and With my Mac chosen', async () => {
    const got = await openPage({...light, mode: 'auto'});
    assert.equal(got.state(), 'lightened');
    assert.deepEqual(got.page.log, ['invert page [ground]']);
    assert.deepEqual(got.api.sent.filter((m) => m.t === 'turned'), [{t: 'turned', state: 'lightened'}]);
});

test('a light page of such a site is left alone', async () => {
    const got = await openPage(light, {dark: false, systemDark: true});
    assert.equal(got.state(), 'native');
    assert.deepEqual(got.page.log, []);
});

test('a frame is not inverted a second time', async () => {
    const inside = await openPage(light, {frame: true, topInverted: true});
    assert.deepEqual(inside.page.log, ['invert frame []']);
    const beside = await openPage(light, {frame: true, topInverted: false});
    assert.deepEqual(beside.page.log, []);
    assert.equal(beside.state(), 'native');
});

test('Dark, Light and off are swapped without a reload, each taking the last one off', async () => {
    const got = await openPage(undefined, {dark: false});
    assert.deepEqual(got.page.log, ['darken']);
    const choose = async (settings) => {
        got.page.log.length = 0;
        await got.api.storage.local.set({settings});
        await tick();
        return [got.state(), ...got.page.log];
    };
    // Once ours is off, the page as its author painted it is what is measured.
    got.page.dark = true;
    assert.deepEqual(await choose(light), ['lightened', 'undarken', 'invert page [ground]']);
    assert.deepEqual(await choose({}), ['native', 'uninvert']);
    assert.deepEqual(await choose(light), ['lightened', 'invert page [ground]']);
    assert.deepEqual(await choose({...light, enabled: false}), ['off', 'uninvert']);
});

test('Light chosen while darkening is still under way does not get both', async () => {
    let learned;
    const got = await openPage(undefined, {dark: false, policy: new Promise((resolve) => (learned = resolve))});
    got.page.dark = true;
    // Same turn, so the answer arrives before the page is judged again.
    const saved = got.api.storage.local.set({settings: light});
    learned();
    await saved;
    await tick();
    assert.equal(got.state(), 'lightened');
    assert.deepEqual(got.page.log, ['invert page [ground]']);
});

test('a dialog does not turn a site turned light, its own theme button does', async () => {
    const got = await openPage(light, {dark: false});
    const change = (oldValue, now) => {
        got.page.changed([{attributeName: 'class', oldValue, target: {classList: now}}]);
        got.page.timer();
        return got.page.asked;
    };
    assert.deepEqual(change('', ['modal-open']), [true, false]);
    assert.deepEqual(change('modal-open', ['lightbox-open']), [true, false]);
    assert.deepEqual(change('', ['theatre-mode']), [true, false]);
    assert.deepEqual(change('modal-open', ['theme-dark']), [false, false]);
    assert.deepEqual(change('theme-dark', ['theme-dark', 'high-contrast']), [false, false]);
    assert.deepEqual(change('theme-dark', ['theme-dark', 'modal-open']), [true, false]);
    got.page.dark = true;
    change('theme-light', ['theme-dark']);
    assert.equal(got.state(), 'lightened');
    assert.deepEqual(change('', ['modal-open']), [false, true]);
    assert.deepEqual(change('theme-dark', ['theme-light']), [false, false]);
});

test('the version is the same everywhere', () => {
    const version = (p) => JSON.parse(readFileSync(here(p), 'utf8')).version;
    assert.equal(version('../static/manifest.json'), '1.1.0');
    assert.equal(version('../package.json'), '1.1.0');
    assert.equal(version('../package-lock.json'), '1.1.0');
});
