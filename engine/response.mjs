// Все метки в одной зоне с неизменным смещением. Считаем по локальной
// шкале, без преобразования в часовой пояс компьютера.
const headers = {
    leads: ['lead_id', 'channel', 'arrived_at', 'first_human_at', 'auto_at'],
    hours: ['day', 'start', 'end']
};
const fields = [
    { id: 'mode', label: 'Режим', type: 'select', options: [['work', 'По графику'], ['calendar', 'Без графика']], value: 'work' },
    { id: 'utcOffset', label: 'Смещение от UTC', type: 'text', value: '+03:00' },
    { id: 'cutoff', label: 'Момент среза', type: 'text', value: '2026-12-14T10:10:00+03:00' },
    { id: 'targetMinutes', label: 'Срок ответа в минутах', type: 'number', min: 1, max: 1440, step: 1, value: 15 },
    { id: 'leads', label: 'Заявки', type: 'csv', value: headers.leads.join(';') +
        '\nL01;WEB;2026-12-11T17:55:00+03:00;2026-12-14T09:10:00+03:00;' +
        '\nL02;CHAT;2026-12-11T19:00:00+03:00;2026-12-14T09:02:00+03:00;' +
        '\nL03;WEB;2026-12-12T14:00:00+03:00;2026-12-14T09:16:00+03:00;' +
        '\nL04;CHAT;2026-12-14T09:40:00+03:00;;2026-12-14T09:41:00+03:00' +
        '\nL05;WEB;2026-12-14T10:00:00+03:00;2026-12-14T10:15:00+03:00;' +
        '\nL06;CHAT;2026-12-14T09:00:00+03:00;2026-12-14T09:05:00+03:00;' +
        '\nL07;WEB;2026-12-14T09:15:00+03:00;2026-12-14T09:40:00+03:00;' +
        '\nL08;CHAT;2026-12-14T09:55:00+03:00;;\n' },
    { id: 'hours', label: 'График', type: 'csv', value: headers.hours.join(';') +
        '\n1;09:00;18:00\n2;09:00;18:00\n3;09:00;18:00\n4;09:00;18:00\n5;09:00;18:00\n' }
];
const example = Object.fromEntries(fields.map(f => [f.id, f.value]));
const names = Object.fromEntries(fields.map(f => [f.id, f.label]));
const dayLength = 86400;
const dayOf = t => Math.floor(t / dayLength);
const weekday = d => String((d + 3) % 7 + 1);
const weekly = key => /^[1-7]$/.test(key);
const isOffset = s => typeof s === 'string' && /^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(s) && s !== '-00:00';
const isTime = s => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
const clock = s => Number(s.slice(0, 2)) * 3600 + Number(s.slice(3, 5)) * 60;

function fail(kind, line, field, reason) {
    const part = kind === 'settings' ? (names[field] || 'Настройки')
        : names[kind] + ', строка ' + line + ', поле ' + field;
    throw Object.assign(new Error(part + '. ' + reason), { kind, line, field });
}

function day(s, bad, key) {
    if (/^20\d\d-\d\d-\d\d$/.test(s)) {
        const ms = Date.parse(s + 'T00:00:00Z');
        if (Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s) return ms / 86400000;
    }
    bad(key, 'Укажите существующую дату с 2000 по 2099 год в формате ГГГГ-ММ-ДД.');
}

function timestamp(s, offset, bad, key) {
    if (typeof s !== 'string' || s.length !== 25 || s[10] !== 'T' || !isTime(s.slice(11, 16))
        || !/^:[0-5]\d$/.test(s.slice(16, 19)) || !isOffset(s.slice(19))) {
        bad(key, 'Укажите дату, время с секундами и смещение, например 2026-12-14T09:00:00+03:00.');
    }
    if (offset !== undefined && s.slice(19) !== offset) bad(key, 'Проверьте единое смещение от UTC во всех датах и настройках.');
    return day(s.slice(0, 10), bad, key) * dayLength + clock(s.slice(11, 16)) + Number(s.slice(17, 19));
}

