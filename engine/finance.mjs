// Расчёты для одной группы обращений. В числовых полях деньги задаются в рублях.
const format = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2});
const num = value => format.format(value);
const rub = value => num(value) + ' ₽';
const pct = value => num(value) + '%';
const integer = (id, label, value, min = 0, max = 1000000) => ({id, label, value, min, max, step: 1});
const amount = (id, label, value, min = 0, help = '') => ({id, label, value, min, max: 100000000, step: 0.01, help});
const rate = (id, label, value, min = 0) => ({id, label, value, min, max: 100, step: 0.01});
const inCents = rubles => Math.round(rubles * 100);
const basis = percent => Math.round(percent * 100);

function requireValue(condition, reason, field, row, column) {
    if (condition) return;
    const error = new Error(reason);
    error.field = field;
    if (row != null) Object.assign(error, {row, column});
    throw error;
}

// Внешнее приложение проверяет форму. Модуль для независимого использования
// также проверяет типы и границы, чтобы не выдавать результат при некорректном вводе.
function checked(tool) {
    const compute = tool.calculate;
    return {...tool, calculate(values) {
        for (const field of tool.fields) {
            const value = values?.[field.id];
            if (field.type === 'select') {
                requireValue(Object.hasOwn(field.options, value), 'Выберите значение в поле «' + field.label + '».', field.id);
            } else if (field.type === 'table') {
                requireValue(Array.isArray(value) && value.length && value.length <= 1000,
                    'Вставьте таблицу от 1 до 1 000 строк.', field.id);
                value.forEach((row, i) => requireValue(Array.isArray(row) && row.length === field.columns.length &&
                    row.every(cell => typeof cell === 'string'), 'Проверьте число и формат столбцов в строке ' + (i + 1) + '.', field.id, i, 0));
            } else {
                requireValue(Number.isFinite(value) && value >= field.min && value <= field.max &&
                    (field.step === 1 ? Number.isInteger(value) : inCents(value) / 100 === value),
                    'Проверьте значение в поле «' + field.label + '».', field.id);
            }
        }
        return compute(values);
    }};
}

// Денежные суммы из таблиц разбираем в копейках. Пробелы допускаются в группах тысяч.
function readCents(text, line, column) {
    const raw = text.trim().replace(/[\u00a0\u202f]/g, ' ');
    const value = Number(raw.replaceAll(' ', '').replace(',', '.'));
    requireValue(/^(?:\d+|\d{1,3}(?: \d{3})+)(?:[.,]\d{1,2})?$/.test(raw) && value <= 100000000,
        'В строке ' + line + ' укажите сумму от 0 до 100 000 000 ₽, до двух знаков после запятой.', 'rows', line - 1, column);
    return inCents(value);
}

