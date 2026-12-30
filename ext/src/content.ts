import {DEFAULT_THEME} from '../../engine/defaults';
import type {DetectorHint, DynamicThemeFix, InversionFix, Theme} from '../../engine/definitions';
import {createOrUpdateDynamicTheme, removeDynamicTheme} from '../../engine/inject/dynamic-theme';
import {learnPolicy} from '../../engine/inject/dynamic-theme/csp';
import {isURLInList} from '../../engine/utils/url';
import {startGuard, stopGuard} from './guard';
import {invert, stopInverting} from './invert';
import {asJudged, groundFor, looksTheSame, pageIsDark, rememberLook} from './native';
import {api, bucketsFor, siteKey, withDefaults} from './shared';
import type {Settings} from './shared';

type State = 'waiting' | 'darkened' | 'lightened' | 'native' | 'off';

const root = document.documentElement;
const isFrame = window !== window.top;
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const THEME_ATTRIBUTES = ['class', 'theme', 'data-theme', 'data-mode', 'data-color-mode', 'data-bs-theme', 'data-color-scheme'];
const THEME_WORD = /dark|light|night|day|theme|mode|scheme|skin|colou?r|black|white|contrast/i;
/** Stricter: a lightbox or a theatre mode is a dark area over the page, not a theme. */
const SURE_THEME_WORD = /dark|light(?!box)|night|theme|scheme|skin|contrast/i;
const STYLE_WAIT_MS = 1500;
const QUIET_GAP_MS = 10000;

let settings: Settings;
let fixes: DynamicThemeFix[] = [];
let hint: DetectorHint | null = null;
let listedDark = false;
/** Set on a page that is darkened by inverting it, and in every frame of one. */
let inversion: InversionFix[] | null = null;
/** Dark Reader's list of what to turn back on any inverted page. */
let pictures: InversionFix[] = [];
/** In a frame of such a page: whether the page was in fact inverted. If not, pictures stay as they are. Null until known. */
let topInverted: boolean | null = null;
let state: State = 'waiting';
let settle: () => void;
const settled = new Promise<void>((resolve) => (settle = resolve));
let watching = false;

/** The address of the page in the tab. A frame only knows that page's origin. */
function topAddress(): string {
    const chain = (location as any).ancestorOrigins as DOMStringList | undefined;
    return isFrame && chain?.length ? `${chain[chain.length - 1]}/` : location.href;
}

function topHost(): string {
    try {
        return siteKey(new URL(topAddress()).hostname);
    } catch {
        return siteKey(location.hostname);
    }
}

async function load() {
    const buckets = bucketsFor(location.hostname);
    const got = await api.storage.local.get(['settings', ...buckets.map((b) => `s:${b}`)]);
    settings = withDefaults(got.settings);
    const entries = buckets.map((b) => got[`s:${b}`]).filter(Boolean);
    fixes = entries.flatMap((e: any) => e.fixes ?? []);
    hint = entries.flatMap((e: any) => e.hints ?? []).find((h: DetectorHint) => isURLInList(location.href, h.url as string[])) ?? null;
    listedDark = entries.some((e: any) => e.dark && isURLInList(location.href, e.dark));
    const inverts: Array<{site: string; fixes: InversionFix[]}> = entries.flatMap((e: any) => e.inverts ?? []);
    pictures = inverts[0]?.fixes.filter((f) => f.url[0] === '*') ?? [];
    if (isFrame && turnedLight()) {
        const top = await api.runtime.sendMessage({t: 'inverted', light: true}).catch(() => null);
        topInverted ??= Boolean(top?.inverted);
    }
    let site: string | undefined = isFrame ? undefined : inverts.find((i) => isURLInList(location.href, [i.site]))?.site;
    if (isFrame && inverts.some((i) => isURLInList(topAddress(), [i.site.split('/')[0]]))) {
        // Only frames of a host with inverted pages ask, and only the background knows which page they sit in.
        const top = await api.runtime.sendMessage({t: 'inverted'}).catch(() => null);
        site = top?.site;
        // The page may have changed its mind, and said so, while this answer was on its way.
        topInverted ??= Boolean(top?.inverted);
    }
    inversion = inverts.find((i) => i.site === site)?.fixes.filter((f) => f.url[0] === '*' || isURLInList(location.href, f.url)) ?? null;
}

