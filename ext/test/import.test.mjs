import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const out = await build({entryPoints: [new URL('../../engine/inject/dynamic-theme/css-import.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm'});
const {readImport} = await import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`);

const cases = [
    ['@import url("a.css");', 'X'],
    ['@import "a.css" screen;', 'X'],
    ['@import url("a.css") print;', '@media print {X\n}'],
    ['@import url("a.css") screen and (min-width: 600px);', '@media screen and (min-width: 600px) {X\n}'],
    ['@import url("a.css") supports(display: grid);', '@supports (display: grid) {X\n}'],
    ['@import url("a.css") supports(not (display: grid)) print;', '@supports not (display: grid) {@media print {X\n}\n}'],
    ['@import url("a.css") layer(base) supports(display: grid);', '@layer base {@supports (display: grid) {X\n}\n}'],
    ['@import url("a.css") layer;', '@layer  {X\n}'],
];

test('an import keeps its conditions and is consumed whole', () => {
    for (const [css, wrapped] of cases) {
        const got = readImport(`${css} p{color:red}`, 0);
        assert.equal(got.length, css.length, css);
        assert.equal(got.wrap('X'), wrapped, css);
    }
});
