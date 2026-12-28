import {CSP_SHEET_MEDIA, activate, adopt, cspSafe} from '../../engine/inject/dynamic-theme/csp';
// After the engine has run, finds text and icons in view that are still too faint to read, and lifts them.
import {parseColorWithCache} from '../../engine/utils/color';
import {authored} from './native';
import {forgetPixels, pixelsOf, pixelsOfCanvas, under} from './pixels';

type RGB = [number, number, number];
const MIN_TEXT = 3;
const READABLE = 4.5;
const PAGE: RGB = [24, 26, 27];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
const MIN_ICON = 1.7;
const SLICE_MS = 6;
const MAX_WAIT_MS = 2500;

let style: HTMLStyleElement | null = null;
let observer: MutationObserver | null = null;
let timer = 0;
let due = 0;
let running = false;
let again = false;
let pictures = false;
let seen = new WeakSet<Element>();
let retried = new WeakSet<Element>();

function read(css: string): {c: RGB; a: number} | null {
    const v = parseColorWithCache(css);
    return v ? {c: [v.r, v.g, v.b], a: v.a ?? 1} : null;
}

function luminance(c: RGB): number {
    const [r, g, b] = c.map((v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ratio(a: RGB, b: RGB): number {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** A colour on screen, as the page's author wrote it. */
function own(css: string, type: 'background' | 'text'): {c: RGB; a: number} | null {
    const v = authored(css, type);
    return v ? {c: [v.r, v.g, v.b], a: v.a ?? 1} : null;
}

/**
 * The solid colour behind an element, or null when a picture or gradient is there and no answer is safe.
 * With `asWritten`, the colour the page's author put there, on a white page.
 */
function backdrop(el: Element | null, asWritten = false): RGB | null {
    const above: Array<{c: RGB; a: number}> = [];
    let solid = asWritten ? WHITE : PAGE;
    for (; el; el = el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null)) {
        const s = getComputedStyle(el);
        if (s.backgroundImage !== 'none') {
            return null;
        }
        const bg = asWritten ? own(s.backgroundColor, 'background') : read(s.backgroundColor);
        if (bg && bg.a >= 0.99) {
            solid = bg.c;
            break;
        }
        if (bg && bg.a > 0) {
            above.push(bg);
        }
    }
    return above.reduceRight<RGB>((under, l) => under.map((v, i) => v * (1 - l.a) + l.c[i] * l.a) as RGB, solid);
}

/** Where the page's pictures sit in the window. Worked out once for each slice of a sweep, in which nothing moves. */
let pictureBoxes: DOMRect[] | null = null;
const MAX_PICTURE_BOXES = 1000;

/**
 * Whether any picture's box holds a point. Asking Safari what lies under a point costs far more, and most text has
 * no picture near it. A picture found there by Safari always has the point inside its box, so this misses none.
 */
function nearPicture(x: number, y: number): boolean {
    if (document.images.length > MAX_PICTURE_BOXES) {
        // Too many boxes to be the cheaper way.
        return true;
    }
    pictureBoxes ??= [...document.images].map((img) => img.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
    return pictureBoxes.some((b) => x >= b.left - 1 && x <= b.right + 1 && y >= b.top - 1 && y <= b.bottom + 1);
}

/** The picture painted directly behind an element, if no solid layer sits between them. */
function pictureBehind(el: Element, r: DOMRect): HTMLImageElement | null {
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
    const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    if (!nearPicture(x, y)) {
        return null;
    }
    for (let own: Element | null = el; own; own = own.parentElement) {
        const bg = read(getComputedStyle(own).backgroundColor);
        if (bg && bg.a > 0.5) {
            // A solid box around the text hides any picture that is not inside that box.
            return document.elementsFromPoint(x, y).find((n): n is HTMLImageElement => n instanceof HTMLImageElement && own!.contains(n)) ?? null;
        }
    }
    return document.elementsFromPoint(x, y).find((n): n is HTMLImageElement => n instanceof HTMLImageElement) ?? null;
}

let overPictures: Array<{el: Element; img: HTMLImageElement}> = [];
let faint: Array<{el: Element; text: RGB; bg: RGB}> = [];
let badges: Array<Array<{n: Element; fill: string}>> = [];

/** The nearest colour to the text's own that reads well, so a faint blue link becomes a clearer blue one. */
function lifted(text: RGB, bg: RGB): RGB {
    const goal = ratio(WHITE, bg) >= ratio(BLACK, bg) ? WHITE : BLACK;
    for (let k = 0.1; k < 1; k += 0.1) {
        const mix = text.map((v, i) => Math.round(v + (goal[i] - v) * k)) as RGB;
        if (ratio(mix, bg) >= READABLE) {
            return mix;
        }
    }
    return goal;
}

/**
 * Settles everything the sweep was unsure about. Each needs a colour as the page's author wrote it, which is read back
 * from the colour on screen. Switching our sheets off to look would restyle and repaint the whole page every time.
 */
function settle() {
    const texts = faint.filter(({el}) => el.isConnected);
    const discs = badges;
    const overs = overPictures;
    faint = [];
    badges = [];
    overPictures = [];
    if (!style || !(texts.length || discs.length || overs.length)) {
        return;
    }
    // Text its author made easy to read must stay so. Text that was always pale is only lifted when very faint.
    texts.forEach(({el, text, bg}) => {
        const wasReadable = () => {
            const written = own(getComputedStyle(el).color, 'text');
            const behind = backdrop(el, true);
            return Boolean(written && behind && ratio(written.c, behind) >= READABLE);
        };
        if (ratio(text, bg) < MIN_TEXT || wasReadable()) {
            ink(el, `rgb(${lifted(text, bg).join(', ')})`);
        }
    });
    // A symbol on a filled disc keeps the site's own two colours when ours made them alike.
    discs.forEach((shapes) => {
        const fills = shapes.map(({n}) => written(getComputedStyle(n).fill, ['text', 'background']));
        const [disc, ...marks] = fills.map(read);
        if (disc && marks.every((m) => m && ratio(m.c, disc.c) >= MIN_TEXT)) {
            shapes.forEach(({n}, j) => paint(n, 'fill', fills[j]));
        }
    });
    overs.length && checkOverPictures(overs, overs.map(({el}) => written(getComputedStyle(el).color, ['text'])));
    flushInks();
}

/** A text or shape colour on screen, as the page's author wrote it. The engine colours small shapes as text and large ones as backgrounds. */
function written(css: string, types: Array<'background' | 'text'>): string {
    const shown = read(css);
    const v = shown && types.map((type) => own(css, type)).find((o) => o && o.c.some((x, i) => x !== shown.c[i]));
    return v ? (v.a < 1 ? `rgba(${v.c.join(', ')}, ${v.a})` : `rgb(${v.c.join(', ')})`) : css;
}

/** Text laid over a photo keeps the site's own colour when that reads better on the real pixels. */
async function checkOverPictures(batch: typeof overPictures, own: string[]) {
    const shown = batch.map(({el}) => getComputedStyle(el).color);
    const pixels = await Promise.all(batch.map(({img}) => pixelsOf(img)));
    if (!style) {
        return;
    }
    batch.forEach(({el, img}, i) => {
        // Its colour changed while the picture was being read, so what we know of it is out of date. Look once more.
        if (getComputedStyle(el).color !== shown[i]) {
            if (!retried.has(el)) {
                retried.add(el);
                seen.delete(el);
                soon(700);
            }
            return;
        }
        const px = pixels[i];
        const part = px && under(img, px, el.getBoundingClientRect());
        const now = read(getComputedStyle(el).color);
        const authored = read(own[i]);
        const base = part && part.a < 0.95 ? backdrop(el) : [0, 0, 0] as RGB;
        if (!part || !now || !authored || !base) {
            return;
        }
        const behind = part.c.map((v, j) => v * part.a + base[j] * (1 - part.a)) as RGB;
        if (ratio(now.c, behind) < 4.5 && ratio(authored.c, behind) > ratio(now.c, behind) * 1.2) {
            ink(el, own[i]);
        }
    });
    flushInks();
}

const BASE_RULES = [
    'img[data-gloam-logo]{filter:invert(1) hue-rotate(180deg)!important}',
    'canvas[data-gloam-canvas]{filter:invert(.9) hue-rotate(180deg)!important}',
    'svg [data-gloam-glyph]{fill:#e8e6e3!important}',
];
const inks = new Set<string>();
let newInks: string[] = [];
/** One sheet for each batch of colour rules. */
let inkSheets: CSSStyleSheet[] = [];
const MAX_INK_SHEETS = 32;

const ATTRIBUTES = {color: 'data-gloam-ink', fill: 'data-gloam-fill'};

function guardStyle(text: string): HTMLStyleElement {
    const el = cspSafe(document.createElement('style'));
    el.className = 'darkreader gloam-guard';
    el.textContent = text;
    (document.head ?? document.documentElement).append(el);
    activate(el);
    return el;
}

/** Single-page apps sometimes rebuild <head> and drop our style element. */
function keepStyle() {
    if (style && !style.isConnected) {
        (document.head ?? document.documentElement).append(style);
        activate(style);
    }
}

function inkSheet(rules: string[]): CSSStyleSheet {
    const sheet = new CSSStyleSheet({media: CSP_SHEET_MEDIA});
    sheet.replaceSync(rules.join('\n'));
    return sheet;
}

/**
 * New colour rules go in a sheet of their own, last in the page. Safari then restyles only the marked elements.
 * A rule added to a sheet already in use, or a sheet put in before another, makes it work out every rule of the page again.
 */
function flushInks() {
    if (!style || !newInks.length) {
        return;
    }
    const old = inkSheets.length >= MAX_INK_SHEETS ? inkSheets : [];
    const sheet = inkSheet(old.length ? [...inks] : newInks);
    inkSheets = old.length ? [sheet] : [...inkSheets, sheet];
    adopt([sheet], old);
    newInks = [];
}

function paint(el: Element, property: 'color' | 'fill', colour: string) {
    const rule = `[${ATTRIBUTES[property]}="${CSS.escape(colour)}"]{${property}:${colour}!important}`;
    if (!inks.has(rule)) {
        inks.add(rule);
        newInks.push(rule);
    }
    el.setAttribute(ATTRIBUTES[property], colour);
}

const ink = (el: Element, colour: string) => paint(el, 'color', colour);

/** A see-through logo drawn only in dark ink disappears on a dark page, so its lightness is flipped. */
async function checkLogo(img: HTMLImageElement) {
    const r = img.getBoundingClientRect();
    if (r.width > 400 || r.height > 160 || r.width < 8 || r.height < 8 || getComputedStyle(img).filter !== 'none') {
        return;
    }
    const bg = backdrop(img);
    if (!bg || luminance(bg) > 0.2) {
        return;
    }
    const px = await pixelsOf(img, true);
    if (!px || !style || !img.isConnected) {
        return;
    }
    let clear = 0;
    let solid = 0;
    let faint = 0;
    for (let i = 0; i < px.data.length; i += 4) {
        const a = px.data[i + 3];
        if (a < 40) {
            clear++;
        } else if (a > 160) {
            solid++;
            faint += +(ratio([px.data[i], px.data[i + 1], px.data[i + 2]], bg) < MIN_ICON);
        }
    }
    if (clear > (px.w * px.h) * 0.15 && solid > 8 && faint > solid * 0.85) {
        img.setAttribute('data-gloam-logo', '');
    }
}

const canvasChecked = new WeakMap<HTMLCanvasElement, number>();

/** Drawing apps paint their own white sheet, which no stylesheet can darken, so its lightness is flipped. */
function checkCanvas(canvas: HTMLCanvasElement) {
    const now = performance.now();
    const r = canvas.getBoundingClientRect();
    if (r.width * r.height < innerWidth * innerHeight * 0.2 || now - (canvasChecked.get(canvas) ?? -Infinity) < 2000) {
        return;
    }
    canvasChecked.set(canvas, now);
    const isMarked = canvas.hasAttribute('data-gloam-canvas');
    for (let el: Element | null = isMarked ? canvas.parentElement : canvas; el; el = el.parentElement) {
        if (getComputedStyle(el).filter !== 'none') {
            return;
        }
    }
    const px = pixelsOfCanvas(canvas);
    if (!px) {
        return;
    }
    let white = 0;
    for (let i = 0; i < px.data.length; i += 4) {
        white += +(px.data[i + 3] > 240 && Math.min(px.data[i], px.data[i + 1], px.data[i + 2]) > 235);
    }
    // Mostly white means a sheet of paper; photos, maps and games fall well short of this.
    canvas.toggleAttribute('data-gloam-canvas', white > px.w * px.h * 0.7);
}

function hasOwnText(el: Element): boolean {
    for (const n of el.childNodes) {
        if (n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim()) {
            return true;
        }
    }
    return false;
}

function checkText(el: Element) {
    const s = getComputedStyle(el);
    const text = read(s.color);
    if (!text || text.a < 0.4 || s.visibility !== 'visible' || (s as any).webkitTextFillColor !== s.color || el.closest(':disabled, [aria-disabled="true"]')) {
        return;
    }
    const r = el.getBoundingClientRect();
    const img = pictures ? pictureBehind(el, r) : null;
    if (img) {
        overPictures.push({el, img});
        return;
    }
    const bg = backdrop(el);
    if (bg && ratio(text.c, bg) < READABLE) {
        faint.push({el, text: text.c, bg});
    }
}

function checkIcon(svg: Element) {
    const box = svg.getBoundingClientRect();
    if (box.width > 320 || box.height > 120) {
        return;
    }
    const shapes = [...svg.querySelectorAll('path, circle, rect, polygon, ellipse, text')].slice(0, 40);
    const painted = shapes.map((n) => ({n, fill: getComputedStyle(n).fill})).filter(({fill}) => fill !== 'none' && !fill.startsWith('url'));
    const visible = painted.filter(({fill}) => (read(fill)?.a ?? 0) > 0.2);
    const bg = visible.length ? backdrop(svg.parentElement) : null;
    // A multicolour picture has at least one visible shape; only an all-invisible glyph is lifted.
    if (bg && luminance(bg) < 0.2 && visible.every(({fill}) => ratio(read(fill)!.c, bg) < MIN_ICON)) {
        visible.forEach(({n}) => n.setAttribute('data-gloam-glyph', ''));
        return;
    }
    if (visible.length > 1 && visible.length < 8) {
        const [disc, ...marks] = visible;
        const r = disc.n.getBoundingClientRect();
        const colour = read(disc.fill)!.c;
        if (r.width * r.height > box.width * box.height * 0.7 && marks.every(({fill}) => ratio(read(fill)!.c, colour) < MIN_ICON)) {
            badges.push(visible);
        }
    }
}

function inView(el: Element): boolean {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}

function sweep() {
    if (!style || document.hidden || !document.body) {
        return;
    }
    if (running) {
        again = true;
        return;
    }
    running = true;
    due = 0;
    keepStyle();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    pictures = document.images.length > 0;
    const slice = () => {
        const end = performance.now() + SLICE_MS;
        pictureBoxes = null;
        while (style && walker.nextNode()) {
            const el = walker.currentNode as Element;
            if (el instanceof HTMLCanvasElement && inView(el)) {
                checkCanvas(el);
            }
            if (!seen.has(el)) {
                if (el instanceof HTMLImageElement) {
                    if (el.complete && el.naturalWidth && inView(el)) {
                        seen.add(el);
                        unmark(el);
                        checkLogo(el);
                    }
                }
                const isIcon = el.localName === 'svg';
                if ((isIcon || hasOwnText(el)) && !/^(script|style|noscript|option)$/.test(el.localName) && inView(el)) {
                    seen.add(el);
                    unmark(el);
                    if (isIcon) {
                        marked(el).forEach(unmark);
                    }
                    (isIcon ? checkIcon : checkText)(el);
                }
            }
            if (performance.now() > end) {
                window.setTimeout(slice, 30);
                return;
            }
        }
        settle();
        running = false;
        if (again) {
            again = false;
            soon(700);
        }
    };
    slice();
}

/** Waits for the page to settle, but never longer than MAX_WAIT_MS on one that keeps changing. */
function soon(delay: number) {
    const now = performance.now();
    due ||= now + MAX_WAIT_MS;
    clearTimeout(timer);
    timer = window.setTimeout(sweep, Math.max(0, Math.min(delay, due - now)));
}

const MARKS = ['data-gloam-ink', 'data-gloam-fill', 'data-gloam-glyph', 'data-gloam-logo'];

function unmark(el: Element) {
    MARKS.forEach((m) => el.removeAttribute(m));
}

const marked = (scope: Element) => scope.querySelectorAll(MARKS.map((m) => `[${m}]`).join());

function onChange(records: MutationRecord[]) {
    const scopes = new Set<Element>();
    let stylesChanged = false;
    for (const m of records) {
        if (m.type === 'attributes') {
            scopes.add(m.target as Element);
        } else {
            stylesChanged ||= [...m.addedNodes].some((n) => n instanceof HTMLStyleElement && !/gloam-/.test(n.className));
        }
    }
    if (stylesChanged) {
        restart();
    } else {
        // Many changed elements at once is a page redraw: one full pass costs less than many small ones.
        if (scopes.size > 50) {
            restart();
        } else {
            scopes.forEach((el) => {
                seen.delete(el);
                el.querySelectorAll('*').forEach((n) => seen.delete(n));
            });
        }
    }
    soon(700);
}

/** Every answer is worked out again on the next pass. Old marks stay until then, so nothing flickers. */
function restart() {
    seen = new WeakSet();
    retried = new WeakSet();
}

const onScroll = () => soon(250);
const onLoaded = (e: Event) => {
    if (e.target instanceof HTMLImageElement) {
        unmark(e.target);
        seen.delete(e.target);
        soon(400);
    }
};

export function startGuard() {
    if (style) {
        return;
    }
    style = guardStyle(BASE_RULES.join('\n'));
    observer = new MutationObserver((mutations) => {
        // A page that swaps in a new <head> takes this with it.
        keepStyle();
        onChange(mutations);
    });
    observer.observe(document.documentElement, {childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'src', 'srcset']});
    addEventListener('load', onLoaded, true);
    addEventListener('scroll', onScroll, {passive: true, capture: true});
    soon(400);
}

export function stopGuard() {
    clearTimeout(timer);
    observer?.disconnect();
    removeEventListener('load', onLoaded, true);
    removeEventListener('scroll', onScroll, {capture: true});
    style?.remove();
    adopt([], inkSheets);
    inkSheets = [];
    newInks = [];
    style = null;
    seen = new WeakSet();
    retried = new WeakSet();
    inks.clear();
    overPictures = [];
    faint = [];
    badges = [];
    forgetPixels();
    due = 0;
    running = again = false;
    marked(document.documentElement).forEach(unmark);
    document.querySelectorAll('[data-gloam-canvas]').forEach((el) => el.removeAttribute('data-gloam-canvas'));
}
