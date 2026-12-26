// Runs in the page's own world so the engine sees styles that scripts add. Reads nothing and sends nothing.
import {injectProxy} from '../../engine/inject/dynamic-theme/stylesheet-proxy';

if (!(globalThis as any).__gloamProxy) {
    Object.defineProperty(globalThis, '__gloamProxy', {value: true});
    // Asking twice must not wrap the page's functions twice.
    let active = false;
    document.addEventListener('__darkreader__cleanUp', () => (active = false));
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
