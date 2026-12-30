import {CSP_SHEET_MEDIA, adopt, isCSPSheet} from '../../engine/inject/dynamic-theme/csp';
import {getColorOrigin} from '../../engine/inject/dynamic-theme/modify-colors';
import {getSRGBLightness, parseColorWithCache} from '../../engine/utils/color';
import type {RGBA} from '../../engine/utils/color';
import {isInverting} from './invert';

function lightness(css: string): {l: number; a: number} {
    const c = parseColorWithCache(css);
    return c ? {l: getSRGBLightness(c.r, c.g, c.b), a: c.a ?? 1} : {l: 1, a: 0};
}

/**
 * On a darkened page, the colour the author wrote where `shown` is now on screen. The engine keeps a note of what
 * each of its colours was made from; one it never made is the page's own, so it is its own answer.
 */
export function authored(shown: string, type: 'background' | 'text'): RGBA | null {
    const c = parseColorWithCache(shown);
    return c && (getColorOrigin(type, c) ?? c);
}

/**
 * Stops colours from fading while the page is measured: a page that animates them would report the ones it is animating away from.
 * Zero length, not `none`: that would cancel animations already running, and dialogs that wait for one would stick.
 * Never a style element: each one could send the site's policy report.
 * It stays adopted and waits for its mark. Safari builds every style rule of the page again when a sheet is taken away.
 */
let still: CSSStyleSheet | null = null;
const STILL = 'html[data-gloam-still]';
const WHOLE = 'html[data-gloam-still="all"]';

function holdStill() {
    if (!still) {
        still = new CSSStyleSheet({media: CSP_SHEET_MEDIA});
        still.replaceSync(`${STILL},${STILL}>body,${WHOLE} *,${WHOLE} *::before,${WHOLE} *::after{transition-duration:0s!important;transition-delay:0s!important}`);
    }
    adopt([still]);
}

/** Runs a read with our cover and engine switched off, so it sees the page as its author painted it. */
export function asAuthored<T>(root: HTMLElement, read: () => T): T {
    const before = root.dataset.gloam;
    // Found by element, because the engine's page-world script hides these from document.styleSheets.
    const ours = new Set<CSSStyleSheet>([...document.querySelectorAll<HTMLStyleElement>('style.darkreader')].flatMap((el) => el.sheet ?? []));
    for (const sheet of document.adoptedStyleSheets ?? []) {
        // Ours carry a mark, or are the engine's copies of the page's adopted sheets.
        if (isCSPSheet(sheet) ? sheet !== still : (sheet.cssRules[0] as CSSStyleRule)?.selectorText?.startsWith('#__darkreader')) {
            ours.add(sheet);
        }
    }
    const active = [...ours].filter((s) => !s.disabled);
    // A page we judged and left alone has nothing of ours on it. With no colour fading either, it already shows what its
    // author painted, and the marks below would only make Safari restyle all of it. They stop transitions, nothing else.
    if (before !== undefined && !active.length && !document.getAnimations().some((a) => a instanceof CSSTransition)) {
        return read();
    }
    holdStill();
    root.dataset.gloam = 'measuring';
    // Before the engine starts only our cover is switched off, and that touches two elements, not the whole page.
    root.setAttribute('data-gloam-still', before === undefined && !active.length ? '' : 'all');
    active.forEach((s) => (s.disabled = true));
    try {
        return read();
    } finally {
        active.forEach((s) => (s.disabled = false));
        if (before === undefined) {
            delete root.dataset.gloam;
        } else {
            root.dataset.gloam = before;
        }
        // Our colours come back at once too, before fading is allowed again.
        void getComputedStyle(document.body ?? root).color;
        root.removeAttribute('data-gloam-still');
    }
}

/**
 * What a dark page needs under it before it is inverted to light. Its own dark background turns light with it, so it is left be.
 * A page that paints none shows the browser's dark canvas, and one that is light beneath dark areas would turn black there.
 */
