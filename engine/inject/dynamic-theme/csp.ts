// Gloam: Safari applies a page's Content-Security-Policy to <style> elements added by extensions.
// Under `style-src 'self'` they parse to nothing, so each one is backed by an adopted sheet, which the policy allows.
type AnyStyle = HTMLStyleElement | SVGStyleElement;
type Root = Document | ShadowRoot;

/** Read by the page-world script too, which can only recognise these sheets by their content. */
export const CSP_SHEET_MEDIA = 'screen and (min-width: 0px)';

export const isCSPSheet = (sheet: CSSStyleSheet): boolean => sheet?.media?.mediaText === CSP_SHEET_MEDIA;

/** Sent by the page-world script whenever the page edits a list of adopted sheets, in place or not. */
export const ADOPTED_EDIT_EVENT = '__gloam__adoptedEdit';

/** Asks the page-world script to send that event when nothing else of the engine runs on the page. */
export const WATCH_ADOPTED_EVENT = '__gloam__watchAdopted';

const backing = new WeakMap<Element, CSSStyleSheet>();
/** Sheets of ours with no style element, adopted by the document. Their rules must not depend on order. */
const standing = new Set<CSSStyleSheet>();
const watched = new WeakSet<Root>();
/** Each blocked attempt sends the site's policy report, with the page address in it, so there is only ever one. */
let inlineBlocked = false;
/**
 * Even an empty style element counts as an attempt when inserted or moved, unless its type is not CSS.
 * Set once: Safari works out every style rule of the page again when the type of a style element in the page is set, even to the same value.
 */
const makeInert = (style: AnyStyle) => style.getAttribute('type') === 'text/plain' || style.setAttribute('type', 'text/plain');
/** What a backed style element would contain. */
const texts = new WeakMap<Element, string>();
const textDescriptor = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!;

function place(root: Root) {
    const ordered: CSSStyleSheet[] = [];
    root.querySelectorAll('style.darkreader').forEach((el) => {
        const sheet = backing.get(el);
        sheet && ordered.push(sheet);
    });
    const unordered = root === document ? standing : new Set<CSSStyleSheet>();
    const now = root.adoptedStyleSheets;
    // Ours come before the page's adopted sheets, as document sheets would.
    const fixed = [...ordered, ...[...now].filter((s) => !isCSPSheet(s))];
    const held = [...now].filter((s) => !unordered.has(s));
    if (held.length <= fixed.length && held.every((s, i) => s === fixed[i])) {
        // Safari works out every style rule of the page again when the list is replaced, and not when it only grows.
        const missing = [...fixed.slice(held.length), ...[...unordered].filter((s) => !now.includes(s))];
        missing.length && now.push(...missing);
    } else {
        root.adoptedStyleSheets = [...ordered, ...unordered, ...fixed.slice(ordered.length)];
    }
    if (!watched.has(root)) {
        watched.add(root);
        // In a microtask, so the page finishes a multi-step edit first. Still before anything is painted.
        let queued = false;
        root.addEventListener(ADOPTED_EDIT_EVENT, () => {
            if (!queued) {
                queued = true;
                queueMicrotask(() => {
                    queued = false;
                    place(root);
                });
            }
        });
        // Kept for good: single-page apps empty <head>, and our elements then come back without being written to.
        new MutationObserver((mutations) => {
            const isOurs = (n: Node) => backing.has(n as Element) || (n.hasChildNodes() && Boolean((n as Element).querySelector?.('style.darkreader')));
            if (mutations.some((m) => [...m.addedNodes, ...m.removedNodes].some(isOurs))) {
                place(root);
            }
        }).observe(root, {childList: true, subtree: true});
    }
}

/**
 * Has the document adopt sheets of ours that have no style element, and drop others. Give each `CSP_SHEET_MEDIA`.
 * Adding one after the page is painted costs little: Safari then restyles only what the new rules match.
 * A new style element is that cheap only when no sheet comes after it. Dropping a sheet always costs a full pass.
 */
