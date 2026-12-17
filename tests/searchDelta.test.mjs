import test from 'node:test';
import assert from 'node:assert/strict';
import tool from '../engine/searchDelta.mjs';

const sample = structuredClone(tool.example);
const origin = 'https://shop.example';
const heading = 'url;clicks;impressions';
const split = input => input.trim().split('\n');
const period = (key, changes) => ({ ...sample, [key]: { ...sample[key], ...changes } });
const full = (pre, post) => {
    const result = structuredClone(sample);
    for (const [k, rows] of [['before', pre], ['after', post]]) {
        const data = rows.map(([path, clicks, views]) => [origin + path, clicks, views ?? clicks]);
        result[k + 'Rows'] = [heading, ...data.map(row => row.join(';'))].join('\n');
        result[k].rows = rows.length;
        result[k].clicks = data.reduce((s, row) => s + row[1], 0);
        result[k].impressions = data.reduce((s, row) => s + row[2], 0);
    }
    return result;
};
const { calculate, parse, isExample } = tool;
const rejects = (input, kind, field) => assert.throws(() => calculate(input),
    err => err.kind === kind && (!field || err.field === field) && typeof err.line === 'number' && err.message.length > 0);

test('26 · контрольный пример совпадает по всем строкам, долям и итогам', () => {
    const input = Object.fromEntries(tool.fields.map(f => [f.id, f.value]));
    assert.deepEqual(input, sample);
    const r = calculate(input);
    assert.deepEqual(r.data, {
        scope: 'full', common: 6, beforeOnly: 1, afterOnly: 1,
        imputed: [origin + '/e', origin + '/g'],
        totals: { before: 1000, after: 700, change: -300, loss: 500, gain: 200, lossPages: 5, gainPages: 2, flatPages: 1, impressionChange: -500 },
        rows: [['a', -200, '40.00'], ['b', -100, '20.00'], ['c', -80, '16.00'], ['d', -70, '14.00'],
            ['e', -50, '10.00'], ['f', 120, null], ['g', 80, null], ['h', 0, null]]
            .map(([path, delta, share]) => [origin + '/' + path, delta, share])
    });
    assert.equal(r.value, '−300');
    assert.equal(r.headline, 'Изменение кликов');
    assert.equal(r.reasons.length, 0);
    assert.equal(r.controls.rows.length, 6);
    assert.deepEqual(r.tables.only.rows.map(row => row.slice(3, 7)), [['50', '0', '500', '0'], ['0', '80', '0', '800']]);
    assert.equal(r.table.rows.length, 8);
    assert.deepEqual(input, sample);
});

test('26 · все шесть независимых контролей и четыре флажка влияют на полноту', () => {
    for (const key of ['before', 'after']) {
        for (const patch of [{ complete: false }, { absentIsZero: false }, { rows: 8 }, { clicks: 1001 }, { impressions: 10001 },
            { rows: null }, { clicks: null }, { impressions: null }]) {
            const r = calculate(period(key, patch)), d = r.data;
            assert.equal(d.scope, 'intersection');
            assert.equal(r.headline, 'Изменение на общих страницах');
            assert.equal(r.reasons.length, 1);
            assert.deepEqual([d.common, d.beforeOnly, d.afterOnly], [6, 1, 1]);
            assert.deepEqual([d.totals.loss, d.totals.gain, d.totals.change, d.totals.impressionChange], [450, 120, -330, -800]);
            assert.deepEqual(d.imputed, []);
            assert.equal(d.rows.length, 6);
            assert.equal(r.table.rows.length, 8);
            assert.equal(r.tables.only.rows[0][4], 'Нет данных');
            assert.equal(r.tables.only.rows[1][3], 'Нет данных');
            assert.deepEqual(r.tables.only.rows.map(row => row[7]), ['Нет данных второго периода', 'Нет данных первого периода']);
        }
    }
});

