// Модели работают с данными одной выборки. Суммы вводятся в рублях, доли в процентах.
const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const num = value => format.format(value);
const rub = value => num(value) + ' ₽';
const pct = (part, total) => total ? num(100 * part / total) + ' %' : 'Нет базы';
const unit = (cost, count) => count ? rub(cost / count) : 'Нет данных';
const amount = (id, label, value, min = 0, max = 100000000, step = 0.01) =>
    ({ id, type: 'number', label, value, min, max, step });
const count = (id, label, value, min = 0, max = 1000000) => amount(id, label, value, min, max, 1);
const share = (id, label, value, min = 0) => amount(id, label, value, min, 100);
const text = (id, label, value, optional = false, type = 'text') => ({ id, label, type, value, optional });
function check(condition, message, field, row, column) {
    if (condition) return;
    const error = new Error(message);
    error.field = field;
    if (row != null) Object.assign(error, {row, column});
    throw error;
}
const normal = s => s.toLowerCase().trim().replace(/ё/g, 'е').replace(/\s+/g, ' ');

function numericCell(cell, label, row, column, whole = true) {
    const value = cell.trim().replace(/(\d)[\u00a0\u202f ](?=\d{3}(?:\D|$))/g, '$1').replace(',', '.');
    check((whole ? /^\d+$/ : /^\d+(?:\.\d{1,2})?$/).test(value) && Number(value) <= 1e8,
        'Строка ' + row + '. В столбце «' + label + '» укажите ' +
        (whole ? 'целое число' : 'сумму в рублях') + ' от 0 до 100 млн.', 'rows', row - 1, column);
    return Number(value);
}

// Время и ставка заданы с точностью до сотых, доля — в сотых процента.
// Округляем эффект за месяц один раз, половину копейки — от нуля.
const hundredths = value => Math.round(value * 100);
function savingsCents(time, unitsPerHour, rate, percent) {
    const numerator = BigInt(Math.abs(time)) * BigInt(hundredths(rate)) * BigInt(hundredths(percent));
    const denominator = BigInt(unitsPerHour) * 10000n;
    const rounded = Number((numerator + denominator / 2n) / denominator);
    return time < 0 && rounded ? -rounded : rounded;
}

function payback(cost, benefitCents) {
    if (benefitCents <= 0) return 'Не окупается';
    if (cost === 0) return 'Без вложений';
    return num(Math.ceil(hundredths(cost) / benefitCents)) + ' мес.';
}

const visit = {
    n: 8, slug: 'stoimost-sostoyavshegosya-vizita', name: 'Стоимость состоявшегося визита',
    question: 'Во сколько обходится первый визит клиента?',
    summary: 'Сопоставьте стоимость записи, состоявшегося визита и первого посещения. Учитывайте отмены, переносы и повторные визиты.',
    intro: 'Возьмите расходы и уникальные записи из одного канала. Каждую запись отнесите к одному итоговому статусу.',
    fields: [
        amount('spend', 'Расходы на привлечение, ₽', 90000),
        count('booked', 'Уникальные записи', 100, 1),
        count('cancelled', 'Отменены', 10),
        count('pending', 'Перенесены, итог пока неизвестен', 8),
        count('absent', 'Клиент не пришёл', 7),
        count('repeat', 'Повторные визиты среди состоявшихся', 15)
    ],
    method: 'Из записей вычитаем отмены, переносы без итога и неявки. Если клиент пришёл после переноса, учитываем визит один раз. Из состоявшихся вычитаем повторные визиты. Делим расходы по очереди на число записей, всех посещений и первых визитов.\n\nЭто три способа оценить один бюджет. Стоимость первого посещения включает весь расход канала, даже если часть рекламы работала на возврат клиентов.',
    calculate(v) {
        const done = v.booked - v.cancelled - v.pending - v.absent;
        check(done >= 0, 'Сумма отмен, переносов и неявок превышает число записей. Уберите пересечения.',
            v.cancelled > v.booked ? 'cancelled' : v.cancelled + v.pending > v.booked ? 'pending' : 'absent');
        check(v.repeat <= done, 'Повторных посещений больше, чем состоявшихся. Сверьте статусы.', 'repeat');
        const first = done - v.repeat;
        return {
            headline: 'Расходы на один первый визит', value: unit(v.spend, first),
            note: 'Всего записей за период ' + num(v.booked) + '. Состоялось визитов ' + num(done) + ', из них первых ' + num(first) + '.',
            metrics: [['За запись', unit(v.spend, v.booked)], ['За любой визит', unit(v.spend, done)], ['Доля повторных', pct(v.repeat, done)]],
            table: { columns: ['Показатель', 'Количество', 'Доля всех записей'], rows:
                [['Первые визиты', first], ['Повторные', v.repeat], ['Отмены', v.cancelled], ['Переносы без итога', v.pending], ['Неявки', v.absent]]
                    .map(([label, n]) => [label, num(n), pct(n, v.booked)]) },
            advice: [
                v.pending ? 'Повторите расчёт после перенесённых приёмов. До этого цена визита предварительная.' : 'Сравните с прошлым периодом по тому же каналу и сроку ожидания визита.',
                first ? 'Сопоставьте цену первого визита с доходом после затрат на обслуживание.' : 'Проверьте, есть ли первичные приёмы и правильно ли отмечены постоянные клиенты.'
            ]
        };
    }
};