const leadPrice = {
    n: 1, slug: 'stoimost-zayavki', name: 'Допустимая цена заявки',
    question: 'Сколько можно платить за заявку?',
    summary: 'Определите верхнюю границу расходов на рекламу за одну целевую заявку с учётом оплаты команды и желаемого дохода с заказа.',
    intro: 'Возьмите за один период целевые заявки, по которым уже известен результат. Долю оплат считайте по той же группе.',
    fields: [
        amount('margin', 'Маржинальный доход с заказа, ₽', 12000, 0.01, 'Выручка после вычета переменных затрат, до расходов на маркетинг.'),
        amount('keep', 'Сколько оставить с заказа после маркетинга, ₽', 5000),
        rate('paid', 'Доля оплат из целевых заявок, %', 20),
        amount('fixed', 'Команда и сервисы за период, ₽', 30000),
        integer('leads', 'План по целевым заявкам за период', 100, 1)
    ],
    method: 'Вычтите желаемый остаток из маржинального дохода заказа. Умножьте разницу на долю оплат. Из суммы на одну заявку вычтите стоимость команды и сервисов в расчёте на заявку. Результат округляем вниз до копеек.\n\nМаржинальный доход не равен чистой прибыли. Отложите из него деньги на постоянные расходы бизнеса. Если после оплаты команды лимит исчерпан, даже бесплатные заявки могут не обеспечить нужный остаток.',
    calculate({margin, keep, paid, fixed, leads}) {
        const available = inCents(margin) - inCents(keep);
        const perLead = BigInt(available) * BigInt(basis(paid));
        const budget = perLead * BigInt(leads) - BigInt(inCents(fixed)) * 10000n;
        const ceiling = budget > 0n ? Number(budget / (10000n * BigInt(leads))) / 100 : 0;
        const deficit = Number(-budget) / 1000000;
        return {
            headline: 'Предел на покупку одной заявки',
            value: rub(ceiling),
            note: budget < 0n
                ? 'Даже без оплаты кликов до желаемого остатка за весь период не хватает ' + rub(deficit) + '.'
                : ceiling === 0
                    ? 'На каждый лид остаётся меньше копейки. При этих условиях платный трафик не помещается в смету.'
                    : 'При таком плане заявок на рекламу можно потратить до ' + rub(ceiling * leads) + ' за период.',
            metrics: [
                ['Лимит на заказ', rub(Math.max(0, available) / 100)],
                ['Лимит на заявку до вычета расходов на команду и сервисы', rub(Math.max(0, Number(perLead)) / 1000000)],
                ['Команда на одну заявку', rub(fixed / leads)]
            ],
            advice: [
                keep > margin ? 'Желаемый остаток уже превышает доход с заказа. Пересмотрите цену или переменные расходы.' :
                    'Сопоставьте предел с расходами на клики, делёнными на число целевых заявок без дублей и спама.',
                paid === 0 ? 'Без подтверждённых оплат сначала проверьте сроки закрытия сделок и учёт заказов.' :
                    'Пересчитайте предел для слабого месяца. При меньшем числе заявок доля постоянных затрат на каждую вырастет.'
            ]
        };
    }
};