test('26 · частичный файл без независимых итогов показывает только общие страницы', () => {
    const input = period('after', { rows: null, clicks: null, impressions: null, complete: false, absentIsZero: false });
    input.afterRows = split(input.afterRows).slice(0, 3).join('\n');
    const r = calculate(input);
    assert.equal(r.reasons.length, 5);
    assert.equal(r.table.rows.length, 7);
    assert.equal(r.data.totals.before, 620);
    assert.equal(r.data.totals.after, 320);
    assert.equal(r.data.rows.length, 2);
    assert.equal(r.data.totals.loss, 300);
    assert.notEqual(r.data.totals.gain, 200);
});

test('26 · два непересекающихся набора с подтверждёнными нулями и без них', () => {
    const input = full([['/old', 11]], [['/new', 8]]);
    const d = calculate(input).data;
    assert.equal(d.common, 0);
    assert.deepEqual([d.totals.change, d.totals.loss, d.totals.gain], [-3, 11, 8]);
    input.after.absentIsZero = false;
    const r = calculate(input);
    assert.equal(r.data.totals, null);
    assert.deepEqual(r.data.rows, []);
    assert.equal(r.value, 'Нет данных');
    assert.equal(r.tables.only.rows.length, 2);
    assert.equal(r.tables.flat.rows.length, 0);
    assert.equal(r.table.rows[0][1], 'Нет данных');
});

test('26 · нулевой итог не скрывает потери, доля берётся от потерь', () => {
    const d = calculate(full([['/one', 900], ['/two', 100]], [['/one', 300], ['/two', 700]])).data;
    assert.equal(d.totals.change, 0);
    assert.equal(d.totals.loss, 600);
    assert.equal(d.totals.gain, 600);
    assert.deepEqual(d.rows.map(r => r[2]), ['100.00', null]);
});

test('26 · рост без падений и нулевые клики при изменении показов', () => {
    const r = calculate(full([['/a', 0, 4], ['/b', 0, 0]], [['/a', 1, 9], ['/b', 0, 0]]));
    assert.equal(r.data.totals.impressionChange, 5);
    assert.equal(r.data.totals.loss, 0);
    assert.equal(r.value, '+1');
    assert.equal(r.tables.loss.rows.length, 0);
    assert.equal(r.tables.flat.rows.length, 1);
    assert.ok(r.data.rows.every(row => row[2] === null));
});

test('26 · сортировка вкладок и стабильность адресов при равных значениях', () => {
    const r = calculate(full([['/z', 1], ['/b', 2], ['/a', 1]], [['/f', 1], ['/e', 2], ['/c', 1]]));
    const paths = key => r.tables[key].rows.map(row => row[0].slice(origin.length));
    assert.deepEqual(paths('loss'), ['/b', '/a', '/z']);
    assert.deepEqual(paths('gain'), ['/e', '/c', '/f']);
    assert.deepEqual(r.data.rows.map(row => row[0].slice(origin.length)), ['/a', '/b', '/c', '/e', '/f', '/z']);
});

test('26 · дроби округляются один раз, середины вверх', () => {
    const d = calculate(full([['/a', 1], ['/b', 31]], [['/a', 0], ['/b', 0]])).data;
    assert.deepEqual(d.rows.map(r => r[2]), ['3.13', '96.88']);
});

test('26 · регистр пути, завершающий слеш, двойной слеш и кодирование значимы', () => {
    const paths = ['/A', '/a', '/a/', '/a//', '/%61', '/%2f', '/%2F'];
    const pre = paths.map((path, n) => [path, n]);
    const d = calculate(full(pre, [...pre].reverse())).data;
    assert.equal(d.common, paths.length);
    assert.equal(d.totals.flatPages, paths.length);
    assert.deepEqual(d.rows.map(r => r[0]), paths.map(path => origin + path).sort());
});

test('26 · совпавшие адреса после нормализации учитывают исходные номера строк', () => {
    const input = '\uFEFF' + heading + '\r\n\r\nhttps://shop.example/a;1;2\r\n \r\nHTTPS://SHOP.EXAMPLE:443/a;0;0';
    assert.throws(() => parse('afterRows', input), e => e.kind === 'afterRows' && e.line === 5
        && e.field === 'url' && /строке 3/.test(e.message) && !e.message.includes('shop.example'));
});

