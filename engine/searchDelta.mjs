// Один расчёт для браузера и Node.js. Адрес служит ключом, переходов по нему нет.
const columns = ['url', 'clicks', 'impressions'];
const headers = { beforeRows: columns, afterRows: columns };
const base = {
    source: 'gsc', filterKey: 'WEB-ALL', origin: 'https://shop.example', timeZone: 'report',
    complete: true, absentIsZero: true, rows: 7
};
const example = {
    closedThrough: '2026-12-13',
    before: { ...base, from: '2026-11-30', to: '2026-12-06', clicks: 1000, impressions: 10000 },
    after: { ...base, from: '2026-12-07', to: '2026-12-13', clicks: 700, impressions: 9500 },
    beforeRows: columns.join(';') +
        '\nhttps://shop.example/a;400;4000\nhttps://shop.example/b;220;2200\nhttps://shop.example/c;130;1300' +
        '\nhttps://shop.example/d;100;1000\nhttps://shop.example/e;50;500\nhttps://shop.example/f;80;800\nhttps://shop.example/h;20;200\n',
    afterRows: columns.join(';') +
        '\nhttps://shop.example/a;200;3200\nhttps://shop.example/b;120;1500\nhttps://shop.example/c;50;1000' +
        '\nhttps://shop.example/d;30;800\nhttps://shop.example/f;200;2000\nhttps://shop.example/g;80;800\nhttps://shop.example/h;20;200\n'
};
const fields = [
    { id: 'closedThrough', label: 'Данные завершены по', type: 'date' },
    { id: 'before', label: 'Первый период', type: 'object' },
    { id: 'after', label: 'Второй период', type: 'object' },
    { id: 'beforeRows', label: 'Первый файл', type: 'csv' },
    { id: 'afterRows', label: 'Второй файл', type: 'csv' }
].map(f => ({ ...f, value: example[f.id] }));
const labels = Object.fromEntries(fields.map(f => [f.id, f.label]));
const limits = { rows: 10000000, clicks: 10000000000000, impressions: 10000000000000 };
const controls = { rows: 'Строки', clicks: 'Клики', impressions: 'Показы' };
const number = new Intl.NumberFormat('ru-RU');
const num = n => number.format(n);
const signed = n => (n < 0 ? '−' : n > 0 ? '+' : '') + num(Math.abs(n));

function fail(kind, line, field, reason) {
    const label = kind === 'settings' ? labels[field.split('.')[0]] || 'Настройки'
        : labels[kind] + ', строка ' + line + ', поле ' + field;
    throw Object.assign(new Error(label + '. ' + reason), { kind, line, field });
}

function uint(value, max) {
    const n = typeof value === 'string' && /^\d{1,32}$/.test(value) ? Number(value) : value;
    return Number.isSafeInteger(n) && n >= 0 && n <= max ? n : null;
}

// Проверяем только синтаксис и очевидные локальные адреса. DNS не запрашиваем.
function publicHost(host) {
    if (host.startsWith('[')) return /^\[[23][a-f\d]{3}:/.test(host);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
        const [a, b] = host.split('.').map(Number);
        return a > 0 && a < 224 && a !== 10 && a !== 127 && !(a === 169 && b === 254)
            && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168)
            && !(a === 100 && b >= 64 && b <= 127) && !(a === 198 && (b === 18 || b === 19));
    }
    const domain = host.replace(/\.$/, '');
    return domain.length <= 253 && domain.includes('.') && !/(?:^|\.)(localhost|local|internal|lan|home\.arpa)$/.test(domain)
        && domain.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s));
}