/** Whether the person asked for this site's dark pages to be light. */
function turnedLight(): boolean {
    return Boolean(settings.light[topHost()]);
}

/** A site turned light is so whatever the Mac's appearance is. */
function wanted(): boolean {
    return settings.enabled && settings.sites[topHost()] !== 'off' && (turnedLight() || settings.mode === 'on' || systemDark.matches);
}

function set(next: State) {
    // Frames of an inverted page are told, as they must not be inverted again.
    if (!isFrame && next !== state && (inversion || next === 'lightened' || state === 'lightened')) {
        api.runtime.sendMessage({t: 'turned', state: next}).catch(() => {});
    }
    state = next;
    settle();
    if (root.dataset.gloam !== next) {
        root.dataset.gloam = next;
    }
}

function stylesReady(): boolean {
    if (!document.body) {
        return false;
    }
    for (const link of document.head?.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet" i][href]') ?? []) {
        if (!link.sheet && !link.disabled && (!link.media || matchMedia(link.media).matches)) {
            return false;
        }
    }
    return true;
}

/**
 * WebKit paints nothing, so the window stays white, until the head stylesheets arrive or a script asks for a layout.
 * Asking once the body exists puts our dark cover on screen straight away; the cover hides the unstyled content.
 */
function paintCover() {
    if (document.body && !isFrame && root.dataset.gloam === undefined) {
        void root.offsetHeight;
    }
}

function whenStylesReady(): Promise<void> {
    return new Promise((resolve) => {
        if (stylesReady()) {
            resolve();
            return;
        }
        const check = () => stylesReady() && done();
        const observer = new MutationObserver(() => {
            paintCover();
            check();
        });
        const timer = setTimeout(() => done(), STYLE_WAIT_MS);
        const done = () => {
            observer.disconnect();
            clearTimeout(timer);
            document.removeEventListener('load', check, true);
            document.removeEventListener('error', check, true);
            resolve();
        };
        observer.observe(root, {childList: true});
        paintCover();
        // Stylesheet load events do not bubble but can be captured.
        document.addEventListener('load', check, true);
        document.addEventListener('error', check, true);
    });
}

/** With `glance`, a page that looks as it did when it was judged light is taken at its word and not measured again. */
function hasNativeDark(themeOnly: boolean, glance: boolean): boolean {
    // The page above inverts a frame whatever its colours are, or leaves it alone with itself.
    if (inversion && isFrame) {
        return !topInverted;
    }
    if (settings.sites[topHost()] === 'force' || hint?.noDarkTheme) {
        return false;
    }
    if (hint?.systemTheme && systemDark.matches) {
        return true;
    }
    if (hint?.target && hint.match?.length) {
        const target = document.querySelector(hint.target);
        // Some marks only mean "can be dark" (MDN's is "light dark"), so on a light Mac the page itself is measured below.
        if (systemDark.matches && target?.matches(hint.match.join(', '))) {
            return true;
        }
    }
    if (listedDark) {
        return true;
    }
    if (glance && looksTheSame(root, themeOnly)) {
        // A colour that fades in, or a stylesheet still on its way, does not show yet. Looking again is free.
        // Only at the page's own colours: by now a large dark video player may be up on a light page.
        lookAgain ||= window.setTimeout(() => {
            decide(true, false);
            lookAgain = 0;
        }, 1500);
        return false;
    }
    return pageIsDark(root, themeOnly);
}

function themeNow(): Theme {
    return {...DEFAULT_THEME, mode: 1, brightness: settings.brightness, contrast: settings.contrast, sepia: settings.sepia};
}

