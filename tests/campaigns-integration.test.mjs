import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {calculate, getTool, resultCsv} from '../engine/index.mjs';

const root = new URL('../', import.meta.url);
const sample = key => readFileSync(new URL('examples/24/'+key, root), 'utf8');
const input = JSON.parse(sample('input.json'));
const cli = (args, values) => spawnSync(process.execPath, ['calculate.mjs', ...args], {
    cwd: root, encoding: 'utf8', input: JSON.stringify(values)
});

test('24. Поля модели, готовые файлы CSV и вход JSON воспроизводят одну задачу', () => {
    const tool = getTool(24);
    assert.deepEqual(Object.fromEntries(tool.fields.map(f => [f.id, f.value])),input);
    const tables = {...input, costs:sample('costs.csv'), payments:sample('payments.csv')};
    assert.ok(tool.isExample(tables));
    assert.deepEqual(calculate(24,tables), JSON.parse(sample('result.json')));
    assert.equal(resultCsv(calculate(24,tables)), sample('result.csv'));
});

test('24. Командная строка принимает собственные таблицы и считает строки без привязки', () => {
    const extra = {
        ...input,
        costs:input.costs+'UNALLOCATED;100;50;0\n',
        payments:input.payments+'P05;C99;1200;200;300\n'
    };
    const invocation = cli(['dohod-po-kampaniyam','-'],extra);
    assert.equal(invocation.status,0);
    const result = JSON.parse(invocation.stdout);
    assert.deepEqual(result.data.unlinked,{costCents:15000,marginCents:70000,payments:1});
    assert.equal(result.data.allNetCents,455000);
    assert.deepEqual(result.data.order,[]);
    assert.equal(result.unlinkedRows.length,1);
    assert.equal(cli(['24','-','--csv'],extra).stdout,resultCsv(result));
});

test('24. Строка и поле дубликата видны, сами данные в ошибку не попадают', () => {
    const row = 'PRIVATE_MARKER;C02;100;0;0\n';
    const faulty = cli(['24','-'], {...input,payments:input.payments+row+row});
    assert.equal(faulty.status,1);
    assert.equal(faulty.stdout,'');
    assert.match(faulty.stderr,/строка 7.*payment_id/);
    assert.doesNotMatch(faulty.stderr,/PRIVATE_MARKER|C02/);
    assert.throws(()=>calculate(24,{...input,unknown:true}));
    assert.throws(()=>getTool(0),/24, 25, 26/);
});

test('24. Все строки за пределами первой страницы попадают в технический CSV', () => {
    const costs = input.costs + Array.from({length:201}, (_,i)=>'TEST'+String(i).padStart(3,'0')+';20;30;40').join('\n');
    const result = calculate(24,{...input,costs});
    assert.equal(result.data.rows.length,203);
    assert.match(resultCsv(result), /"data.rows.202.id";"TEST200"/);
});
