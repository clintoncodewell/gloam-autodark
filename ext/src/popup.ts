import {api, DEFAULTS, siteKey, withDefaults} from './shared';
import type {Mode, Settings} from './shared';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const LOOKS = ['brightness', 'contrast', 'sepia'] as const;
const siteOn = $<HTMLInputElement>('site-on');
const force = $<HTMLButtonElement>('force');
const reset = $<HTMLButtonElement>('reset');

let settings: Settings;
let tabId = 0;
let host = '';
let pageState: string | null = null;

const save = () => api.storage.local.set({settings});

function statusText(): string {
    if (!host) {
        return 'Safari does not let extensions change this page.';
    }
    if (settings.mode === 'off') {
        return 'Gloam is off for every site.';
    }
    if (settings.sites[host] === 'off') {
        return 'Off here. The site shows its own colours.';
    }
    if (settings.mode === 'auto' && !matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'Waiting. Your Mac is in light mode.';
    }
    switch (pageState) {
        case 'native': return 'This site is already dark, so Gloam left it alone.';
        case 'darkened': return 'Darkened by Gloam.';
        case 'waiting': return 'Page is still loading.';
        default: return 'Reload the page to darken it.';
    }
}

function render() {
    $('host').textContent = host || 'This page';
    siteOn.disabled = !host || settings.mode === 'off';
    siteOn.checked = Boolean(host) && settings.mode !== 'off' && settings.sites[host] !== 'off';
    $('status').textContent = statusText();
    const forced = settings.sites[host] === 'force';
    force.hidden = !siteOn.checked || !(forced || pageState === 'native');
    force.textContent = forced ? 'Use the site’s own dark theme' : 'Darken it anyway';
    document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach((r) => (r.checked = r.value === settings.mode));
    for (const k of LOOKS) {
        $<HTMLInputElement>(k).value = String(settings[k]);
        document.querySelector(`output[for=${k}]`)!.textContent = `${settings[k]}%`;
    }
    reset.disabled = LOOKS.every((k) => settings[k] === DEFAULTS[k]);
}

async function readPage() {
    if (host) {
        pageState = (await api.tabs.sendMessage(tabId, {t: 'status'}, {frameId: 0}).catch(() => null))?.state ?? null;
    }
    render();
}

async function change(edit: () => void) {
    edit();
    render();
    await save();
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
    await readPage();

    siteOn.addEventListener('change', () => change(() => {
        if (siteOn.checked) {
            delete settings.sites[host];
        } else {
            settings.sites[host] = 'off';
        }
    }));
    force.addEventListener('click', () => change(() => {
        if (settings.sites[host] === 'force') {
            delete settings.sites[host];
        } else {
            settings.sites[host] = 'force';
        }
    }));
    document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach((r) => r.addEventListener('change', () => change(() => (settings.mode = r.value as Mode))));
    for (const k of LOOKS) {
        const input = $<HTMLInputElement>(k);
        input.addEventListener('input', () => (document.querySelector(`output[for=${k}]`)!.textContent = `${input.value}%`));
        input.addEventListener('change', () => change(() => (settings[k] = Number(input.value))));
    }
    reset.addEventListener('click', () => change(() => LOOKS.forEach((k) => (settings[k] = DEFAULTS[k]))));
}

main();
