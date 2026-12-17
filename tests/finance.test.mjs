import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../engine/finance.mjs';

const split = raw => raw.split('\n').map(row => row.split(';'));
const normal = value => value.replace(/\u00a0|\u202f/g, ' ');
const load = n => tools.find(t => t.n === n);
function run(n, patch = {}) {
    const tool = load(n);
    const inputs = Object.fromEntries(tool.fields.map(field => [
        field.id, field.type === 'table' ? split(field.value) : field.value
    ]));
    return tool.calculate({...inputs, ...patch});
}

test('Формат, границы и учебные примеры семи инструментов', () => {
    const results = ['1 100 ₽', '120 000 ₽', '36 000 ₽ – 72 000 ₽', '15', '12 500 ₽', '210 000 ₽', '3-й месяц'];
    assert.equal(tools.length, results.length);
    for (const t of tools) {
        assert.match(t.slug, /^[a-z0-9-]+$/);
        assert.ok(t.question.length <= 65 && t.name.length <= 44 && t.summary.length >= 75 && t.summary.length <= 140);
        const out = run(t.n);
        assert.equal(normal(out.value), results[t.n - 1]);
        assert.ok(out.headline && out.note && out.metrics.length >= 2 && out.advice.length > 0);
        assert.doesNotMatch(JSON.stringify(out), /NaN|Infinity|undefined/);
        for (const table of [out.table, ...(out.tables || [])].filter(Boolean)) {
            assert.ok(table.rows.every(row => row.length === table.columns.length && row.every(c => typeof c === 'string')));
        }
        assert.throws(() => t.calculate({}));
        for (const f of t.fields.filter(f => !f.type)) {
            for (const value of [NaN, -1, Infinity, 0.001, f.max + 1, '']) assert.throws(() => run(t.n, {[f.id]: value}));
        }
    }
});

test('Лимит ставки учитывает изменение плана и дефицит, округление строго вниз', () => {
    assert.equal(run(1, {leads: 60}).value, '900 ₽');
    assert.equal(run(1, {margin: 1, keep: 0, fixed: 0, paid: 29.99}).value, '0,29 ₽');
    assert.equal(run(1, {margin: 1, keep: 0, fixed: 0, paid: 29}).value, '0,29 ₽');
    assert.match(normal(run(1, {keep: 13000}).note), /50 000 ₽/);
    assert.equal(run(1, {paid: 0}).value, '0 ₽');
    assert.throws(() => run(1, {leads: 0}));
});

test('Разовый запуск, регулярные расходы и три сметы с пропусками', () => {
    assert.deepEqual(run(2).table.rows.map(row => row.map(normal)), [
        ['3 мес.', '300 000 ₽', '285 000 ₽'], ['6 мес.', '540 000 ₽', '570 000 ₽'], ['12 мес.', '1 020 000 ₽', '1 140 000 ₽']
    ]);
    const rows = split('А;Запуск;разово;1 500,50\nБ;запуск;разово;?\nВ;Клики;месяц;100');
    const out = run(2, {rows});
    assert.equal(out.value, '4');
    assert.match(out.metrics[0][1], /500,5 ₽ \+ \?/);
    assert.match(JSON.stringify(out.tables), /Нет строки/);
    for (const invalid of ['А;Запуск;разово;1', 'А;Тариф;неделя;10', 'А;Б;месяц;2e2', 'Г;Клики;месяц;3']) {
        assert.throws(() => run(2, {rows: [...rows,...split(invalid)]}));
    }
    assert.throws(() => run(2, {rows: rows.slice(0, 1)}));
});

test('Перезвоны не считаются доходом дежурного дважды', () => {
    assert.equal(run(3).metrics[1][1], '24');
    assert.equal(run(3, {returned: 100}).value, '0 ₽');
    assert.equal(run(3, {coverage: 0}).value, '0 ₽');
    assert.throws(() => run(3, {low: 22}));
});

