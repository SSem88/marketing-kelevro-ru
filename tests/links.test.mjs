import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import catalog from '../catalog.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };

const file = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(file(name), 'utf8');
const html = read('marketing-kelevro-ru.html');
const browser = JSON.parse(html.match(/^const catalog = (.+);$/m)[1]);
const docs = [
    ['CONTRIBUTING.md', 'contributing', 1],
    ['SECURITY.md', 'security', 22],
    ['CHANGELOG.md', 'changelog', 18],
    ['RELEASE.md', 'release', 1],
    ['.github/ISSUE_TEMPLATE/bug_report.md', 'bug', 22],
    ['.github/ISSUE_TEMPLATE/feature_request.md', 'proposal', 2]
];
const kinds = { tool: 'plannedUrl', service: 'serviceUrl' };
const numbered = n => String(n).padStart(2, '0');

function expected(item, place, kind) {
    const path = new URL(item[kinds[kind]]).pathname;
    const content = [numbered(item.n), place, kind].join('_');
    return 'https://kelevro.ru' + path + '?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=' + content;
}

test('Имя локального пакета, темы и доступный файл превью', () => {
    assert.equal(pkg.name, 'marketing-kelevro-ru');
    assert.equal(pkg.private, true);
    assert.deepEqual([...pkg.keywords].sort(),
        'marketing-analytics nodejs seo crm utm csv russian kelevro rostov marketing-agency'.split(' ').sort());
    const home = read('README.md');
    assert.ok(home.includes('SSem88/' + pkg.name));
    assert.ok(home.includes('(docs/preview.png)'));
    assert.equal(readFileSync(file('docs/preview.png')).subarray(1, 4).toString(), 'PNG');
    assert.ok(home.includes('(docs/campaigns.png)'));
    assert.equal(readFileSync(file('docs/campaigns.png')).subarray(1, 4).toString(), 'PNG');
    assert.ok(home.includes('(docs/response.png)'));
    assert.equal(readFileSync(file('docs/response.png')).subarray(1, 4).toString(), 'PNG');
    assert.ok(home.includes('(docs/searchDelta.png)'));
    assert.equal(readFileSync(file('docs/searchDelta.png')).subarray(1, 4).toString(), 'PNG');
    assert.ok(home.includes('id="routes"'));
    assert.ok(html.includes(pkg.name));
});

test('Для каждого расчёта есть страница, инструмент и профильная услуга', () => {
    assert.equal(catalog.length, 26);
    assert.equal(new Set(catalog.map(i => i.cta)).size, catalog.length);
    for (const item of catalog) {
        assert.equal(new URL(item.plannedUrl).pathname, '/instrumenty/' + item.slug);
        assert.ok(!('articleUrl' in item || 'articleTitle' in item));
        assert.ok(read('README.md').includes('[' + item.name + '](tools/' + item.slug + '/README.md)'));
        assert.match(new URL(item.serviceUrl).pathname, /^\/uslugi\/[a-z0-9/-]+$/);
        for (const key of ['title', 'text', 'cta', 'service']) assert.ok(item[key].trim());
    }
});

test('В документации, каталоге и интерфейсе метки различают все места перехода', () => {
    const urls = new Set();
    function add(url) {
        assert.ok(!urls.has(url), 'Повтор адреса с меткой места');
        urls.add(url);
    }
    function page(name, place, items) {
        const content = read(name);
        assert.doesNotMatch(content, /анонс[ау]? с датой|следующие \d+ выходят|ближайшие\s+публикации/i);
        if (place === 'readme') assert.ok(content.includes('# ' + items[0].name));
        if (place !== 'readme') assert.ok(content.includes('README.md#routes'), name);
        const links = [...content.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]);
        const external = links.filter(s => /^https?:/.test(s));
        const posts = external.filter(s => s.startsWith('https://kelevro.ru/blog/'));
        assert.ok(posts.length <= (place === 'readme' ? 1 : 0), name);
        for (const post of posts) {
            const url = new URL(post);
            assert.match(url.pathname, /^\/blog\/[a-z0-9-]+$/);
            assert.equal(url.search, '?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=' + numbered(items[0].n) + '_readme_article');
        }
        assert.equal(external.length, items.length * 2 + posts.length, name);
        for (const link of links.filter(s => !s.startsWith('#') && !external.includes(s))) {
            assert.ok(existsSync(new URL(link, file(name))), name + ' / ' + link);
        }
        for (const item of items) {
            for (const kind of Object.keys(kinds)) {
                const url = expected(item, place, kind);
                assert.ok(external.includes(url), name + ' / ' + kind);
                if (kind === 'service') assert.ok(content.includes('[' + item.cta + '](' + url + ')'));
                add(url);
            }
        }
    }
    for (const item of catalog) page('tools/' + item.slug + '/README.md', 'readme', [item]);
    for (const [name, place, n] of docs) page(name, place, [catalog[n - 1]]);
    assert.equal(browser.length, catalog.length);
    for (const item of catalog) {
        page('examples/' + numbered(item.n) + '/README.md', 'example', [item]);
        const screen = browser.find(entry => entry.n === item.n);
        for (const key of ['title', 'text', 'service', 'cta']) assert.equal(screen[key], item[key]);
        for (const [kind, key] of Object.entries(kinds)) {
            assert.equal(item[key], expected(item, 'catalog', kind));
            assert.equal(screen[key], expected(item, 'browser', kind));
            add(item[key]);
            add(screen[key]);
        }
    }
    assert.equal(urls.size, (catalog.length * 4 + docs.length) * Object.keys(kinds).length);
});

test('Переходы открываются вручную, без автозапросов и передачи адреса локального файла', () => {
    assert.doesNotMatch(html, /article-link|анонсу с датой/);
    assert.match(html, /connect-src 'none'/);
    assert.equal((html.match(/target="_blank" rel="noopener noreferrer"/g) ?? []).length, 2);
    assert.doesNotMatch(html, /\b(?:fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon\s*\(|window\.open\s*\()/);
    assert.match(html, /<meta name="referrer" content="no-referrer">/);
});