function address(text, site, bad) {
    const key = site ? 'origin' : 'url';
    if (typeof text !== 'string' || text.length > 2048 || /[\s\\?#\p{Cc}\p{Cf}\p{Cs}]/u.test(text)
        || /%(?![a-f\d]{2})/i.test(text) || /\/(?:\.|%2e){1,2}(?:\/|$)/i.test(text)) {
        bad(key, 'Нужен адрес до 2 048 символов без пробелов, параметров, фрагмента и переходов по каталогам. Проверьте кодирование.');
    }
    // Фиксируем исходное написание до того, как URL уберёт точки, пустой логин или лишний слеш.
    const match = /^https?:\/\/([^/]+)(\/.*)?$/i.exec(text);
    if (!match || (site ? match[2] !== undefined : !match[2]) || /[@%]|:$/.test(match[1])) {
        bad(key, site ? 'Укажите протокол и домен без логина, пароля, пути и слеша в конце.'
            : 'Укажите полный адрес страницы с http:// или https:// и путём от слеша. Уберите логин и пароль.');
    }
    let url;
    try { url = new URL(text); }
    catch { bad(key, 'Проверьте домен и порт сайта.'); }
    if (!publicHost(url.hostname) || url.port === '0' || url.username || url.password) {
        bad(key, 'Нужен публичный домен без логина и пароля.');
    }
    if (url.href.length > 2048) bad(key, 'После кодирования длина адреса превышает 2 048 символов.');
    return url;
}

function objectKeys(value, template, prefix) {
    const bad = (key, reason) => fail('settings', 0, key, reason);
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).some(k => !Object.hasOwn(template, k))) {
        bad(prefix, 'Используйте только поля из образца JSON.');
    }
    for (const key of Object.keys(template)) {
        if (!Object.hasOwn(value, key)) bad(prefix ? prefix + '.' + key : key, 'Добавьте поле ' + key + ' по образцу.');
    }
}

function day(text, field) {
    if (typeof text === 'string' && /^20\d\d-\d\d-\d\d$/.test(text)) {
        const ms = Date.parse(text + 'T00:00:00Z');
        if (Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === text) return ms / 86400000;
    }
    fail('settings', 0, field, 'Укажите существующую дату с 2000 по 2099 год в формате ГГГГ-ММ-ДД.');
}

function timeZone(value) {
    if (typeof value !== 'string') return false;
    if (value === 'report' || /^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(value)) return true;
    if (!/^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/.test(value)) return false;
    try {
        new Intl.DateTimeFormat('ru-RU', { timeZone: value });
        return true;
    } catch { return false; }
}

function period(s, key, closed) {
    objectKeys(s, example[key], key);
    const bad = (field, message) => fail('settings', 0, key + '.' + field, message);
    if (!['gsc', 'webmaster'].includes(s.source)) bad('source', 'Укажите один источник поиска для обоих отчётов.');
    const origin = address(s.origin, true, bad).origin;
    if (typeof s.filterKey !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(s.filterKey)) {
        bad('filterKey', 'Нужен код фильтров из 1–64 латинских букв, цифр, дефисов и подчёркиваний. Начните с буквы или цифры.');
    }
    if (!timeZone(s.timeZone)) bad('timeZone', 'Укажите часовой пояс отчёта, например report, Europe/Moscow или +03:00.');
    const from = day(s.from, key + '.from'), to = day(s.to, key + '.to');
    if (to < from || to - from >= 366) bad('to', 'Проверьте порядок дат. Сравнивать можно периоды от 1 до 366 дней.');
    if (to > closed) bad('to', 'В период попали незавершённые данные. Проверьте последний завершённый день.');
    const weekdays = Array(7).fill(0);
    for (let d = from; d <= to; d++) weekdays[d % 7]++;
    const clean = { ...s, origin, weekdays };
    for (const field of Object.keys(limits)) {
        if (s[field] === null) continue;
        clean[field] = uint(s[field], limits[field]);
        if (clean[field] === null) bad(field, controls[field] + ' — укажите целое число от 0 до ' + num(limits[field]) + ' или оставьте контроль неизвестным.');
    }
    for (const field of ['complete', 'absentIsZero']) {
        if (typeof s[field] !== 'boolean') bad(field, 'Подтверждение должно иметь значение true или false.');
    }
    return clean;
}

function settings(input) {
    objectKeys(input, example, '');
    const closed = day(input.closedThrough, 'closedThrough');
    const before = period(input.before, 'before', closed);
    const after = period(input.after, 'after', closed);
    const bad = (field, message) => fail('settings', 0, 'after.' + field, message);
    const common = { source: 'источник', origin: 'сайт и протокол', filterKey: 'код фильтров', timeZone: 'часовой пояс' };
    for (const [k, label] of Object.entries(common)) {
        if (before[k] !== after[k]) bad(k, 'Для обоих отчётов должны совпадать настройки. Проверьте ' + label + '.');
    }
    if (before.to >= after.from) bad('from', 'Второй период должен начинаться после окончания первого.');
    if (!before.weekdays.every((n, i) => n === after.weekdays[i])) {
        bad('to', 'Выберите периоды с одинаковым числом понедельников, вторников и остальных дней недели.');
    }
    return { before, after };
}

