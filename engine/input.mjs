// Чтение плоских таблиц без сети и без выполнения содержимого ячеек.
function separatorFor(line, columns) {
    // Выбираем разделитель по первой записи. В кавычках разделители являются частью поля.
    const choices = ['\t', ';', ','];
    const counts = new Map(choices.map(char => [char, 0]));
    let quoted = false;
    for (let i = 0; i < line.length; ++i) {
        const ch = line[i];
        if (ch === '"') {
            if (quoted && line[i + 1] === '"') ++i;
            else quoted = !quoted;
        } else if (!quoted && counts.has(ch)) {
            counts.set(ch, counts.get(ch) + 1);
        }
    }
    return choices.find(ch => counts.get(ch) === columns - 1)
        ?? choices.find(ch => counts.get(ch) > 0) ?? ',';
}

export function rowsFrom(text, headers, skipHeader = false) {
    checkSize(text);
    const sourceLines = [];
    const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').filter((line, i) => {
        // До trim проверяем знаки, которые могли бы исчезнуть на границе поля.
        // Табуляция остаётся допустимым разделителем TSV.
        if (/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\p{Cf}\p{Zl}\p{Zp}]/u.test(line)) {
            throw located(new Error('Уберите управляющие и невидимые символы.'), i);
        }
        if (!line.trim()) return false;
        sourceLines.push(i + 1);
        return true;
    });
    if (!lines.length) throw new Error('Вставьте строки таблицы или откройте пример.');
    if (lines.length > 10001) throw new Error('В одной проверке допускается до 10 000 строк данных.');
    const sep = separatorFor(lines[0], headers.length);
    const rows = lines.map((line, index) => {
        const cells = [];
        let quoted = false, value = '';
        for (let i = 0; i < line.length; ++i) {
            if (line[i] === '"' && quoted && line[i+1] === '"') { value += '"'; ++i; }
            else if (line[i] === '"' && (quoted || !value.trim())) quoted = !quoted;
            else if (!quoted && line[i] === sep) {
                if (cells.length >= headers.length - 1) {
                    throw new Error('В строке ' + sourceLines[index] + ' слишком много столбцов. Проверьте разделитель.');
                }
                cells.push(value.trim());
                value = '';
            }
            else value += line[i];
        }
        cells.push(value.trim());
        if (quoted) throw new Error('Незакрытая кавычка в строке ' + sourceLines[index] + '. Уберите переносы строк внутри ячеек.');
        if (cells.length !== headers.length) {
            throw new Error('В строке ' + sourceLines[index] + ' найдено столбцов: ' + cells.length + '. Нужно ' + headers.length + '. Проверьте разделитель и порядок полей.');
        }
        return cells;
    });
    if (skipHeader === true || headers.every((h,i) => h.trim().toLowerCase() === rows[0][i].toLowerCase())) {
        rows.shift();
        sourceLines.shift();
    }
    if (!rows.length || rows.length > 10000) throw new Error('Добавьте от 1 до 10 000 строк данных после заголовка.');
    Object.defineProperty(rows, 'sourceLines', {value: sourceLines});
    return rows;
}

const maxInput = 1500000;
const rowLimits = {2: 1000, 7: 1000, 15: 24};
const cellLimits = {2: [100, 120], 9: [256], 19: [2048, 256], 20: [256, 256]};
const textLimits = {url: 2048, base: 2048, zone: 2048};
const columnRules = {
    2: [null, null, 'period', 'price'],
    7: ['whole', 'amount', 'amount', 'amount', 'amount'],
    9: [null, 'amount', 'whole', 'whole'],
    15: ['hour', 'whole', 'whole'],
    16: [null, null, null, 'position', 'whole', 'whole'],
    17: ['date', null, null, 'whole']
};

// Эти же проверки выполняются для ручного ввода, вставки и загрузки файла.
function validateColumn(number, column, value) {
    const type = columnRules[number]?.[column];
    if (!type) return;
    if (type === 'period') {
        if (!['разово', 'месяц', 'ежемесячно'].includes(value.toLowerCase())) throw new Error('Выберите «Разово» или «Ежемесячно».');
        return;
    }
    if (type === 'hour') {
        if (!/^(?:[01]?\d|2[0-3])(?::00)?$/.test(value)) throw new Error('Укажите целый час от 00:00 до 23:00.');
        return;
    }
    if (type === 'date') {
        const stamp = Date.parse(value + 'T00:00:00Z');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10)!==value) {
            throw new Error('Нужна существующая дата в формате ГГГГ-ММ-ДД.');
        }
        return;
    }
    if (type === 'price' && (value === '?' || !value)) return;
    const raw = value.replace(/[\u00a0\u202f]/g,' ');
    const valid = /^(?:\d+|\d{1,3}(?: \d{3})+)(?:[.,]\d+)?$/.test(raw);
    const n = Number(raw.replaceAll(' ','').replace(',','.'));
    if (raw.length > 32 || !valid || !Number.isFinite(n) || n > (number >= 16 ? 1e9 : 1e8)) throw new Error('Проверьте число и порядок величины.');
    if (type === 'whole' && !/^\d+(?: \d{3})*$/.test(raw)) throw new Error('Укажите целое неотрицательное число.');
    if (type === 'position' && n < 1) throw new Error('Позиция должна быть не меньше единицы.');
    if ((type === 'amount' || type === 'price') && /[.,]\d{3}/.test(raw)) throw new Error('Укажите не более двух знаков после запятой.');
}

function checkSize(text) {
    if (typeof text !== 'string') throw new Error('Нужен текст.');
    if (text.length > maxInput) throw new Error('Сократите данные до 1,5 млн знаков.');
}

