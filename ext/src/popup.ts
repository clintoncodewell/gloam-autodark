import {api, DEFAULTS, editSettings, siteKey, withDefaults} from './shared';
import type {Mode, Settings} from './shared';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const LOOKS = ['brightness', 'contrast', 'sepia'] as const;
const allOn = $<HTMLInputElement>('all-on');
const siteOn = $<HTMLInputElement>('site-on');
const tones = $<HTMLFieldSetElement>('tones');
const force = $<HTMLButtonElement>('force');
const reset = $<HTMLButtonElement>('reset');

let settings: Settings;
let tabId = 0;
let host = '';
/** What the page last said. Undefined while it has not been asked or has not answered yet, null if it will not. */
let pageState: string | null | undefined;
/** Counts questions and changes, so an answer from before the latest one is dropped. */
let asked = 0;
/** After this long without an answer, the popup says the page is busy. */
const ANSWER_MS = 700;

function statusText(): string {
    if (!host) {
        return 'Safari does not let extensions change this page.';
    }
    if (!settings.enabled) {
        return 'Turn on All of Safari to change this site.';
    }
    if (settings.sites[host] === 'off') {
        return 'Off here. The site shows its own colours.';
    }
    const light = Boolean(settings.light[host]);
    if (!light && settings.mode === 'auto' && !matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'Waiting. Your Mac is in light mode.';
    }
    if (pageState === undefined) {
        return 'Checking this page.';
    }
    if (pageState === 'busy') {
        return 'The page is busy. Reload it if nothing changes.';
    }
    if (pageState === 'waiting') {
        return 'Page is still loading.';
    }
    if (pageState === 'native') {
        return `This site is already ${light ? 'light' : 'dark'}, so Gloam left it alone.`;
    }
    if (pageState === (light ? 'lightened' : 'darkened')) {
        return light ? 'Turned light by Gloam.' : 'Darkened by Gloam.';
    }
    return `Reload the page to ${light ? 'lighten' : 'darken'} it.`;
}

/** The part that depends on the page's answer. Drawn alone when one arrives, so a slider being dragged stays put. */
function renderPage() {
    $('status').textContent = statusText();
    const forced = settings.sites[host] === 'force';
    force.hidden = !siteOn.checked || Boolean(settings.light[host]) || !(forced || pageState === 'native');
    force.textContent = forced ? 'Use the site’s own dark theme' : 'Darken it anyway';
}

function render() {
    allOn.checked = settings.enabled;
    $('all-status').textContent = settings.enabled ? 'Gloam is on.' : 'Gloam is off for every site.';
    $('host').textContent = host || 'This page';
    siteOn.disabled = !host || !settings.enabled;
    siteOn.checked = Boolean(host) && settings.enabled && settings.sites[host] !== 'off';
    const light = Boolean(settings.light[host]);
    tones.hidden = !siteOn.checked;
    document.querySelectorAll<HTMLInputElement>('input[name=tone]').forEach((r) => (r.checked = r.value === (light ? 'light' : 'dark')));
    renderPage();
    document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach((r) => (r.checked = r.value === settings.mode));
    for (const k of LOOKS) {
        $<HTMLInputElement>(k).value = String(settings[k]);
        document.querySelector(`output[for=${k}]`)!.textContent = `${settings[k]}%`;
    }
    reset.disabled = LOOKS.every((k) => settings[k] === DEFAULTS[k]);
}

async function readPage() {
    if (!host) {
        return;
    }
    const mine = ++asked;
    const timer = setTimeout(() => {
        if (mine === asked && pageState === undefined) {
            pageState = 'busy';
            renderPage();
        }
    }, ANSWER_MS);
    const reply: any = await api.tabs.sendMessage(tabId, {t: 'status'}, {frameId: 0}).catch(() => null);
    clearTimeout(timer);
    if (mine === asked) {
        pageState = reply?.state ?? null;
        renderPage();
    }
}

/** Shown at once, then made to the settings as stored, which the shortcut may have changed since the popup opened. */
async function change(edit: (s: Settings) => void) {
    edit(settings);
    asked++;
    render();
    await editSettings(edit);
    // The page needs a moment to apply the change before it can report it.
    setTimeout(readPage, 250);
    setTimeout(readPage, 1200);
}

async function main() {
    const [stored, [tab]] = await Promise.all([api.storage.local.get('settings'), api.tabs.query({active: true, currentWindow: true})]);
    settings = withDefaults(stored.settings);
    if (/^https?:/.test(tab?.url ?? '')) {
        host = siteKey(new URL(tab.url).hostname);
        tabId = tab.id;
    }

    allOn.addEventListener('change', () => {
        const on = allOn.checked;
        // What the page last said was about the other choice. The same goes for the site switch and Dark or Light.
        pageState = undefined;
        change((s) => (s.enabled = on));
    });
    document.querySelectorAll<HTMLInputElement>('input[name=tone]').forEach((r) => r.addEventListener('change', () => {
        pageState = undefined;
        change((s) => {
            if (r.value === 'light') {
                s.light[host] = true;
            } else {
                delete s.light[host];
            }
        });
    }));
    const rule = (value: 'off' | 'force' | null) => change((s) => {
        if (value) {
            s.sites[host] = value;
        } else {
            delete s.sites[host];
        }
    });
    siteOn.addEventListener('change', () => {
        pageState = undefined;
        rule(siteOn.checked ? null : 'off');
    });
    force.addEventListener('click', () => rule(settings.sites[host] === 'force' ? null : 'force'));
    document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach((r) => r.addEventListener('change', () => change((s) => (s.mode = r.value as Mode))));
    for (const k of LOOKS) {
        const input = $<HTMLInputElement>(k);
        input.addEventListener('input', () => (document.querySelector(`output[for=${k}]`)!.textContent = `${input.value}%`));
        input.addEventListener('change', () => {
            const value = Number(input.value);
            change((s) => (s[k] = value));
        });
    }
    reset.addEventListener('click', () => change((s) => LOOKS.forEach((k) => (s[k] = DEFAULTS[k]))));

    // The shortcut can change this site while the popup is open.
    api.storage.onChanged.addListener((changes: any, area: string) => {
        const next = area === 'local' && changes.settings && withDefaults(changes.settings.newValue);
        if (next && JSON.stringify(next) !== JSON.stringify(settings)) {
            settings = next;
            asked++;
            pageState = undefined;
            render();
            setTimeout(readPage, 250);
        }
    });

    // Only now, so the popup is drawn and takes clicks whatever the page does.
    render();
    await readPage();
}

main();
