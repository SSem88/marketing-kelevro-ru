import test from 'node:test';
import assert from 'node:assert/strict';
import suite from '../engine/growth.mjs';

const byNumber = n => suite.find(t=>t.n===n);
const normalize = text => text.replace(/[\u00a0\u202f]/g, ' ');
function run(n, overrides = {}) {
    const tool = byNumber(n);
    const values = Object.fromEntries(tool.fields.map(field=>[field.id, field.type === 'table'
        ? field.value.split('\n').map(row=>row.split(';')) : field.value]));
    const output = tool.calculate({...values, ...overrides});
    const json = normalize(JSON.stringify(output));
    assert.doesNotMatch(json, /NaN|Infinity|undefined/);
    return JSON.parse(json);
}

test('Eight tools follow the schema and reject invalid amounts', () => {
    assert.deepEqual(suite.map(tool=>tool.n), [8,9,10,11,12,13,14,15]);
    for (const tool of suite) {
        assert.ok(tool.name.length <= 44 && tool.question.length <= 65);
        assert.ok(tool.summary.length >= 75 && tool.summary.length <= 140);
        const r = run(tool.n);
        assert.ok(r.value && r.headline && r.note && r.advice.length && r.metrics.length >= 2 && r.metrics.length <= 4);
        if (r.table) assert.ok(r.table.rows.every(row=>row.length === r.table.columns.length && row.every(x=>typeof x==='string')));
        for (const field of tool.fields.filter(x=>x.type==='number')) {
            for (const bad of [null, '', -1, NaN, Infinity, field.max + 1, field.step === 1 ? 0.5 : 0.001]) {
                assert.throws(()=>run(tool.n, {[field.id]:bad}), /Проверьте поле/);
            }
        }
    }
});

test('08. Completed, first and repeat visits are separate', () => {
    const r = run(8);
    assert.equal(r.value, '1 500 ₽');
    assert.deepEqual(r.metrics.map(x=>x[1]), ['900 ₽','1 200 ₽','20 %']);
    assert.equal(run(8,{repeat:75}).value,'Нет данных');
    assert.equal(run(8,{cancelled:85,repeat:0}).metrics[2][1],'Нет базы');
    assert.throws(()=>run(8,{repeat:76}), /Повторных/);
    assert.throws(()=>run(8,{booked:1}), /Сумма отмен/);
});

test('09. Spend outside coverage, unknown regions and zero sales', () => {
    const r=run(9);
    assert.equal(r.value,'30 %');
    assert.deepEqual(r.metrics.map(x=>x[1]), ['100 000 ₽','20 000 ₽','20 %','0 ₽']);
    const data=run(9,{zone:'Берёзовск', rows:[['БЕРЕЗОВСК','1 200,50','1','1'],['?','600','7','1'],['Томск','600,50','4','0']]});
    assert.equal(data.value,'25,01 %');
    assert.equal(data.metrics[3][1],'600 ₽');
    assert.equal(run(9,{rows:[['Москва','0','0','0']]}).value,'Нет базы');
    assert.throws(()=>run(9,{rows:[['А','10','0','1']]}), /Заказов больше/);
    assert.throws(()=>run(9,{rows:[['А','20','0','0'],['а','20','0','0']]}), /повторные/);
    for (const bad of ['-1','','1e2','1,000','20руб','NaN']) {
        assert.throws(()=>run(9,{rows:[['А',bad,'0','0']]}), /Расходы/);
    }
});

test('10. Payback uses only realised savings', () => {
    assert.equal(run(10).value,'6 мес.');
    assert.equal(run(10,{real:0}).value,'Не окупается');
    assert.equal(run(10,{cost:180000.01}).value,'7 мес.');
    assert.equal(run(10,{cost:0}).value,'Без вложений');
    assert.equal(run(10,{cost:0.21,rate:0.07,hours:1,support:0,seats:0,real:100}).value,'3 мес.');
});

test('11. Replaces previous tags, preserves other params and detects duplicates', () => {
    const r=run(11);
    assert.equal(r.copy,'https://example.org/shop?item=12&utm_source=vk&utm_medium=social&utm_campaign=winter_sale#price');
    assert.deepEqual(r.metrics.map(x=>x[1]),['1','1','1','1']);
    const extra=run(11,{links:'https://example.org/?utm_source=vkontakte&utm_medium=social&utm_campaign=winter_sale'});
    assert.deepEqual(extra.metrics.map(x=>x[1]),['2','1','2','1']);
    const url = run(11,{url:'https://example.org/?f=%20&UTM_SOURCE=VK&utm_source=vk&utm_term=old',campaign:'Тест 2', links:''});
    assert.ok(url.copy.includes('f=%20&'));
    assert.equal(new URL(url.copy).searchParams.get('utm_campaign'),'тест_2');
    assert.ok(!url.copy.includes('UTM_SOURCE') && !url.copy.includes('utm_term'));
    assert.equal(url.metrics[1][1],'1');
    for (const bad of ['javascript:alert(1)','http://a:b@example.org','/foo', 'https://bad host/']) {
        assert.throws(()=>run(11,{url:bad}),/адрес/);
    }
    assert.throws(()=>run(11,{links:'not an address'}),/Дополнительная ссылка 1/);
    assert.throws(()=>run(11,{medium:''}),/utm_medium/);
    assert.throws(()=>run(11,{source:'vk&redirect=123'}), /utm_source/);
});

test('12. Compare one change at a time and handle ties or no growth', () => {
    const r=run(12);
    assert.equal(r.value,'+6');
    assert.deepEqual(r.table.rows.map(row=>row[3]),['20','24','24','26']);
    assert.equal(run(12,{targetSale:20}).value,'+4');
    assert.equal(run(12,{targetSale:20,targetForm:4,targetCpc:61}).value,'0');
    assert.equal(run(12,{sale:0,targetSale:0}).metrics[2][1],'Нет данных');
});