const location = {
    n: 9, slug: 'zayavki-iz-chuzhih-gorodov', name: 'Расходы вне зоны обслуживания',
    question: 'Сколько рекламы приходится на чужие города?',
    summary: 'Сравните затраты, заявки и заказы по городам. Найдите регионы за пределами зоны обслуживания, в которых не было продаж.',
    intro: 'Выгрузите расходы, заявки и заказы за один период. Используйте один признак географии в каждой строке.',
    fields: [
        text('zone', 'Города обслуживания через запятую', 'Ростов-на-Дону, Батайск'),
        { id: 'rows', label: 'Результаты по городам', type: 'table', columns: ['Город', 'Расходы', 'Заявки', 'Заказы'],
            value: 'Ростов-на-Дону;50000;60;12\nБатайск;20000;22;4\nАзов;10000;8;1\nКраснодар;20000;12;0',
            help: 'Одна строка на город. Для неизвестного города укажите «?». Считайте максимум один заказ на заявку.' }
    ],
    method: 'Сравниваем названия городов со списком обслуживания без учёта регистра и различия «е» и «ё». Неизвестную географию показываем отдельно. Доли считаем от всех расходов.\n\nРасходы вне зоны без заказов требуют проверки. Клиент мог заказать доставку в другой город или ещё не оплатить товар. Сверьте место оказания услуги и дату оплаты.',
    calculate({zone, rows}) {
        const service = new Set(zone.split(/[,;\n]/).map(normal).filter(Boolean));
        check(service.size && !service.has('?'), 'Укажите города обслуживания. Вопросительный знак оставьте для таблицы.', 'zone');
        check(rows.length > 0, 'Добавьте хотя бы один город.', 'rows');
        let total = 0, outside = 0, unused = 0, unknown = 0, orders = 0;
        const seen = new Set();
        const details = rows.map(([city, cost, leads, sales], i) => {
            const key = normal(city);
            check(key && !seen.has(key), 'Строка ' + (i+1) + '. Заполните город и объедините повторные строки по одному городу.', 'rows', i, 0);
            seen.add(key);
            const spent = Math.round(numericCell(cost, 'Расходы', i+1, 1, false) * 100);
            const all = numericCell(leads, 'Заявки', i+1, 2);
            const bought = numericCell(sales, 'Заказы', i+1, 3);
            check(bought <= all, 'Строка ' + (i+1) + '. Заказов больше, чем заявок.', 'rows', i, 3);
            total += spent;
            const missing = key === '?';
            if (missing) unknown += spent;
            else if (!service.has(key)) {
                outside += spent;
                orders += bought;
                if (!bought) unused += spent;
            }
            return [city, missing ? 'Уточнить' : service.has(key) ? 'В зоне' : 'Вне зоны', rub(spent / 100), num(all), num(bought)];
        });
        return {
            headline: 'Доля бюджета вне зоны', value: pct(outside, total),
            note: 'За пределами зоны потратили ' + rub(outside/100) + '. Из этих городов получили заказов за период - ' + num(orders) + '.',
            metrics: [['Весь бюджет', rub(total/100)], ['Вне зоны без продаж', rub(unused/100)], ['Доля без продаж вне зоны от всего бюджета', pct(unused, total)], ['Без географии', rub(unknown/100)]],
            table: {columns: ['Город', 'Зона', 'Расходы', 'Заявки', 'Заказы'], rows: details},
            advice: [
                unused ? 'Сначала проверьте строки за пределами зоны с расходами и без продаж. Сверьте настройки показов и реальные адреса заказов.' : 'Проверьте, совпадают ли названия городов в отчёте и в списке обслуживания.',
                unknown ? 'Уточните географию строк со знаком вопроса. Пока они не входят в расходы за пределами зоны.' : 'Проверьте маржу заказов с доставкой до отключения городов.'
            ]
        };
    }
};