function settings(input) {
    const bad = (field, reason) => fail('settings', 0, field, reason);
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !Object.hasOwn(example, k))) {
        bad('settings', 'Используйте только поля из образца JSON.');
    }
    const work = input.mode === 'work';
    if (!work && input.mode !== 'calendar') bad('mode', 'Выберите режим work или calendar.');
    for (const { id } of fields) {
        if (!work && id === 'hours') {
            if (Object.hasOwn(input, id)) bad(id, 'В календарном режиме уберите поле hours из JSON.');
        } else if (!Object.hasOwn(input, id)) bad(id, 'Добавьте поле ' + id + '.');
    }
    if (!isOffset(input.utcOffset)) bad('utcOffset', 'Нужно смещение от −14:00 до +14:00. Для нуля укажите +00:00.');
    const stop = timestamp(input.cutoff, input.utcOffset, bad, 'cutoff');
    const raw = input.targetMinutes;
    const minutes = typeof raw === 'string' && /^\d{1,32}$/.test(raw) ? Number(raw) : raw;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) bad('targetMinutes', 'Укажите целое число минут от 1 до 1 440.');
    return { work, stop, limit: minutes * 60 };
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

function lead([id, channel, arrival, human, auto], seen, offset, stop, bad) {
    for (const [key, value] of [['lead_id', id], ['channel', channel]]) {
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value)) {
            bad(key, 'Нужен код из 1–64 латинских букв, цифр, дефисов и подчёркиваний. Начните с буквы или цифры.');
        }
    }
    if (seen.has(id)) bad('lead_id', 'Код заявки уже встречался. Уберите повтор.');
    seen.add(id);
    const from = timestamp(arrival, offset, bad, 'arrived_at');
    if (stop !== undefined && (from > stop || stop - from > 366 * dayLength)) {
        bad('arrived_at', 'Поступление должно быть не позже среза и не более чем за 366 суток до него.');
    }
    function responseTime(s, field) {
        if (!s) return null;
        const t = timestamp(s, arrival.slice(19), bad, field);
        if (t < from) bad(field, 'Время ответа не может быть раньше поступления заявки.');
        return t;
    }
    return {
        id, channel, hour: arrival.slice(11, 13), from,
        reply: responseTime(human, 'first_human_at'), bot: responseTime(auto, 'auto_at')
    };
}

// Ключи недельного графика — строки «1»…«7», исключения — номера дней (числа).
// Наличие пустого массива означает, что дата явно закрыта.
function addShift([d, start, end], plan, line, bad) {
    const key = weekly(d) ? d : day(d, bad, 'day');
    if (start === '-' && end === '-') {
        if (weekly(d)) bad('day', 'Для выходного по умолчанию удалите строку. Закрыть можно только конкретную дату.');
        if (plan.has(key)) bad('day', 'Выходной должен быть единственной строкой на эту дату.');
        plan.set(key, []);
        return;
    }
    if (!isTime(start)) bad('start', 'Укажите начало в формате ЧЧ:ММ от 00:00 до 23:59.');
    if (!isTime(end) && end !== '24:00') bad('end', 'Укажите конец в формате ЧЧ:ММ от 00:00 до 24:00.');
    if (start >= end) bad('end', 'Конец должен быть позже начала. Смену через полночь разделите на два дня.');
    if (!plan.has(key)) plan.set(key, []);
    else if (!plan.get(key).length) bad('day', 'Уберите смену или отмените выходной на эту дату.');
    plan.get(key).push({ a: clock(start), b: clock(end), line, label: start + '–' + end });
}

function prepare(plan, line) {
    if (![...plan.keys()].some(key => typeof key === 'string')) {
        fail('hours', line, 'day', 'Нужна хотя бы одна недельная смена. Укажите день недели от 1 до 7.');
    }
    for (const shifts of plan.values()) {
        shifts.sort((left, right) => left.a - right.a);
        let accumulated = 0, previous;
        for (const interval of shifts) {
            if (previous && previous.b > interval.a) {
                fail('hours', Math.max(previous.line, interval.line), 'start', 'Смены пересекаются. Сверьте начало и конец.');
            }
            interval.before = accumulated;
            accumulated += interval.b - interval.a;
            previous = interval;
        }
    }
}

