// Runs in the page's own world so the engine sees styles that scripts add. Reads nothing and sends nothing.
import {ADOPTED_EDIT_EVENT, WATCH_ADOPTED_EVENT} from '../../engine/inject/dynamic-theme/csp';
import {injectProxy} from '../../engine/inject/dynamic-theme/stylesheet-proxy';

if (!(globalThis as any).__gloamProxy) {
    Object.defineProperty(globalThis, '__gloamProxy', {value: true});
    // Asking twice must not wrap the page's functions twice.
    let active = false;
    document.addEventListener('__darkreader__cleanUp', () => (active = false));
    // An inverted page needs one thing only: to hear when the page sets a list of adopted sheets that leaves ours out.
    document.addEventListener(WATCH_ADOPTED_EVENT, () => {
        const list = Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets');
        list?.set && Object.defineProperty(Document.prototype, 'adoptedStyleSheets', {
            ...list,
            set(this: Document, sheets: CSSStyleSheet[]) {
                list.set!.call(this, sheets);
                this.dispatchEvent(new CustomEvent(ADOPTED_EDIT_EVENT));
            },
        });
    }, {once: true});
    document.addEventListener('__darkreader__stylesheetProxy__arg', (e) => {
        if (active) {
            return;
        }
        try {
            const args = JSON.parse((e as CustomEvent).detail);
            active = true;
            injectProxy(Boolean(args.enableStyleSheetsProxy), Boolean(args.enableCustomElementRegistryProxy));
        } catch {
            // Not our event.
        }
    });
}
