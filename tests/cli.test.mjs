import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import catalog from '../catalog.json' with { type: 'json' };

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = join(root, 'calculate.mjs');
const load = path => readFileSync(join(root, path), 'utf8');
const example = load('examples/01/input.json');
const csv = load('examples/01/result.csv');
const limit = 8 * 1024 * 1024;

function sandbox(t) {
    const dir = mkdtempSync(join(tmpdir(), 'marketing-cli-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function run(args, { cwd = root, input } = {}) {
    const result = spawnSync(process.execPath, [cli, ...args], {
        cwd, input, encoding: 'utf8', timeout: 15000, windowsHide: true
    });
    assert.ifError(result.error);
    return result;
}

function success(args, options) {
    const result = run(args, options);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    return result.stdout;
}

function rejected(args, pattern, options) {
    const result = run(args, options);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, pattern);
    assert.doesNotMatch(result.stderr, /PRIVATE_MARKER|node:internal|\.mjs:\d+/);
    assert.ok(!result.stderr.includes(root));
    if (options?.cwd) assert.ok(!result.stderr.includes(options.cwd));
}

test('Справка и список доступны вне корня пакета', t => {
    const cwd = sandbox(t);
    const help = success(['--help'], { cwd });
    for (const term of ['--help', '--list', '--csv', 'stdin', '8 МиБ']) assert.ok(help.includes(term));
    const lines = success(['--list'], { cwd }).trimEnd().split(/\r?\n/);
    assert.equal(lines.length, catalog.length);
    assert.deepEqual(lines, catalog.map(({ n, slug, name }) => [String(n).padStart(2, '0'), slug, name].join('\t')));
});

test('Все slug запускают примеры пакета независимо от рабочей папки', t => {
    const cwd = sandbox(t);
    for (const { slug, example } of catalog) {
        const expected = JSON.parse(load(example.replace(/input\.json$/, 'result.json')));
        assert.deepEqual(JSON.parse(success([slug], { cwd })), expected, slug);
    }
});

test('Сохранены вызовы по номеру, ведущий ноль и точное содержимое CSV', t => {
    const cwd = sandbox(t);
    assert.equal(success(['01', '--csv'], { cwd }), csv);
    assert.equal(success(['1', 'examples/01/input.json', '--csv']), csv);
    assert.equal(success(['stoimost-zayavki', '--csv'], { cwd }), csv);
});

test('Файл в текущей папке и stdin принимают UTF-8 с BOM и без него', t => {
    const cwd = sandbox(t);
    const file = 'пример с пробелом.json';
    const input = '\uFEFF' + example;
    writeFileSync(join(cwd, file), input);
    assert.equal(success(['stoimost-zayavki', file, '--csv'], { cwd }), csv);
    assert.equal(success(['1', '-', '--csv'], { input }), csv);
    const changed = { ...JSON.parse(example), fixed: 0 };
    const json = success(['stoimost-zayavki', '-'], { cwd, input: JSON.stringify(changed) });
    assert.equal(JSON.parse(json).value, '1\u00a0400 ₽');
});

test('Лимит в 8 МиБ включителен и применяется до разбора JSON для обоих источников', t => {
    const cwd = sandbox(t);
    const file = join(cwd, 'PRIVATE_MARKER.json');
    const exact = Buffer.alloc(limit, 0x20);
    exact.write('\uFEFF' + example);
    writeFileSync(file, exact);
    assert.equal(success(['1', file, '--csv'], { cwd }), csv);
    assert.equal(success(['1', '-', '--csv'], { input: exact }), csv);
    // В символах текст короче лимита, в байтах превышает его ровно на один.
    const tooBig = Buffer.from('я'.repeat(limit / 2) + '!');
    writeFileSync(file, tooBig);
    rejected(['1', file], /8 МиБ/, { cwd });
    rejected(['1', '-'], /8 МиБ/, { input: tooBig });
});

test('Ошибки аргументов не показывают номер, slug или лишние параметры пользователя', () => {
    for (const args of [[], ['--csv'], ['--help', '--csv'], ['--list', 'PRIVATE_MARKER'],
        ['1', '--PRIVATE_MARKER'], ['1', 'input.json', 'PRIVATE_MARKER']]) {
        rejected(args, /--help/);
    }
    for (const id of ['0', String(catalog.length + 1), 'PRIVATE_MARKER']) rejected([id], /--list/);
});

test('Ошибки чтения, кодировки, JSON и валидации не раскрывают путь и входные данные', t => {
    const cwd = sandbox(t);
    const file = join(cwd, 'PRIVATE_MARKER.json');
    rejected(['1', file], /прочитать файл/, { cwd });
    rejected(['1', cwd], /обычный файл/, { cwd });
    writeFileSync(file, '{"field":PRIVATE_MARKER}');
    rejected(['1', file, '--csv'], /синтаксис JSON/, { cwd });
    rejected(['1', '-'], /синтаксис JSON/, { input: '' });
    rejected(['1', '-'], /UTF-8/, { input: Buffer.from([0xc3, 0x28]) });
    rejected(['1', '-'], /неизвестное поле/, { input: '{"PRIVATE_MARKER":1}' });
    rejected(['1', '-'], /Поле/, { input: '{"margin":"PRIVATE_MARKER"}' });
});

test('Устройства и ссылки не читаются как обычные файлы', t => {
    const cwd = sandbox(t);
    const link = join(cwd, 'PRIVATE_MARKER.json');
    const target = join(cwd, 'target');
    if (process.platform === 'win32') {
        // Для ссылки на каталог (junction) не нужны права на создание символьных ссылок.
        mkdirSync(target);
        symlinkSync(target, link, 'junction');
        rejected(['1', 'NUL'], /обычный файл|прочитать файл/, { cwd });
    } else {
        writeFileSync(target, example);
        symlinkSync(target, link);
        rejected(['1', '/dev/null'], /обычный файл/);
    }
    rejected(['1', link], /обычный файл/, { cwd });
});