test('26 · международный домен, регистр хоста и стандартный порт нормализуются', () => {
    const x = full([['/тест', 14]], [['/тест', 11]]);
    x.before.origin = 'https://пример.рф';
    x.after.origin = 'https://xn--e1afmkfd.xn--p1ai';
    x.beforeRows = x.beforeRows.replace(origin, 'HTTPS://ПРИМЕР.РФ:443');
    x.afterRows = x.afterRows.replace(origin, x.after.origin);
    const d = calculate(x).data;
    assert.equal(d.common, 1);
    assert.equal(d.rows[0][0], 'https://xn--e1afmkfd.xn--p1ai/%D1%82%D0%B5%D1%81%D1%82');
    assert.equal(d.rows[0][1], -3);
});

test('26 · нестандартный порт и протокол входят в ключ сайта', () => {
    for (const value of ['https://www.shop.example', 'https://shop.example:8443', 'http://shop.example', 'https://shop.example.org']) {
        rejects({ ...sample, beforeRows: sample.beforeRows.replace(origin, value) }, 'beforeRows', 'url');
        rejects(period('after', { origin: value }), 'settings', 'after.origin');
    }
    const x = full([['/', 1]], [['/', 2]]);
    x.before.origin = x.after.origin = 'https://shop.example:8443';
    x.beforeRows = x.beforeRows.replace(origin, x.before.origin);
    x.afterRows = x.afterRows.replace(origin, x.after.origin);
    assert.equal(calculate(x).data.common, 1);
});

test('26 · адреса без служебных частей, данные из ошибок не раскрываются', () => {
    for (const url of ['https:///a', '//shop.example/a', origin, origin + '/a?x=1', origin + '/a?', origin + '/a#',
        origin + '/a#part', origin + '/a b', origin + '/a\\b', origin + '/%', origin + '/%0g', origin + '/./a',
        origin + '/%2E', origin + '/%2E.', origin + '/a/../b', origin + '/a/.%2e/b', origin + '/%2e%2E/a',
        'https://name:password@shop.example/', 'https://@shop.example/', 'https://bad..example/',
        'https://-bad.example/a', 'https://bad_.example/a', 'https://shop.example:/a', 'https://shop.example:65536/a',
        'http://127.0.0.1/a', 'http://localhost/a', 'http://[::1]/a', 'http://192.168.1.2/a',
        'javascript:void(0)', 'file:///tmp/a', 'ftp://shop.example/a']) {
        assert.throws(() => parse('beforeRows', heading + '\n' + url + ';0;0'), e =>
            e.kind === 'beforeRows' && e.field === 'url' && e.line === 2 && !e.message.includes(url));
    }
    rejects(period('before', { origin: origin + '/' }), 'settings', 'before.origin');
    // Длинный адрес ограничен и до, и после сериализации URL.
    const long = origin + '/' + 'a'.repeat(2048 - origin.length - 1);
    assert.equal(parse('beforeRows', heading + '\n' + long + ';1;2').length, 1);
    for (const url of [long + 'b', origin + '/' + 'ж'.repeat(350)]) {
        assert.throws(() => parse('afterRows', heading + '\n' + url + ';0;0'));
    }
});

test('26 · фильтры, часовой пояс и поисковая система должны совпадать', () => {
    for (const [field, value] of [['filterKey', 'web-all'], ['filterKey', ''], ['source', 'webmaster'], ['source', 'other'],
        ['timeZone', 'Europe/Moscow'], ['timeZone', ''], ['timeZone', 'Unknown/Zone'], ['timeZone', '+14:15']]) {
        rejects(period('after', { [field]: value }), 'settings', 'after.' + field);
    }
    for (const zone of ['Europe/Moscow', 'UTC', '+03:00']) {
        const x = structuredClone(sample);
        x.before.timeZone = x.after.timeZone = zone;
        x.before.source = x.after.source = 'webmaster';
        assert.deepEqual(calculate(x).data, calculate(sample).data);
    }
});