const crm = {
    n: 10, slug: 'okupaemost-crm', name: 'Окупаемость CRM',
    question: 'За сколько месяцев окупится внедрение CRM?',
    summary: 'Сопоставьте стоимость внедрения, лицензий и поддержки с экономией времени, которую действительно можно перевести в деньги.',
    intro: 'Посчитайте время, которое вся команда перестанет тратить на ручные операции в течение месяца.',
    fields: [
        amount('cost', 'Внедрение и обучение, ₽', 180000),
        count('seats', 'Платные пользователи', 5, 0, 10000),
        amount('license', 'Лицензия за одного пользователя в месяц, ₽', 1500),
        amount('support', 'Поддержка и интеграции в месяц, ₽', 2500),
        amount('hours', 'Высвобождается за месяц, ч', 80, 0, 100000),
        amount('rate', 'Стоимость часа, ₽', 1000, 0, 1000000),
        share('real', 'Доля времени, дающая денежную экономию, %', 50)
    ],
    method: 'Время команды умножаем на стоимость часа и долю часов, которые перестанете оплачивать. Экономию за месяц округляем до копеек, половину копейки — вверх. Вычитаем поддержку и лицензии по числу платных пользователей. Стоимость внедрения делим на месячную экономию и округляем вверх до полного месяца.\n\nЕсли оклад не меняется и нет экономии на сверхурочных или подрядчиках, укажите 0%. Рост продаж не заложен. Срок отсчитывается с начала полноценной работы при постоянной нагрузке.',
    calculate(v) {
        const monthly = v.seats * hundredths(v.license) + hundredths(v.support);
        const saving = savingsCents(hundredths(v.hours), 100, v.rate, v.real);
        const net = saving - monthly;
        return {
            headline: 'Срок возврата затрат на внедрение', value: payback(v.cost, net),
            note: 'После регулярных платежей ежемесячный результат составит ' + rub(net / 100) + ' с округлением экономии до копеек.',
            metrics: [['Лицензии и поддержка', rub(monthly / 100)], ['Экономия до платежей', rub(saving / 100)], ['Итог за год с внедрением', rub((12 * net - hundredths(v.cost)) / 100)]],
            advice: [
                net <= 0 ? 'При этих условиях экономия не покрывает затраты. Уточните необходимое число лицензий и объём оплачиваемых переработок.' : 'Замерьте время на одинаковом количестве задач до внедрения и спустя месяц после обучения.',
                'Проверьте, включены ли перенос данных, настройка телефонии и повторное обучение сотрудников.'
            ]
        };
    }
};

// Ссылки только разбираются. Переходов на сайты нет.
function webUrl(input, label, row) {
    let url;
    try { url = new URL(input); } catch { /* Проверка ниже возвращает единое пояснение. */ }
    check(url && /^https?:\/\//i.test(input) && !url.username && !url.password && !/[\s\\]/.test(input),
        label + '. Вставьте полный адрес с https:// или http://, без пробелов, логина и пароля.', row == null ? 'url' : 'links', row, 0);
    return url;
}