const estimates = {
    n: 2, slug: 'sravnenie-smet', name: 'Сравнение смет подрядчиков',
    question: 'Какая смета выгоднее через полгода или год?',
    summary: 'Сравните два или три предложения на одинаковый набор работ за 3, 6 и 12 месяцев. Найдите пропуски в сметах.',
    intro: 'Для одной и той же работы используйте одинаковое название во всех сметах. Каждую строку указывайте только один раз в рамках одного периода у подрядчика.',
    fields: [{
        id: 'rows', label: 'Расходы по предложениям', type: 'table',
        columns: ['Подрядчик', 'Статья', 'Период', 'Сумма, ₽'],
        value: 'А;Запуск;разово;60000\nА;Ведение;месяц;30000\nА;Клики;месяц;50000\nБ;Запуск;разово;0\nБ;Ведение;месяц;45000\nБ;Клики;месяц;50000',
        help: 'Периоды «разово» и «месяц». Если услуга уже включена, поставьте 0. Для неизвестной суммы укажите ?. При добавлении третьего подрядчика используйте свои строки.'
    }],
    method: 'Для каждого подрядчика к разовым платежам прибавляем ежемесячные, умноженные на число месяцев. Расчёт начинается с первого месяца работы. Приведите предложения к одной налоговой базе, проверьте лимиты услуг, бюджет на клики, подписки и обязательный срок договора.\n\nНазвания статей сопоставляются без учёта регистра. Если у одного исполнителя нет строки из чужого предложения, сумма по ней неизвестна. Сервис показывает известную часть отдельно. При смене тарифа в течение года сравнивайте периоды по отдельности.',
    calculate({rows}) {
        const providers = new Map(), labels = new Map();
        const key = value => value.trim().replace(/\s+/gu, ' ').toLowerCase();
        rows.forEach(([company, label, period, raw], i) => {
            const id = key(company), item = key(label), term = key(period);
            requireValue(id && item && company.length <= 100 && label.length <= 120,
                'В строке ' + (i + 1) + ' проверьте имя подрядчика и название работы.', 'rows', i, !id || company.length > 100 ? 0 : 1);
            requireValue(['разово', 'месяц', 'ежемесячно'].includes(term),
                'Укажите «разово» или «месяц» в строке ' + (i + 1) + '.', 'rows', i, 2);
            requireValue(providers.has(id) || providers.size < 3,
                'В строке ' + (i + 1) + ' указан четвёртый подрядчик. Сравнивайте до трёх предложений.', 'rows', i, 0);
            if (!providers.has(id)) providers.set(id, {title: company, items: new Map(), once: 0, monthly: 0, unknown: 0});
            if (!labels.has(item)) labels.set(item, label);
            const provider = providers.get(id);
            const part = term === 'разово' ? 'once' : 'monthly';
            if (!provider.items.has(item)) provider.items.set(item, {});
            const entry = provider.items.get(item);
            requireValue(!(part in entry), 'В строке ' + (i + 1) + ' повторяется статья с тем же периодом. Объедините суммы или уточните название.', 'rows', i, 1);
            entry[part] = raw.trim() === '?' || !raw.trim() ? null : readCents(raw, i + 1, 3);
            provider[part] += entry[part] ?? 0;
        });
        requireValue(providers.size === 2 || providers.size === 3, 'Используйте разные названия для двух или трёх подрядчиков.', 'rows', 0, 0);
        const all = [...providers.values()];
        const details = [...labels].map(([item, title]) => [title, ...all.map(p => {
            const entry = p.items.get(item);
            if (!entry || Object.values(entry).includes(null)) p.unknown++;
            if (!entry) return 'Нет строки';
            return Object.entries(entry).map(([term, price]) =>
                (price === null ? '?' : rub(price / 100)) + (term === 'once' ? ' разово' : ' в месяц')).join(' + ');
        })]);
        const missing = all.reduce((sum, p) => sum + p.unknown, 0);
        const price = (p, months) => p.once + months * p.monthly;
        const spread = months => {
            const costs = all.map(p => price(p, months));
            return Math.max(...costs) - Math.min(...costs);
        };
        const cheapest = all.filter(p => price(p, 12) === Math.min(...all.map(q => price(q, 12))));
        return {
            headline: missing ? 'Статей без цены у подрядчиков' : 'Разница между крайними сметами за год',
            value: missing ? num(missing) : rub(spread(12) / 100),
            note: missing ? 'Итоги со знаком «+ ?» учитывают только известные суммы. Сначала уточните пропуски.' :
                'Минимальная сумма за год у ' + cheapest.map(p => '«' + p.title + '»').join(' и ') + '. Проверьте, одинаков ли объём каждой услуги.',
            metrics: all.map(p => [p.title + ' за 12 месяцев', rub(price(p, 12) / 100) + (p.unknown ? ' + ?' : '')]),
            table: {
                columns: ['Срок', ...all.map(p => p.title)],
                rows: [3, 6, 12].map(months => [months + ' мес.', ...all.map(p => rub(price(p, months) / 100) + (p.unknown ? ' + ?' : ''))])
            },
            tables: [{title: 'Состав предложений', columns: ['Статья', ...all.map(p => p.title)], rows: details}],
            advice: [
                missing ? 'Запросите цену по строкам со знаком вопроса. Ноль допустим при подтверждённом включении услуги.' :
                    'Спросите, что входит в запуск и что повторно оплачивается при продлении.',
                'Сравните число кампаний, правок и посадочных страниц. Одинаковое название работы не гарантирует одинаковый объём.'
            ]
        };
    }
};