export function groundFor(root: HTMLElement): string {
    return asAuthored(root, () => {
        for (const el of [root, document.body]) {
            const c = lightness(getComputedStyle(el).backgroundColor);
            if (c.a >= 0.1) {
                return c.l < 0.4 ? '' : 'background-color:#181a1b';
            }
        }
        return 'background-color:#181a1b';
    });
}

/**
 * With `themeOnly`, a dark area is not enough: the page's own base or text colour must have changed too.
 * With `baseCounts`, neither is a light area on a page that is dark underneath, such as a dialog.
 */
export function pageIsDark(root: HTMLElement, themeOnly = false, baseCounts = false): boolean {
    return document.body ? asAuthored(root, () => measure(root, themeOnly, baseCounts)) : false;
}

/**
 * Whether an area is a video's own box, with or without black bars. Players are black on light pages too,
 * so they say as little as the video does. A box taller than the window is the page around it, not a player.
 */
function isPlayer(el: Element): boolean {
    const {clientWidth: width, clientHeight: height} = el;
    return width > 0 && height > 0 && height <= innerHeight && [...el.getElementsByTagName('video')].some((video) =>
        video.clientWidth >= 0.8 * width || video.clientHeight >= 0.8 * height);
}

/**
 * The colour painted at each cell of a 5 by 5 grid over the window, or null for the page's base. Pictures, players and gaps are left out.
 * With `darkened`, the colours are the author's, read back from the ones our rules show.
 */
function grid(root: HTMLElement, darkened = false): Array<string | null> {
    const found: Array<string | null> = [];
    for (let y = 1; y <= 5; y++) {
        for (let x = 1; x <= 5; x++) {
            let el = document.elementFromPoint((innerWidth * x) / 6, (innerHeight * y) / 6);
            if (!el || /^(IMG|VIDEO|CANVAS|IFRAME|PICTURE)$/.test(el.tagName)) {
                continue;
            }
            let colour: string | null = null;
            for (; el && el !== document.body && el !== root; el = el.parentElement) {
                const c = getComputedStyle(el).backgroundColor;
                // A see-through layer is a dialog's backdrop, not the page.
                if (lightness(c).a > 0.9) {
                    colour = darkened ? written(c, 'background') : c;
                    break;
                }
            }
            if (colour === null || lightness(colour).l >= 0.4 || !isPlayer(el!)) {
                found.push(colour);
            }
        }
    }
    return found;
}

interface Look {
    /** The base and text colours. */
    colours: string;
    /** Filters, and what the page says about colour schemes. */
    rest: string;
    /** How light the base is, from 0 to 1. */
    base: number;
    /** Dark text on a light base, which settles a check that only asks whether the theme changed. */
    plain: boolean;
}

/** What the last measurement of the page as its author painted it found, when it found the page light. */
let measured: {look: Look; base: number; plain: boolean} | null = null;
let judged: typeof measured = null;
let judgedBody = '';

function written(css: string, type: 'background' | 'text'): string {
    const c = authored(css, type);
    return c ? `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a ?? 1})` : css;
}

/**
 * The page's own base and text colours, and what it says about colour schemes. With `darkened` they are read back
 * from the colours our rules show. An unpainted base counts as white: the engine paints it that, darkened.
 */
function look(root: HTMLElement, darkened: boolean): Look {
    const read = (css: string, type: 'background' | 'text') => (darkened ? authored(css, type) : parseColorWithCache(css)) ?? {r: 0, g: 0, b: 0, a: 0};
    const key = (c: RGBA, type: 'background' | 'text') => {
        const a = c.a ?? 1;
        return type === 'background' && a < 0.1 ? '255,255,255,1' : `${c.r},${c.g},${c.b},${Math.round(a * 100) / 100}`;
    };
    const colours: string[] = [];
    const rest: string[] = [];
    let base = 1;
    let text: RGBA = {r: 0, g: 0, b: 0, a: 0};
    for (const el of [root, document.body]) {
        const s = getComputedStyle(el);
        text = read(s.color, 'text');
        colours.push(key(text, 'text'));
        // Our rules force the root's scheme, and in the top frame its background, so those cannot be read back.
        if (el !== root || window.top !== window) {
            const bg = read(s.backgroundColor, 'background');
            colours.push(key(bg, 'background'));
            const a = bg.a ?? 1;
            base = base * (1 - a) + getSRGBLightness(bg.r, bg.g, bg.b) * a;
        }
        // On an inverted page the root's filter is ours. The page had none, or it would have been taken for dark.
        rest.push(darkened && el === root && isInverting() ? 'none' : s.filter, el.style.colorScheme);
    }
    document.querySelectorAll<HTMLMetaElement>('meta[name="color-scheme" i]').forEach((meta) => rest.push(meta.content));
    const plain = base >= 0.4 && (text.a ?? 1) > 0.5 && getSRGBLightness(text.r, text.g, text.b) <= 0.5;
    return {colours: colours.join(), rest: rest.join(), base, plain};
}

