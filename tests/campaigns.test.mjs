import test from 'node:test';
import assert from 'node:assert/strict';
import campaigns from '../engine/campaigns.mjs';

const demo = Object.fromEntries(campaigns.fields.map(f => [f.id, f.value]));
const costs = 'campaign_id;ad_cost;team_cost;leads\n';
const payments = 'payment_id;campaign_id;paid;refund;variable\n';
const report = patch => campaigns.calculate({ ...demo, ...patch });
const data = patch => report(patch).data;
function rejects(patch, kind, field, line) {
    assert.throws(() => report(patch), e => e.kind === kind && e.field === field && e.line === line && !!e.message);
}

test('24 · две цены заявки и один полный возврат', () => {
    const r = report();
    assert.deepEqual(r.data, {
        rankAllowed: true, order: ['C01', 'C02'], coveragePct: '100.00',
        knownNetCents: 400000, unlinked: { costCents: 0, marginCents: 0, payments: 0 },
        allNetCents: 400000, rows: [
            { id: 'C01', payments: 2, retained: 2, cplCents: 20000, marginCents: 1150000, netCents: 450000, perAdRuble: '0.75' },
            { id: 'C02', payments: 2, retained: 1, cplCents: 10000, marginCents: 450000, netCents: -50000, perAdRuble: '-0.13' }
        ]
    });
    assert.equal(r.rankReasons.length, 0);
    assert.ok(r.table.rows.every(row => row.length === r.table.headers.length));
    assert.match(r.advice.join(' '), /возврат/i);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test('24 · несвязанная оплата и общие расходы остаются в итогах файлов', () => {
    const r = report({ costs: demo.costs + 'UNALLOCATED;100;50;0', payments: demo.payments + 'P05;C99;1200;200;300' });
    assert.deepEqual(r.data.unlinked, { costCents: 15000, marginCents: 70000, payments: 1 });
    assert.equal(r.data.allNetCents, 455000);
    assert.equal(r.data.knownNetCents, 400000);
    assert.deepEqual(r.data.order, []);
    assert.equal(r.rankReasons.length, 2);
    assert.deepEqual(r.unlinkedRows[0].slice(0,2), ['6', 'P05']);
});

test('24 · видны все причины запрета сравнения и все виды несвязанных оплат', () => {
    const r = report({
        comparable: false, coverageConfirmed: false, cutoff: '2026-12-06',
        costs: costs + 'C;1;0;1\nUNALLOCATED;0;0.01;0',
        payments: payments + 'A;;1;1;1\n\nB;UNALLOCATED;1;0;0\nD;E;1;0;0'
    });
    assert.equal(r.rankReasons.length, 6);
    assert.equal(new Set(r.unlinkedRows.map(row => row[2])).size, 3);
    assert.deepEqual(r.unlinkedRows.map(row => row[0]), ['2', '4', '5']);
    assert.equal(r.data.allNetCents, -1);
    assert.equal(r.data.coveragePct, '0.00');
});

test('24 · отсечка включительна для последней заявки и на високосную дату', () => {
    const leap = { cohortFrom: '2024-02-28', cohortTo: '2024-02-29', windowDays: 2 };
    assert.equal(data({ ...leap, cutoff: '2024-03-01' }).rankAllowed, true);
    assert.equal(data({ ...leap, cutoff: '2024-02-29' }).rankAllowed, false);
    assert.equal(data({ ...leap, windowDays: 1, cutoff: '2024-02-29' }).rankAllowed, true);
    assert.equal(data({ windowDays: 366 }).rankAllowed, false);
    assert.equal(data({ cutoff: '2026-12-06' }).rankAllowed, false);
    assert.equal(data({ comparable: false }).rankAllowed, false);
    assert.equal(data({ coverageConfirmed: false }).rankAllowed, false);
});

test('24 · несуществующие даты, границы года и длина периода', () => {
    for (const cohortFrom of ['1999-12-31','2100-01-01','2026-02-29','2026-11-00','2026-1-10','01.01.2026', 2, null]) {
        rejects({ cohortFrom }, 'settings', 'cohortFrom', 0);
    }
    rejects({ cohortTo: '2026-11-01' }, 'settings', 'cohortTo', 0);
    rejects({ cutoff: '2024-04-31' }, 'settings', 'cutoff', 0);
    for (const windowDays of [0, -1, 1.1, 367, true, '3e1', '1.0', '', '0'.repeat(32) + '1']) {
        rejects({ windowDays }, 'settings', 'windowDays', 0);
    }
});

test('24 · лишнее, пропущенное или неверно типизированное поле отклоняется', () => {
    rejects({ extra: '' }, 'settings', 'settings', 0);
    for (const k of Object.keys(demo)) {
        const partial = { ...demo };
        delete partial[k];
        assert.throws(() => campaigns.calculate(partial));
    }
    for (const comparable of [0, 1, null, 'true', 'false', [], {}]) rejects({ comparable }, 'settings', 'comparable', 0);
    for (const costs of [null, true, [], {}]) rejects({ costs }, 'costs', 'campaign_id', 1);
});

test('24 · оплата без заявок, нулевой делитель и кампании без размещения', () => {
    const r = report({ costs: costs + 'A;0;1;0', payments: payments + 'P;A;10;10;2.05' });
    assert.equal(r.data.coveragePct, null);
    assert.equal(r.data.rows[0].cplCents, null);
    assert.equal(r.data.rows[0].perAdRuble, null);
    assert.equal(r.data.rows[0].netCents, -305);
    assert.match(r.advice.join(' '), /нуле заявок/);
    assert.ok(r.table.rows[0].filter(x => x.startsWith('Нет данных')).length === 2);
    const mixed = report({ costs: demo.costs + 'A;0;1;0' });
    assert.deepEqual(mixed.data.order, ['C01', 'C02']);
    assert.equal(mixed.table.rows.at(-1)[0], 'A');
});

test('24 · ноль продаж задаётся шапкой, пустой или неполный файл не принимается', () => {
    assert.deepEqual(campaigns.parse('payments', payments), []);
    const r = report({ payments });
    assert.equal(r.data.allNetCents, -1200000);
    assert.equal(r.data.coveragePct, '0.00');
    assert.deepEqual(r.data.order, ['C01', 'C02']);
    for (const patch of [{ payments: '' }, { payments: '  ' }, { payments: payments + ';;;;' }, { costs }]) {
        assert.throws(() => report(patch));
    }
});

test('24 · доля связи учитывает только платное размещение и любую операцию, включая возврат', () => {
    const r = data({ costs: demo.costs + 'C03;100;0;0\nC04;0;0;0', payments: payments + 'P;C02;1;1;0\nQ;C04;1;0;0' });
    assert.equal(r.coveragePct, '33.33');
    assert.equal(r.rows[1].retained, 0);
});

test('24 · точный порядок даже при почти равных дробях, совпавших на экране', () => {
    const r = report({
        costs: costs + 'A;100000000;0;1\nZ;99999999.99;0;1',
        payments: payments + 'P;A;100000000;0;0\nQ;A;0.01;0;0\nR;Z;100000000;0;0'
    });
    assert.deepEqual(r.data.rows.map(x => x.perAdRuble), ['0.00', '0.00']);
    assert.deepEqual(r.data.order, ['Z', 'A']);
    assert.deepEqual(r.table.rows.map(row => row[0]), ['Z', 'A']);
    assert.deepEqual(r.data.rows.map(row => row.id), ['A', 'Z']);
});

test('24 · точная ничья разрешается по коду, без преимущества первого', () => {
    const r = report({ costs: costs + 'B;3;0;1\nA;1;0;1', payments });
    assert.deepEqual(r.data.order, ['A', 'B']);
    assert.match(r.advice.join(' '), /равных коэффициентах/);
});

test('24 · полкопейки вверх, округление знаковых коэффициентов и отсутствие минус нуля', () => {
    const r = data({
        costs: costs + 'A;0.01;0;2\nB;8;0;3\nC;8;0;1\nD;10;0;1',
        payments: payments + 'X;B;9;0;0\nY;C;7;0;0\nZ;D;9.99;0;0'
    });
    assert.equal(r.rows[0].cplCents, 1);
    assert.equal(r.rows[1].cplCents, 267);
    assert.deepEqual(r.rows.map(row => row.perAdRuble), ['-1.00', '0.13', '-0.13', '0.00']);
});

test('24 · денежные границы, неверные числа и недопустимые возвраты', () => {
    for (const s of ['0','0.00','-1','+1','1 000','2.999','100000000.01','1e2','1.','NaN','', '0'.repeat(32) + '1']) {
        rejects({ payments: payments + 'P;C01;' + s + ';0;0' }, 'payments', 'paid', 2);
    }
    rejects({ payments: payments + 'P;C01;1;1,01;0' }, 'payments', 'refund', 2);
    rejects({ payments: payments + 'P;C01;1;0;' }, 'payments', 'variable', 2);
    for (const n of ['1.5', '1000001', '', '-1', '0'.repeat(33)]) {
        rejects({ costs: costs + 'A;1;0;' + n }, 'costs', 'leads', 2);
    }
    assert.equal(data({ costs: costs + 'A;100000000;0;1000000', payments }).rows[0].cplCents, 10000);
});

test('24 · неповторяемость кодов и физический номер строки с учётом пустых строк', () => {
    rejects({ costs: demo.costs + '\nC01;2;0;2' }, 'costs', 'campaign_id', 5);
    rejects({ payments: demo.payments + '\nP01;C02;0.01;0;0' }, 'payments', 'payment_id', 7);
    rejects({ costs: costs + 'UNALLOCATED;1;0;1' }, 'costs', 'leads', 2);
    rejects({ costs: costs + 'UNALLOCATED;1;0;0' }, 'costs', 'campaign_id', 2);
    const rowset = campaigns.parse('payments', '\n' + payments + '\nP;X;1;0;0\n\nP2;Z;1;0;0');
    assert.deepEqual(rowset.sourceLines, [4, 6]);
});

test('24 · ведущие нули, регистр, специальные ключи и защита префиксов формул', () => {
    const r = data({ costs: costs + '01;1;0;1\n1;1;0;1\na;1;0;1\nA;1;0;1\nconstructor;1;0;1\n' + 'x'.repeat(64) + ';1;0;1', payments });
    assert.equal(r.rows.length, 6);
    for (const code of ['=1+1','+1','-1','@X','x'.repeat(65),'_x','Код','name@example.invalid','x\u200b','<img>','https://test.invalid','x\u0000']) {
        assert.throws(() => report({ costs: costs + code + ';1;0;1' }));
    }
});

test('24 · BOM, TSV, CRLF, CSV с кавычками, десятичные запятые и пробелы', () => {
    const c = '\uFEFF' + costs.replaceAll(';', '\t') + '  A  \t1,5\t0.25\t1\r\n';
    const p = payments.replaceAll(';', ',') + '"P", "A","10,5",0,1';
    assert.equal(data({ costs: c, payments: p }).allNetCents, 775);
    assert.equal(data({ costs: demo.costs.replaceAll(';', ',') }).allNetCents, 400000);
});

test('24 · структура таблицы и кавычки проверяются до арифметики', () => {
    for (const c of ['C;1;0;1', costs.replace('ad_cost','team_cost') + 'A;1;0;1', costs + costs,
        costs + 'X;1;2', costs + 'X;1;2;3;4', costs + '"X;1;0;1', costs + '"X"x;1;0;1',
        costs + '"X""Y";1;0;1', costs + '"X\nZ";1;0;1', costs + 'X;1;2\t;3', costs + 'X;1\r;2;3']) {
        assert.throws(() => report({ costs:c }));
    }
});

test('24 · учебный набор распознаётся при смене порядка и представления чисел', () => {
    assert.ok(campaigns.isExample(demo));
    assert.ok(campaigns.isExample({ ...demo, comparable:false, costs: costs + 'C02;4000;1000;40\nC01;6000,00;1000;030' }));
    assert.equal(campaigns.isExample({ ...demo, costs: demo.costs.replace('6000','6001') }), false);
    assert.equal(campaigns.isExample(null), false);
});

test('24 · общий предел таблицы в байтах UTF-8 и число записей', () => {
    const padded = demo.costs.padEnd(1500000, ' ');
    assert.equal(campaigns.parse('costs', padded).length, 2);
    assert.throws(() => campaigns.parse('costs', padded + ' '));
    assert.throws(() => campaigns.parse('costs', padded.slice(0,-1) + '\u00a0'));
    const c = costs + Array.from({length:10000}, (_,i)=>'A' + i + ';0;0;0').join('\n');
    const p = payments + Array.from({length:10000}, (_,i)=>'P' + i + ';A' + i + ';100000000;0;0').join('\n');
    const r = report({ costs: c, payments: p });
    assert.equal(r.data.allNetCents, 100000000000000);
    assert.equal(r.data.rows.length, 10000);
    assert.equal(r.table.rows.length, 10000);
    assert.throws(() => report({ costs: c + '\nB;0;0;0' }));
    assert.throws(() => report({ payments: p + '\nF;B;1;0;0' }));
});

test('24 · ошибки не раскрывают значения ячеек', () => {
    assert.throws(() => report({ costs: costs + 'PRIVATE_KEY;localMarker9876;0;1' }),
        e => !/PRIVATE_KEY|localMarker9876/.test(e.message) && e.field === 'ad_cost');
});