const missedCalls = {
    n: 3, slug: 'propushchennye-zvonki', name: 'Цена пропущенных звонков',
    question: 'Сколько может вернуть дежурная смена?',
    summary: 'Оцените, сколько маржинального дохода может принести ответ на пропущенные звонки и при каких затратах смена окупится.',
    intro: 'Возьмите уникальные пропущенные обращения за один период. Уберите повторы и спам, а также звонки клиентов, которые сами связались с вами позже.',
    fields: [
        integer('calls', 'Уникальные пропущенные обращения', 50, 1),
        rate('returned', 'Удалось поговорить при перезвоне, %', 40),
        rate('coverage', 'Какую часть оставшихся обращений охватит смена, %', 80),
        rate('low', 'Доля оплат после разговора, нижняя оценка, %', 10),
        rate('high', 'Доля оплат после разговора, верхняя оценка, %', 20),
        amount('margin', 'Маржинальный доход с заказа, ₽', 15000, 0.01)
    ],
    method: 'Из пропущенных обращений исключаем те, по которым состоялся разговор при перезвоне. Оставшееся число умножаем на предполагаемую долю оплат и доход с заказа. Затем учитываем, какую часть этих обращений успеет принять дежурный.\n\nЭто сценарная оценка. Доля оплат по принятым звонкам может отличаться от доли оплат по пропущенным. Используйте сравнимые дни и время суток. Потолок затрат включает всю оплату смены и сопутствующие расходы за тот же период.',
    calculate({calls, returned, coverage, low, high, margin}) {
        requireValue(low <= high, 'Нижняя оценка доли оплат должна быть не больше верхней.', 'low');
        const left = calls * (10000 - basis(returned)) / 10000;
        const covered = left * coverage / 100;
        const range = (a, b) => a === b ? rub(a) : rub(a) + ' – ' + rub(b);
        const potential = count => range(count * low * margin / 100, count * high * margin / 100);
        return {
            headline: 'Предел затрат на смену за период',
            value: potential(covered),
            note: covered && high
                ? 'Для осторожного бюджета ориентируйтесь на ' + rub(covered * low * margin / 100) + '. При равных затратах и доходе запаса на прибыль нет.'
                : 'В этом сценарии смена не добавит маржинального дохода. Проверьте охват и долю оплат.',
            metrics: [
                ['Осталось без разговора', num(left)],
                ['Охват смены, обращений', num(covered)],
                ['Потенциал при полном охвате', potential(left)]
            ],
            table: {
                columns: ['Сценарий', 'Оплачивают', 'Ожидаемые заказы', 'Доход до оплаты смены'],
                rows: [low, high].map((p, i) => [i ? 'Верхняя оценка' : 'Нижняя оценка', pct(p), num(covered * p / 100), rub(covered * p * margin / 100)])
            },
            advice: [
                'Сопоставьте журнал звонков со сделками. Клиента, который уже купил через другой канал, исключите.',
                'Договоритесь о тестовых сменах в часы пропусков. Сравните оплаты за сопоставимые периоды, когда сделки успеют завершиться.'
            ]
        };
    }
};

const stages = ['Обращения', 'Целевые заявки', 'Назначенные встречи', 'Предложения', 'Оплаты'];
const steps = ['Из обращения в целевую заявку', 'Из целевой заявки во встречу', 'Из встречи в предложение', 'Из предложения в оплату'];
const funnel = {
    n: 4, slug: 'voronka-prodazh', name: 'Проверка воронки продаж',
    question: 'Где воронка теряет клиентов и что даст улучшение?',
    summary: 'Сравните переходы между пятью этапами. Выберите один из них и посмотрите, как изменится ожидаемое число оплат.',
    intro: 'Проследите одну группу обращений до конца. В каждом поле укажите, сколько клиентов дошло до этапа, включая тех, кто прошёл дальше.',
    fields: [
        integer('inquiries', stages[0], 200, 1), integer('qualified', stages[1], 120),
        integer('meetings', stages[2], 72), integer('offers', stages[3], 48), integer('paid', stages[4], 12),
        {id: 'step', label: 'Какой переход изменить', type: 'select', options: {...steps}, value: '1'},
        rate('target', 'Новая конверсия выбранного перехода, %', 75)
    ],
    method: 'Делим число клиентов на текущем этапе на число клиентов предыдущего этапа. Для сценария меняем долю одного перехода, сохраняя остальные. Считаем без промежуточного округления, поэтому ожидаемое число оплат может быть дробным.\n\nПодходит для последовательной воронки без пропуска этапов и повторного счёта одного клиента. Самая большая потеря в штуках может приходиться на полезный отсев нецелевых обращений. Причину проверьте по карточкам сделок.',
    calculate({inquiries, qualified, meetings, offers, paid, step, target}) {
        const counts = [inquiries, qualified, meetings, offers, paid];
        const k = Number(step);
        const transitions = steps.map((label, i) => {
            requireValue(counts[i + 1] <= counts[i], '«' + stages[i + 1] + '» не могут превышать предыдущий этап. Проверьте, что взяли одну группу клиентов.',
                ['qualified', 'meetings', 'offers', 'paid'][i]);
            return counts[i] ? counts[i + 1] / counts[i] : null;
        });
        const lost = steps.map((_, i) => counts[i] - counts[i + 1]);
        const mainLoss = lost.indexOf(Math.max(...lost));
        const current = counts[k];
        const after = counts[k + 1];
        const nextCount = current * target / 100;
        const projected = nextCount === 0 ? 0 : k === steps.length - 1 ? nextCount : after ? nextCount * paid / after : null;
        const change = projected === null ? null : projected - paid;
        const rows = steps.map((_, i) => [stages[i + 1], num(counts[i + 1]), num(lost[i]), transitions[i] === null ? 'Нет базы' : pct(transitions[i] * 100),
            i < k ? num(counts[i + 1]) : i === k ? num(nextCount) : after ? num(nextCount * counts[i + 1] / after) : nextCount === 0 ? '0' : 'Нет базы']);
        return {
            headline: 'Ожидаемые оплаты при изменении перехода',
            value: projected === null ? 'Нужны данные' : num(projected),
            note: projected === null ? 'Ни один клиент не прошёл выбранный этап. Данных о следующих переходах пока нет.' :
                !current ? 'На входе выбранного этапа нет клиентов. Для проверки сценария выберите более ранний переход.' :
                steps[k] + ' сейчас переходит ' + pct(transitions[k] * 100) + '. В вашем сценарии этот показатель составит ' + pct(target) + '.',
            metrics: [
                ['Оплаты сейчас', num(paid)],
                ['Изменение оплат', change === null ? 'Нет базы' : (change > 0 ? '+' : '') + num(change)],
                ['Общая конверсия сейчас', pct(100 * paid / inquiries)]
            ],
            table: {columns: ['Этап', 'Дошли', 'Выбыли на переходе', 'Конверсия', 'По сценарию'], rows},
            advice: [
                lost[mainLoss] ? 'Больше всего клиентов выбыло между этапами «' + stages[mainLoss] + '» и «' + stages[mainLoss + 1] +
                    '». Проверьте причины отказа в ' + num(lost[mainLoss]) + ' карточках или возьмите выборку.' : 'Все клиенты дошли до оплаты. Убедитесь, что в исходный список попали и отказавшиеся клиенты.',
                'После изменения процесса проверьте качество клиентов на следующих этапах. Больше встреч может привести к перегрузке менеджеров.'
            ]
        };
    }
};