let decision = 0;
let lookAgain = 0;

/** Inverting needs no site policy, and leaves no colours for the guard to mend. */
function paint() {
    if (inversion) {
        invert(themeNow(), inversion, !isFrame);
    } else {
        createOrUpdateDynamicTheme(themeNow(), fixes, isFrame);
    }
}

async function darken() {
    const mine = ++decision;
    if (!inversion) {
        await learnPolicy();
    }
    if (mine !== decision) {
        return;
    }
    // The site may have switched by itself while we waited. Then the verdict is out of date, and the next check measures.
    const isCurrent = asJudged();
    paint();
    set('darkened');
    isCurrent && rememberLook();
    inversion || startGuard();
}

/** Takes off whatever we put on the page. */
function clear(next: State) {
    decision++;
    if (state === 'lightened' || (state === 'darkened' && inversion)) {
        stopInverting();
    } else if (state === 'darkened') {
        stopGuard();
        removeDynamicTheme();
    }
    set(next);
}

/**
 * Turns a dark page light, and leaves a light one alone. A frame of an inverted page is already inverted with it,
 * so it only turns its own pictures back. With `themeOnly`, a dialog or a video over the page does not change the verdict,
 * unless the change was named like a theme: many apps paint their theme on a container and leave the body as it was.
 */
function turnLight(themeOnly: boolean) {
    themeOnly &&= !themeNamed;
    themeNamed = false;
    if (isFrame ? topInverted : pageIsDark(root, themeOnly && state === 'native', themeOnly && state === 'lightened')) {
        decision++;
        invert(themeNow(), pictures, !isFrame, isFrame ? '' : groundFor(root));
        set('lightened');
    } else {
        clear('native');
    }
}

/** `sure` measures the page again even when it looks the same as when it was judged light. */
function decide(themeOnly = false, sure = true) {
    const isDarkened = state === 'darkened';
    if (!wanted()) {
        clear('off');
    } else if (turnedLight()) {
        turnLight(themeOnly);
    } else if (hasNativeDark(themeOnly && isDarkened, isDarkened && !sure)) {
        clear('native');
    } else if (isDarkened) {
        inversion && paint();
        rememberLook();
    } else {
        darken().catch(() => set('off'));
    }
}

let recheckTimer = 0;
let quietTimer = 0;
let lastQuiet = -Infinity;
let lastChange = 0;
let mustMeasure = false;
/** Whether a change since the last look at a site turned light was named like a theme. */
let themeNamed = false;
let wholePage = false;
function recheckSoon(delay: number, themeOnly: boolean, sure: boolean) {
    // A check that must measure is not lost when a lighter one takes its place in the queue.
    mustMeasure ||= sure;
    wholePage ||= !themeOnly;
    clearTimeout(recheckTimer);
    clearTimeout(quietTimer);
    quietTimer = 0;
    recheckTimer = window.setTimeout(() => {
        const [whole, measure] = [wholePage, mustMeasure];
        wholePage = mustMeasure = false;
        decide(!whole, measure);
    }, delay);
}

/** Measuring restyles the whole page twice, so a class that does not sound like a theme waits its turn. */
function soundsLikeTheme(records: MutationRecord[], word = THEME_WORD): boolean {
    return records.some((m) => {
        if (m.attributeName !== 'class') {
            return true;
        }
        const before = new Set((m.oldValue ?? '').split(/\s+/));
        const now = new Set((m.target as Element).classList);
        return [...before].some((c) => !now.has(c) && word.test(c)) || [...now].some((c) => !before.has(c) && word.test(c));
    });
}

