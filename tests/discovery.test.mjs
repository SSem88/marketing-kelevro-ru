import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../engine/discovery.mjs';

const run = (n, custom = {}) => {
    const tool = tools.find(t => t.n === n);
    const defaults = Object.fromEntries(tool.fields.map(f => [f.id,
        f.type === 'table' ? f.value.split('\n').map(row => row.split(';')) : f.value]));
    return tool.calculate({...defaults, ...custom});
};

test('Все примеры заполнены, общий контракт таблиц соблюдён', () => {
    assert.deepEqual(tools.map(t => t.n), [16, 17, 18, 19, 20]);
    assert.deepEqual(tools.map(t => run(t.n).value), ['1', '1', '3', '1', '3']);
    for (const t of tools) {
        const r = run(t.n);
        assert.ok(t.summary.length <= 140 && t.summary.length >= 75);
        assert.ok(t.name.length <= 44 && t.question.length <= 65);
        for (const table of [r.table, ...(r.tables || [])]) {
            assert.ok(table.rows.every(row => row.length === table.columns.length && row.every(x => typeof x === 'string')));
        }
        assert.throws(() => run(t.n, {rows: []}), /строк/);
        assert.throws(() => run(t.n, {rows: [['', '']]}));
        assert.doesNotMatch(JSON.stringify(r), /NaN|Infinity/);
    }
});

test('16. Ориентир по показам только других страниц в округлённой позиции и типе запроса', () => {
    assert.equal(run(16).metrics[2][1], '30');
    const rows = [
        ['а', '/a', 'товар', '4,4', '1 000', '10'],
        ['б', '/a', 'товар', '4', '500', '400'],
        ['в', '/b', 'Товар', '3.6', '100', '4'],
        ['г', '/c', 'товар', '4', '300', '6'],
        ['д', '/d', 'бренд', '4', '1000', '900'],
        ['е', '/e', 'товар', '5', '1000', '900']
    ];
    const result = run(16, {rows});
    assert.deepEqual(result.table.rows.find(r => r[0] === 'а').slice(5, 8), ['1%', '2,5%', '15']);
    assert.equal(result.metrics[0][1], '4');
    assert.equal(run(16, {rows, minimum: 2000}).metrics[0][1], '0');
    assert.throws(() => run(16, {rows: [...rows, rows[0]]}), /Объедините/);
    for (const bad of ['-1', '2.1', 'Infinity', '', '101', '1e2', '2 4', 'NaN']) {
        assert.throws(() => run(16, {rows: [['а', '/a', 'тип', '1', '100', bad]]}));
    }
});

test('16–17. Относительные и полные адреса не создают ложных сравнений', () => {
    const address = 'https://shop.example/x';
    assert.throws(() => run(16, {rows: [
        ['матрас','/x','покупка','3','500','5'], ['матрас',address,'покупка','3','500','50']
    ]}), {field:'rows', row:1, column:1});
    assert.throws(() => run(17, {rows: [
        ['2026-07-01','матрас',address,'5'], ['2026-07-02','матрас','/x','5']
    ]}), {field:'rows', row:1, column:2});
    assert.throws(() => run(16, {rows:[['тест','/x','тип','1','15','16']]}), {field:'rows', row:0, column:5});
});

test('18–20. Номер ячейки конфликта и источники с указанным портом', () => {
    assert.throws(() => run(18, {rows:[['/x','/y'],['/x','/z']]}), {field:'rows', row:1, column:1});
    assert.throws(() => run(18, {base:'https://shop.example/x'}), {field:'base'});
    const rows = [['1','Наш','https://shop.example:443/a'],['2','Их','shop.example:8080/a']];
    assert.equal(run(19, {brand:'Наш', rows}).metrics[2][1], '2');
    assert.throws(() => run(19, {brand:'Наш', rows:[...rows,['3','Их','shop.example:90000']]}),
        {field:'rows', row:2, column:2});
    assert.throws(() => run(20, {reference:'Офис', rows:[['Офис','Цена','10'],['Офис','Цена','11']]}),
        {field:'rows', row:1, column:1});
});