const names = ['source','medium','campaign','content','term'];
const tag = s => s.trim().toLowerCase().replace(/\s+/gu, '_');
const utm = {
    n: 11, slug: 'proverka-utm-metok', name: 'Сборка и проверка UTM-меток',
    question: 'Как собрать ссылку и избежать дублей в отчётах?',
    summary: 'Соберите ссылку для кампании. Найдите повторяющиеся UTM-метки и разные написания источника в ссылках одной площадки.',
    intro: 'Вставьте публичный адрес и задайте метки для новой ссылки. Внизу можно проверить старые ссылки из того же источника.',
    fields: [
        text('url', 'Адрес страницы', 'https://example.org/shop?item=12&utm_source=VK&utm_source=vk#price'),
        text('source', 'Источник · utm_source', 'vk'),
        text('medium', 'Тип трафика · utm_medium', 'social'),
        text('campaign', 'Кампания · utm_campaign', 'winter_sale'),
        text('content', 'Версия объявления · utm_content (необязательно)', '', true),
        text('term', 'Ключевая фраза · utm_term (необязательно)', '', true),
        text('links', 'Ссылки одного источника, по одной в строке (необязательно)', '', true, 'textarea')
    ],
    method: 'UTM-метки помогают отличить переходы из разных публикаций. Сборщик заменяет пять полей из формы, убирает незаполненные необязательные метки, переводит значения в нижний регистр и меняет пробелы на подчёркивания. Другие параметры и якорь сохраняются.\n\nВ дополнительных ссылках ищем повторяющиеся ключи без учёта регистра, пропуски обязательных меток и отличие источника от заданного образца. Дополнительные ссылки не изменяются. Не используйте подписанные, приватные адреса и динамические шаблоны рекламных систем.',
    calculate(v) {
        const url = webUrl(v.url, 'Адрес страницы');
        const expected = new Map();
        for (const key of names) {
            const val = tag(v[key] || '');
            check(val || ['content','term'].includes(key), 'Укажите значение utm_' + key + '.', key);
            check(!val || /^[\p{L}\p{M}\p{N}._~-]+$/u.test(val), 'В utm_' + key + ' используйте буквы, цифры, пробел, точку, дефис, тильду или подчёркивание.', key);
            if (val) expected.set('utm_' + key, val);
        }
        const extra = (v.links || '').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
        check(extra.length <= 500, 'Проверяйте до 500 дополнительных ссылок за раз.', 'links');
        const all = [url, ...extra.map((x,i)=>webUrl(x, 'Дополнительная ссылка ' + (i+1), i))];
        let duplicates = 0, mismatch = 0, missing = 0;
        const rows = all.map((link, i) => {
            const map = new Map();
            for (const [raw, value] of link.searchParams) {
                const key = raw.toLowerCase();
                if (key.startsWith('utm_')) map.set(key, [...(map.get(key) || []), value]);
            }
            const repeat = [...map.keys()].filter(k => map.get(k).length > 1);
            const absent = ['utm_source','utm_medium','utm_campaign'].filter(k => !map.get(k)?.some(x => x.trim()));
            const actual = map.get('utm_source') || [];
            const diff = actual.some(val => val.trim() && val !== expected.get('utm_source'));
            if (repeat.length) duplicates++;
            if (diff) mismatch++;
            if (absent.length) missing++;
            return [i ? '№ ' + i : 'Исходная', actual.join(', ') || 'Нет', diff ? 'Сверить' : actual.some(x=>x.trim()) ? 'Совпадает' : 'Нет', repeat.join(', ') || 'Нет', absent.join(', ') || 'Нет'];
        });
        const keep = url.search.slice(1).split('&').filter(pair => {
            const key = new URLSearchParams(pair).keys().next().value;
            return key && !names.some(n => 'utm_' + n === key.toLowerCase());
        });
        url.search = [...keep, new URLSearchParams(expected).toString()].join('&');
        return {
            headline: 'Новый источник переходов', value: expected.get('utm_source'),
            note: 'В готовой ссылке заданы метки из формы. В таблице показано, что было в исходных адресах до замены.',
            metrics: [['Адресов проверено', num(rows.length)], ['С дублями', num(duplicates)], ['Источник отличается', num(mismatch)], ['С пропусками', num(missing)]],
            table: {columns: ['Ссылка', 'Источник', 'Сравнение', 'Дубли', 'Пропуски'], rows},
            advice: [
                mismatch ? 'Согласуйте одно написание источника для одной площадки. Даже разные регистры могут разбить отчёт на строки.' : 'Закрепите выбранное написание источника в справочнике кампаний.',
                'Откройте готовую ссылку самостоятельно и проверьте, что после перехода метки остались в адресе.'
            ],
            copy: url.href
        };
    }
};

