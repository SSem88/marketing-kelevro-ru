import finance from './finance.mjs';
import growth from './growth.mjs';
import discovery from './discovery.mjs';
import direct from './direct.mjs';
import leads from './leads.mjs';
import geo from './geo.mjs';
import campaigns from './campaigns.mjs';
import response from './response.mjs';
import searchDelta from './searchDelta.mjs';
import { prepare, csv } from './input.mjs';

const standard = [...finance, ...growth, ...discovery];
const tableModels = [campaigns, response, searchDelta];
export const tools = [...standard, direct, leads, geo, ...tableModels];

export function getTool(n) {
    const tool = tools.find(t => t.n === n);
    if (!tool) throw new Error('Доступные номера расчётов — ' + tools.map(item => item.n).join(', ') + '.');
    return tool;
}

export function calculate(n, values) {
    const tool = getTool(n);
    if (tableModels.includes(tool)) return tool.calculate(values);
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Ожидается объект JSON.');
    if (Object.keys(values).some(k => !tool.fields.some(f => f.id === k))) throw new Error('В JSON есть неизвестное поле.');
    for (const field of tool.fields) {
        const x = values[field.id];
        if (x === undefined || field.type === 'array' || field.type === 'boolean') continue;
        if (typeof x !== 'string' && !(typeof x === 'number' && (!field.type || field.type === 'number'))) {
            throw new Error('Проверьте формат поля «' + field.label + '».');
        }
    }
    return tool.calculate(standard.includes(tool) ? prepare(tool, values) : values);
}

// В CSV храним отдельную строку на каждое конечное значение отчёта.
export function resultCsv(result) {
    const rows = [['Путь в JSON', 'Значение']];
    function add(path, value) {
        if (value !== null && typeof value === 'object') {
            const entries = Object.entries(value);
            if (!entries.length) rows.push([path, JSON.stringify(value)]);
            for (const [key, item] of entries) add(path ? path + '.' + key : key, item);
        } else rows.push([path, value]);
    }
    add('', result);
    return csv(rows);
}
