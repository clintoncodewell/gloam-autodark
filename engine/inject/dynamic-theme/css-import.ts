// Gloam: upstream drops these conditions, leaves their text behind, or requests sheets the browser would not.
/** Splits `@import url(x) layer(a) supports(b) media;` so the imported rules can keep their conditions. */
export function readImport(cssText: string, offset: number) {
    const rest = cssText.substring(offset);
    const head = /^@import\s*(?:url\(\s*(?:'[^']*'|"[^"]*"|[^)]*)\s*\)|'[^']*'|"[^"]*")/i.exec(rest)?.[0] ?? '';
    const tail = head ? /^[^;{}]*;?/.exec(rest.substring(head.length))![0] : '';
    let media = tail.replace(/;$/, '').trim();
    let layer: string | null = null;
    let supports: string | null = null;
    const layerMatch = /^layer(?:\(([^)]*)\)|(?![\w(-]))/i.exec(media);
    if (layerMatch) {
        layer = (layerMatch[1] ?? '').trim();
        media = media.substring(layerMatch[0].length).trim();
    }
    if (/^supports\(/i.test(media)) {
        let end = 8;
        for (let depth = 0; end < media.length; end++) {
            depth += media[end] === '(' ? 1 : media[end] === ')' ? -1 : 0;
            if (depth === 0) {
                break;
            }
        }
        supports = media.substring(9, end).trim();
        media = media.substring(end + 1).trim();
    }
    const wrap = (css: string) => {
        if (media && !/^(all|screen)$/i.test(media)) {
            css = `@media ${media} {${css}\n}`;
        }
        if (supports) {
            css = `@supports ${/^[\w-]+\s*:/.test(supports) ? `(${supports})` : supports} {${css}\n}`;
        }
        return layer == null ? css : `@layer ${layer} {${css}\n}`;
    };
    return {url: head, length: head.length + tail.length, supports, media, wrap};
}
