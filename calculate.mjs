import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import catalog from './catalog.json' with { type: 'json' };
import { calculate, resultCsv } from './engine/index.mjs';

const limit = 8 * 1024 * 1024;
const tooLarge = 'Размер входных данных превышает 8 МиБ.';
const regularOnly = 'Укажите обычный файл JSON или - для чтения из stdin.';
const usage = `node calculate.mjs НОМЕР|SLUG [файл.json|-] [--csv]
node calculate.mjs --list
node calculate.mjs --help

--list  Показать номера, slug и названия расчётов.
--csv   Вывести результат в CSV вместо JSON.
Без файла используется пример выбранного расчёта.
Укажите - для чтения из stdin. Входные данные — JSON в UTF-8 до 8 МиБ.

node calculate.mjs 1
node calculate.mjs stoimost-zayavki examples/01/input.json --csv
node calculate.mjs 1 -`;

class CliError extends Error {}

async function collect(stream) {
    const chunks = [];
    let total = 0;
    for await (const chunk of stream) {
        total += chunk.length;
        if (total > limit) throw new CliError(tooLarge);
        chunks.push(chunk);
    }
    return Buffer.concat(chunks, total);
}

async function readInput(source) {
    if (source === '-') return collect(process.stdin);
    // Не открываем каналы и устройства. Проверяем и сам дескриптор на случай замены файла.
    if (!(await lstat(source)).isFile()) throw new CliError(regularOnly);
    const flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0);
    const file = await open(source, flags);
    try {
        const info = await file.stat();
        if (!info.isFile()) throw new CliError(regularOnly);
        if (info.size > limit) throw new CliError(tooLarge);
        return await collect(file.createReadStream({ autoClose: false }));
    } finally {
        await file.close();
    }
}

function parse(bytes) {
    let text;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        throw new CliError('Сохраните JSON в кодировке UTF-8.');
    }
    try {
        return JSON.parse(text);
    } catch {
        throw new CliError('Проверьте синтаксис JSON.');
    }
}

async function main(args) {
    if (args.length === 1 && args[0] === '--help') return console.log(usage);
    if (args.length === 1 && args[0] === '--list') {
        for (const { n, slug, name } of catalog) console.log([String(n).padStart(2, '0'), slug, name].join('\t'));
        return;
    }
    const csv = args.at(-1) === '--csv';
    if (csv) args.pop();
    const [id, input] = args;
    if (!id || args.length > 2 || id.startsWith('-') || input?.startsWith('--')) throw new CliError(usage);
    const tool = /^\d{1,2}$/.test(id) ? catalog.find(t => t.n === Number(id)) : catalog.find(t => t.slug === id);
    if (!tool) throw new CliError('Неизвестный расчёт. Посмотрите номера и slug через --list.');

    const bytes = await readInput(input ?? new URL(tool.example, import.meta.url)).catch(error => {
        if (error instanceof CliError) throw error;
        throw new CliError(input === '-' ? 'Не удалось прочитать stdin.' : 'Не удалось прочитать файл.');
    });
    const values = parse(bytes);
    let result;
    try {
        result = calculate(tool.n, values);
    } catch (error) {
        // Сообщения проверок движка содержат названия полей и номера строк.
        if (error.constructor === Error && !error.code) throw new CliError(error.message);
        throw new CliError('Проверьте данные для расчёта.');
    }
    process.stdout.write(csv ? resultCsv(result) : JSON.stringify(result, null, 2) + '\n');
}

try {
    await main(process.argv.slice(2));
} catch (error) {
    console.error(error instanceof CliError ? error.message : 'Не удалось выполнить расчёт.');
    process.exitCode = 1;
}
