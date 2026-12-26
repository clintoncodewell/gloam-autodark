import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {build} from 'esbuild';

const out = await build({entryPoints: [new URL('../src/shared.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm'});
const {bucketOf, bucketsFor, siteKey} = await import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`);
const data = JSON.parse(readFileSync(new URL('../dist/site-data.json', import.meta.url), 'utf8'));
const manifest = JSON.parse(readFileSync(new URL('../dist/manifest.json', import.meta.url), 'utf8'));

test('buckets are found for the hosts they cover', () => {
    for (const [pattern, host] of [['*.arxiv.org', 'www.arxiv.org'], ['google.*', 'www.google.com.au'], ['mail.google.com/mail', 'mail.google.com'], ['books.google.*', 'books.google.de'], ['*://github.com/*', 'github.com'], ['canvas.*.edu', 'canvas.mit.edu'], ['/x/', 'a.b']]) {
        assert.ok(bucketsFor(host).includes(bucketOf(pattern)), `${pattern} for ${host}`);
    }
});

test('every plain listed host finds its own bucket', () => {
    for (const key of Object.keys(data)) {
        const b = key.slice(2);
        if (b !== '*') {
            assert.ok(bucketsFor(b.replace(/\*$/, 'com')).includes(b), b);
        }
    }
});

test('the generic fix leads the shared bucket', () => {
    assert.equal(data['s:*'].fixes[0].url[0], '*');
    assert.equal(siteKey('WWW.Example.com'), 'example.com');
});

test('the extension asks for no more than it needs', () => {
    assert.deepEqual(manifest.permissions, ['storage', 'scripting']);
    assert.equal(manifest.web_accessible_resources, undefined);
});
