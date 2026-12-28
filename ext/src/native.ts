import {CSP_SHEET_MEDIA, isCSPSheet} from '../../engine/inject/dynamic-theme/csp';
import {getSRGBLightness, parseColorWithCache} from '../../engine/utils/color';

function lightness(css: string): {l: number; a: number} {
    const c = parseColorWithCache(css);
    return c ? {l: getSRGBLightness(c.r, c.g, c.b), a: c.a ?? 1} : {l: 1, a: 0};
}

const stillSheets = new Map<string, CSSStyleSheet>();

function stillSheet(selector: string): CSSStyleSheet {
    let sheet = stillSheets.get(selector);
    if (!sheet) {
        sheet = new CSSStyleSheet({media: CSP_SHEET_MEDIA});
        sheet.replaceSync(`${selector}{transition-duration:0s!important;transition-delay:0s!important}`);
        stillSheets.set(selector, sheet);
    }
    return sheet;
}

/** Runs a read with our cover and engine switched off, so it sees the page as its author painted it. */
export function asAuthored<T>(root: HTMLElement, read: () => T): T {
    const before = root.dataset.gloam;
    root.dataset.gloam = 'measuring';
    // Found by element, because the engine's page-world script hides these from document.styleSheets.
    const ours: CSSStyleSheet[] = [...document.querySelectorAll<HTMLStyleElement>('style.darkreader')].flatMap((el) => el.sheet ?? []);
    for (const sheet of document.adoptedStyleSheets ?? []) {
        if (!isCSPSheet(sheet) && (sheet.cssRules[0] as CSSStyleRule)?.selectorText?.startsWith('#__darkreader')) {
            ours.push(sheet);
        }
    }
    const active = ours.filter((s) => !s.disabled);
    // Without this, a page that animates its colours would report the ones it is animating away from.
    // Zero length, not `none`: that would cancel animations already running, and dialogs that wait for one would stick.
    // Never a style element: this runs again and again, and each one could send the site's policy report.
    // Before the engine starts only our cover is switched off, and that touches two elements, not the whole page.
    const still = stillSheet(before === undefined && !active.length ? 'html,body' : '*,*::before,*::after');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, still];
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
        void getComputedStyle(document.body ?? root).color;
        document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter((s) => s !== still);
    }
}

/** With `themeOnly`, a dark area is not enough: the page's own base or text colour must have changed too. */
export function pageIsDark(root: HTMLElement, themeOnly = false): boolean {
    return document.body ? asAuthored(root, () => measure(root, themeOnly)) : false;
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

/** The colour painted at each cell of a 5 by 5 grid over the window, or null for the page's base. Pictures, players and gaps are left out. */
function grid(root: HTMLElement): Array<string | null> {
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
                    colour = c;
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

let lightLook = '';
let lightBase = false;
let judgedBody = '';

/** The page's base and text colours as they are on screen now, with the engine's changes included. */
function look(root: HTMLElement): string {
    return [root, document.body].map((el) => {
        const s = getComputedStyle(el);
        return `${s.backgroundColor}/${s.color}/${s.filter}`;
    }).join();
}

const bodyColours = (s: CSSStyleDeclaration) => `${s.backgroundColor}/${s.color}`;

/** Whether the page, not yet darkened, still has the colours it was last measured with. If not, the noted look is dropped. */
export function asJudged(): boolean {
    lightLook = '';
    return Boolean(document.body) && bodyColours(getComputedStyle(document.body)) === judgedBody;
}

/** Notes how a page that was judged light looks once darkened. */
export function rememberLook(root: HTMLElement) {
    lightLook = document.body ? look(root) : '';
}

/**
 * True when a page judged light still shows the same colours, so measuring it again would give the same answer.
 * Measuring switches our colours off and on, which makes Safari redraw the whole page; reading them is free.
 */
export function looksTheSame(root: HTMLElement, themeOnly: boolean): boolean {
    if (!lightLook || !lightBase || !document.body || look(root) !== lightLook) {
        return false;
    }
    if (themeOnly) {
        return true;
    }
    const base = [document.body, root].map((el) => getComputedStyle(el).backgroundColor).find((c) => lightness(c).a > 0.9);
    const cells = grid(root);
    const onBase = cells.filter((colour) => colour === null || colour === base);
    // A page is dark when dark cells outnumber light ones two to one, so a third on the light base rules that out.
    return onBase.length * 3 >= cells.length;
}

function measure(root: HTMLElement, themeOnly: boolean): boolean {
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

    // On an unpainted page the browser picks the colours, and a switch to its dark ones looks the same once darkened.
    lightBase = painted && base >= 0.4;
    if (themeOnly && base >= 0.4 && lightness(bodyStyle.color).l <= 0.5) {
        return false;
    }

    // Vote over a grid, since many apps paint a full-size container rather than the body.
    let dark = 0;
    let light = 0;
    for (const colour of grid(root)) {
        if ((colour === null ? base : lightness(colour).l) < 0.4) {
            dark++;
        } else {
            light++;
        }
    }
    return dark + light === 0 ? base < 0.4 : dark > light * 2;
}