function read(kind, text, settings = {}) {
    if (!Object.hasOwn(headers, kind)) fail('settings', 0, 'settings', 'Выберите таблицу заявок или графика.');
    const keys = headers[kind], seen = new Set(), rows = [], lines = [];
    const headerError = 'Нужна строка заголовков ' + keys.join(';') + '.';
    if (typeof text !== 'string' || text.length > 1500000 || new TextEncoder().encode(text).length > 1500000) {
        fail(kind, 1, keys[0], 'Используйте таблицу UTF-8 до 1 500 000 байт.');
    }
    const plan = new Map(), events = [];
    let line = 0, sep, offset = settings.offset;
    for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        line++;
        const bad = (key, reason) => fail(kind, line, key, reason);
        if (/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\p{Cf}\p{Zl}\p{Zp}]/u.test(raw)) {
            bad(keys[0], 'Уберите управляющие и невидимые символы.');
        }
        if (!raw.trim() && !raw.includes('\t')) continue;
        if (!sep) {
            const options = [';', '\t', ','].filter(c => raw.includes(c));
            if (options.length !== 1) bad(keys[0], headerError);
            sep = options[0];
            const labels = splitLine(raw, sep, keys, bad);
            keys.forEach((key, i) => { if (labels[i] !== key) bad(key, headerError); });
            continue;
        }
        if (rows.length === 10000) bad(keys[0], 'Оставьте не более 10 000 записей.');
        if (sep !== '\t' && raw.includes('\t')) bad(keys[0], 'Не смешивайте разные разделители.');
        const row = splitLine(raw, sep, keys, bad);
        if (keys.every((k, i) => k === row[i])) bad(keys[0], 'Уберите повторный заголовок.');
        if (kind === 'hours') addShift(row, plan, line, bad);
        else {
            events.push(lead(row, seen, offset, settings.stop, bad));
            offset ??= row[2].slice(19);
        }
        rows.push(row);
        lines.push(line);
    }
    if (!sep) fail(kind, 1, keys[0], headerError);
    if (!rows.length) fail(kind, 1, keys[0], 'Добавьте хотя бы одну строку данных после заголовка.');
    if (kind === 'hours') prepare(plan, lines[0]);
    Object.defineProperty(rows, 'sourceLines', { value: lines });
    return { rows, plan, events };
}

function parse(kind, text) {
    return read(kind, text).rows;
}

function describeHours(text) {
    const { plan } = read('hours', text);
    const label = key => (plan.get(key) || []).map(shift => shift.label).join(', ') || 'выходной';
    const week = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((day, index) => day + ' ' + label(String(index + 1)));
    const exceptions = [...plan.keys()].filter(key => typeof key === 'number').sort((a, b) => a - b)
        .map(key => new Date(key * 86400000).toISOString().slice(0, 10) + ' ' + label(key));
    return week.join(' · ') + '. ' + (exceptions.length ? 'Замены по датам. ' + exceptions.join(' · ') + '.' : 'Исключений нет.');
}

// Эксперименты с графиком и нормативом на учебных заявках остаются примером.
const canonical = rows => rows.map(row => row.join(';')).sort().join('\n');
const sampleLeads = canonical(parse('leads', example.leads));
function isExample(input) {
    try {
        return canonical(parse('leads', input.leads)) === sampleLeads;
    } catch {
        return false;
    }
}

// Два уровня накопленных сумм. До начала дня — сумма всех прошлых смен,
// внутри дня — сумма до найденной смены плюс её отработанная часть.
// Повторяющиеся дни используют один набор смен. Время на точку O(log смен в дне).
function workClock(plan, events, stop) {
    const first = dayOf(events.reduce((min, lead) => Math.min(min, lead.from), stop));
    const days = [];
    let total = 0;
    for (let d = first; d <= dayOf(stop); d++) {
        const shifts = plan.get(d) ?? plan.get(weekday(d)) ?? [];
        days.push({ total, shifts });
        const last = shifts.at(-1);
        if (last) total += last.before + last.b - last.a;
    }
    return t => {
        const { total, shifts } = days[dayOf(t) - first];
        const second = t % dayLength;
        let left = 0, right = shifts.length;
        while (left < right) {
            const mid = Math.floor((left + right) / 2);
            if (shifts[mid].a <= second) left = mid + 1;
            else right = mid;
        }
        if (!left) return total;
        const shift = shifts[left - 1];
        return total + shift.before + Math.min(second, shift.b) - shift.a;
    };
}

