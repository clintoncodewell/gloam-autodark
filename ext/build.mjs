// Bundles the extension into ext/dist. Usage: node build.mjs
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const engine = resolve(here, '../engine');
const dist = join(here, 'dist');
const flags = Object.fromEntries(['CHROMIUM_MV2', 'CHROMIUM_MV3', 'FIREFOX_MV2', 'THUNDERBIRD', 'DEBUG', 'LOG', 'PLUS', 'TEST', 'WATCH'].map((f) => [`__${f}__`, 'false']));
const plus = {name: 'plus', setup: (b) => b.onResolve({filter: /^@plus\//}, (a) => ({path: join(engine, 'stubs', a.path.slice(6)) + '.ts'}))};

// Gloam never contacts a server the page did not choose, so bundled fixes may not point at one.
const PART = String.raw`(?:\$\{[^}]*\}|[^;{}])*?`;
const REMOTE = new RegExp(String.raw`[\w-]+\s*:${PART}url\(\s*["']?(?:https?:)?//[^)]*\)${PART}(?:;|(?=\}))`, 'gi');
const ANY_REMOTE = /(?:url\(|image-set\(|@import)\s*["']?(?:https?:)?\/\/|image-set\([^;{}]*["'](?:https?:)?\/\//i;
let dropped = 0;
function withoutRemote(fix) {
    const css = fix.css?.replace(REMOTE, () => (dropped++, ''));
    // Attribute selectors may name an address; matching on one loads nothing.
    if (ANY_REMOTE.test((css ?? '').replace(/\[[\w-]+[*^$~|]?=(?:"[^"]*"|'[^']*')[^\]]*\]/g, ''))) {
        throw new Error(`Remote address left in the fix for ${fix.url[0]}`);
    }
    return {...fix, css};
}

async function siteData() {
    const out = await build({
        stdin: {
            resolveDir: here, loader: 'ts',
            contents: `export {parseDynamicThemeFixes} from '../engine/generators/dynamic-theme';
export {parseInversionFixes} from '../engine/generators/css-filter';
export {parseSitesFixesConfig} from '../engine/generators/utils/parse';
export {parseArray} from '../engine/utils/text';
export {bucketOf, INVERTED} from './src/shared';`,
        },
        bundle: true, write: false, format: 'esm', platform: 'node', define: flags, plugins: [plus],
    });
    const m = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
    const config = (n) => readFileSync(join(engine, 'config', n), 'utf8');
    const data = {};
    const put = (urls, field, value) => {
        for (const b of new Set(urls.map(m.bucketOf))) {
            ((data[`s:${b}`] ??= {})[field] ??= []).push(value);
        }
    };
    const fixes = m.parseDynamicThemeFixes(config('dynamic-theme-fixes.config')).map(withoutRemote);
    if (fixes[0].url[0] !== '*') {
        throw new Error('The generic fix must come first');
    }
    fixes.forEach((f) => put(f.url, 'fixes', f));
    const props = {'TARGET': 'target', 'MATCH': 'match', 'NO DARK THEME': 'noDarkTheme', 'SYSTEM THEME': 'systemTheme'};
    const hints = m.parseSitesFixesConfig(config('detector-hints.config'), {
        commands: Object.keys(props),
        getCommandPropName: (c) => props[c],
        parseCommandValue: (c, v) => (c === 'TARGET' ? v.trim() : c === 'MATCH' ? m.parseArray(v) : true),
    });
    hints.forEach((h) => put(h.url, 'hints', h));
    m.parseArray(config('dark-sites.config')).forEach((p) => put([p], 'dark', p));
    // In the shared bucket, with the fixes that could apply there: frames on other hosts need them too.
    const inversions = m.parseInversionFixes(config('inversion-fixes.config')).map(withoutRemote);
    if (inversions[0].url[0] !== '*') {
        throw new Error('The generic inversion fix must come first');
    }
    for (const site of m.INVERTED) {
        const near = (f) => f.url.some((u) => u === '*' || m.bucketOf(u) === m.bucketOf(site));
        (data['s:*'].inverts ??= []).push({site, fixes: inversions.filter(near)});
    }
    return JSON.stringify(data);
}

rmSync(dist, {recursive: true, force: true});
mkdirSync(dist, {recursive: true});
cpSync(join(here, 'static'), dist, {recursive: true});
const data = await siteData();
writeFileSync(join(dist, 'site-data.json'), data);
cpSync(resolve(here, '../LICENSES.txt'), join(dist, 'LICENSES.txt'));
const version = createHash('sha256').update(data).digest('hex').slice(0, 12);
await build({
    entryPoints: ['content', 'proxy', 'background', 'popup'].map((n) => join(here, 'src', `${n}.ts`)),
    outdir: dist, bundle: true, minify: true, tsconfigRaw: '{}', format: 'iife', target: 'safari18', legalComments: 'none',
    define: {...flags, __DATA_VERSION__: JSON.stringify(version)}, plugins: [plus], logLevel: 'warning',
});
console.log(`EXT_OK ${dist} (site data ${version}, ${dropped} remote addresses removed)`);