const report = {
    n: 5, slug: 'proverka-otcheta-agentstva', name: 'Проверка отчёта агентства',
    question: 'Сколько стоит клиент после удаления дублей и возвратов?',
    summary: 'Сверьте цену обращения в рекламном отчёте с полной стоимостью целевой заявки и нового клиента, который сохранил покупку.',
    intro: 'Выберите период привлечения и дождитесь окончания срока возвратов. Каждое обращение исключайте по одной причине, а каждого нового покупателя считайте один раз.',
    fields: [
        amount('ads', 'Расходы на размещение рекламы, ₽', 150000),
        amount('team', 'Подрядчик, сервисы и другие расходы на привлечение, ₽', 50000),
        integer('leads', 'Обращения в отчёте', 200, 1),
        integer('duplicates', 'Лишние строки при повторных обращениях', 20),
        integer('spam', 'Спам и нецелевые среди оставшихся', 30),
        integer('buyers', 'Новые покупатели из целевых обращений', 20),
        integer('returns', 'Из них полностью вернули покупку', 4)
    ],
    method: 'Цена обращения в рекламном кабинете равна расходам на размещение, делённым на все обращения. Для расчёта полной стоимости прибавляем услуги команды и сервисов. Из обращений удаляем повторы и нецелевые заявки. Из числа уникальных новых покупателей исключаем тех, кто вернул все заказы.\n\nСравнивайте одинаковые периоды привлечения и одни и те же рекламные каналы. Частичный возврат влияет на доход с покупателя, но не исключает его из числа клиентов. Разные знаменатели объясняют часть расхождений и сами по себе не доказывают ошибку в отчёте.',
    calculate({ads, team, leads, duplicates, spam, buyers, returns}) {
        const qualified = leads - duplicates - spam;
        requireValue(qualified >= 0, 'Дублей и нецелевых обращений больше, чем строк в отчёте. Проверьте пересечения.', duplicates > leads ? 'duplicates' : 'spam');
        requireValue(buyers <= qualified, 'Покупателей больше, чем целевых заявок. Проверьте, что посчитаны уникальные новые покупатели.', 'buyers');
        requireValue(returns <= buyers, 'Полных возвратов не может быть больше, чем новых покупателей.', 'returns');
        const retained = buyers - returns;
        const cost = ads + team;
        const unit = (sum, count) => count ? rub(sum / count) : 'Нет данных';
        return {
            headline: 'Полные затраты на одного нового клиента',
            value: retained ? unit(cost, retained) : 'Нет клиентов',
            note: retained ? 'Из ' + num(leads) + ' обращений после исключений осталось ' + num(qualified) +
                ' целевых. Покупку сохранили ' + num(retained) + ' из ' + num(buyers) + ' новых покупателей.' :
                'Нет покупателей с сохранённым заказом. Все расходы остаются в отчёте, стоимость привлечения одного клиента пока не определена.',
            metrics: [
                ['Обращение в отчёте', unit(ads, leads)],
                ['Целевая заявка со всеми затратами', unit(cost, qualified)],
                ['Всего потрачено', rub(cost)]
            ],
            table: {
                columns: ['Что считаем', 'Количество', 'Только реклама за единицу', 'Все затраты за единицу'],
                rows: [['Все обращения', leads], ['Целевые заявки', qualified], ['Новые покупатели', buyers], ['Сохранили покупку', retained]]
                    .map(([label, count]) => [label, num(count), unit(ads, count), unit(cost, count)])
            },
            advice: [
                duplicates || spam ? 'Попросите список исключённых обращений с причинами. Проверьте, что дубль, попавший в спам, вычли один раз.' :
                    'Сверьте уникальные обращения в отчёте с журналами звонков и форм.',
                'Сопоставьте идентификаторы покупателей и оплаты после возвратов. Сравнивайте стоимость привлечения с маржинальным доходом за выбранный срок.'
            ]
        };
    }
};

