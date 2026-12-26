export const api = (globalThis as any).browser ?? (globalThis as any).chrome;
(globalThis as any).browser ??= api;

export type Mode = 'auto' | 'on' | 'off';
export type SiteRule = 'off' | 'force';
export interface Settings {
    mode: Mode;
    brightness: number;
    contrast: number;
    sepia: number;
    sites: Record<string, SiteRule>;
}
export const DEFAULTS: Settings = {mode: 'on', brightness: 100, contrast: 100, sepia: 0, sites: {}};

export function withDefaults(raw: any): Settings {
    return {...DEFAULTS, ...(raw ?? {}), sites: {...(raw?.sites ?? {})}};
}

export function siteKey(hostname: string): string {
    return hostname.toLowerCase().replace(/^www\./, '');
}

/** Storage bucket for a site-list pattern. Patterns no host lookup can find go in the shared '*' bucket. */
export function bucketOf(pattern: string): string {
    if (pattern.startsWith('/')) {
        return '*';
    }
    const host = pattern.replace(/^\^/, '').replace(/^[a-z*]+:\/\//, '').split(/[/?#:$]/)[0]
        .replace(/^\*\./, '').replace(/^www\./, '').toLowerCase();
    const stem = host.endsWith('.*') ? host.slice(0, -2) : host;
    return !stem || stem.includes('*') ? '*' : host;
}

/** Every bucket that could hold a pattern matching this host. */
export function bucketsFor(hostname: string): string[] {
    const labels = siteKey(hostname).split('.');
    const out = new Set<string>(['*']);
    for (let i = 0; i < labels.length; i++) {
        out.add(labels.slice(i).join('.'));
        for (let j = i + 1; j < labels.length; j++) {
            out.add(`${labels.slice(i, j).join('.')}.*`);
        }
    }
    return [...out];
}