const site = {
    n: 12, slug: 'rost-konversii-sajta', name: 'Что улучшить на сайте и в продажах',
    question: 'Что даст больше продаж при том же бюджете?',
    summary: 'Сравните три сценария с одинаковым бюджетом. Меняйте по одному показателю и смотрите, где быстрее растёт число оплат.',
    intro: 'Сначала введите текущие показатели одной кампании, затем достижимые цели. Каждый вариант меняет ровно один показатель.',
    fields: [
        amount('budget', 'Бюджет на клики, ₽', 120000, 0.01),
        amount('cpc', 'Цена клика, ₽', 60, 0.01),
        share('form', 'Переходы в заявки, %', 5),
        share('sale', 'Заявки в оплаты, %', 20),
        amount('targetCpc', 'Целевая цена клика, ₽', 50, 0.01),
        share('targetForm', 'Цель сайта по доле заявок, %', 6),
        share('targetSale', 'Цель отдела продаж по доле оплат, %', 26)
    ],
    method: 'Бюджет делим на цену клика, затем умножаем на долю заявок и долю оплат. Получаем расчётное число продаж. Дробные значения показывают среднее при повторении условий. Для сравнения берём один и тот же рекламный бюджет. Выбираем лучший сценарий и считаем стоимость оплаты до округления числа продаж.\n\nДешёвые клики могут приводить менее заинтересованных покупателей. Модель не учитывает стоимость доработок, взаимное влияние показателей и предел загрузки команды.',
    calculate(v) {
        const options = [
            ['Сейчас', v.cpc, v.form, v.sale],
            ['Цена клика', v.targetCpc, v.form, v.sale],
            ['Конверсия сайта', v.cpc, v.targetForm, v.sale],
            ['Обработка заявок', v.cpc, v.form, v.targetSale]
        ].map(([label, price, form, sale]) => {
            const clicks = v.budget / price;
            const leads = clicks * form / 100;
            // Для сравнения достаточно долей в сотых процента и цены в копейках.
            const rate = BigInt(hundredths(form)) * BigInt(hundredths(sale));
            const cents = BigInt(hundredths(price));
            const orders = Number(BigInt(hundredths(v.budget)) * rate) / Number(cents * 100000000n);
            return {label, clicks, leads, orders, rate, cents};
        });
        const base = options[0];
        const compare = (a, b) => a.rate * b.cents - b.rate * a.cents;
        const best = options.reduce((a, b) => compare(a, b) >= 0n ? a : b);
        const improved = compare(best, base) > 0n;
        const win = options.slice(1).filter(x => compare(x, best) === 0n).map(x => x.label);
        const change = x => Number(BigInt(hundredths(v.budget)) * compare(x, base)) /
            Number(x.cents * base.cents * 100000000n);
        const small = new Intl.NumberFormat('ru-RU', {maximumSignificantDigits: 3});
        const countText = value => value !== 0 && Math.abs(value) < 0.1 ? small.format(value) : num(value);
        const price = best.rate ? rub(Number(best.cents * 1000000n) / Number(best.rate)) : 'Нет данных';
        return {
            headline: 'Лучший прирост оплат при заданных целях',
            value: (improved ? '+' : '') + countText(change(best)),
            note: improved ? (win.length === 1 ? 'Лучший сценарий при заданных условиях — ' : 'Одинаковый прирост в сценариях ') + win.map(value => '«' + value + '»').join(' и ') + '.' : 'Ни один сценарий не даёт прироста оплат.',
            metrics: [['Сейчас', countText(base.orders)], ['Лучший результат', countText(best.orders)], ['Стоимость оплаты при лучшем результате', price]],
            table: {columns: ['Сценарий', 'Клики', 'Заявки', 'Оплаты', 'Изменение оплат'], rows: options.map(x=>[x.label, num(x.clicks), num(x.leads), countText(x.orders), countText(change(x))])},
            advice: ['Сравните затраты на каждый тест с доходом от дополнительных продаж. Учитывайте труд разработчика и команды продаж.', 'Проверьте одну гипотезу на похожей аудитории и дождитесь оплат.']
        };
    }
};

