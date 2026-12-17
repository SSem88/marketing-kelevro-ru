import test from 'node:test';
import assert from 'node:assert/strict';
import { direct } from '../engine/direct.mjs';
import { leads } from '../engine/leads.mjs';
import { geo } from '../engine/geo.mjs';

const budget = { start: 61000, ads: 30000, fee: 49000, own: 0, other: 0, margin: 21000, rate: 20 };
test('22. Одна шапка не создаёт фиктивную запись в выгрузке', () => {
    for (const crm of ['ID', 'ID\n', 'ид\r\n', 'lead_id', '"ID"', 'Идентификатор']) {
        assert.throws(() => leads({site:'CODE', crm}), /заголовок/);
    }
    assert.equal(leads({site:'ID', crm:'ID', allowFirstId:true}).matched, 1);
    assert.equal(leads({site:'CODE', crm:'', none:true}).matched, 0);
});

test('23. Регистр и пробелы в названии системы не умножают ответы', () => {
    const reply = { engine:'Алиса AI', question:'Где купить?', answer:'Кедр', sources:[], pick:false };
    assert.throws(() => geo({brand:'Кедр', site:'kedr.example', replies:[reply, {...reply,engine:'  АЛИСА  ai '}]}), /уже учтён/);
    assert.equal(geo({brand:'Кедр', site:'kedr.example', replies:[reply, {...reply,engine:'Другая'}]}).total, 2);
});
test('21. Доплата агентству укладывается ровно в семь продаж', () => {
    const result = direct(budget);
    assert.deepEqual(result.self, { total: 151000, sales: 8, leads: 40 });
    assert.deepEqual(result.agency, { total: 298000, sales: 15, leads: 75 });
    assert.equal(result.delta, 147000);
    assert.equal(result.value, 7);
});

test('21. Равная стоимость, обратный знак и округление самой разницы', () => {
    assert.equal(direct({ ...budget, own: 49000 }).value, 0);
    const result = direct({ ...budget, own: 49001, rate: 0.1 });
    assert.equal(result.delta, -3);
    assert.equal(result.value, 1);
    assert.equal(result.self.sales, result.agency.sales);
    assert.equal(result.self.leads, 15000);
});

test('21. Недопустимые суммы и доли', () => {
    for (const patch of [{ margin: 0 }, { rate: 0.01 }, { rate: 100.1 }, { ads: -1 }, { other: 0.5 }]) {
        assert.throws(() => direct({ ...budget, ...patch }));
    }
});

test('22. Выгрузки с повторами и разным регистром', () => {
    const data = leads({ site: 'A;001;1,1,1\n', crm: 'a\t001;001' });
    assert.equal(data.matched, 1);
    assert.equal(data.duplicates, 3);
    assert.deepEqual(data.missing, ['A', '1']);
    assert.deepEqual(data.extra, ['a']);
    assert.deepEqual(data.siteRepeats, [['1', 3]]);
    assert.deepEqual(data.crmRepeats, [['001', 2]]);
});

test('22. Пустая CRM требует подтверждения, пропуски и ошибки ID выявляются', () => {
    assert.equal(leads({ site: '001', crm: '', none: true }).value, 100);
    for (const data of [{ site: '001', crm: '' }, { site: '', crm: '1' }, { site: '1 1', crm: '1' },
        { site: '1', crm: '1', none: true }, { site: '1\n'.repeat(10001), crm: '1' }]) {
        assert.throws(() => leads(data));
    }
});

test('22. Один столбец, поддержка кавычек и явное подтверждение ID', () => {
    assert.throws(() => leads({site:'A1\tМосква\nA2\tТула',crm:'A1\nA2'}), /один столбец/);
    assert.throws(() => leads({site:'ID\n001',crm:'001'}), /заголовок/);
    assert.deepEqual(leads({site:'ID\n001',crm:'001',allowFirstId:true}).missing, ['ID']);
    assert.equal(leads({site:'"001"\r\n"002"',crm:'001\n002'}).value, 0);
});

const reply = { engine: 'А', question: 'Где?', answer: 'Ёлка', sources: [], pick: false };
const check = (...replies) => geo({ brand: 'Елка', site: 'fir.example', replies });

test('23. Упоминание, ссылка и ручной выбор считаются независимо', () => {
    const data = check(reply, { ...reply, answer: 'https://shop.fir.example/Елка', pick: true },
        { ...reply, answer: 'Сделка', sources: ['otherfir.example'] });
    assert.equal(data.value, 33);
    assert.equal(data.linksPct, 33);
    assert.equal(data.picksPct, 33);
    assert.equal(data.signals[1].mention, false);
    assert.equal(data.signals[2].link, false);
});

test('23. Слово в пути со скобками не считается упоминанием', () => {
    const data = check({...reply, answer:'См. [каталог](https://shop.fir.example/catalog_(Ёлка)).'});
    assert.equal(data.value, 0);
    assert.equal(data.linksPct, 100);
    assert.equal(check({...reply, answer:'[сайт](https://fir.example)'}).linksPct, 100);
    assert.throws(() => check({...reply, sources:Array(101).fill('fir.example')}), /100/);
});

test('23. Кириллический домен, www и ответ без ссылки', () => {
    const data = geo({ brand: 'Елка', site: 'пример.рф', replies: [{ ...reply, sources: ['https://www.пример.рф/'] }] });
    assert.equal(data.linksPct, 100);
    assert.equal(check({ ...reply, answer: 'fir.example' }).linksPct, 0);
});

test('23. Ограничение выборки, дубли и проверка источников', () => {
    assert.throws(() => check());
    assert.throws(() => check(...Array(61).fill(reply)));
    assert.throws(() => check(reply, { ...reply, answer: '  елка  ', pick: true }), /уже учтён/);
    for (const patch of [{ sources: ['bad host'] }, { pick: null }, { answer: ' ' }, { answer: 'a'.repeat(30001) }]) {
        assert.throws(() => check({ ...reply, ...patch }));
    }
});
