import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { calculate } from '../engine/index.mjs';
import catalog from '../catalog.json' with { type: 'json' };

const root = new URL('../', import.meta.url);
const load = url => readFileSync(url, 'utf8');
const home = load(new URL('README.md', root));
const folders = readdirSync(new URL('industries/', root), {withFileTypes: true})
    .filter(entry => entry.isDirectory()).map(entry => entry.name);
const links = text => [...text.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]);

test('Навигация охватывает все отрасли, инструменты и статьи', () => {
    assert.equal(folders.length, 30);
    assert.match(home, /docs\/kelevro\.svg/);
    for (const link of links(home).filter(url => !url.startsWith('https://'))) {
        if (link.startsWith('#')) assert.ok(home.includes('id="' + link.slice(1) + '"'), link);
        else assert.ok(existsSync(new URL(link, root)), link);
    }
    const articles = text => links(text).filter(link => link.startsWith('https://kelevro.ru/blog/'));
    const listed = catalog.flatMap(({slug}) => articles(load(new URL('tools/' + slug + '/README.md', root))));
    assert.deepEqual(articles(home).sort(), listed.sort());
});

for (const slug of folders) test('Расчёт и ссылки отрасли · ' + slug, () => {
    const base = new URL('industries/' + slug + '/', root);
    const text = load(new URL('README.md', base));
    assert.ok(home.includes('](industries/' + slug + '/README.md)'));
    assert.equal((text.match(/^# /gm) ?? []).length, 1);
    const command = text.match(/^node calculate\.mjs (\d+) industries\/([a-z0-9-]+)\/input\.json$/m);
    assert.equal(command[2], slug);
    const item = catalog.find(entry => entry.n === Number(command[1]));
    const result = calculate(item.n, JSON.parse(load(new URL('input.json', base))));
    assert.deepEqual(JSON.parse(JSON.stringify(result)), JSON.parse(load(new URL('result.json', base))));
    const spaced = value => String(value).replace(/\s+/g, ' ');
    let value = spaced(result.value);
    if (value.includes(' – ')) value = 'от ' + value.replace(' – ', ' до ');
    if (result.headline.endsWith(', %')) value += ' %';
    assert.ok(spaced(text).includes('**' + value + '**'));
    for (const link of links(text).filter(url => !url.startsWith('https://'))) {
        assert.ok(existsSync(new URL(link, base)), slug + ' / ' + link);
    }
    const refs = links(text).filter(url => url.startsWith('https://kelevro.ru/'));
    const page = 'tools/' + item.slug + '/README.md';
    assert.ok(links(text).includes('../../' + page));
    const expected = links(load(new URL(page, root)))
        .filter(url => url.startsWith('https://kelevro.ru/')).map(url => url + '&utm_term=' + slug);
    assert.deepEqual(refs.sort(), expected.sort());
    assert.equal(new Set(links(text).filter(href => href.startsWith('../../tools/'))).size, 3);
});