const promo = {
    n: 13, slug: 'okupaemost-skidki', name: 'Окупаемость скидки',
    question: 'Сколько дополнительных продаж потребует скидка?',
    summary: 'Рассчитайте, сколько товара нужно продать со скидкой, чтобы сохранить маржинальный доход с учётом затрат на акцию.',
    intro: 'Сравните два одинаковых по длительности периода для одного товара. Учтите доставку, комиссии и упаковку в расходах на единицу.',
    fields: [
        amount('price', 'Цена без скидки, ₽', 5000, 0.01),
        amount('unitCost', 'Переменные затраты на единицу, ₽', 3000),
        count('units', 'Обычный объём продаж, шт.', 100, 1, 100000),
        share('discount', 'Скидка, %', 20),
        amount('launch', 'Дополнительные расходы на акцию, ₽', 0)
    ],
    method: 'Цену со скидкой округляем до копеек. Из каждой цены вычитаем переменные затраты. Обычный объём продаж умножаем на прежний доход с единицы и прибавляем расходы на акцию. Делим на доход от единицы со скидкой и округляем вверх.\n\nРасчёт предполагает одинаковые затраты на единицу. Возвраты, повторные покупки и перенос спроса с будущих месяцев могут изменить итог.',
    calculate(v) {
        const price = Math.round(v.price * 100);
        const discounted = Math.round(price * (10000-Math.round(v.discount*100)) / 10000);
        const expense = Math.round(v.unitCost * 100);
        const normalMargin = price - expense, newMargin = discounted - expense;
        check(normalMargin > 0, 'До скидки цена должна превышать переменные затраты на единицу.', 'unitCost');
        const total = normalMargin*v.units + Math.round(v.launch*100);
        const needed = newMargin > 0 ? Math.ceil(total/newMargin) : 0;
        return {
            headline: 'Дополнительные продажи для сохранения дохода',
            value: needed ? num(needed-v.units) + ' шт.' : 'Недостижимо',
            note: needed ? 'Всего потребуется продать ' + num(needed) + ' шт. вместо ' + num(v.units) + '. Рост объёма составит ' + pct(needed-v.units, v.units) + '.' : 'После скидки доход с единицы нулевой или отрицательный. Увеличение объёма не вернёт прежний доход.',
            metrics: [['Новая цена', rub(discounted/100)], ['Доход с единицы до акции', rub(normalMargin/100)], ['Со скидкой', rub(newMargin/100)], ['Нужно покрыть', rub(total/100)]],
            advice: [needed ? 'Сверьте необходимый объём с запасом на складе и числом отгрузок за такой же период.' : 'Уменьшите скидку или снизьте переменные затраты.', 'Сравните доход за месяц до и после акции. Часть покупателей могла просто сделать заказ раньше.']
        };
    }
};