const plan = {
    n: 6, slug: 'byudzhet-ot-plana-prodazh', name: 'Бюджет от плана продаж',
    question: 'Сколько денег на рекламу потребует план продаж?',
    summary: 'Задайте план в оплаченных заказах и две конверсии. Получите ориентир по числу заявок, переходов и бюджету с учётом работы команды.',
    intro: 'Возьмите показатели одной рекламной кампании за сопоставимый период. Считайте долю заявок от оплаченных переходов и долю оплат от этих заявок.',
    fields: [
        integer('orders', 'План оплаченных заказов', 30, 1, 100000),
        rate('paid', 'Из целевых заявок в оплату, %', 25, 0.01),
        rate('conversion', 'Из рекламных переходов в целевую заявку, %', 4, 0.01),
        amount('click', 'Средняя цена перехода, ₽', 60, 0.01),
        amount('fixed', 'Команда и сервисы за период, ₽', 30000)
    ],
    method: 'Разделите план оплат на долю заявок, которые доходят до покупки. Округлите вверх до целых заявок. Затем разделите их на долю переходов в заявку и вновь округлите вверх. Умножьте число переходов на среднюю цену одного и прибавьте фиксированные расходы.\n\nЦена перехода и конверсии могут измениться с ростом объёма. Расчёт помогает проверить план, но не подтверждает наличие нужного спроса или доступность трафика по указанной цене.',
    calculate({orders, paid, conversion, click, fixed}) {
        const leads = Math.ceil(orders * 10000 / basis(paid));
        const visits = Math.ceil(leads * 10000 / basis(conversion));
        const adsCents = visits * inCents(click);
        requireValue(Number.isSafeInteger(adsCents + inCents(fixed)), 'Слишком большой бюджет для расчёта в копейках. Проверьте доли и число заказов.', 'orders');
        const ads = adsCents / 100;
        const total = (adsCents + inCents(fixed)) / 100;
        return {
            headline: 'Бюджет с работой команды',
            value: rub(total),
            note: 'На размещение потребуется около ' + rub(ads) + '. Ещё ' + rub(fixed) + ' уйдёт на команду и сервисы.',
            metrics: [['Целевые заявки', num(leads)], ['Рекламные переходы', num(visits)], ['Все затраты на заказ', rub(total / orders)]],
            table: {
                columns: ['Этап', 'Количество', 'Расход на рекламу за единицу'],
                rows: [['Переходы', visits], ['Заявки', leads], ['Оплаты', orders]].map(([label, count]) => [label, num(count), rub(ads / count)])
            },
            advice: [
                'Сопоставьте план переходов с фактическим объёмом доступного трафика в ваших городах.',
                'Проверьте, сколько заявок менеджеры успеют обработать. Повторите расчёт с конверсией самого слабого сопоставимого месяца.'
            ]
        };
    }
};