test('26 · календарь проверяет закрытие, длительность, порядок и состав дней', () => {
    rejects({ ...sample, closedThrough: '2026-12-12' }, 'settings', 'after.to');
    rejects(period('after', { from: '2026-12-06', to: '2026-12-12' }), 'settings', 'after.from');
    rejects(period('before', { from: '2026-12-07' }), 'settings', 'before.to');
    rejects(period('before', { from: '2026-11-29' }), 'settings', 'after.to');
    rejects({ ...period('before', { to: '2026-12-05' }), after: { ...sample.after, from: '2026-12-08' } }, 'settings', 'after.to');
    for (const value of ['1999-12-31', '2100-01-01', '2026-02-29', '2026-02-30', '2026-2-01', null]) {
        rejects(period('before', { from: value }), 'settings', 'before.from');
    }
    const x = period('before', { from: '2024-01-01', to: '2024-12-31' });
    x.after = { ...sample.after, from: '2025-01-06', to: '2026-01-06' };
    assert.equal(calculate(x).data.scope, 'full');
    x.before.from = '2023-12-31';
    rejects(x, 'settings', 'before.to');
});

test('26 · вложенный JSON не принимает неизвестные ключи и пропущенные поля', () => {
    for (const key of ['before', 'after']) {
        for (const replacement of [null, 'period', [], { ...sample[key], unexpected: 1 }]) {
            rejects({ ...sample, [key]: replacement }, 'settings');
        }
        for (const field of Object.keys(sample[key])) {
            const x = structuredClone(sample);
            delete x[key][field];
            rejects(x, 'settings', key + '.' + field);
        }
        for (const field of ['complete', 'absentIsZero']) {
            for (const value of [0, 1, 'true', null]) rejects(period(key, { [field]: value }), 'settings', key + '.' + field);
        }
    }
    rejects({ ...sample, unknown: 2 }, 'settings');
    rejects(null, 'settings');
});

test('26 · границы чисел и контрольных значений', () => {
    for (const [k, max] of [['rows', 10000000], ['clicks', 10000000000000], ['impressions', 10000000000000]]) {
        for (const n of [true, undefined, '', ' ', '-0', -1, 0.1, '1e2', '0'.repeat(33), max + 1, NaN, Infinity]) {
            rejects(period('before', { [k]: n }), 'settings', 'before.' + k);
        }
        assert.equal(calculate(period('before', { [k]: max })).data.scope, 'intersection');
    }
    for (const cell of ['-1', '+1', '1.00', '0.1', '1e1', '1 000', '', '1'.repeat(33), '1000000001', '=25']) {
        rejects({ ...sample, beforeRows: heading + '\n' + origin + '/;' + cell + ';100' }, 'beforeRows', 'clicks');
        rejects({ ...sample, beforeRows: heading + '\n' + origin + '/;0;' + cell }, 'beforeRows', 'impressions');
    }
    rejects({ ...sample, beforeRows: heading + '\n' + origin + '/;2;1' }, 'beforeRows', 'clicks');
    assert.equal(calculate(period('before', { clicks: '01000', rows: '0007' })).data.scope, 'full');
});