const automation = {
    n: 14, slug: 'okupaemost-avtomatizacii', name: 'Окупаемость автоматизации',
    question: 'Когда окупится автоматизация с учётом ошибок?',
    summary: 'Учтите разработку, подписку, проверку результатов и исправление ошибок. Оцените, сколько часов и денег останется у команды.',
    intro: 'Выберите одну повторяемую операцию. Измерьте время до автоматизации и после неё, включая проверку человеком.',
    fields: [
        count('volume', 'Операций в месяц', 600, 1),
        amount('manual', 'Вручную на операцию, мин', 10, 0.01, 1440),
        amount('review', 'Проверка каждой операции, мин', 2, 0, 1440),
        share('error', 'Операции с ошибками, %', 5),
        amount('fix', 'Исправление одной ошибки, мин', 20, 0, 1440),
        amount('rate', 'Стоимость часа, ₽', 1000, 0, 100000),
        share('real', 'Доля времени с реальной экономией, %', 50),
        amount('monthly', 'Подписки и поддержка в месяц, ₽', 5000),
        amount('setup', 'Разработка и запуск, ₽', 150000)
    ],
    method: 'Из прежнего времени вычитаем проверку каждой операции и среднее время исправления ошибок. Высвобожденные часы умножаем на стоимость часа и долю, дающую измеримую экономию. Если времени уходит больше, дополнительную нагрузку оцениваем по полной часовой ставке.\n\nЭффект за месяц округляем до копеек, половину копейки — от нуля. Затем вычитаем подписки. Стоимость запуска делим на положительный остаток и округляем вверх. Расчёт при постоянной нагрузке не включает финансовый ущерб от необнаруженных ошибок.',
    calculate(v) {
        const checkHours = v.review * v.volume / 60;
        const errorHours = v.error * v.volume * v.fix / 6000;
        // Сотые минуты × 10 000 долей. При максимальных входных данных объём ещё целый и точный.
        const unitsPerHour = 60 * 100 * 10000;
        const freedUnits = ((hundredths(v.manual) - hundredths(v.review)) * 10000
            - hundredths(v.error) * hundredths(v.fix)) * v.volume;
        const freed = freedUnits / unitsPerHour;
        const saving = savingsCents(freedUnits, unitsPerHour, v.rate, freedUnits >= 0 ? v.real : 100);
        const net = saving - hundredths(v.monthly);
        return {
            headline: 'Срок окупаемости запуска', value: payback(v.setup, net),
            note: 'За месяц на проверку уйдёт ' + num(checkHours) + ' ч, на исправление ошибок ещё ' + num(errorHours) + ' ч. Денежный эффект округлён до копеек за месяц.',
            metrics: [
                ['Вручную до запуска', num(v.manual*v.volume/60) + ' ч'],
                [freed < 0 ? 'Дополнительная нагрузка' : 'Высвободится', num(Math.abs(freed)) + ' ч'],
                ['Эффект до подписок', rub(saving / 100)], ['После подписок', rub(net / 100)]
            ],
            advice: [
                freed <= 0 ? 'Проверка и исправления занимают не меньше времени, чем ручная работа. Упростите процесс до внедрения.' : 'Замерьте работу с типовыми и сложными случаями. Сравните среднее время на равных выборках.',
                'Отдельно проверьте ошибки с дорогими последствиями. Даже редкий сбой может перекрыть экономию.'
            ]
        };
    }
};

