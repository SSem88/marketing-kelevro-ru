import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calculate, getTool, resultCsv } from '../engine/index.mjs';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL('examples/26/' + name, root), 'utf8');
const input = JSON.parse(read('input.json'));
const model = getTool(26);
const run = (data, format, zone = 'Asia/Tokyo') => spawnSync(process.execPath,
    ['calculate.mjs', model.slug, '-', ...(format === 'csv' ? ['--csv'] : [])],
    { cwd: root, encoding: 'utf8', input: JSON.stringify(data), env: { ...process.env, TZ: zone } });
function cli(data, format = 'json', zone) {
    const p = run(data, format, zone);
    assert.equal(p.status, 0, p.stderr);
    assert.equal(p.stderr, '');
    return format === 'csv' ? p.stdout : JSON.parse(p.stdout);
}

test('26. Поля и две таблицы примера дают одинаковый результат', () => {
    assert.deepEqual(Object.fromEntries(model.fields.map(f => [f.id, f.value])), input);
    const raw = { ...input, beforeRows: read('before.csv'), afterRows: read('after.csv') };
    assert.ok(model.isExample(raw));
    const report = calculate(26, raw);
    assert.deepEqual(report, JSON.parse(read('result.json')));
    assert.equal(resultCsv(report), read('result.csv'));
    assert.deepEqual(report.data.rows[0], ['https://shop.example/a', -200, '40.00']);
});

for (const zone of ['Asia/Tokyo', 'America/Los_Angeles']) {
    test('26. CLI сверяет полный набор и технический CSV в ' + zone, () => {
        assert.deepEqual(cli(input, 'json', zone), JSON.parse(read('result.json')));
        assert.equal(cli(input, 'csv', zone), read('result.csv'));
        const partial = cli({ ...input, after: { ...input.after, complete: false } }, 'json', zone);
        assert.equal(partial.data.scope, 'intersection');
        assert.equal(partial.data.totals.change, -330);
        assert.equal(partial.tables.only.rows.length, 2);
        assert.ok(partial.tables.only.rows.every(r => r[1] === 'Нет данных'));
    });
}

test('26. CLI сохраняет потери при нулевом балансе', () => {
    const data = {
        ...input,
        afterRows: input.afterRows.replace('/f;200;2000', '/f;500;2000'),
        after: { ...input.after, clicks: 1000 }
    };
    const { totals, scope } = cli(data).data;
    assert.equal(scope, 'full');
    assert.equal(totals.change, 0);
    assert.equal(totals.loss, 500);
    assert.equal(totals.gain, 500);
});

test('26. CLI различает регистр пути и завершающий слеш', () => {
    const data = cli({ ...input, afterRows: input.afterRows.replace('/a;', '/A;').replace('/b;', '/b/;') }).data;
    assert.equal(data.common, 4);
    assert.equal(data.rows.length, 10);
    assert.equal(data.totals.change, -300);
    assert.equal(data.totals.loss, 820);
    assert.equal(data.totals.gain, 520);
});

test('26. Неполный экспорт с неизвестным контролем и пустое пересечение', () => {
    const partial = {
        ...input,
        afterRows: input.afterRows.split('\n').slice(0, 3).join('\n'),
        after: { ...input.after, rows: null, clicks: null, impressions: null }
    };
    const r = cli(partial);
    assert.equal(r.data.scope, 'intersection');
    assert.equal(r.data.common, 2);
    assert.equal(r.data.totals.change, -300);
    assert.equal(r.table.rows.length, 7);
    assert.deepEqual(r.data.imputed, []);
    const csv = cli(partial, 'csv');
    assert.match(csv, /"data.scope";"intersection"/);
    assert.match(csv, /Нет данных второго периода/);
    const empty = cli({ ...partial, afterRows: partial.afterRows.replaceAll('example/', 'example/fresh-') });
    assert.equal(empty.data.totals, null);
    assert.deepEqual(empty.data.rows, []);
    assert.equal(empty.table.rows.length, 9);
});

test('26. Ошибочный импорт отклоняется без печати URL и подробностей файла', () => {
    for (const bad of [
        { ...input, afterRows: input.afterRows + 'https://shop.example/a?private=MYPRIVATEID;3;10\n' },
        { ...input, before: { ...input.before, unknown: 'MYPRIVATEID' } },
        { ...input, after: { ...input.after, origin: 'https://myprivateid.example' } }
    ]) {
        const r = run(bad);
        assert.equal(r.status, 1);
        assert.equal(r.stdout, '');
        assert.doesNotMatch(r.stderr, /MYPRIVATEID|shop\.example|node:internal|\.mjs:\d+/i);
    }
});

test('26. Обе выгрузки могут быть длиннее видимой страницы', () => {
    const rows = Array.from({ length: 190 }, (_, n) => 'https://shop.example/p' + n + ';1;2').join('\n');
    const report = calculate(26, { ...input, afterRows: input.afterRows + rows, beforeRows: input.beforeRows + rows });
    assert.equal(report.data.scope, 'intersection');
    assert.equal(report.data.common, 196);
    assert.equal(report.table.rows.length, 198);
    assert.match(resultCsv(report), /"table.rows.197.0";"https:\/\/shop\.example\/p99"/);
});
