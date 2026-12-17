// Все расчёты выполняются локально. URL обрабатываются как строки, запросов к сайтам нет.
const ru = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2});
const num = n => ru.format(n);
const pct = n => n > 0 && n < 0.0001 ? '<0,01%' : num(100 * n) + '%';
const normalize = text => text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
const key = (...values) => JSON.stringify(values);

function requireValue(condition, message, field = 'rows') {
    if (!condition) throw Object.assign(new Error(message), {field});
}

function rowCheck(condition, i, message, column = 0, field = 'rows') {
    if (!condition) throw Object.assign(new Error('Запись данных ' + (i + 1) + '. ' + message),
        {field, row: i, column});
}

function sameStyle(page, first, i, column) {
    rowCheck(page.startsWith('/') === first.startsWith('/'), i,
        'Не смешивайте полные адреса и пути. ' + (first.startsWith('/') ?
            'Во всей таблице укажите пути от корня сайта, например /catalog.' :
            'Во всей таблице укажите полные адреса с http или https.'), column);
}

function verifyRows(rows, length) {
    requireValue(Array.isArray(rows) && rows.length && rows.length <= 20000, 'Добавьте от 1 до 20 000 строк данных.');
    rows.forEach((row, i) => {
        rowCheck(Array.isArray(row) && row.length === length, i, 'Проверьте число столбцов.');
        const invalid = row.findIndex(cell => typeof cell !== 'string' || !cell.trim() || cell.length > 2048);
        rowCheck(invalid === -1, i, 'Заполните все столбцы. В ячейке может быть до 2 048 знаков.', invalid);
    });
}

function index(map, id, init) {
    if (!map.has(id)) map.set(id, init());
    return map.get(id);
}

function number(cell, i, column, label, min = 0, integer = true) {
    const value = cell.trim().replace(/^(\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?=$|[.,])/u, n => n.replace(/\s/g, ''));
    const n = Number(value.replace(',', '.'));
    rowCheck(/^\d+(?:[.,]\d+)?$/.test(value) && Number.isFinite(n) && n >= min && n <= 1e9 && (!integer || Number.isInteger(n)),
        i, 'Поле «' + label + '» должно содержать ' + (integer ? 'целое число' : 'число') + ' от ' + num(min) + ' до 1 млрд.', column);
    return n;
}

// Вебмастер может дать абсолютный адрес. В таблицах одного сайта допустим и путь от корня.
function pageUrl(raw, i, column, origin = '', field = 'rows') {
    const fail = () => rowCheck(false, i, 'Укажите корректный HTTP(S)-адрес или путь от корня сайта, например /catalog.', column, field);
    if (raw.length > 2048 || /[\s\\]/u.test(raw) || !/^(?:https?:\/\/[^/]|\/(?!\/))/i.test(raw)) fail();
    let url;
    try { url = new URL(raw, origin || 'https://stub.invalid'); } catch { fail(); }
    if (url.username || url.password) fail();
    url.hash = '';
    return raw.startsWith('/') && !origin ? url.pathname + url.search : url.href;
}