const staffing = {
    n: 15, slug: 'zagruzka-otdela-prodazh', name: 'Загрузка отдела продаж',
    question: 'В какие часы отделу продаж не хватает людей?',
    summary: 'Сопоставьте поток обращений и число менеджеров по часам. Оцените требуемую смену в пик и остаток работы к концу дня.',
    intro: 'Вставьте последовательные часы одного рабочего дня. Учитывайте время на разговор, запись в CRM и задачи после звонка.',
    fields: [
        amount('minutes', 'Время на одно обращение, мин', 10, 0.01, 1440),
        share('load', 'Доля часа для обработки обращений, %', 80, 1),
        {id:'rows', label:'Обращения по часам', type:'table', columns:['Час', 'Обращения', 'Менеджеры'],
            value:'09:00;8;2\n10:00;18;2\n11:00;6;2\n12:00;4;2',
            help:'Заполните каждый час по порядку. Если обращений не было, укажите 0. Последний столбец показывает число работающих менеджеров.'}
    ],
    method: 'Умножаем входящие обращения на среднее время обработки. Один менеджер может выделить на них 60 минут, умноженные на доступную долю часа. Делим объём работы на это время и округляем вверх. Так получаем потребность по новым обращениям.\n\nНезакрытую нагрузку в минутах переносим на следующий час по фактическому составу смены. На начало дня очередь пустая. Это оценка объёма работы, она не позволяет определить время ожидания каждого клиента.',
    calculate({minutes, load, rows}) {
        check(rows.length && rows.length <= 24, 'Укажите от 1 до 24 последовательных часов одного дня.', 'rows');
        const capacity = Math.round(load * 100) * 60;
        const effort = Math.round(minutes * 100) * 100;
        let queue = 0, last, total = 0, totalStaff = 0, peak = -1, shortage = 0;
        const times = [];
        const report = rows.map(([raw, qty, team], i) => {
            check(/^(?:[01]?\d|2[0-3])(?::00)?$/.test(raw), 'Строка ' + (i+1) + '. Укажите час от 00:00 до 23:00.', 'rows', i, 0);
            const hour = Number(raw.split(':')[0]);
            check(i === 0 || hour === last+1, 'Строка ' + (i+1) + '. Часы должны идти подряд в пределах одного дня, без пропусков и повторов.', 'rows', i, 0);
            last = hour;
            const t = String(hour).padStart(2, '0') + ':00';
            const leads = numericCell(qty, 'Обращения', i+1, 1);
            const staff = numericCell(team, 'Менеджеры', i+1, 2);
            check(leads <= 1000000 && staff <= 1000000, 'Строка ' + (i+1) + '. За час допустимо до миллиона обращений и сотрудников.', 'rows', i, leads > 1000000 ? 1 : 2);
            const need = Math.ceil(leads * effort / capacity);
            if (leads > peak) { times.length = 0; peak = leads; }
            if (leads === peak) times.push(t);
            shortage = Math.max(shortage, need - staff);
            total += leads;
            totalStaff += staff;
            queue = Math.max(0, queue + leads * effort - staff * capacity);
            return [t, num(leads), num(staff), num(need), num(queue/10000) + ' мин'];
        });
        return {
            headline: 'Менеджеров для новых обращений в пик', value: num(Math.ceil(peak * effort / capacity)),
            note: peak ? 'Пиковая нагрузка в ' + times.join(', ') + '. За час поступает ' + num(peak) + ' обращений.' : 'За эти часы нет входящих обращений.',
            metrics: [['Всего обращений', num(total)], ['Загрузка за период', pct(total*effort, totalStaff*capacity)], ['Максимальная нехватка в час, чел.', num(shortage)], ['Остаток работы', num(queue/10000) + ' мин']],
            table: {columns:['Час', 'Обращения', 'В смене', 'Нужно на входящие', 'Остаток к концу часа'], rows:report},
            advice: [shortage ? 'Проверьте, можно ли перенести перерывы и отчёты с загруженных часов на свободные.' : 'Сверьте результат с реальными пропусками звонков и задержками ответов.', 'Повторите расчёт отдельно для будних и выходных дней. Среднее за неделю скроет пики.']
        };
    }
};

const tools = [visit, location, crm, utm, site, promo, automation, staffing];
for (const tool of tools) {
    const calculate = tool.calculate;
    tool.calculate = v => {
        for (const field of tool.fields) {
            if (field.type !== 'number') continue;
            const x = v[field.id];
            const scaled = x * (field.step === 1 ? 1 : 100);
            check(Number.isFinite(x) && x >= field.min && x <= field.max &&
                Math.abs(scaled - Math.round(scaled)) < 0.00001, 'Проверьте поле «' + field.label + '».', field.id);
        }
        return calculate(v);
    };
}

export default tools;
