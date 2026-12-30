import {api, DEFAULTS, siteKey, withDefaults} from './shared';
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
/** A page that is busy or stuck is not waited for longer than this. */
const ANSWER_MS = 700;

const save = () => api.storage.local.set({settings});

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

function render() {
    allOn.checked = settings.enabled;
    $('all-status').textContent = settings.enabled ? 'Gloam is on.' : 'Gloam is off for every site.';
    $('host').textContent = host || 'This page';
    siteOn.disabled = !host || !settings.enabled;
    siteOn.checked = Boolean(host) && settings.enabled && settings.sites[host] !== 'off';
    const light = Boolean(settings.light[host]);
    tones.hidden = !siteOn.checked;
    document.querySelectorAll<HTMLInputElement>('input[name=tone]').forEach((r) => (r.checked = r.value === (light ? 'light' : 'dark')));
    $('status').textContent = statusText();
    const forced = settings.sites[host] === 'force';
    force.hidden = !siteOn.checked || light || !(forced || pageState === 'native');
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
        let timer = 0;
        const reply: any = await Promise.race([
            api.tabs.sendMessage(tabId, {t: 'status'}, {frameId: 0}).catch(() => null),
            new Promise((resolve) => (timer = setTimeout(resolve, ANSWER_MS, null) as unknown as number)),
        ]);
        clearTimeout(timer);
        pageState = reply?.state ?? null;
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

    allOn.addEventListener('change', () => change(() => {
        settings.enabled = allOn.checked;
        pageState = undefined;
    }));
    document.querySelectorAll<HTMLInputElement>('input[name=tone]').forEach((r) => r.addEventListener('change', () => change(() => {
        if (r.value === 'light') {
            settings.light[host] = true;
        } else {
            delete settings.light[host];
        }
        // What the page last said was about the other choice.
        pageState = undefined;
    })));
    siteOn.addEventListener('change', () => change(() => {
        pageState = undefined;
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

    // Only now, so the popup is drawn and takes clicks whatever the page does.
    render();
    await readPage();
}

main();