// Точное округление к сотым в неотрицательных отношениях. Медиану в полсекунды
// передаём в целых полусекундах.
function decimal(x, y) {
    if (!y) return null;
    const scaled = (200n * BigInt(x) + BigInt(y)) / (2n * BigInt(y));
    return String(scaled / 100n) + '.' + String(scaled % 100n).padStart(2, '0');
}

function summary(items, work) {
    const seconds = items.filter(r => r.answered).map(r => r.sec).sort((a, b) => a - b);
    const n = items.length, answered = seconds.length;
    const medianSec = answered ? (seconds[Math.floor((answered - 1) / 2)] + seconds[Math.floor(answered / 2)]) / 2 : null;
    const p90Sec = answered ? seconds[Math.ceil(9 * answered / 10) - 1] : null;
    if (!work) return { n, answered, open: n - answered, onTimePct: null, latePct: null, medianSec, p90Sec };
    const counts = { onTime: 0, lateAnswered: 0, lateOpen: 0, pending: 0 };
    for (const item of items) counts[item.status]++;
    const onTimePct = decimal(counts.onTime * 100, n - counts.pending);
    const latePct = decimal((counts.lateAnswered + counts.lateOpen) * 100, n - counts.pending);
    return { n, ...counts, onTimePct, latePct, medianSec, p90Sec };
}

function group(items, key, work) {
    const bins = new Map();
    for (const item of items) {
        if (!bins.has(item[key])) bins.set(item[key], []);
        bins.get(item[key]).push(item);
    }
    return [...bins.keys()].sort().map(k => [k, summary(bins.get(k), work)]);
}

const labels = {
    onTime: 'Ответили в срок', lateAnswered: 'Ответили поздно', lateOpen: 'Без ответа, срок прошёл',
    pending: 'Ещё есть время', answered: 'Ответили', open: 'Без ответа'
};
const pct = rate => rate === null ? 'Нет данных' : rate.replace('.', ',') + ' %';
const minutes = s => decimal(s * 2, 120).replace('.', ',') + ' мин';
const duration = s => s === null ? 'Нет данных — нет ответов' : minutes(s) + ' (' + String(s).replace('.', ',') + ' с)';

function tables(work, channels, hours, items) {
    function groupTable(label, groups) {
        const cols = work
            ? ['Оценено', 'В срок', 'Ещё есть время', 'Ответили поздно', 'Просрочено без ответа', 'Всего просрочено', 'Доля просрочек']
            : ['Ответили', 'Без ответа'];
        return {
            headers: [label, 'Принято', ...cols, 'Медиана', '90-й процентиль'],
            rows: groups.map(([k, s]) => {
                const details = work
                    ? [s.n - s.pending, s.onTime, s.pending, s.lateAnswered, s.lateOpen, s.lateAnswered + s.lateOpen,
                        s.latePct === null ? 'Нет данных — все ещё ждут в пределах срока' : pct(s.latePct)]
                    : [s.answered, s.open];
                return [k, s.n, ...details, duration(s.medianSec), duration(s.p90Sec)].map(String);
            })
        };
    }
    return {
        channels: groupTable('Канал', channels),
        hours: groupTable('Час поступления', hours),
        rows: {
            headers: ['Заявка', 'Канал', 'Час поступления', 'Ожидание', 'Секунды', 'Статус', 'Только автоответ'],
            rows: items.map(r => [r.id, r.channel, r.hour, minutes(r.sec), String(r.sec), labels[r.status], r.autoOnly ? 'Да' : 'Нет'])
        }
    };
}