const bodyColours = (s: CSSStyleDeclaration) => `${s.backgroundColor}/${s.color}`;

/** Whether the page, not yet darkened, still has the colours it was last measured with. If not, that measurement is dropped. */
export function asJudged(): boolean {
    judged = null;
    return Boolean(document.body) && bodyColours(getComputedStyle(document.body)) === judgedBody;
}

/** Keeps the last measurement, which found the page light, to compare the darkened page with. */
export function rememberLook() {
    judged = measured;
}

/**
 * True when the darkened page is still as light underneath as when it was measured. Nothing is switched off to find out:
 * the author's colours are read back from ours. Measuring for real makes Safari restyle and redraw the whole page, twice.
 * Only a light answer is trusted. Anything else is measured.
 */
export function looksTheSame(root: HTMLElement, themeOnly: boolean): boolean {
    // While stylesheets are still on their way the engine paints stand-in colours, which say nothing about the page.
    if (!judged || !document.body || document.querySelector('style.darkreader--fallback')?.textContent) {
        return false;
    }
    const now = look(root, true);
    // A site can turn dark with a filter or a colour scheme alone, and leave every colour as it was.
    if (now.rest !== judged.look.rest) {
        return false;
    }
    let {base, plain} = judged;
    if (now.colours !== judged.look.colours) {
        // The engine does not always colour the base from the page's own rule, so the colours may differ on an unchanged page.
        // Dark text on a light base is a light page all the same. Light text is not taken on trust, whatever is behind it.
        if (!now.plain) {
            return false;
        }
        [base, plain] = [now.base, true];
    }
    return (themeOnly && plain) || !vote(grid(root, true), base);
}

/** A vote over a grid, since many apps paint a full-size container rather than the body. */
function vote(cells: Array<string | null>, base: number): boolean {
    let dark = 0;
    let light = 0;
    for (const colour of cells) {
        if ((colour === null ? base : lightness(colour).l) < 0.4) {
            dark++;
        } else {
            light++;
        }
    }
    return dark + light === 0 ? base < 0.4 : dark > light * 2;
}

function measure(root: HTMLElement, themeOnly: boolean, baseCounts: boolean): boolean {
    measured = null;
    const rootStyle = getComputedStyle(root);
    if (rootStyle.filter.includes('invert(1)')) {
        return true;
    }
    const bodyStyle = getComputedStyle(document.body);
    judgedBody = bodyColours(bodyStyle);
    const layers = [lightness(rootStyle.backgroundColor), lightness(bodyStyle.backgroundColor)];
    let base: number;
    const painted = layers.some((c) => c.a >= 0.1);
    if (!painted) {
        // Nothing painted: the browser's own canvas shows, and text colour tells which one it is.
        base = lightness(bodyStyle.color).l > 0.5 ? 0 : 1;
    } else {
        base = layers.reduce((under, c) => under * (1 - c.a) + c.l * c.a, 1);
    }
    const plain = base >= 0.4 && lightness(bodyStyle.color).l <= 0.5;
    const dark = (baseCounts && base < 0.4) || (!(themeOnly && plain) && vote(grid(root), base));
    if (!dark) {
        measured = {look: look(root, false), base, plain};
    }
    return dark;
}