test('17. Смена лидера, ничьи, пробелы между периодами, нулевые показы', () => {
    assert.deepEqual(run(17).table.rows[0].slice(1, 4), ['2', '2', '2']);
    const rows = [
        ['2026-05-07', 'a', '/b', '6'], ['2026-05-01', 'a', '/a', '10'],
        ['2026-05-02', 'a', '/b', '3'], ['2026-05-02', 'a', '/a', '3'],
        ['2026-05-03', 'a', '/a', '8'], ['2026-05-04', 'c', '/a', '3'],
        ['2026-05-05', 'a', '/b', '2'], ['2026-05-06', 'a', '/b', '0']
    ];
    const r = run(17, {rows});
    assert.equal(r.metrics[2][1], '1');
    assert.equal(r.table.rows[0][2], '0');
    assert.equal(r.tables[0].rows[0][1], '2026-05-01');
    assert.throws(() => run(17, {rows: [...rows, rows[0]]}), /повторяются/);
    assert.throws(() => run(17, {rows: [['2026-02-29', 'a', '/a', '5']]}), /дату/);
});

test('18. Цикл, ведущая в цикл цепочка, самоссылка, фрагмент, повтор, параметр и пропуск', () => {
    const rows = [['/a', '/b'], ['/b', '/c'], ['/c', '/b'], ['/d', '/d#f'], ['/e', '/f'], ['/e', '/f']];
    const r = run(18, {rows, old: '/a\n/b\n/c\n/d\n/e\n/e#x\n/e?param=1'});
    assert.deepEqual(r.metrics.map(x => x[1]), ['1', '4', '0', '1']);
    assert.deepEqual(r.table.rows.find(x => x[0].endsWith('/a')).slice(1), ['Цикл', '3', 'https://mebel.example/b']);
    assert.equal(run(18, {limit: 2}).value, '2');
    assert.throws(() => run(18, {rows: [...rows, ['/e','/g']]}), /разные/);
    for (const old of ['javascript:alert(1)', '//site.ru', 'http://x:y@example.ru', '  ', 'file:/x', '/bad path']) {
        assert.throws(() => run(18, {old}));
    }
});

test('18. Длинный путь из 20 тысяч правил без рекурсии и развёртывания промежуточных цепочек', () => {
    const rows = Array.from({length: 20000}, (_, i) => ['/' + i, '/' + (i + 1)]);
    const old = rows.map(r => r[0]).join('\n');
    const r = run(18, {rows, old});
    assert.equal(r.table.rows.length, 20000);
    assert.equal(r.table.rows[0][2].replace(/\s/g, ''), '20000');
    assert.equal(r.table.rows[0][3], 'https://mebel.example/20000');
    assert.equal(r.metrics[3][1], '1');
});

test('19. Доли по ответам, один раз за домен, полные публикации, группа без ссылок', () => {
    assert.deepEqual(run(19).table.rows[0], ['reviews.example', '0 из 2', '2 из 2', '0%', '100%']);
    const rows = [
        ['1','Наш','www.a.example/1'], ['1','наш','https://a.example/1#x'], ['1','Наш','a.example/2'],
        ['2','Их','a.example/1'], ['3','Ещё','a.example/1'], ['4','Их','-']
    ];
    const r = run(19, {brand: 'Наш', rows});
    assert.equal(r.value, '0');
    assert.deepEqual(r.table.rows[0], ['a.example','1 из 1','2 из 3','100%','66,67%']);
    assert.equal(r.metrics[2][1], '2');
    assert.throws(() => run(19, {brand: 'Наш', rows: [...rows,['4','Их','a.example']]}), /одновременно/);
    assert.throws(() => run(19, {brand: 'Наш', rows: [...rows,['2','Наш','a.example']]}), /разным/);
    assert.throws(() => run(19, {brand: 'Наш', rows: [...rows,['7','Наш','javascript:alert(1)']]}));
    assert.equal(run(19, {brand: 'Наш', rows: [['1','Наш','-'], ['2','Их','-']]}).value, '0');
});

test('20. Форматы фактов, пропуск, поле без эталона, цена «от», повтор', () => {
    const rows = [
        ['А','Телефон','+7 (000) 000-00-00'], ['Б','телефон','80000000000'],
        ['А','Цена','1 500 ₽'], ['Б','Цена','от 1500 р.'],
        ['А','Услуги','А | Б'], ['Б','Услуги','б | а'],
        ['А','График','08:30 - 19:00'], ['Б','График','8:30–19:00'],
        ['А','Адрес','Дом 1'], ['Б','Вход','Со двора'],
        ['А','Цена доставки','от 1 500,10 руб.'], ['Б','Цена доставки','от 1500.1']
    ];
    assert.deepEqual(run(20, {reference:'А', rows}).metrics.map(x => x[1]), ['1','1','1','4']);
    assert.throws(() => run(20, {reference:'А', rows:[...rows,rows[0]]}), /повторяется/);
    assert.throws(() => run(20, {reference:'А', rows:Array.from({length: 200}, (_, i) => [i ? String(i) : 'А', String(i), 'факт'])}), /20 000/);
});