function calculate(input) {
    const { work, stop, limit } = settings(input);
    const { events } = read('leads', input.leads, { offset: input.utcOffset, stop });
    const elapsed = work ? workClock(read('hours', input.hours).plan, events, stop) : t => t;
    let autoOnly = 0, later = 0;
    const items = events.map(({ id, channel, hour, from, reply, bot }) => {
        const answered = reply !== null && reply <= stop;
        const automated = !answered && bot !== null && bot <= stop;
        if (automated) autoOnly++;
        if (reply !== null && !answered) later++;
        const sec = elapsed(answered ? reply : stop) - elapsed(from);
        const late = sec > limit;
        const status = work ? (answered ? (late ? 'lateAnswered' : 'onTime') : (late ? 'lateOpen' : 'pending'))
            : (answered ? 'answered' : 'open');
        return { id, channel, hour, answered, sec, status, autoOnly: automated };
    });

    const s = summary(items, work);
    const channels = group(items, 'channel', work), hours = group(items, 'hour', work);
    const data = {
        mode: input.mode, autoOnly, later, summary: s, channels: Object.fromEntries(channels),
        hours: hours.map(([key, r]) => [key, r.n, work ? r.n - r.pending : null, work ? r.lateAnswered + r.lateOpen : null, r.latePct]),
        rows: items.map(r => [r.id, r.sec, r.status])
    };
    const detail = tables(work, channels, hours, items);
    const answered = work ? s.onTime + s.lateAnswered : s.answered;
    const advice = [];
    if (answered < s.n) advice.push('Сначала откройте очередь в CRM и проверьте, кому всё ещё нужен ответ сотрудника.');
    if (autoOnly) advice.push('Автоответ подтверждает получение заявки. Клиент ещё ждёт разговора с человеком.');
    if (later) advice.push('Ответы после среза видны в выгрузке. На момент проверки эти заявки оставались открытыми.');
    if (answered > 0 && answered < 10) advice.push('При числе ответов от 1 до 9 значение 90-го процентиля совпадает с максимальным ожиданием среди получивших ответ.');
    advice.push('В группах с малым числом заявок одна задержка заметно меняет картину. По этой сводке нельзя сравнивать сотрудников.');
    const metrics = work ? [
        ['Ещё есть время', s.pending], ['Ответили поздно', s.lateAnswered], ['Без ответа, срок прошёл', s.lateOpen],
        ['Доля просрочек', s.latePct === null ? 'Нет данных — срок ещё не истёк' : pct(s.latePct)]
    ] : [['Без ответа', s.open]];
    metrics.push(['Медиана', duration(s.medianSec)], ['90-й процентиль', duration(s.p90Sec)],
        ['Всего принято', s.n], ['Ответили', answered], ['Только автоответ', autoOnly], ['Ответили после среза', later]);
    return {
        headline: work ? 'Ответили в срок' : 'Сколько ждали ответа',
        value: work ? (s.onTimePct === null ? 'Нет данных' : s.onTime + ' из ' + (s.n - s.pending) + ' (' + pct(s.onTimePct) + ')')
            : duration(s.medianSec),
        note: work ? (s.onTimePct === null ? 'Все заявки пока ждут ответа в пределах срока.'
            : 'В доле учитываем все ответы и открытые заявки, по которым срок уже истёк. Медиану и 90-й процентиль считаем только по ответам.')
            : 'Медиана по ответам в календарном времени. Без графика нельзя проверить соблюдение срока.',
        metrics: metrics.map(([k, v]) => [k, String(v)]),
        table: detail.channels, tables: detail, advice, data
    };
}

export default {
    n: 25, slug: 'srok-pervogo-otveta', name: 'Скорость ответа клиентам',
    fields, headers, calculate, parse, isExample, describeHours,
    intro: 'Сверьте первый ответ сотрудника с рабочим графиком. Замените имена, контакты и названия каналов условными кодами.',
    method: 'От поступления до ответа или момента среза складываем секунды внутри рабочих смен. Автоответы не завершают ожидание. В долю ответов в срок включаем все заявки, кроме тех, по которым ещё можно успеть.\n\nМедиана делит упорядоченные времена ответов пополам. Для 90-го процентиля берём позицию 0,9 × число ответов с округлением вверх. Заявки без ответа в эти две метрики не входят. Без графика считаем полное время ожидания без оценки просрочек.'
};
