import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {build} from 'esbuild';

// Only the text of the sheet is tested; the module that puts sheets in a page needs a page.
const noPage = {name: 'no-page', setup: (b) => {
    b.onResolve({filter: /dynamic-theme\/csp$/}, () => ({path: 'csp', namespace: 'no-page'}));
    b.onLoad({filter: /.*/, namespace: 'no-page'}, () => ({contents: 'export const CSP_SHEET_MEDIA = "", WATCH_ADOPTED_EVENT = "watch"; export function adopt(add) { globalThis.adopted.push(...add); }'}));
}};
const out = await build({entryPoints: [new URL('../src/invert.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', plugins: [noPage]});
const {inversionCSS, invert} = await import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`);
const data = JSON.parse(readFileSync(new URL('../dist/site-data.json', import.meta.url), 'utf8'));
const theme = {brightness: 100, contrast: 100, sepia: 0};
const fixes = [{url: ['*'], invert: ['img', 'video,'], noinvert: ['input'], removebg: [], css: ''}, {url: ['a.example'], invert: ['.logo'], noinvert: [], removebg: ['.card'], css: '.x{color:red}'}];

test('a page is inverted once and its pictures are turned back', () => {
    const top = inversionCSS(theme, fixes, true);
    assert.match(top, /^html\{filter:invert\(100%\) hue-rotate\(180deg\)!important;background:#fff!important\}$/m);
    assert.match(top, /^img,video,\.logo\{filter:invert\(100%\) hue-rotate\(180deg\)!important\}$/m);
    assert.match(top, /^input\{filter:none!important\}$/m);
    assert.match(top, /^\.card\{background:#fff!important\}$/m);
    assert.match(top, /^\.x\{color:red\}$/m);
    const frame = inversionCSS(theme, fixes, false);
    assert.doesNotMatch(frame, /html\{/);
    assert.match(frame, /^img,video,\.logo\{/m);
});

test('the sheet is handed over again when nothing about it changed, in case the page dropped it', () => {
    globalThis.adopted = [];
    globalThis.CSSStyleSheet = class { replaceSync() {} };
    globalThis.document = {dispatchEvent() {}};
    invert(theme, fixes, true);
    invert(theme, fixes, true);
    assert.equal(globalThis.adopted.length, 2);
    assert.equal(globalThis.adopted[0], globalThis.adopted[1]);
});

test('the sliders tone an inverted page', () => {
    assert.match(inversionCSS({brightness: 90, contrast: 100, sepia: 10}, fixes, true), /^html\{filter:invert\(100%\) hue-rotate\(180deg\) brightness\(90%\) sepia\(10%\)!important;/m);
});

test('inverted sites carry the generic inversion fix first', () => {
    assert.ok(data['s:*'].inverts.length > 0);
    for (const {site, fixes: listed} of data['s:*'].inverts) {
        // A frame finds its candidates by the host alone, so each pattern must start with one.
        assert.match(site, /^[a-z0-9-]+(\.[a-z0-9-]+)+\//, site);
        assert.equal(listed[0].url[0], '*', site);
        assert.ok(listed[0].invert.includes('img'), site);
    }
});

test('a dark page is inverted over a dark ground, never the white one of a light page', () => {
    assert.match(inversionCSS(theme, fixes, true, ''), /^html\{filter:invert\(100%\) hue-rotate\(180deg\)!important\}$/m);
    assert.match(inversionCSS(theme, fixes, true, 'background-color:#181a1b'), /^html\{filter:[^;]+!important;background-color:#181a1b!important\}$/m);
});
