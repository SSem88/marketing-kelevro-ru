import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { calculate, getTool, resultCsv } from '../engine/index.mjs';
import { rowsFrom } from '../engine/input.mjs';

const root = new URL('../', import.meta.url);
const load = path => readFileSync(new URL(path, root), 'utf8');
const catalog = JSON.parse(load('catalog.json'));
test('Каталог покрывает все 26 инструментов', () => {
    assert.deepEqual(catalog.map(t => t.n), Array.from({ length: 26 }, (_, i) => i + 1));
    assert.equal(new Set(catalog.map(t => t.slug)).size, catalog.length);
});

for (const { n, example } of catalog) test('Сверка файлов примера № ' + n, () => {
    const data = JSON.parse(load(example));
    const result = calculate(n, data);
    const dir = example.slice(0, -'input.json'.length);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), JSON.parse(load(dir + 'result.json')));
    assert.equal(resultCsv(result), load(dir + 'result.csv'));
    assert.ok(load(dir + 'README.md').includes('node calculate.mjs ' + n));
    for (const field of getTool(n).fields.filter(f => f.type === 'table')) {
        assert.deepEqual(rowsFrom(load(dir + field.id + '.csv'), field.columns), rowsFrom(data[field.id], field.columns));
    }
});

const cli = (...params) => spawnSync(process.execPath, ['calculate.mjs', ...params], { cwd: root, encoding: 'utf8' });
test('Командная строка читает JSON, поддерживает CSV и отклоняет неверный номер', () => {
    const result = cli('21', 'examples/21/input.json');
    assert.equal(result.status, 0);
    assert.equal(JSON.parse(result.stdout).value, 7);
    assert.equal(cli('22', '--csv').stdout, load('examples/22/result.csv'));
    assert.equal(cli(String(catalog.length + 1)).status, 1);
    assert.equal(cli('1', 'examples/02/input.json').status, 1);
    assert.equal(cli('1', 'README.md').status, 1);
});