function singleLine(raw, limit, optional = false) {
    if (typeof raw !== 'string') throw new Error('Нужна строка текста.');
    if (raw.length > limit) throw new Error('Допускается до ' + limit + ' знаков.');
    if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>]/u.test(raw)) {
        throw new Error('Уберите разметку, угловые скобки, невидимые символы и переносы строк.');
    }
    const value = raw.trim();
    if (!value && !optional) throw new Error('Укажите значение.');
    return value;
}

function address(value, pathAllowed = false) {
    const path = pathAllowed && /^\/(?!\/)/.test(value);
    let url;
    if ((path || /^https?:\/\/[^/?#]/i.test(value)) && !/[\s\\"]|%(?![0-9a-f]{2})/i.test(value)) {
        try {
            url = new URL(value, 'https://stub.invalid');
        } catch {
            // Единое сообщение без исходных пользовательских данных.
        }
    }
    if (!url || url.username || url.password || !url.hostname || url.hostname.includes('..')) {
        throw new Error('Укажите адрес HTTP(S) без логина, пароля и пробелов' +
            (pathAllowed ? ' или путь от корня сайта.' : '.'));
    }
}

function located(error, row, column, name, sourceLine) {
    error.row = row;
    if (column != null) error.column = column;
    const line = sourceLine ? 'Строка исходной таблицы ' + sourceLine + ' (запись ' + (row + 1) + ')' : 'Строка ' + (row + 1);
    error.message = line + (name ? ', столбец «' + name + '»' : '') + '. ' + error.message;
    return error;
}

// В ручном вводе первая строка всегда содержит данные, даже если они похожи на заголовки.
function tableValues(tool, field, raw) {
    const rows = Array.isArray(raw) ? raw : rowsFrom(raw, field.columns);
    const limit = rowLimits[tool.n] ?? 10000;
    if (!rows.length || rows.length > limit) throw new Error('Добавьте от 1 до ' + limit + ' строк данных.');
    let size = 0;
    return Array.from(rows, (row, i) => {
        if (!Array.isArray(row) || row.length !== field.columns.length) {
            throw located(new Error('Нужно столбцов — ' + field.columns.length + '.'), i);
        }
        return Array.from(row, (cell, j) => {
            try {
                const limit = cellLimits[tool.n]?.[j] ?? 2048;
                const val = singleLine(cell, limit, tool.n === 2 && j === 3);
                validateColumn(tool.n, j, val);
                size += cell.length + 1;
                if (size > maxInput) throw new Error('Сократите таблицу до 1,5 млн знаков.');
                if ((tool.n === 16 && j === 1) || (tool.n === 17 && j === 2) || tool.n === 18) address(val, true);
                if (tool.n === 19 && j === 2 && val !== '-') {
                    address(/^https?:\/\//i.test(val) ? val : 'https://' + val);
                }
                return val;
            } catch (e) {
                throw located(e, i, j, field.columns[j], rows.sourceLines?.[i]);
            }
        });
    });
}

function addressList(field, raw) {
    const paths = field.id === 'old';
    const limit = paths ? 20000 : 500;
    if (!Array.isArray(raw)) {
        checkSize(raw);
        raw = raw.split(/\r\n?|\n/).filter(s => s.trim());
    }
    if (!raw.length && !field.optional) throw new Error('Добавьте адрес.');
    if (raw.length > limit) throw new Error('Допускается до ' + limit + ' адресов.');
    let size = 0;
    return Array.from(raw, (line, i) => {
        try {
            const value = singleLine(line, 2048);
            size += line.length + 1;
            if (size > maxInput) throw new Error('Сократите список до 1,5 млн знаков.');
            address(value, paths);
            return value;
        } catch (e) {
            throw located(e, i, 0);
        }
    }).join('\n');
}

export function prepare(tool, values) {
    const obj = {};
    for (const field of tool.fields) {
        const raw = values[field.id] ?? '';
        try {
            if (field.type === 'table') {
                obj[field.id] = tableValues(tool, field, raw);
                continue;
            }
            if (field.id === 'old' || field.id === 'links') {
                obj[field.id] = addressList(field, raw);
                continue;
            }
            const numeric = !field.type || field.type === 'number';
            const text = numeric && typeof raw === 'number' ? String(raw) : raw;
            const value = singleLine(text, numeric ? 32 : textLimits[field.id] ?? 256, field.optional);
            if (field.id === 'url' || field.id === 'base') address(value);
            let parsed = value;
            if (numeric) {
                parsed = Number(value.replace(',', '.'));
                const min=field.min??0, max=field.max??100000000, step=field.step??0.01;
                const fraction = (parsed - min)/step;
                if (!/^\d+(?:[.,]\d{1,2}0*)?$/.test(value) || !Number.isFinite(parsed) || parsed<min || parsed>max ||
                    Math.abs(fraction - Math.round(fraction)) > 0.00001) {
                    throw new Error('Укажите число от ' + min.toLocaleString('ru-RU') +
                        ' до ' + max.toLocaleString('ru-RU') + ' с шагом ' + step.toLocaleString('ru-RU',{maximumFractionDigits:6}) + '.');
                }
            }
            if (field.type==='select' && !Object.hasOwn(field.options, value)) throw new Error('Выберите значение из списка.');
            obj[field.id] = parsed;
        } catch(e) {
            e.field = field.id;
            e.message = 'Поле «' + field.label + '». ' + e.message;
            throw e;
        }
    }
    return obj;
}

export function csv(rows) {
    return '\uFEFF' + rows.map(row => row.map(cell => {
        let value = String(cell ?? '');
        if (value !== '-' && /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠\t\r\n]/u.test(value)) value = "'" + value;
        return '"' + value.replace(/"/g,'""') + '"';
    }).join(';')).join('\r\n');
}