export function adopt(add: CSSStyleSheet[], drop: CSSStyleSheet[] = []): void {
    const dropped = drop.filter((sheet) => standing.delete(sheet)).length;
    add.forEach((sheet) => standing.add(sheet));
    // The page may have set a list of its own since, without ours.
    if (dropped || add.some((sheet) => !document.adoptedStyleSheets.includes(sheet))) {
        place(document);
    }
}

let policy: Promise<void> | null = null;

/**
 * Finds out whether the page's policy covers inline styles, at the cost of one probe per darkened page.
 * A report-only policy blocks nothing, so it only shows in the event that comes with the report.
 */
export function learnPolicy(): Promise<void> {
    policy ??= new Promise((resolve) => {
        document.addEventListener('securitypolicyviolation', (e) => {
            if (e.effectiveDirective === 'style-src-elem' && e.blockedURI === 'inline') {
                inlineBlocked = true;
            }
        });
        // The probe sits in a shadow tree of its own. In the page's own list of sheets, Safari would work out
        // the style of the whole page again when it arrives and again when it leaves.
        const host = document.createElement('span');
        host.className = 'darkreader';
        const probe = document.createElement('style');
        probe.textContent = ':not(*){}';
        host.attachShadow({mode: 'closed'}).append(probe);
        (document.head ?? document.documentElement).append(host);
        inlineBlocked ||= !probe.sheet;
        let over = false;
        const done = () => {
            if (!over) {
                over = true;
                host.remove();
                resolve();
            }
        };
        // The event is queued as a task, so this waits for the tasks queued so far. Opening a <details> queues
        // an event of its own behind that one, and Safari runs both before it next paints. After a timer it has
        // painted the page as it stands, and darkening then paints it all again into a second copy of every layer.
        const turn = document.createElement('details');
        turn.addEventListener('toggle', done);
        turn.open = true;
        // The way out, should that event not come.
        setTimeout(done, 0);
    });
    return policy;
}

/** Makes a style element of ours work the same whether or not the page's policy blocks it. */
export function cspSafe<T extends AnyStyle>(style: T): T {
    const proto = style instanceof SVGStyleElement ? SVGStyleElement.prototype : HTMLStyleElement.prototype;
    const nativeSheet = Object.getOwnPropertyDescriptor(proto, 'sheet')!.get!;
    const read = (): CSSStyleSheet | null => {
        const backed = backing.get(style);
        if (backed) {
            return style.isConnected ? backed : null;
        }
        const native = nativeSheet.call(style) as CSSStyleSheet | null;
        if (!style.isConnected || (native && !texts.has(style))) {
            return native;
        }
        const text = texts.get(style) ?? textDescriptor.get!.call(style) ?? '';
        if (!inlineBlocked) {
            if (!text) {
                // Inserted empty, so not tried yet.
                textDescriptor.set!.call(style, '');
                const tried = nativeSheet.call(style) as CSSStyleSheet | null;
                if (tried) {
                    return tried;
                }
            }
            inlineBlocked = true;
        }
        texts.set(style, text);
        makeInert(style);
        const sheet = new CSSStyleSheet({media: CSP_SHEET_MEDIA});
        sheet.replaceSync(text);
        backing.set(style, sheet);
        place(style.getRootNode() as Root);
        return sheet;
    };
    if (inlineBlocked) {
        makeInert(style);
    }
    Object.defineProperty(style, 'sheet', {configurable: true, get: read});
    Object.defineProperty(style, 'textContent', {
        configurable: true,
        get: () => texts.get(style) ?? textDescriptor.get!.call(style),
        set: (text: string) => {
            if (inlineBlocked && !nativeSheet.call(style)) {
                makeInert(style);
                texts.set(style, text ?? '');
            } else {
                textDescriptor.set!.call(style, text);
            }
            const backed = backing.get(style);
            backed ? backed.replaceSync(text ?? '') : read();
        },
    });
    return style;
}

/** Call after inserting a style whose text was set beforehand. */
export const activate = (style: AnyStyle): void => void style.sheet;
