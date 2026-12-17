import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { render } from '../web/build.mjs';
import { calculate, getTool } from '../engine/index.mjs';

test('Автономный файл точно соответствует текущим модулям и не загружает внешние ресурсы', () => {
    const file = readFileSync(new URL('../marketing-kelevro-ru.html',import.meta.url),'utf8');
    assert.equal(file,render());
    assert.match(file,/connect-src 'none'/);
    assert.doesNotMatch(file,/<(?:iframe|textarea|script\s+src=|link\s+rel=)/i);
    for (const kind of ['style','script']) {
        const body = file.split('<'+kind+'>')[1].split('</'+kind+'>')[0];
        assert.ok(file.includes(kind+"-src 'sha256-"+createHash('sha256').update(body).digest('base64')+"'"));
        if (kind==='script') new Script(body);
    }
});
test('Предел цены заявки при уменьшении объёма в примере с 100 до 60', () => {
    const values = Object.fromEntries(getTool(1).fields.map(f=>[f.id,f.value]));
    assert.equal(calculate(1,values).value.replace(/\s/g,''),'1100₽');
    assert.equal(calculate(1,{...values,leads:60}).value.replace(/\s/g,''),'900₽');
});
test('Карта перенаправлений различает число исходных адресов и число проблемных',()=>{
    const r=calculate(18,Object.fromEntries(getTool(18).fields.map(f=>[f.id,f.value])));
    assert.equal(r.table.rows.length,4);
    assert.equal(r.value,'3');
    assert.match(r.headline,/с проблемами/);
});
