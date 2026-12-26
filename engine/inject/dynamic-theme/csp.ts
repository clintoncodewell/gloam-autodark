// Gloam: Safari applies a page's Content-Security-Policy to <style> elements added by extensions.
// Under `style-src 'self'` they parse to nothing, so each one is backed by an adopted sheet, which the policy allows.
type AnyStyle = HTMLStyleElement | SVGStyleElement;
type Root = Document | ShadowRoot;

/** Read by the page-world script too, which can only recognise these sheets by their content. */
export const CSP_SHEET_MEDIA = 'screen and (min-width: 0px)';

export const isCSPSheet = (sheet: CSSStyleSheet): boolean => sheet?.media?.mediaText === CSP_SHEET_MEDIA;

/** Sent by the page-world script whenever the page edits a list of adopted sheets, in place or not. */
export const ADOPTED_EDIT_EVENT = '__gloam__adoptedEdit';

const backing = new WeakMap<Element, CSSStyleSheet>();
const watched = new WeakSet<Root>();
/** Each blocked attempt sends the site's policy report, with the page address in it, so there is only ever one. */
let inlineBlocked = false;
/** Even an empty style element counts as an attempt when inserted or moved, unless its type is not CSS. */
const makeInert = (style: AnyStyle) => style.setAttribute('type', 'text/plain');
/** What a backed style element would contain. */
const texts = new WeakMap<Element, string>();
const textDescriptor = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!;

function place(root: Root) {
    const ours: CSSStyleSheet[] = [];
    root.querySelectorAll('style.darkreader').forEach((el) => {
        const sheet = backing.get(el);
        sheet && ours.push(sheet);
    });
    // Before the page's adopted sheets, as document sheets would be.
    const next = [...ours, ...[...root.adoptedStyleSheets].filter((s) => !isCSPSheet(s))];
    const now = root.adoptedStyleSheets;
    if (next.length !== now.length || next.some((s, i) => s !== now[i])) {
        root.adoptedStyleSheets = next;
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
        const probe = document.createElement('style');
        probe.className = 'darkreader';
        probe.textContent = ':not(*){}';
        (document.head ?? document.documentElement).append(probe);
        inlineBlocked ||= !probe.sheet;
        // The event is queued as a task, so give it a turn.
        setTimeout(() => {
            probe.remove();
            resolve();
        }, 0);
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
