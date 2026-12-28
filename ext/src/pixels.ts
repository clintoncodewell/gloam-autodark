// Small copies of page images, so the guard can see what is really painted under text or inside a logo.
import {bgFetch} from '../../engine/inject/dynamic-theme/network';

export interface Pixels {
    w: number;
    h: number;
    data: Uint8ClampedArray;
}

const MAX_SIDE = 64;
const MAX_IMAGES = 60;
/** A JPEG has no see-through parts. When that is all a caller asks about, its pixels are never sent to the page. */
const SOLID = 'solid';
type Read = Pixels | typeof SOLID | null;
const cache = new Map<string, Promise<Read>>();

function shrink(source: CanvasImageSource, width: number, height: number): Pixels | null {
    const k = Math.min(1, MAX_SIDE / Math.max(width, height));
    const w = Math.max(1, Math.round(width * k));
    const h = Math.max(1, Math.round(height * k));
    const ctx = new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: true});
    if (!ctx) {
        return null;
    }
    ctx.drawImage(source, 0, 0, w, h);
    return {w, h, data: ctx.getImageData(0, 0, w, h).data};
}

/** What a canvas shows now; never cached, because apps repaint them. Null when the page itself may not read it. */
export function pixelsOfCanvas(canvas: HTMLCanvasElement): Pixels | null {
    try {
        return shrink(canvas, canvas.width, canvas.height);
    } catch {
        return null;
    }
}

async function refetch(url: string, solidIsEnough: boolean): Promise<Read> {
    const address = await bgFetch({url, responseType: 'data-url', origin: location.origin, solidIsEnough});
    const comma = address.indexOf(',');
    if (solidIsEnough && comma === address.length - 1) {
        return SOLID;
    }
    const head = address.slice(5, comma);
    if (head.startsWith('image/svg')) {
        const copy = new Image();
        copy.src = address;
        await copy.decode();
        return shrink(copy, copy.naturalWidth || 64, copy.naturalHeight || 64);
    }
    const text = atob(address.slice(comma + 1));
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
        bytes[i] = text.charCodeAt(i);
    }
    const bitmap = await createImageBitmap(new Blob([bytes], {type: head.split(';')[0]}));
    try {
        return shrink(bitmap, bitmap.width, bitmap.height);
    } finally {
        bitmap.close();
    }
}

function isForeign(url: string): boolean {
    try {
        return /^https?:/.test(url) && new URL(url).origin !== location.origin;
    } catch {
        return false;
    }
}

function remember(url: string, read: Promise<Read>): Promise<Read> {
    if (cache.size >= MAX_IMAGES && !cache.has(url)) {
        cache.delete(cache.keys().next().value!);
    }
    const safe = read.catch(() => null);
    cache.set(url, safe);
    return safe;
}

async function load(img: HTMLImageElement, url: string, solidIsEnough: boolean): Promise<Read> {
    // A picture from another site that was not loaded as shareable can be drawn but never read back,
    // so drawing it first would be work thrown away.
    if (isForeign(url) && img.crossOrigin === null) {
        return refetch(url, solidIsEnough);
    }
    try {
        return shrink(img, img.naturalWidth, img.naturalHeight);
    } catch {
        // The image is from another site, so the page may not read it; ask our background for a copy.
        return /^https?:/.test(url) ? refetch(url, solidIsEnough) : null;
    }
}

/**
 * Resolves to null when the image cannot be read; the caller then leaves the page alone.
 * With `solidIsEnough`, also null for a picture that has no see-through parts at all.
 */
export async function pixelsOf(img: HTMLImageElement, solidIsEnough = false): Promise<Pixels | null> {
    const url = img.currentSrc || img.src;
    let read = cache.get(url);
    if (!read) {
        if (!url || !img.complete || !img.naturalWidth) {
            return null;
        }
        read = remember(url, load(img, url, solidIsEnough));
    }
    let px = await read;
    if (px === SOLID && !solidIsEnough) {
        // Known only to be solid so far, and now the pixels themselves are wanted.
        // Another caller may have asked already.
        const latest = cache.get(url);
        px = await (latest && latest !== read ? latest : remember(url, refetch(url, false)));
    }
    return px === SOLID ? null : px;
}

export function forgetPixels() {
    cache.clear();
}

/** Mean colour and coverage of the part of an image that sits under a rectangle on screen. */
export function under(img: HTMLImageElement, px: Pixels, r: DOMRect): {c: [number, number, number]; a: number} | null {
    const box = img.getBoundingClientRect();
    const fit = getComputedStyle(img).objectFit;
    let [w, h] = [box.width, box.height];
    if (fit === 'cover' || fit === 'contain') {
        const k = Math[fit === 'cover' ? 'max' : 'min'](w / img.naturalWidth, h / img.naturalHeight);
        [w, h] = [img.naturalWidth * k, img.naturalHeight * k];
    }
    const left = box.left + (box.width - w) / 2;
    const top = box.top + (box.height - h) / 2;
    const at = (v: number, start: number, size: number, n: number) => Math.min(n, Math.max(0, ((v - start) / size) * n));
    const x0 = Math.floor(at(r.left, left, w, px.w));
    const x1 = Math.ceil(at(r.right, left, w, px.w));
    const y0 = Math.floor(at(r.top, top, h, px.h));
    const y1 = Math.ceil(at(r.bottom, top, h, px.h));
    const sum = [0, 0, 0];
    let alpha = 0;
    let count = 0;
    for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
            const i = (y * px.w + x) * 4;
            const a = px.data[i + 3] / 255;
            sum[0] += px.data[i] * a;
            sum[1] += px.data[i + 1] * a;
            sum[2] += px.data[i + 2] * a;
            alpha += a;
            count++;
        }
    }
    if (!count) {
        return null;
    }
    return {c: sum.map((v) => (alpha ? v / alpha : 0)) as [number, number, number], a: alpha / count};
}