// Разрешены кавычки вокруг всей ячейки, включая удвоенные кавычки внутри.
// Переносы внутри значений запрещены, номер всегда относится к исходному файлу.
function splitLine(text, sep, keys, bad) {
    const row = [];
    let cell = '', quoted = false, closed = false;
    const key = () => keys[Math.min(row.length, keys.length - 1)];
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch !== '"') cell += ch;
            else if (text[i + 1] === '"') { cell += '"'; i++; }
            else { quoted = false; closed = true; }
        } else if (ch === sep) {
            if (row.length >= keys.length - 1) bad(key(), 'Лишний столбец. Проверьте разделители.');
            row.push(cell.trim());
            cell = '';
            closed = false;
        } else if (ch === '"' && !closed && !cell.trim()) {
            quoted = true;
        } else if (ch === '"' || (closed && ch !== ' ')) {
            bad(key(), 'Проверьте парные кавычки вокруг значения.');
        } else {
            cell += ch;
        }
    }
    if (quoted) bad(key(), 'Закройте кавычки и уберите переносы внутри ячейки.');
    row.push(cell.trim());
    if (row.length !== keys.length) bad(keys[row.length], 'Нужно столбцов в строке — ' + keys.length + '. Проверьте разделитель.');
    return row;
}

function read(kind, text, expectedOrigin) {
    if (!Object.hasOwn(headers, kind)) fail('settings', 0, 'settings', 'Выберите первый или второй файл.');
    const headerError = 'Нужна строка заголовков ' + columns.join(';') + '.';
    if (typeof text !== 'string' || text.length > 1500000 || new TextEncoder().encode(text).length > 1500000) {
        fail(kind, 1, 'url', 'Используйте таблицу UTF-8 до 1 500 000 байт.');
    }
    const map = new Map(), rows = [], lines = [];
    let sep, line = 0, clicks = 0, impressions = 0;
    for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        line++;
        const bad = (key, reason) => fail(kind, line, key, reason);
        if (/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(raw)) {
            bad('url', 'Уберите управляющие и невидимые символы.');
        }
        if (!raw.trim() && !raw.includes('\t')) continue;
        if (!sep) {
            const options = [';', '\t', ','].filter(c => raw.includes(c));
            if (options.length !== 1) bad('url', headerError);
            sep = options[0];
            const header = splitLine(raw, sep, columns, bad);
            columns.forEach((field, i) => { if (header[i] !== field) bad(field, headerError); });
            continue;
        }
        if (rows.length >= 10000) bad('url', 'Оставьте не более 10 000 страниц в файле.');
        if (sep !== '\t' && raw.includes('\t')) bad('url', 'Не смешивайте разделители.');
        const row = splitLine(raw, sep, columns, bad);
        if (columns.every((field, i) => field === row[i])) bad('url', 'Уберите повторный заголовок.');
        const url = address(row[0], false, bad);
        expectedOrigin ??= url.origin;
        if (expectedOrigin !== url.origin) bad('url', 'Сверьте протокол, домен и порт. Используйте только страницы одного сайта.');
        if (map.has(url.href)) bad('url', 'Этот адрес уже есть в строке ' + map.get(url.href).line + '. Выгрузите по одной строке на страницу за весь период.');
        const count = uint(row[1], 1000000000), views = uint(row[2], 1000000000);
        if (count === null) bad('clicks', 'Введите целое число кликов от 0 до 1 000 000 000 без пробелов.');
        if (views === null) bad('impressions', 'Введите целое число показов от 0 до 1 000 000 000 без пробелов.');
        if (count > views) bad('clicks', 'В этом расчёте число кликов не может превышать число показов.');
        map.set(url.href, { count, views, line });
        clicks += count;
        impressions += views;
        rows.push(row);
        lines.push(line);
    }
    if (!sep) fail(kind, 1, 'url', headerError);
    if (!rows.length) fail(kind, 1, 'url', 'Добавьте хотя бы одну страницу после заголовка.');
    Object.defineProperty(rows, 'sourceLines', { value: lines });
    return { map, rows, totals: { rows: rows.length, clicks, impressions } };
}