const payback = {
    n: 7, slug: 'srok-okupaemosti-privlecheniya', name: 'Срок окупаемости привлечения',
    question: 'Когда покупки клиентов покроют расходы на привлечение?',
    summary: 'Сложите доход от первых и повторных заказов одной группы клиентов по месяцам. Учтите возвраты и проверьте срок окупаемости.',
    intro: 'Выберите одну группу привлечённых клиентов. Внесите месяцы подряд с первого месяца привлечения, в том числе месяцы без дохода. Суммы укажите для всей группы.',
    fields: [{
        id: 'rows', type: 'table', label: 'Показатели по месяцам в рублях',
        columns: ['Месяц', 'Затраты на маркетинг', 'Первые заказы', 'Повторные заказы', 'Потери от возвратов'],
        value: '1;120000;70000;0;5000\n2;5000;10000;30000;2000\n3;5000;0;40000;3000\n4;5000;0;25000;0',
        help: 'По заказам укажите маржинальный доход после переменных затрат, до маркетинга и возвратов. В последнем столбце укажите снижение этого дохода из-за возвратов. В расходы включите и повторную рекламу.'
    }],
    method: 'Ежемесячно складываем маржинальный доход от первых и повторных заказов, вычитаем потери от возвратов и расходы на маркетинг. Первое покрытие расходов наступает, когда накопленный результат достигает нуля после начала затрат. Если затем баланс падает ниже нуля, отмечаем это отдельно.\n\nУчитывайте только заказы одной группы клиентов. Не вычитайте возвраты дважды. Результат описывает покрытие расходов на маркетинг в пределах указанных месяцев, без прогноза будущих покупок и без учёта отсрочек платежа.',
    calculate({rows}) {
        let spent = 0, income = 0, returned = 0, first = null, latest = null, fellBack = false;
        const history = rows.map(([month, ...costs], index) => {
            const n = index + 1;
            requireValue(/^\d+$/.test(month.trim()) && Number(month) === n,
                'В строке ' + n + ' ожидается месяц ' + n + '. Начните с 1 и не пропускайте месяцы.', 'rows', index, 0);
            const [expense, initial, repeat, losses] = costs.map((value, i) => readCents(value, n, i + 1));
            const net = initial + repeat - losses;
            spent += expense;
            income += net;
            returned += losses;
            const balance = income - spent;
            if (spent > 0 && balance >= 0) {
                first ??= n;
                latest ??= n;
            } else if (first !== null) {
                fellBack = true;
                latest = null;
            }
            return [num(n), rub(expense / 100), rub(net / 100), rub((net - expense) / 100), rub(balance / 100)];
        });
        requireValue(spent > 0, 'Укажите расходы на привлечение хотя бы в одном месяце.', 'rows', 0, 1);
        const deficit = (spent - income) / 100;
        const note = fellBack
            ? 'После первого покрытия баланс снова стал отрицательным. ' + (latest ? 'Повторный выход в плюс или в ноль с месяца № ' + latest + '.' :
                'На конец периода не хватает ' + rub(deficit) + '.')
            : first ? 'До конца указанного периода накопленный результат больше не опускался ниже нуля.' :
                'К концу выбранного периода до покрытия затрат не хватает ' + rub(deficit) + '.';
        return {
            headline: 'Первое покрытие расходов',
            value: first ? first + '-й месяц' : 'Пока не покрыты',
            note,
            metrics: [
                ['Затраты на маркетинг', rub(spent / 100)],
                ['Потери от возвратов', rub(returned / 100)],
                ['Итог за период', rub((income - spent) / 100)]
            ],
            table: {columns: ['Месяц', 'Маркетинг', 'Доход после возвратов', 'За месяц', 'Накоплено'], rows: history},
            advice: [
                'Проверьте, что повторные покупки относятся к исходной группе, а возвраты учтены по потерянному маржинальному доходу.',
                'Сравните группы за одинаковое число месяцев. Новые клиенты могли ещё не успеть оформить повторный заказ.'
            ]
        };
    }
};

export default [leadPrice, estimates, missedCalls, funnel, report, plan, payback].map(checked);