test('26 · CSV, TSV, кавычки, метка UTF-8, пустые строки и номера источника', () => {
    for (const sep of [';', '\t', ',']) {
        const line = columns => columns.map(s => ' "' + s.replaceAll('"', '""') + '" ').join(sep);
        const url = origin + '/route;name,"demo"';
        const input = '\uFEFF' + line(heading.split(';')) + '\r\n\r\n' + line([url, '1', '2']) + '\r\n';
        const parsed = parse('afterRows', input);
        assert.deepEqual(parsed, [[url, '1', '2']]);
        assert.deepEqual(parsed.sourceLines, [3]);
    }
    for (const input of ['', heading, sample.beforeRows + heading, 'clicks;url;impressions\n1;' + origin + '/;1',
        heading + '\n"abc\n123";1;2', heading + '\n' + origin + '/;1;1;1', heading + '\n' + origin + '/;1',
        heading + '\n' + origin + '/;1";1', heading + '\n' + origin + '/;1\t;1',
        heading + '\n' + origin + '/\u200b;1;1', heading + '\n' + origin + '/\u0007;1;1',
        heading + '\n' + origin + '/;"1"2;1', heading.replace(';', ',')]) {
        assert.throws(() => parse('beforeRows', input));
    }
});

test('26 · пример сохраняет режим при перестановке строк, приведении URL и смене настроек', () => {
    const x = period('before', { complete: false });
    const [head, ...rows] = split(sample.beforeRows);
    x.beforeRows = [head, ...rows.reverse()].join('\r\n').replaceAll(';', '\t').replaceAll('shop.example', 'SHOP.EXAMPLE:443');
    x.afterRows = x.afterRows.replace(';200;', ';0200;');
    assert.equal(isExample(x), true);
    x.afterRows = x.afterRows.replace(';0200;', ';199;');
    assert.equal(isExample(x), false);
    assert.equal(isExample({}), false);
    assert.equal(isExample({ ...sample, afterRows: 'bad' }), false);
});

test('26 · предел таблицы проверяется в байтах UTF-8 и в записях', () => {
    const raw = heading + '\n' + origin + '/;0;0';
    const exact = raw + ' '.repeat(1500000 - raw.length);
    assert.equal(parse('beforeRows', exact).length, 1);
    assert.throws(() => parse('beforeRows', exact.slice(0, -1) + 'я'), /байт/);
    const oversized = Array.from({ length: 10001 }, (_, n) => origin + '/' + n + ';0;0').join('\n');
    assert.throws(() => parse('afterRows', heading + '\n' + oversized), /10 000/);
});

test('26 · 10 000 страниц на период, крупные значения и сохранение каждой строки', () => {
    const many = Array.from({ length: 10000 }, (_, n) => ['/' + n, 1000000000, 1000000000]);
    const rows = many.map(([url], n) => [url, n === 0 ? 999999999 : 0, 1000000000]);
    const r = calculate(full(many, rows));
    assert.equal(r.data.scope, 'full');
    assert.equal(r.data.totals.before, 10000000000000);
    assert.equal(r.data.totals.loss, 9999000000001);
    assert.equal(r.data.rows[0][2], '0.00');
    assert.equal(r.table.rows.length, 10000);
    assert.equal(r.tables.loss.rows.length, 10000);
    assert.equal(r.tables.loss.rows.at(-1)[0], origin + '/0');
});

test('26 · независимый баланс для 1 000 адресов с разной доступностью в двух периодах', () => {
    const before = [], after = [], all = [], common = [];
    for (let i = 0; i < 1000; i++) {
        const path = '/test-' + i;
        const a = i % 3 === 0 ? null : (i * 13) % 97;
        const b = i % 5 === 0 ? null : (i * 7) % 101;
        if (a !== null) before.push([path, a, 150]);
        if (b !== null) after.push([path, b, 150]);
        const delta = (b ?? 0) - (a ?? 0);
        if (a !== null || b !== null) all.push(delta);
        if (a !== null && b !== null) common.push(delta);
    }
    const input = full(before, after);
    for (const group of [all, common]) {
        input.before.complete = group === all;
        const r = calculate(input);
        assert.equal(r.table.rows.length, all.length);
        assert.equal(r.data.rows.length, group.length);
        assert.equal(r.data.totals.change, group.reduce((sum, x) => sum + x, 0));
        assert.equal(r.data.totals.loss, group.reduce((sum, x) => sum - Math.min(0, x), 0));
        assert.equal(r.data.totals.gain, group.reduce((sum, x) => sum + Math.max(0, x), 0));
    }
});
