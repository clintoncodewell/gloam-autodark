import {loadAsDataURL, loadAsText, shouldIgnoreCors} from '../../engine/utils/network';
import {isURLInList} from '../../engine/utils/url';
import {api, INVERTED, siteKey, withDefaults} from './shared';
import type {Settings} from './shared';

declare const __DATA_VERSION__: string;

async function getSettings(): Promise<Settings> {
    return withDefaults((await api.storage.local.get('settings')).settings);
}

async function seedSiteData() {
    const {dataVersion} = await api.storage.local.get('dataVersion');
    if (dataVersion === __DATA_VERSION__) {
        return;
    }
    const data = await (await fetch(api.runtime.getURL('site-data.json'))).json();
    const all = await api.storage.local.get(null);
    const stale = Object.keys(all).filter((k) => k.startsWith('s:') && !(k in data));
    if (stale.length) {
        await api.storage.local.remove(stale);
    }
    await api.storage.local.set({...data, dataVersion: __DATA_VERSION__});
}

function patternsFor(host: string): string[] {
    const hosts = /^[\d.]+$|^\[/.test(host) || !host.includes('.') ? [host] : [host, `www.${host}`];
    return hosts.map((h) => `*://${h}/*`);
}

function wantedScripts(s: Settings) {
    if (!s.enabled) {
        return [];
    }
    const off = Object.keys(s.sites).filter((h) => s.sites[h] === 'off');
    const without = (hosts: string[]) => (hosts.length ? {excludeMatches: hosts.flatMap(patternsFor)} : {});
    const every = {matches: ['*://*/*'], runAt: 'document_start', persistAcrossSessions: true};
    const base = {...every, ...without(off)};
    return [
        // A site that is turned light must not be held dark first.
        {...every, ...without([...new Set([...off, ...Object.keys(s.light)])]), id: 'cover', css: [s.mode === 'on' ? 'cover-always.css' : 'cover.css'], allFrames: false},
        {...base, id: 'proxy', js: ['proxy.js'], world: 'MAIN', allFrames: true},
        {...base, id: 'engine', js: ['content.js'], allFrames: true},
    ];
}

let queue: Promise<unknown> = Promise.resolve();
function syncScripts() {
    queue = queue.catch(() => {}).then(async () => {
        const settings = await getSettings();
        const wanted = wantedScripts(settings);
        const signature = JSON.stringify([__DATA_VERSION__, api.runtime.getManifest().version, wanted]);
        const current = await api.scripting.getRegisteredContentScripts();
        const {scriptSignature} = await api.storage.local.get('scriptSignature');
        if (signature === scriptSignature && current.length === wanted.length) {
            return;
        }
        if (current.length) {
            await api.scripting.unregisterContentScripts({ids: current.map((c: any) => c.id)});
        }
        if (wanted.length) {
            await api.scripting.registerContentScripts(wanted);
        }
        await api.storage.local.set({scriptSignature: signature});
    });
    return queue;
}

/** Tabs opened while a site was off have no script in them yet. */
async function reachOpenTabs() {
    const settings = await getSettings();
    if (!settings.enabled) {
        return;
    }
    for (const tab of await api.tabs.query({})) {
        if (!/^https?:/.test(tab.url ?? '') || settings.sites[siteKey(new URL(tab.url).hostname)] === 'off') {
            continue;
        }
        try {
            // Every frame, because one opened while Gloam was off has no script even when its page does. Repeats do nothing.
            await api.scripting.executeScript({target: {tabId: tab.id, allFrames: true}, files: ['proxy.js'], world: 'MAIN'});
            await api.scripting.executeScript({target: {tabId: tab.id, allFrames: true}, files: ['content.js']});
        } catch {
            // Pages Safari protects cannot be reached.
        }
    }
}

const MAX_HOSTS_PER_PAGE = 48;
const pageHosts = new Map<string, Set<string>>();

/** Stops one page from using us to call on an endless list of addresses. */
function overHostLimit(sender: any, host: string): boolean {
    const page = `${sender.tab.id} ${sender.tab.url ?? sender.url}`;
    const hosts = pageHosts.get(page) ?? new Set<string>();
    pageHosts.delete(page);
    pageHosts.set(page, hosts);
    if (pageHosts.size > 60) {
        pageHosts.delete(pageHosts.keys().next().value!);
    }
    if (hosts.has(host)) {
        return false;
    }
    if (hosts.size >= MAX_HOSTS_PER_PAGE) {
        return true;
    }
    hosts.add(host);
    return false;
}

/** Re-reads a stylesheet or image the page already uses, without cookies. Nothing else is ever requested. */
async function fetchForPage(m: any, sender: any) {
    const url = new URL(m.url);
    const origin = sender.origin ?? new URL(sender.url).origin;
    if (!/^https?:$/.test(url.protocol) || (url.origin !== origin && (shouldIgnoreCors(url) || overHostLimit(sender, url.host)))) {
        throw new Error('Address not allowed');
    }
    if (m.responseType === 'text') {
        return loadAsText(m.url, 'text/css', origin);
    }
    const data = await loadAsDataURL(m.url, undefined, origin);
    if (!data.startsWith('data:image/')) {
        throw new Error('Not an image');
    }
    // Every JPEG file starts with the same three bytes, "/9j/" in this form. The page is told only that it is one.
    if (m.solidIsEnough && data.startsWith('/9j/', data.indexOf(',') + 1)) {
        return 'data:image/jpeg;base64,';
    }
    return data;
}

api.runtime.onMessage.addListener((m: any, sender: any, reply: (r: any) => void) => {
    if (m?.t === 'inverted') {
        // A frame knows only the origin of the page it sits in. It is told which listed pattern that page matches, never its address.
        const site = INVERTED.find((p) => isURLInList(sender.tab?.url ?? '', [p])) ?? null;
        // A frame of a site the person turns light asks too, whatever the page's address.
        if (!site && !m.light) {
            reply({site});
            return false;
        }
        // And whether that page was in fact inverted, or left alone. It answers once it knows.
        api.tabs.sendMessage(sender.tab.id, {t: 'verdict'}, {frameId: 0})
            .then((top: any) => reply({site, inverted: top?.state === (m.light ? 'lightened' : 'darkened')}), () => reply({site, inverted: false}));
        return true;
    }
    if (m?.t === 'turned' && sender.tab && sender.frameId === 0) {
        api.tabs.sendMessage(sender.tab.id, {t: 'top', inverted: m.state === 'darkened' || m.state === 'lightened'}).catch(() => {});
        return false;
    }
    if (m?.t !== 'fetch' || !sender.tab) {
        return false;
    }
    fetchForPage(m, sender).then((data) => reply({data}), (err) => reply({error: String(err?.message ?? err)}));
    return true;
});

api.storage.onChanged.addListener((changes: any, area: string) => {
    if (area === 'local' && changes.settings) {
        syncScripts().then(reachOpenTabs);
    }
});

api.commands?.onCommand.addListener(async (command: string) => {
    if (command !== 'toggle-site') {
        return;
    }
    const [tab] = await api.tabs.query({active: true, currentWindow: true});
    if (!/^https?:/.test(tab?.url ?? '')) {
        return;
    }
    const settings = await getSettings();
    if (!settings.enabled) {
        return;
    }
    const key = siteKey(new URL(tab.url).hostname);
    if (settings.sites[key] === 'off') {
        delete settings.sites[key];
    } else {
        settings.sites[key] = 'off';
    }
    await api.storage.local.set({settings});
});

const start = () => Promise.all([seedSiteData(), syncScripts()]);
api.runtime.onInstalled.addListener(() => start().then(reachOpenTabs));
api.runtime.onStartup.addListener(start);
start();