function recheckQuietly() {
    lastChange = performance.now();
    if (quietTimer) {
        return;
    }
    // While the page loads, wait longer: the check that follows loading usually gets there first and replaces this one.
    const least = document.readyState === 'complete' ? 200 : 3000;
    const check = () => {
        const settling = lastChange + 200 - performance.now();
        if (settling > 1 && performance.now() < due + 1000) {
            quietTimer = window.setTimeout(check, settling);
            return;
        }
        quietTimer = 0;
        lastQuiet = performance.now();
        decide(true, false);
    };
    const due = Math.max(lastChange + least, lastQuiet + QUIET_GAP_MS);
    quietTimer = window.setTimeout(check, due - lastChange);
}

/** Sites switch theme late (after load) or when the user presses their own theme button. */
function watch() {
    if (watching) {
        return;
    }
    watching = true;
    const observer = new MutationObserver((records) => {
        // Just after a click or key press it may be the site's own theme button, whatever its class is called.
        themeNamed ||= soundsLikeTheme(records, SURE_THEME_WORD);
        if (navigator.userActivation?.isActive || soundsLikeTheme(records)) {
            recheckSoon(200, true, true);
        } else {
            recheckQuietly();
        }
    });
    observer.observe(root, {attributes: true, attributeOldValue: true, attributeFilter: THEME_ATTRIBUTES});
    if (document.body) {
        observer.observe(document.body, {attributes: true, attributeOldValue: true, attributeFilter: THEME_ATTRIBUTES});
    }
    if (document.readyState === 'complete') {
        recheckSoon(800, false, false);
    } else {
        addEventListener('load', () => recheckSoon(800, false, false), {once: true});
    }
}

/** Hidden and pixel-sized frames are never seen, so they cost nothing until they grow. */
function whenVisibleSize(): Promise<void> {
    const seen = () => innerWidth * innerHeight >= 2500;
    if (!isFrame || seen()) {
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        // A frame's first layout may come after this script, and Safari need not report that as a resize.
        const moments = ['resize', 'DOMContentLoaded', 'load'];
        const check = () => {
            if (seen()) {
                moments.forEach((name) => removeEventListener(name, check));
                resolve();
            }
        };
        moments.forEach((name) => addEventListener(name, check));
    });
}

async function run() {
    if (!wanted()) {
        clear('off');
        return;
    }
    await whenVisibleSize();
    await whenStylesReady();
    decide();
    watch();
}

async function main() {
    if (!(root instanceof HTMLElement) || (globalThis as any).__gloam) {
        return;
    }
    (globalThis as any).__gloam = true;
    // A frame nobody can see reads no settings and listens to nothing until it grows. Pages carry dozens of them.
    await whenVisibleSize();
    if (!isFrame) {
        api.runtime.onMessage.addListener((m: any, _: any, reply: (r: any) => void) => {
            if (m?.t === 'status') {
                reply({state, host: topHost()});
            }
            if (m?.t === 'verdict') {
                settled.then(() => reply({state}));
                return true;
            }
            return false;
        });
    } else {
        api.runtime.onMessage.addListener((m: any) => {
            if (m?.t === 'top' && m.inverted !== topInverted) {
                topInverted = m.inverted;
                state === 'waiting' || decide();
            }
            return false;
        });
    }
    // Settings may change while they are being read, and what was read is then out of date.
    let latest: Settings | null = null;
    let loaded = false;
    api.storage.onChanged.addListener((changes: any, area: string) => {
        if (area !== 'local' || !changes.settings) {
            return;
        }
        latest = withDefaults(changes.settings.newValue);
        if (!loaded) {
            return;
        }
        settings = latest;
        // A darkening still under way was decided by the old settings.
        decision++;
        // Dark swapped for Light or back: what is on the page comes off before it is judged again.
        if (state === (turnedLight() ? 'darkened' : 'lightened')) {
            clear('waiting');
        } else if (state === 'darkened' && wanted()) {
            paint();
        }
        run();
    });
    await load();
    loaded = true;
    settings = latest ?? settings;
    systemDark.addEventListener('change', () => run());
    await run();
}

main().catch(() => {
    // Never leave a page covered, or its frames waiting for an answer.
    root.dataset.gloam = 'off';
    settle();
});
