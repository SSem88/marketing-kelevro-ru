import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calculate, getTool, resultCsv } from '../engine/index.mjs';

const root = new URL('../', import.meta.url);
const read = key => readFileSync(new URL('examples/25/' + key, root), 'utf8');
const input = JSON.parse(read('input.json'));
const invoke = (args, data, tz) => spawnSync(process.execPath, ['calculate.mjs', ...args], {
    cwd: root, encoding: 'utf8', input: JSON.stringify(data), env: { ...process.env, TZ: tz }
});
const zones = ['Asia/Tokyo', 'America/Los_Angeles'];

test('25. Поля в форме, шаблоны CSV и сохранённый пример согласуются', () => {
    const model = getTool(25);
    assert.deepEqual(Object.fromEntries(model.fields.map(f => [f.id, f.value])), input);
    const fromTables = { ...input, leads: read('leads.csv'), hours: read('hours.csv') };
    assert.ok(model.isExample(fromTables));
    const r = calculate(25, fromTables);
    assert.deepEqual(r, JSON.parse(read('result.json')));
    assert.equal(resultCsv(r), read('result.csv'));
    assert.deepEqual(r.data.rows[3], ['L04', 1800, 'lateOpen']);
    assert.deepEqual(r.data.rows[7], ['L08', 900, 'pending']);
});

for (const zone of zones) {
    test('25. CLI и календарное ожидание в зоне ' + zone, () => {
        const r = invoke(['srok-pervogo-otveta', '-'], input, zone);
        assert.equal(r.status, 0);
        assert.equal(r.stdout, read('result.json'));
        assert.equal(invoke(['25', '-', '--csv'], input, zone).stdout, read('result.csv'));
        const { hours, ...calendar } = input;
        calendar.mode = 'calendar';
        const result = invoke(['25', '-'], calendar, zone);
        assert.equal(result.status, 0);
        const { data } = JSON.parse(result.stdout);
        assert.deepEqual(data.rows[0], ['L01', 227700, 'answered']);
        assert.equal(data.summary.answered, 5);
        assert.equal(data.summary.open, 3);
        assert.equal(data.summary.onTimePct, null);
        assert.equal(data.summary.latePct, null);
        assert.equal(invoke(['25', '-'], { ...calendar, hours }, zone).status, 1);
    });
}

test('25. CLI возвращает только адрес ошибочной ячейки и подсказку', () => {
    const extra = 'PRIVATE_RESPONSE_ID;INBOUND_CHAT;2026-12-14T09:00:00+03:00;;\n';
    const bad = invoke(['25', '-'], { ...input, leads: input.leads + extra + extra }, zones[0]);
    assert.equal(bad.status, 1);
    assert.equal(bad.stdout, '');
    assert.match(bad.stderr, /11.*lead_id/);
    assert.doesNotMatch(bad.stderr, /PRIVATE_RESPONSE_ID|INBOUND_CHAT|09:00/);
    assert.throws(() => calculate(25, { ...input, url: 'unexpected' }));
    assert.throws(() => getTool(0), /24, 25, 26/);
});

test('25. Технический CSV содержит строки за пределами первой страницы', () => {
    const leads = input.leads + Array.from({ length: 205 }, (_, n) =>
        'ROW' + n + ';CHAT;2026-12-14T09:01:00+03:00;;').join('\n');
    const r = calculate(25, { ...input, leads });
    assert.equal(r.data.summary.n, 213);
    assert.equal(r.data.rows.length, 213);
    assert.match(resultCsv(r), /"data.rows.212.0";"ROW204"/);
});