function rankPotential({rows, minimum}) {
    verifyRows(rows, 6);
    requireValue(Number.isInteger(minimum) && minimum >= 1 && minimum <= 1e9, 'Порог показов должен быть целым числом от 1 до 1 млрд.', 'minimum');
    const groups = new Map();
    const unique = new Set();
    const data = rows.map(([query, page, type, pos, views, hits], i) => {
        const url = pageUrl(page, i, 1);
        sameStyle(page, rows[0][1], i, 1);
        const position = number(pos, i, 3, 'Позиция', 1, false);
        const shown = number(views, i, 4, 'Показы', 1);
        const clicks = number(hits, i, 5, 'Клики');
        rowCheck(clicks <= shown, i, 'Кликов больше, чем показов. Проверьте период и столбцы.', 5);
        const id = key(normalize(query), url, normalize(type));
        rowCheck(!unique.has(id), i, 'Такая пара запроса и страницы уже есть в этом типе. Объедините её за выбранный период.');
        unique.add(id);
        const group = index(groups, key(normalize(type), Math.round(position)), () => ({views: 0, hits: 0, pages: new Map()}));
        const own = index(group.pages, url, () => ({views: 0, hits: 0}));
        group.views += shown;
        group.hits += clicks;
        own.views += shown;
        own.hits += clicks;
        return {query, url, type, position, shown, clicks, group, own};
    });
    let compared = 0;
    for (const item of data) {
        const {shown, clicks, group, own} = item;
        const other = group.views - own.views;
        item.ratio = clicks / shown;
        item.gap = 0;
        if (shown < minimum) item.reason = 'Мало показов';
        else if (other < minimum || group.pages.size < 3) item.reason = 'Мало других страниц';
        else {
            compared++;
            item.peer = (group.hits - own.hits) / other;
            item.gap = Math.max(0, Math.floor(shown * item.peer - clicks + 1e-9));
            item.reason = item.gap > 0 ? 'Проверить' : 'Нет разрыва в целый клик';
        }
    }
    data.sort((a, b) => b.gap - a.gap || b.shown - a.shown);
    const candidates = data.filter(x => x.gap > 0);
    return {
        headline: 'Страниц для ручной проверки', value: num(new Set(candidates.map(x => x.url)).size),
        note: candidates.length
            ? 'Самый большой разрыв по запросу «' + candidates[0].query + '». Сравните заголовок и описание этой страницы с другими результатами поиска.'
            : compared ? 'У сравниваемых строк разница с ориентиром меньше одного недополученного клика или отсутствует.' :
                'Сопоставимых строк нет. Расширьте период или добавьте страницы той же тематики на близких позициях.',
        metrics: [['Строк сравнили', num(compared)], ['Запросов с разрывом', num(new Set(candidates.map(x => normalize(x.query))).size)],
            ['Кликов до ориентира', num(candidates.reduce((sum, x) => sum + x.gap, 0))]],
        table: {columns: ['Запрос', 'Страница', 'Тип', 'Позиция', 'Показы', 'CTR', 'Другие страницы', 'Разрыв, клики', 'Решение'],
            rows: data.map(x => [x.query, x.url, x.type, num(x.position), num(x.shown), pct(x.ratio),
                x.peer === undefined ? '—' : pct(x.peer), x.peer === undefined ? '—' : num(x.gap), x.reason])},
        advice: ['Проверьте регион и устройство. Сравнение мобильной и настольной выдачи может исказить результат.',
            'Посмотрите, что видит покупатель в поиске. Измените только одну часть предложения и сравните одинаковые периоды.']
    };
}

