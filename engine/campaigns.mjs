// Одна модель для браузера и Node.js. Деньги храним в целых копейках.
const headers = {
    costs: ['campaign_id', 'ad_cost', 'team_cost', 'leads'],
    payments: ['payment_id', 'campaign_id', 'paid', 'refund', 'variable']
};
const fields = [
    { id: 'cohortFrom', label: 'Первая дата заявок', type: 'date', value: '2026-11-02' },
    { id: 'cohortTo', label: 'Последняя дата заявок', type: 'date', value: '2026-11-08' },
    { id: 'windowDays', label: 'Дней с даты заявки', type: 'number', min: 1, max: 366, step: 1, value: 30 },
    { id: 'cutoff', label: 'Данные проверены по', type: 'date', value: '2026-12-07' },
    { id: 'comparable', label: 'Правила сравнения одинаковы', type: 'boolean', value: true },
    { id: 'coverageConfirmed', label: 'Все расходы, оплаты и возвраты учтены', type: 'boolean', value: true },
    { id: 'costs', label: 'Расходы', type: 'csv', value: headers.costs.join(';') + '\nC01;6000;1000;30\nC02;4000;1000;40\n' },
    { id: 'payments', label: 'Оплаты', type: 'csv', value: headers.payments.join(';') +
        '\nP01;C01;12000;1000;3000\nP02;C01;5000;0;1500\nP03;C02;7200;200;2500\nP04;C02;2000;2000;0\n' }
];
const example = Object.fromEntries(fields.map(f => [f.id, f.value]));
const names = Object.fromEntries(fields.map(f => [f.id, f.label]));
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const unallocated = 'UNALLOCATED';
const amounts = ['ad_cost', 'team_cost', 'paid', 'refund', 'variable'];
const numeric = s => /^\d{1,32}$/.test(s);

// В сообщениях нет значений из файла. UI получает отдельно адрес ячейки.
function fail(kind, line, field, reason) {
    const part = kind === 'settings' ? (names[field] || 'Настройки')
        : names[kind] + ', строка ' + line + ', поле ' + field;
    throw Object.assign(new Error(part + '. ' + reason), { kind, line, field });
}

function settings(input) {
    const bad = (field, reason) => fail('settings', 0, field, reason);
    if (!input || typeof input !== 'object' || Array.isArray(input)
        || Object.keys(input).some(k => !Object.hasOwn(example, k))) {
        bad('settings', 'Используйте только поля из образца JSON.');
    }
    for (const { id } of fields) {
        if (!Object.hasOwn(input, id)) bad(id, 'Добавьте поле ' + id + '.');
    }
    function day(field) {
        const s = input[field];
        if (typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s)) {
            const t = Date.parse(s + 'T00:00:00Z');
            if (Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === s) return t / 86400000;
        }
        bad(field, 'Укажите существующую дату с 2000 по 2099 год в формате ГГГГ-ММ-ДД.');
    }
    const from = day('cohortFrom'), to = day('cohortTo');
    if (from > to) bad('cohortTo', 'Конец периода должен совпадать с началом или быть позднее.');
    const w = input.windowDays;
    const days = typeof w === 'string' && numeric(w) ? Number(w) : w;
    if (!Number.isInteger(days) || days < 1 || days > 366) bad('windowDays', 'Укажите целое число дней от 1 до 366.');
    const cutoff = day('cutoff');
    for (const id of ['comparable', 'coverageConfirmed']) {
        if (typeof input[id] !== 'boolean') bad(id, 'Задайте true или false.');
    }
    return { mature: cutoff >= to + days - 1, days };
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
            if (row.length >= keys.length - 1) bad(key(), 'Лишний столбец. Проверьте разделители и десятичные запятые.');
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

function cents(text) {
    const [whole, part = ''] = text.split(/[.,]/);
    return Number(whole) * 100 + Number(part.padEnd(2, '0'));
}

function validateRow(kind, row, seen, bad) {
    const keys = headers[kind];
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i], s = row[i];
        if (amounts.includes(key)) {
            if (s.length > 32 || !/^\d+(?:[.,]\d{1,2})?$/.test(s) || cents(s) > 10000000000) {
                bad(key, 'Укажите сумму от 0 до 100 000 000 ₽ без пробелов, до двух знаков после запятой.');
            }
        } else if (key === 'leads') {
            if (!numeric(s) || Number(s) > 1000000) bad(key, 'Укажите целое число от 0 до 1 000 000 без пробелов.');
        } else if (!(kind === 'payments' && key === 'campaign_id' && !s)
            && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(s)) {
            bad(key, 'Нужен код из 1–64 латинских букв, цифр, дефисов и подчёркиваний. Начните с буквы или цифры.');
        }
        if (i === 0 && seen.has(s)) bad(key, 'Код уже встречался в таблице. Проверьте повтор.');
    }
    seen.add(row[0]);
    if (kind === 'costs') {
        if (row[0] === unallocated && Number(row[3]) !== 0) bad('leads', 'Укажите 0 заявок у нераспределённых расходов.');
    } else {
        if (!cents(row[2])) bad('paid', 'Оплата должна быть больше нуля.');
        if (cents(row[3]) > cents(row[2])) bad('refund', 'Возврат не может превышать оплату.');
    }
}