function parse(kind, text) {
    return read(kind, text).rows;
}

const samples = Object.fromEntries(Object.keys(headers).map(k => [k, read(k, example[k]).map]));
function isExample(input) {
    try {
        return Object.keys(headers).every(k => {
            const current = read(k, input[k]).map;
            if (current.size !== samples[k].size) return false;
            for (const [url, row] of samples[k]) {
                const loaded = current.get(url);
                if (!loaded || loaded.count !== row.count || loaded.views !== row.views) return false;
            }
            return true;
        });
    } catch { return false; }
}

function coverage(periods, files) {
    const rows = [], reasons = [];
    for (const key of ['before', 'after']) {
        const meta = periods[key], totals = files[key].totals;
        for (const [field, label] of Object.entries(controls)) {
            const expected = meta[field], actual = totals[field];
            const state = expected === null ? 'Контроль неизвестен' : expected !== actual ? 'Не совпадает' : 'Совпадает';
            if (expected !== actual) {
                reasons.push(labels[key] + '. ' + (expected === null ? 'Нет контроля по показателю «' : 'Не совпадает контроль по показателю «') + label + '».');
            }
            rows.push([labels[key], label, expected === null ? 'Нет данных' : num(expected), num(actual), state]);
        }
        if (!meta.complete) reasons.push(labels[key] + '. Полнота файла не подтверждена.');
        if (!meta.absentIsZero) reasons.push(labels[key] + '. Для отсутствующих страниц нули не подтверждены.');
    }
    return { reasons, controls: { headers: ['Период', 'Показатель', 'Ожидалось', 'Прочитано', 'Проверка'], rows } };
}

// 100 % = 10 000 сотых. Делим один раз, ровно половину округляем вверх.
function share(loss, total) {
    const value = (BigInt(loss) * 20000n + BigInt(total)) / (2n * BigInt(total));
    return String(value / 100n) + '.' + String(value % 100n).padStart(2, '0');
}

function compare(left, right, full) {
    const keys = [...new Set([...left.keys(), ...right.keys()])].sort();
    const imputed = [], pages = [];
    let common = 0, beforeOnly = 0, afterOnly = 0;
    let before = 0, after = 0, loss = 0, gain = 0, lossPages = 0, gainPages = 0, flatPages = 0;
    let impressionsBefore = 0, impressionsAfter = 0;
    for (const url of keys) {
        const a = left.get(url), b = right.get(url);
        const missing = !a || !b;
        if (!b) beforeOnly++;
        else if (!a) afterOnly++;
        else common++;
        if (missing && !full) {
            pages.push({ url, a, b, delta: null, missing });
            continue;
        }
        if (missing) imputed.push(url);
        const first = a?.count ?? 0, last = b?.count ?? 0;
        const delta = last - first;
        before += first;
        after += last;
        impressionsBefore += a?.views ?? 0;
        impressionsAfter += b?.views ?? 0;
        if (delta < 0) { loss -= delta; lossPages++; }
        else if (delta > 0) { gain += delta; gainPages++; }
        else flatPages++;
        pages.push({ url, a, b, delta, missing });
    }
    const change = after - before, impressionChange = impressionsAfter - impressionsBefore;
    const rows = pages.filter(p => p.delta !== null).map(p => [p.url, p.delta, p.delta < 0 ? share(-p.delta, loss) : null]);
    if (change !== gain - loss || rows.length !== lossPages + gainPages + flatPages
        || rows.length !== (full ? keys.length : common)) {
        fail('settings', 0, 'settings', 'Баланс кликов не сошёлся. Проверьте исходные отчёты.');
    }
    const totals = rows.length ? { before, after, change, loss, gain, lossPages, gainPages, flatPages, impressionChange } : null;
    const data = { scope: full ? 'full' : 'intersection', common, beforeOnly, afterOnly, imputed, totals, rows };
    return { pages, data };
}