function competition({rows}) {
    verifyRows(rows, 4);
    const queries = new Map(), dates = new Set();
    rows.forEach(([date, query, page, views], i) => {
        const stamp = Date.parse(date);
        rowCheck(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === date,
            i, 'Укажите дату начала периода в формате ГГГГ-ММ-ДД.');
        const url = pageUrl(page, i, 2);
        sameStyle(page, rows[0][2], i, 2);
        dates.add(date);
        const q = index(queries, normalize(query), () => ({query, series: new Map(), urls: new Set(), changes: 0, pairs: 0}));
        q.urls.add(url);
        const pages = index(q.series, date, () => new Map());
        rowCheck(!pages.has(url), i, 'Запрос, период и страница повторяются. Объедините показы в одной строке.', 2);
        pages.set(url, number(views, i, 3, 'Показы'));
    });
    const order = new Map([...dates].sort().map((date, i) => [date, i]));
    const details = [];
    const items = [...queries.values()];
    let ties = 0;
    for (const q of items) {
        let prev, prevIndex = -2;
        for (const [date, pages] of [...q.series].sort(([a], [b]) => order.get(a) - order.get(b))) {
            let leader = '', top = 0;
            for (const [page, views] of pages) {
                if (views > top) { top = views; leader = page; }
                else if (views === top) leader = '';
            }
            const pair = !!prev && !!leader && order.get(date) === prevIndex + 1;
            if (pair) q.pairs++;
            if (pair && leader !== prev) q.changes++;
            if (!leader && top > 0) ties++;
            details.push([q.query, date, leader || (top ? 'Равенство показов' : 'Нет показов'), num(top),
                pair ? (leader === prev ? 'Та же' : 'Сменилась') : '—']);
            prev = leader;
            prevIndex = order.get(date);
        }
    }
    items.sort((a, b) => b.changes - a.changes || b.pairs - a.pairs);
    const count = items.filter(q => q.changes >= 2).length;
    return {
        headline: 'Запросов с повторной сменой страницы', value: num(count),
        note: count ? 'Начните с запроса «' + items[0].query + '». Проверьте, попеременно ли страницы отвечают на один и тот же вопрос покупателя.'
            : 'Двух смен у одного запроса не видно. Для повторной смены нужны хотя бы три периода с однозначным лидером.',
        metrics: [['Запросов', num(items.length)], ['Периодов', num(dates.size)], ['Ничьих по показам', num(ties)]],
        table: {columns: ['Запрос', 'Страниц', 'Сравнений', 'Смен', 'Вывод'],
            rows: items.map(q => [q.query, num(q.urls.size), num(q.pairs), num(q.changes),
                q.changes >= 2 ? 'Сверить намерение' : q.changes ? 'Одна смена' : q.pairs ? 'Лидер стабилен' : 'Мало данных'])},
        tables: [{title: 'Кто лидировал по периодам', columns: ['Запрос', 'Период', 'Страница', 'Показы лидера', 'Смена'], rows: details}],
        advice: ['Отделите разовый переезд с одной страницы на другую от чередования двух адресов.',
            'Сопоставьте показы с кликами и заказами. У статьи и каталога могут быть разные задачи, даже если запрос общий.']
    };
}

// Каждый узел разбирается один раз. В результирующих строках нет развёрнутых цепочек.
function resolveRules(rules) {
    const resolved = new Map();
    for (const start of rules.keys()) {
        if (resolved.has(start)) continue;
        const trail = [], seen = new Map();
        let at = start;
        while (rules.has(at) && !resolved.has(at) && !seen.has(at)) {
            seen.set(at, trail.length);
            trail.push(at);
            at = rules.get(at);
        }
        if (seen.has(at)) {
            const first = seen.get(at), length = trail.length - first;
            for (let j = first; j < trail.length; j++) resolved.set(trail[j], {target: trail[j], cycle: true, hops: length});
            trail.length = first;
        }
        let next = resolved.get(at) || {target: at, hops: 0, cycle: false};
        for (let j = trail.length - 1; j >= 0; j--) {
            next = {...next, hops: next.hops + 1};
            resolved.set(trail[j], next);
        }
    }
    return resolved;
}