function parse(kind, text) {
    if (!Object.hasOwn(headers, kind)) fail('settings', 0, 'settings', 'Выберите таблицу расходов или оплат.');
    const keys = headers[kind], seen = new Set(), rows = [], lines = [];
    const headerError = 'Нужна строка заголовков ' + keys.join(';') + '.';
    if (typeof text !== 'string' || text.length > 1500000 || new TextEncoder().encode(text).length > 1500000) {
        fail(kind, 1, keys[0], 'Используйте таблицу UTF-8 до 1 500 000 байт.');
    }
    let line = 0, sep;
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
        validateRow(kind, row, seen, bad);
        rows.push(row);
        lines.push(line);
    }
    if (!sep) fail(kind, 1, keys[0], headerError);
    if (kind === 'costs' && !rows.some(row => row[0] !== unallocated)) {
        fail(kind, lines[0] || line, 'campaign_id', 'Добавьте хотя бы одну кампанию с собственным кодом.');
    }
    Object.defineProperty(rows, 'sourceLines', { value: lines });
    return rows;
}

// Для распознавания учебной таблицы не важны разделитель, порядок и формат суммы.
function canonical(kind, rows) {
    return rows.map(row => row.map((s,i) => {
        const field = headers[kind][i];
        return amounts.includes(field) ? cents(s) : field === 'leads' ? Number(s) : s;
    })).sort((a,b) => compare(a[0], b[0]));
}
function isExample(input) {
    try {
        settings(input);
        return ['costs', 'payments'].every(kind => {
            const rows = parse(kind, input[kind]);
            const samples = parse(kind, example[kind]);
            return samples.length === rows.length && JSON.stringify(canonical(kind, rows)) === JSON.stringify(canonical(kind, samples));
        });
    } catch {
        return false;
    }
}

// Округляем один раз. При равной близости двух значений выбираем дальнее от нуля.
function rounded(a, b) {
    const value = (2n * BigInt(a < 0 ? -a : a) + BigInt(b)) / (2n * BigInt(b));
    return a < 0 ? -value : value;
}
function ratio(a, b) {
    if (!b) return null;
    const cents = rounded(BigInt(Math.abs(a)) * 100n, b);
    return (a < 0 && cents ? '-' : '') + String(cents / 100n) + '.' + String(cents % 100n).padStart(2, '0');
}
const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const rub = amount => fmt.format(amount / 100).replace('-', '−') + ' ₽';
const human = s => s.replace('.', ',').replace('-', '−');