function reportTables(pages, data) {
    const headers = ['URL', 'Изменение кликов', 'Доля потерь', 'Клики до', 'Клики после', 'Показы до', 'Показы после', 'Статус'];
    const full = data.scope === 'full', none = 'Нет данных';
    const shares = new Map(data.rows.map(([url, , fraction]) => [url, fraction]));
    const groups = { loss: [], gain: [], flat: [], only: [] };
    const count = n => n === undefined ? (full ? '0' : none) : num(n);
    const rows = pages.map(page => {
        const { url, a, b, delta, missing } = page, fraction = shares.get(url);
        let status = 'В обоих файлах';
        if (missing) {
            if (full) status = a ? 'Подставлен ноль во втором периоде' : 'Подставлен ноль в первом периоде';
            else status = a ? 'Нет данных второго периода' : 'Нет данных первого периода';
        }
        const row = [url, delta === null ? none : signed(delta),
            fraction ? fraction.replace('.', ',') + ' %' : '—', count(a?.count), count(b?.count), count(a?.views), count(b?.views), status];
        if (missing) groups.only.push(row);
        if (delta !== null) groups[delta < 0 ? 'loss' : delta > 0 ? 'gain' : 'flat'].push({ delta, row });
        return row;
    });
    // Строки уже упорядочены по ключу. Стабильная сортировка сохраняет порядок при равных изменениях.
    const tables = { only: { headers, rows: groups.only } };
    for (const key of ['loss', 'gain', 'flat']) {
        groups[key].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
        tables[key] = { headers, rows: groups[key].map(p => p.row) };
    }
    return { table: { headers, rows }, tables };
}

function calculate(input) {
    const periods = settings(input);
    const files = {
        before: read('beforeRows', input.beforeRows, periods.before.origin),
        after: read('afterRows', input.afterRows, periods.after.origin)
    };
    const checks = coverage(periods, files), full = checks.reasons.length === 0;
    const { pages, data } = compare(files.before.map, files.after.map, full);
    const t = data.totals, metrics = [], advice = [];
    if (t) {
        metrics.push(['Потери', num(t.loss)], ['Прирост', num(t.gain)], ['Сопоставлено страниц', num(data.rows.length)],
            ['Клики до', num(t.before)], ['Клики после', num(t.after)], ['Изменение показов', signed(t.impressionChange)]);
    }
    metrics.push(['В обоих файлах', num(data.common)], ['Только в первом', num(data.beforeOnly)], ['Только во втором', num(data.afterOnly)]);
    if (!full) advice.push('Замените неполную выгрузку. Сверьте независимые итоги по страницам и ограничения экспорта.');
    if (!t) advice.push('Общих адресов нет. Проверьте периоды, фильтры и группировку по страницам.');
    if (t && t.loss === 0) advice.push('На сопоставленных страницах нет потерь. Долю потерь не рассчитываем.');
    if (t && t.loss > 0) advice.push('Начните с первых страниц в разделе «Потери». Доля показывает вклад в сумму потерь до учёта роста. После округления сумма долей может отличаться от 100 %.');
    if (data.beforeOnly || data.afterOnly) advice.push('Если менялись адреса, проверьте перенаправления. Старый и новый адреса считаются разными страницами.');
    advice.push('Сравните спрос, видимость и технические изменения. Разница в кликах сама по себе не указывает причину.');
    const partial = 'Сравниваем только общие страницы. У остальных нет подтверждённых данных за оба периода.';
    return {
        headline: full ? 'Изменение кликов' : 'Изменение на общих страницах',
        value: t ? signed(t.change) : 'Нет данных',
        note: full ? 'Полные отчёты по выбранным фильтрам. Для отсутствующих страниц подтверждены нули.'
            : t ? partial : 'Нет общих страниц для сравнения. Итог по сайту неизвестен.',
        metrics, advice, ...checks, ...reportTables(pages, data), data
    };
}

export default {
    n: 26, id: 'searchDelta', slug: 'poteri-poiskovyh-klikov', name: 'Потери поисковых кликов',
    fields, headers, example, calculate, parse, isExample,
    intro: 'Сравните клики по страницам из двух отчётов одного поискового сервиса. Используйте публичные адреса без личных данных и параметров.',
    method: 'Складываем падения и приросты раздельно. Разница между приростом и потерями даёт изменение числа кликов. Если не подтверждены полнота и смысл отсутствующей строки, учитываем только общие страницы. Доля в потерях относится к сумме всех снижений.'
};