function redirects({base, old, rows, limit}) {
    verifyRows(rows, 2);
    requireValue(Number.isInteger(limit) && limit > 0 && limit <= 20, 'Допустимое число переходов от 1 до 20.', 'limit');
    requireValue(/^https?:\/\/[^/?#\s\\]+\/?$/i.test(base), 'Введите адрес сайта с http или https без пути и параметров.', 'base');
    const origin = new URL(pageUrl(base, 0, 0, '', 'base')).origin;
    const paths = old.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    requireValue(paths.length > 0 && paths.length <= 20000, 'Укажите от 1 до 20 000 старых адресов.', 'old');
    const starts = new Set(paths.map((url, i) => pageUrl(url, i, 0, origin, 'old')));
    const rules = new Map();
    rows.forEach(([from, to], i) => {
        const source = pageUrl(from, i, 0, origin), target = pageUrl(to, i, 1, origin);
        rowCheck(!rules.has(source) || target === rules.get(source), i, 'Для одного адреса заданы разные назначения. Оставьте одно правило.', 1);
        rules.set(source, target);
    });
    const resolved = resolveRules(rules);
    const checked = [...starts].map(url => {
        const result = resolved.get(url);
        const status = !result ? 0 : result.cycle ? 1 : result.hops > limit ? 2 : 3;
        return {url, result, status};
    }).sort((a, b) => a.status - b.status);
    const counts = [0, 0, 0, 0];
    checked.forEach(x => counts[x.status]++);
    const labels = ['Нет правила', 'Цикл', 'Длинная цепочка', 'В пределах порога'];
    const extras = [...resolved].filter(([url, result]) => !starts.has(url) && (result.cycle || result.hops > limit));
    return {
        headline: 'Старых адресов с проблемами в карте', value: num(starts.size - counts[3]),
        note: 'Учли адреса без правила, с циклом или слишком длинной цепочкой. Повторы исключили. Статус сервера и доступность конечных страниц нужно проверить отдельно.',
        metrics: [['Без правила', num(counts[0])], ['Ведут в цикл', num(counts[1])], ['Цепочка длиннее порога', num(counts[2])], ['В пределах порога', num(counts[3])]],
        table: {columns: ['Старый URL', 'Состояние', 'Переходов', 'Конец или вход в цикл'],
            rows: checked.map(({url, result, status}) => [url, labels[status], num(result?.hops || 0), result?.target || '—'])},
        tables: extras.length ? [{title: 'Проблемные правила вне списка старых адресов', columns: ['Откуда', 'Состояние', 'Куда ведёт цепочка'],
            rows: extras.map(([url, result]) => [url, result.cycle ? 'Цикл' : 'Длинная цепочка', result.target])}] : [],
        advice: ['Для адресов без правила проверьте, остались ли страницы на прежних местах и есть ли равноценная замена.',
            'Разорвите циклы. Укажите конечный адрес напрямую и проверьте его в браузере, включая параметры и завершающую косую черту.']
    };
}

function sources({brand, rows}) {
    verifyRows(rows, 3);
    const own = normalize(brand);
    requireValue(own && own !== '-', 'Укажите название своей компании.', 'brand');
    const companies = new Map(), domains = new Map(), publications = new Map(), answers = new Map();
    const totals = [0, 0];
    rows.forEach(([answer, company, source], i) => {
        const title = normalize(company);
        rowCheck(title !== '-', i, 'Укажите, к какой компании относится ответ.', 1);
        const group = own === title ? 0 : 1;
        const record = index(companies, title, () => ({company, total: 0, linked: 0}));
        const hasLink = source !== '-';
        if (!answers.has(answer)) {
            totals[group]++;
            record.total++;
            if (hasLink) record.linked++;
            answers.set(answer, {title, hasLink});
        }
        rowCheck(answers.get(answer).title === title, i, 'Один номер ответа соответствует разным компаниям. Дайте каждому ответу свой номер.');
        rowCheck(answers.get(answer).hasLink === hasLink, i, 'У одного ответа одновременно есть ссылка и отметка об отсутствии ссылок.', 2);
        if (!hasLink) return;
        rowCheck(/^(?:https?:\/\/)?[^:/?#\s\\]+(?::\d{1,5})?(?:[/?#]|$)/i.test(source), i, 'Нужен адрес страницы с доменом.', 2);
        const absolute = /^https?:\/\//i.test(source) ? source : 'https://' + source;
        const url = new URL(pageUrl(absolute, i, 2));
        url.hostname = url.hostname.replace(/^www\./, '').replace(/\.$/, '');
        rowCheck(url.hostname.includes('.') && !url.hostname.includes('..'), i, 'Укажите домен целиком.', 2);
        index(domains, url.hostname, () => [new Set(), new Set()])[group].add(answer);
        index(publications, url.href, () => [new Set(), new Set()])[group].add(answer);
    });
    requireValue(totals[0] && totals[1], 'Для сравнения нужны ответы о вашей компании и хотя бы об одном конкуренте. Проверьте написание названия.', totals[0] ? 'rows' : 'brand');
    function ranked(map) {
        return [...map].map(([label, [our, other]]) => ({
            label, our: our.size, other: other.size, diff: other.size * totals[0] - our.size * totals[1]
        })).sort((a, b) => b.diff - a.diff || b.other - a.other || b.our - a.our);
    }
    const sites = ranked(domains);
    const gap = sites.filter(item => item.diff > 0);
    const compareRows = data => data.map(x => [x.label, num(x.our) + ' из ' + num(totals[0]), num(x.other) + ' из ' + num(totals[1]),
        pct(x.our / totals[0]), pct(x.other / totals[1])]);
    const columns = ['Ваши ответы', 'У конкурентов', 'Ваша доля', 'Их доля'];
    return {
        headline: 'Доменов с большей долей у конкурентов', value: num(gap.length),
        note: gap.length ? 'Наибольший разрыв у ' + gap[0].label + '. Откройте конкретные материалы из второй таблицы и проверьте, какие утверждения они подтверждают.'
            : 'В этой выборке нет сайтов, на которые системы чаще ссылаются в ответах о конкурентах.',
        metrics: [['Ваших ответов', num(totals[0])], ['О конкурентах', num(totals[1])], ['Разных страниц', num(publications.size)]],
        table: {columns: ['Домен', ...columns], rows: compareRows(sites)},
        tables: [{title: 'Адреса публикаций', columns: ['Страница', ...columns], rows: compareRows(ranked(publications))},
            {title: 'Состав выборки', columns: ['Компания', 'Ответов', 'Из них со ссылками'],
                rows: [...companies.values()].map(c => [c.company, num(c.total), num(c.linked)])}],
        advice: ['Сравните одинаковые вопросы в одной системе за один период. Большая доля на малой выборке может быть случайной.',
            'Ищите в источниках проверяемые факты о товаре или услуге. Сама ссылка не означает, что система рекомендует компанию.']
    };
}

function compareValue(field, cell) {
    let value = normalize(cell);
    if (field.startsWith('телефон')) {
        const digits = value.replace(/[+\s().-]/g, '');
        if (/^[78]\d{10}$/.test(digits)) return '7' + digits.slice(1);
    }
    if (field.startsWith('график') || field.startsWith('часы работы')) {
        return value.replace(/\s*[-–—]\s*/gu, '-').replace(/(^|\D)0(\d):/gu, '$1$2:');
    }
    if (field.startsWith('услуги')) {
        return [...new Set(value.split('|').map(v => v.trim()).filter(Boolean))].sort().join('|');
    }
    if (field.startsWith('цена')) {
        value = value.replace(/\s*(?:₽|руб\.?|рублей|рубля|рубль)$/u, '');
        if (/^(?:от |до )?\d+(?: \d{3})*(?:[.,]\d{1,2})?$/.test(value)) {
            return value.replace(/ /g, '').replace(',', '.').replace(/(\.\d)0$/, '$1').replace(/\.0$/, '');
        }
    }
    return value;
}

function facts({reference, rows}) {
    verifyRows(rows, 3);
    const ref = normalize(reference);
    const systems = new Map(), facts = new Map(), cells = new Map();
    rows.forEach(([source, name, value], i) => {
        const companySource = normalize(source), fact = normalize(name);
        rowCheck(companySource !== '-' && fact !== '-', i, 'Укажите источник и название поля.', companySource === '-' ? 0 : 1);
        systems.set(companySource, source);
        facts.set(fact, name);
        const id = key(companySource, fact);
        rowCheck(!cells.has(id), i, 'Поле повторяется у одного источника. Для разных товаров добавьте название к полю цены.', 1);
        rowCheck(value === '-' || !!compareValue(fact, value), i, 'Поле пустое. Поставьте дефис, если значения нет.', 2);
        cells.set(id, value);
    });
    requireValue(systems.has(ref) && systems.size > 1, 'Нужны строки эталонного источника и хотя бы одного другого. Сверьте название эталона.', systems.has(ref) ? 'rows' : 'reference');
    requireValue((systems.size - 1) * facts.size <= 20000, 'Больше 20 000 сравнений. Разделите список по филиалам или видам услуг.');
    const report = [];
    const labels = ['Расхождение', 'Нет значения', 'Нет эталона', 'Совпадает'];
    const counts = [0, 0, 0, 0];
    for (const [fact, label] of facts) {
        const sample = cells.get(key(ref, fact)) || '-';
        for (const [site, source] of systems) {
            if (site === ref) continue;
            const observed = cells.get(key(site, fact)) || '-';
            if (sample === '-' && observed === '-') continue;
            const status = sample === '-' ? 2 : observed === '-' ? 1 : compareValue(fact, sample) === compareValue(fact, observed) ? 3 : 0;
            counts[status]++;
            report.push({status, row: [source, label, sample, observed, labels[status]]});
        }
    }
    requireValue(counts[0] + counts[1] + counts[3] > 0, 'В эталоне нет заполненных полей для сравнения.');
    report.sort((a, b) => a.status - b.status);
    return {
        headline: 'Значений для проверки', value: num(counts[0] + counts[1] + counts[2]),
        note: counts[3] === report.length ? 'Во внесённых строках различий нет. Уточните дату актуальности эталона.' :
            'Сначала сверьте расхождения с действующим прайсом, расписанием и контактами филиала. Пропуск может означать, что поле не вошло в выгрузку.',
        metrics: [['Расхождений', num(counts[0])], ['Пропущено', num(counts[1])], ['Без эталона', num(counts[2])], ['Совпадений', num(counts[3])]],
        table: {columns: ['Источник', 'Поле', 'Эталон', 'Значение', 'Итог'], rows: report.map(r => r.row)},
        advice: ['Для цен сопоставьте состав услуги, единицы и наличие оговорки «от». Для адресов сравните корпус и вход.',
            'После правки зафиксируйте дату и ещё раз проверьте карточку или ответ системы.']
    };
}

export default [
    {
        n: 16, slug: 'seo-potencial-stranic', name: 'SEO-страницы с потенциалом роста',
        question: 'Какие страницы недобирают клики из поиска?',
        summary: 'Сравните кликабельность по похожим запросам сайта на близких позициях и выберите страницы для ручной проверки.',
        intro: 'Соберите строки из Вебмастера за один период, регион и тип устройства. Подпишите типы запросов, например «покупка», «информация» или «бренд».',
        fields: [
            {id: 'minimum', label: 'Минимум показов', value: 100, min: 1, max: 1e9, step: 1},
            {id: 'rows', label: 'Поисковая статистика', type: 'table', columns: ['Запрос', 'Страница', 'Тип', 'Позиция', 'Показы', 'Клики'],
                help: 'По одной строке на запрос и URL. Используйте либо только полные адреса, либо только пути от корня сайта.',
                value: 'купить кресло;/kresla;покупка;4.1;1000;20\nкупить диван;/divany;покупка;3.8;500;25\nзаказать стол;/stoly;покупка;4.2;800;40\nкак выбрать стол;/blog/stol;информация;4;1200;120\nкупить пуф;/pufy;покупка;9;600;9'}
        ],
        method: 'Кликабельность (CTR) равна числу кликов, делённому на показы. Ориентир считаем по сумме кликов и показов остальных страниц того же типа запроса и с той же округлённой позицией. Исключаем все строки текущей страницы. Нужны хотя бы две другие страницы. Порог показов применяется к проверяемой строке и отдельно к сумме по группе сравнения.\n\nРазрыв равен числу показов строки, умноженному на ориентир, минус фактические клики. Берём только положительные целые клики, округляя вниз. Это сценарий при тех же показах, без прогноза роста.',
        calculate: rankPotential
    },
    {
        n: 17, slug: 'konkurenciya-stranic', name: 'Конкуренция страниц в поиске',
        question: 'По каким запросам меняется ведущая страница?',
        summary: 'Найдите запросы, по которым разные страницы сайта по очереди лидируют по показам. Посмотрите историю смен по периодам.',
        intro: 'Сравните равные периоды для одного региона и устройства. В каждом периоде оставьте все страницы, которые показывались по запросу.',
        fields: [{id: 'rows', label: 'Показы по периодам', type: 'table', columns: ['Дата', 'Запрос', 'Страница', 'Показы'],
            help: 'Дата начала периода в формате ГГГГ-ММ-ДД. Соберите минимум три периода. Не смешивайте полные адреса с путями.',
            value: '2026-11-02;шкаф на заказ;/shkafy;80\n2026-11-02;шкаф на заказ;/blog/shkaf;20\n2026-11-09;шкаф на заказ;/shkafy;35\n2026-11-09;шкаф на заказ;/blog/shkaf;65\n2026-11-16;шкаф на заказ;/shkafy;90\n2026-11-16;шкаф на заказ;/blog/shkaf;10\n2026-11-02;цена кухни;/kuhni;74\n2026-11-09;цена кухни;/kuhni;84\n2026-11-16;цена кухни;/kuhni;78'}],
        method: 'Лидер периода получает больше всего показов по запросу. Сравниваем соседние даты из общего списка. При равенстве максимума, нулевых показах или отсутствии запроса в периоде сравнение прерывается. Даты, пропущенные во всей выгрузке, инструмент не восстановит.\n\nДве и более смены лидера за выбранное время дают повод проверить страницы вручную. Это может быть следствием сезонности или изменения спроса. Взаимную конкуренцию такой расчёт сам по себе не доказывает.',
        calculate: competition
    },
    {
        n: 18, slug: 'proverka-redirektov', name: 'Проверка карты перенаправлений',
        question: 'Куда попадут старые ссылки после переезда сайта?',
        summary: 'Сопоставьте список старых URL с картой переезда. Найдите пропущенные правила, зацикливания и длинные цепочки.',
        intro: 'Вставьте список страниц до переезда и план перенаправлений. Для смены домена укажите в новой колонке полные адреса.',
        fields: [
            {id: 'base', type: 'text', label: 'Домен для относительных путей', value: 'https://mebel.example'},
            {id: 'limit', label: 'Допустимое число переходов', value: 1, min: 1, max: 20, step: 1},
            {id: 'old', type: 'textarea', label: 'Старые URL, по одному на строку', value: '/stul\n/stol\n/kreslo\n/divan'},
            {id: 'rows', type: 'table', label: 'Карта переезда', columns: ['Откуда', 'Куда'],
                value: '/stul;/catalog/stul\n/stol;/mebel/stol\n/mebel/stol;/catalog/stol\n/kreslo;/chair\n/chair;/kreslo',
                help: 'Указывайте точные пути с начальной косой чертой или полные адреса с протоколом. Маски и регулярные выражения не разворачиваются.'}
        ],
        method: 'От каждого уникального старого адреса идём по правилам до конца или повторного посещения адреса. При цикле считаем переходы до первого повтора. Приводим адреса к формату браузера, убираем фрагмент после #. Параметры и завершающая косая черта имеют значение. Путь от корня в любой колонке относится к заданному домену.\n\nОдинаковые правила объединяются. В итог входят только старые URL из первого списка. Для проверки фактических кодов ответа, доступности и содержания конечных страниц нужен отдельный обход.',
        calculate: redirects
    },
    {
        n: 19, slug: 'istochniki-nejrosetej', name: 'Источники ответов нейросетей',
        question: 'На какие сайты чаще ссылаются у конкурентов?',
        summary: 'Сравните источники из ответов о своей компании и конкурентах. Узнайте, на какие домены и публикации чаще дают ссылки.',
        intro: 'Задайте одной системе одинаковые вопросы о разных компаниях. Присвойте каждому ответу уникальный номер и повторите его для всех ссылок из этого ответа.',
        fields: [
            {id: 'brand', label: 'Ваша компания', type: 'text', value: 'Светлый дом'},
            {id: 'rows', label: 'Источники из ответов', type: 'table', columns: ['Номер ответа', 'Компания', 'Ссылка'],
                help: 'Одна ссылка на строку. Если ссылок нет, укажите дефис. Один ответ относится к одной компании.',
                value: '1;Светлый дом;https://catalog.example/svet\n2;Светлый дом;-\n3;Бук;https://reviews.example/buk\n3;Бук;https://reviews.example/review/7\n4;Бук;https://reviews.example/buk\n4;Бук;https://catalog.example/buk'}
        ],
        method: 'Считаем, в скольких ответах есть домен, и делим на число всех ответов в группе, в том числе без ссылок. Две ссылки на один сайт в одном ответе дают один зачёт домену. Все конкуренты объединены в одну группу. Ответы разных компаний не должны иметь один номер.\n\nВ таблице публикаций сравниваем полные адреса без фрагмента и начального www. Поддомены различаем, параметры адреса сохраняем. Разница долей определяет порядок строк. Инструмент анализирует только вставленные ссылки и не запрашивает ответы сам.',
        calculate: sources
    },
    {
        n: 20, slug: 'sverka-faktov-kompanii', name: 'Сверка сведений о компании',
        question: 'Где у компании отличаются цены, контакты и график?',
        summary: 'Сверьте данные сайта, карточек организации и ответов ИИ с актуальным списком. Посмотрите отличия и пропуски по каждому полю.',
        intro: 'Выберите один филиал и дату. Запишите проверенные вручную сведения как отдельный источник, затем добавьте данные остальных площадок с теми же названиями полей.',
        fields: [
            {id: 'reference', label: 'Название эталонного источника', type: 'text', value: 'Проверено'},
            {id: 'rows', label: 'Факты по источникам', type: 'table', columns: ['Источник', 'Поле', 'Значение'],
                help: 'Для каждого поля нужна одна строка на источник. Отсутствующее значение обозначьте дефисом. Используйте только публичные реквизиты компании.',
                value: 'Проверено;График;Пн–Пт 09:00–18:00\nПроверено;Цена замера;1 500 ₽\nПроверено;Услуги;Замер | Сборка\nСайт;График;Пн-Пт 9:00-18:00\nСайт;Цена замера;1500 руб.\nСайт;Услуги;Сборка | Замер\nКарты;График;Пн-Пт 10:00-18:00\nКарты;Цена замера;-\nКарты;Услуги;Замер | Сборка\nОтвет ИИ;График;Пн-Пт 09:00-18:00\nОтвет ИИ;Цена замера;1 200 ₽\nОтвет ИИ;Услуги;Замер | Сборка'}
        ],
        method: 'Сравниваем текст без учёта регистра и лишних пробелов. Для полей, начинающихся со слов «Телефон», «График», «Цена» и «Услуги», дополнительно учитываем оформление российского номера, тире и часы, запись суммы в рублях и порядок услуг через |. Приписку «от» сохраняем. Для остальных полей каждую разницу стоит проверить вручную.\n\nПропущенная строка при наличии эталона считается пустым значением. Данные без эталона требуют уточнения. Инструмент не проверяет истинность эталона и не обновляет карточки автоматически.',
        calculate: facts
    }
];
