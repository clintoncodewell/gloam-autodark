import type {InversionFix, Theme} from '../../engine/definitions';
import {CSP_SHEET_MEDIA, WATCH_ADOPTED_EVENT, adopt} from '../../engine/inject/dynamic-theme/csp';

const BACK = 'invert(100%) hue-rotate(180deg)';
let sheet: CSSStyleSheet | null = null;
let shown = '';

/**
 * Dark Reader's filter mode (generators/css-filter.ts): the whole page is inverted, and pictures are turned back.
 * A frame is inverted by the page above it, so it only turns its own pictures back.
 */
export function inversionCSS(theme: Theme, fixes: InversionFix[], isTop: boolean, ground = 'background:#fff'): string {
    const rule = (key: 'invert' | 'noinvert' | 'removebg', body: string) => {
        const selectors = fixes.flatMap((f) => f[key] ?? []).map((s) => s.replace(/,$/, ''));
        return selectors.length ? `${selectors.join(',')}{${body}}` : '';
    };
    const tone = ([['brightness', 100], ['contrast', 100], ['sepia', 0]] as const)
        .filter(([name, plain]) => theme[name] !== plain).map(([name]) => ` ${name}(${theme[name]}%)`).join('');
    return [
        isTop ? `html{filter:${BACK}${tone}!important${ground && `;${ground}!important`}}` : '',
        rule('invert', `filter:${BACK}!important`),
        rule('noinvert', 'filter:none!important'),
        rule('removebg', 'background:#fff!important'),
        ':fullscreen,:fullscreen *{filter:none!important}',
        ...fixes.map((f) => f.css ?? ''),
    ].filter(Boolean).join('\n');
}

/** One sheet of our own making: no site policy stops it, and adding it does not make Safari build the page's rules again. */
export function invert(theme: Theme, fixes: InversionFix[], isTop: boolean, ground?: string) {
    const css = inversionCSS(theme, fixes, isTop, ground);
    sheet ??= new CSSStyleSheet({media: CSP_SHEET_MEDIA});
    if (css !== shown) {
        shown = css;
        sheet.replaceSync(css);
    }
    // Each time, because the page may have replaced the list the sheet was in.
    adopt([sheet]);
    document.dispatchEvent(new CustomEvent(WATCH_ADOPTED_EVENT));
}

export const isInverting = () => sheet !== null;

export function stopInverting() {
    if (sheet) {
        adopt([], [sheet]);
        sheet = null;
        shown = '';
    }
}