test('13. Preserve total contribution and include campaign costs', () => {
    assert.equal(run(13).value,'100 шт.');
    assert.equal(run(13,{launch:0.01}).value,'101 шт.');
    assert.equal(run(13,{discount:0}).value,'0 шт.');
    assert.equal(run(13,{discount:40}).value,'Недостижимо');
    assert.equal(run(13,{discount:100}).value,'Недостижимо');
    assert.throws(()=>run(13,{unitCost:5000}),/цена/);
});

test('14. Manual review and corrections reduce the benefit', () => {
    const r=run(14);
    assert.equal(r.value,'5 мес.');
    assert.deepEqual(r.metrics.map(x=>x[1]),['100 ч','70 ч','35 000 ₽','30 000 ₽']);
    assert.equal(run(14,{real:0}).value,'Не окупается');
    assert.equal(run(14,{review:10}).value,'Не окупается');
    assert.equal(run(14,{review:10}).metrics[3][1],'-15 000 ₽');
    assert.equal(run(14,{setup:0}).value,'Без вложений');
});

test('15. Forward unused work, never unused time', () => {
    const r=run(15);
    assert.equal(r.value,'4');
    assert.deepEqual(r.table.rows.map(row=>row[4]),['0 мин','84 мин','48 мин','0 мин']);
    assert.equal(r.metrics[1][1],'93,75 %');
    assert.equal(run(15,{rows:[['09','4','0']]}).metrics[3][1],'40 мин');
    assert.equal(run(15,{rows:[['09','0','0']]}).value,'0');
    for (const time of ['09:30','24:00','10:0']) assert.throws(()=>run(15,{rows:[[time,'2','1']]}),/Укажите час/);
    assert.throws(()=>run(15,{rows:[['09','1','1'],['11','1','1']]}), /подряд/);
    assert.throws(()=>run(15,{rows:[['09','2.5','1']]}), /целое число/);
});

test('10, 14. Полкопейки округляются один раз за месяц до расчёта срока', () => {
    const crm = {cost:54500.9,seats:3,license:850,support:500,hours:17,rate:1000.01,real:50};
    const auto = {volume:120,manual:12.5,review:3,error:10,fix:10,rate:1000.01,real:50,monthly:3050,setup:54500.9};
    assert.equal(run(10,crm).value,'10 мес.');
    assert.equal(run(14,auto).value,'10 мес.');
    assert.match(run(10,crm).note,/5 450,09 ₽/);
    assert.equal(run(10,crm).metrics[2][1],'10 900,18 ₽');
    assert.equal(run(14,auto).metrics[3][1],'5 450,09 ₽');
    assert.equal(run(10,{...crm,cost:54500.91}).value,'11 мес.');
    assert.equal(run(14,{...auto,setup:54500.91}).value,'11 мес.');
    const negative = run(14,{...auto,manual:2.5,review:3,error:0,rate:1000.01});
    assert.deepEqual(negative.metrics[1],['Дополнительная нагрузка','1 ч']);
    assert.equal(negative.metrics[2][1],'-1 000,01 ₽');
    assert.equal(run(14,{...auto,manual:3.5,error:5}).metrics[2][1],'0 ₽');
});

test('11. Изменение обязательных полей не добавляет учебную ссылку', () => {
    const r=run(11,{url:'https://example.org/new',source:'telegram',medium:'social',campaign:'test'});
    assert.equal(r.table.rows.length,1);
    assert.equal(r.metrics[2][1],'0');
});

test('12. Сценарии и цена оплаты сравниваются до округления, точные равенства сохраняются', () => {
    const small=run(12,{budget:3600,cpc:120,form:2.5,sale:3,targetCpc:118,targetForm:2.6,targetSale:3.3});
    assert.match(small.note,/Обработка заявок/);
    assert.equal(small.value,'+0,00225');
    assert.equal(small.metrics[2][1],'145 454,55 ₽');
    const tie=run(12,{budget:1,cpc:120,form:2.5,sale:3,targetCpc:100,targetForm:3,targetSale:3.6});
    assert.match(tie.note,/Цена клика.*Конверсия сайта.*Обработка заявок/);
    assert.equal(tie.metrics[2][1],'133 333,33 ₽');
    const afterZero=run(12,{budget:1000,cpc:100,form:1,sale:3,targetCpc:99,targetForm:1.1,targetSale:4});
    assert.equal(afterZero.metrics[2][1],'250 000 ₽');
    assert.equal(afterZero.value,'+0,001');
});

test('8–15. Бизнес-ошибки сообщают координаты полей и строк, включая скрытые страницы', () => {
    const cases = [
        [8,{repeat:85},'repeat'],
        [8,{cancelled:101},'cancelled'],
        [8,{pending:91},'pending'],
        [8,{absent:83},'absent'],
        [9,{zone:'?'},'zone'],
        [9,{rows:[['Орёл','20','0','0'],['А','1','2','1'],['орел','21','0','0']]},'rows',2,0],
        [9,{rows:[['А','20','0','1']]},'rows',0,3],
        [11,{url:'missing'},'url'],
        [11,{medium:''},'medium'],
        [11,{links:'https://example.org/\nmissing'},'links',1,0],
        [12,{cpc:0},'cpc'],
        [13,{unitCost:5001},'unitCost'],
        [15,{rows:[['08','1','1'],['09','1','1'],['11','1','1']]},'rows',2,0],
        [15,{rows:[['08','1','1000001']]},'rows',0,2]
    ];
    for (const [n,patch,field,row,column] of cases) {
        assert.throws(() => run(n,patch), err => err.field === field && err.row === row && err.column === column);
    }
});