function calculate(input) {
    const { mature } = settings(input);
    const costs = parse('costs', input.costs);
    const payments = parse('payments', input.payments);
    const campaigns = new Map(), unlinkedRows = [], rankReasons = [];
    const unlinked = { costCents: 0, marginCents: 0, payments: 0 };
    let totalAd = 0, totalTeam = 0;
    for (const [id, placement, teamCost, leads] of costs) {
        const ad = cents(placement), team = cents(teamCost);
        totalAd += ad;
        totalTeam += team;
        if (id === unallocated) {
            unlinked.costCents = ad + team;
        } else {
            campaigns.set(id, { ad, team, leads: Number(leads), payments: 0, retained: 0, paid: 0, refunds: 0, variable: 0 });
        }
    }
    payments.forEach(([key, id, p, r, v], i) => {
        const paid = cents(p), refund = cents(r), variable = cents(v);
        const record = campaigns.get(id);
        if (record) {
            record.payments++;
            record.retained += Number(paid > refund);
            record.paid += paid;
            record.refunds += refund;
            record.variable += variable;
        } else {
            unlinked.payments++;
            unlinked.marginCents += paid - refund - variable;
            const cause = !id ? 'Пустой код кампании' : id === unallocated ? 'Источник не распределён' : 'Кода нет в расходах';
            unlinkedRows.push([String(payments.sourceLines[i]), key, cause]);
        }
    });

    const rows = [...campaigns.keys()].sort().map(id => {
        const { ad, team, leads, payments, retained, paid, refunds, variable } = campaigns.get(id);
        const cplCents = leads ? Number(rounded(ad, leads)) : null;
        const marginCents = paid - refunds - variable;
        const netCents = marginCents - ad - team;
        return { id, payments, retained, cplCents, marginCents, netCents, perAdRuble: ratio(netCents, ad) };
    });
    const active = rows.filter(row => row.perAdRuble !== null);
    const free = rows.filter(row => row.perAdRuble === null);
    const linked = active.filter(row => row.payments > 0).length;
    const coveragePct = ratio(linked * 100, active.length);
    const knownNetCents = rows.reduce((sum, row) => sum + row.netCents, 0);
    const allNetCents = knownNetCents + unlinked.marginCents - unlinked.costCents;
    if (active.length < 2) rankReasons.push('Для сравнения нужны хотя бы две кампании с расходами на размещение.');
    if (!mature) rankReasons.push('Для последних заявок ещё не прошёл весь срок наблюдения.');
    if (!input.comparable) rankReasons.push('Нужно подтвердить единые правила сравнения.');
    if (!input.coverageConfirmed) rankReasons.push('Нужно подтвердить полноту расходов, оплат, возвратов и переменных затрат.');
    if (unlinked.costCents) rankReasons.push('Часть расходов не распределена по кампаниям.');
    if (unlinked.payments) rankReasons.push('Есть оплаты без связи с кампанией.');
    const rankAllowed = !rankReasons.length;
    const byRatio = (a, b) => compare(
        BigInt(b.netCents) * BigInt(campaigns.get(a.id).ad),
        BigInt(a.netCents) * BigInt(campaigns.get(b.id).ad)
    );
    if (rankAllowed) active.sort((a, b) => byRatio(a, b) || compare(a.id, b.id));
    const order = rankAllowed ? active.map(row => row.id) : [];
    const data = { rankAllowed, order, coveragePct, knownNetCents, unlinked, allNetCents, rows };

    const table = {
        headers: ['Кампания', 'Реклама', 'Команда', 'Заявки', 'Цена заявки', 'Все оплаты', 'Без полного возврата',
            'Поступило', 'Возвраты', 'Переменные затраты', 'До маркетинга', 'После маркетинга', 'На рубль рекламы'],
        rows: [...active, ...free].map(row => {
            const c = campaigns.get(row.id);
            return [
                row.id, rub(c.ad), rub(c.team), String(c.leads),
                row.cplCents === null ? 'Нет данных — нет заявок' : rub(row.cplCents),
                String(c.payments), String(c.retained), rub(c.paid), rub(c.refunds), rub(c.variable),
                rub(row.marginCents), rub(row.netCents),
                row.perAdRuble === null ? 'Нет данных — нет расходов на размещение' : human(row.perAdRuble) + ' ₽'
            ];
        })
    };
    const advice = [];
    if (unlinked.payments) advice.push('Сначала сверьте источник каждой непривязанной оплаты с системой учёта заявок.');
    if (rows.some(r => r.payments && r.cplCents === null)) advice.push('Есть оплаты при нуле заявок. Проверьте коды кампаний и период.');
    if (rows.some(r => r.payments < 3)) advice.push('У части кампаний меньше трёх оплат. Один возврат может существенно изменить результат.');
    if (active.length && !linked) advice.push('Нет связанных оплат. Это возможно и при отсутствии продаж.');
    if (free.length) advice.push('Кампании без расходов на размещение вынесены в конец таблицы и не участвуют в сравнении.');
    if (rankAllowed && active.some((row, i) => i && !byRatio(active[i - 1], row))) {
        advice.push('При равных коэффициентах кампании перечислены по коду. Порядок этих строк не означает преимущества.');
    }
    advice.push('Файлы не подтверждают правильность выбора источника. Возвраты после срока наблюдения могут изменить вывод.');
    return {
        headline: 'Остаток после маркетинга',
        value: rub(knownNetCents),
        note: 'По известным кампаниям, до остальных постоянных расходов. ' +
            (rankAllowed ? 'Порядок учитывает точные значения до округления.' : 'Сравнение приостановлено. Суммы приведены для справки.'),
        metrics: [
            ['Расходы без кампании', rub(unlinked.costCents)],
            ['Доход непривязанных оплат', rub(unlinked.marginCents)],
            ['Итого по обоим файлам', rub(allNetCents)],
            ['Кампании с оплатой среди платных', coveragePct === null ? 'Нет данных — нет платных кампаний'
                : linked + ' из ' + active.length + ' (' + human(coveragePct) + ' %)'],
            ['Всё размещение', rub(totalAd)],
            ['Команда и сервисы', rub(totalTeam)]
        ],
        table, advice, data, unlinkedRows, rankReasons
    };
}

export default {
    n: 24, slug: 'dohod-po-kampaniyam', name: 'Доходность рекламных кампаний',
    fields, headers, calculate, parse, isExample,
    intro: 'Сопоставьте расходы с оплатами за одинаковое число дней с каждой заявки. Подготовьте таблицы без имён и контактов.',
    method: 'Из оплат вычитаем возвраты и переменные затраты, затем расходы на размещение и команду. Делим остаток на расходы на размещение. Это сумма до остальных постоянных затрат бизнеса.\n\nЦена заявки равна расходам на размещение, делённым на число заявок. Коды кампаний должны совпадать в обеих таблицах. Один код оплаты учитываем только один раз. Даты операций и полноту выгрузок проверяет пользователь.'
};