test('Воронка, неполные данные и первый заказ', () => {
    assert.equal(run(4).metrics[1][1], '+3');
    assert.equal(run(4, {step:'0', target: 90}).value, '18');
    assert.throws(() => run(4, {meetings: 125}));
    assert.equal(run(4, {meetings: 0, offers: 0, paid: 0}).value, 'Нужны данные');
    assert.equal(run(4, {step: '3', target: 50, paid: 0}).value, '24');
});

test('Отчёт учитывает затраты команды и полные возвраты', () => {
    assert.equal(run(5).metrics[0][1], '750 ₽');
    assert.equal(normal(run(5).metrics[1][1]), '1 333,33 ₽');
    assert.equal(run(5, {returns: 20}).value, 'Нет клиентов');
    assert.throws(() => run(5, {returns: 21}));
    assert.throws(() => run(5, {duplicates: 180}));
    assert.throws(() => run(5, {buyers: 151}));
});

test('Бюджет округляет каждый этап вверх и контролирует точность копеек', () => {
    const out = run(6, {orders: 1, paid: 30, conversion: 60});
    assert.equal(out.metrics[0][1], '4');
    assert.equal(out.metrics[1][1], '7');
    assert.throws(() => run(6, {paid: 0}));
    assert.throws(() => run(6, {orders: 100000, paid: 0.01, conversion: 0.01, click: 100000000}));
});

test('Первое покрытие после возвратов и повторный выход в минус', () => {
    assert.deepEqual(run(7).table.rows.map(row => normal(row.at(-1))), ['-55 000 ₽', '-22 000 ₽', '10 000 ₽', '30 000 ₽']);
    const rows = split('1;10;10;0;0\n2;0;0;0;1');
    assert.equal(run(7, {rows}).value, '1-й месяц');
    assert.match(run(7, {rows}).note, /не хватает 1 ₽/);
    assert.match(run(7, {rows: [...rows, ['3', '0', '0', '1', '0']]}).note, /№ 3/);
    assert.equal(run(7, {rows: split('1;50;10;0;5')}).value, 'Пока не покрыты');
    for (const raw of ['1;0;1;0;0', '2;30;0;0;0', '1;30;0;0;-5', '1;30;;0;0']) assert.throws(() => run(7, {rows: split(raw)}));
});

test('Подпись исходного лимита отличает его от ставки после вычета команды', () => {
    const r = run(1,{margin:8700.5, keep:4200.5, paid:17.5, fixed:12345.67, leads:77});
    assert.equal(r.value, '627,16 ₽');
    assert.match(r.metrics[1][0], /до вычета/);
    assert.equal(r.metrics[1][1], '787,5 ₽');
});

test('Бизнес-ошибки адресованы исходному полю или конкретной ячейке таблицы', () => {
    const cases = [
        [2,{rows:split('А;Пуск;разово;1\nБ;Пуск;разово;2\nБ;Пуск;разово;3')},'rows',2,1],
        [2,{rows:split('А;Пуск;разово;1\nБ;Пуск;разово;2\nВ;Пуск;разово;3\nГ;Пуск;разово;4')},'rows',3,0],
        [3,{low:24,high:18},'low'],
        [4,{offers:95},'offers'],
        [4,{paid:55},'paid'],
        [5,{returns:30},'returns'],
        [5,{buyers:185},'buyers'],
        [5,{duplicates:210},'duplicates'],
        [5,{spam:190},'spam'],
        [6,{orders:100000,paid:0.01,conversion:0.01,click:100000000},'orders'],
        [7,{rows:split('1;100;0;0;0\n2;0;0;0;0\n4;1;0;0;0')},'rows',2,0],
        [7,{rows:split('1;0;0;0;0')},'rows',0,1],
        [7,{rows:split('1;1;0;0;0\n2;1;0;0;-2')},'rows',1,4]
    ];
    for (const [n,patch,field,row,column] of cases) {
        assert.throws(() => run(n,patch), err => err.field === field && err.row === row && err.column === column);
    }
});
