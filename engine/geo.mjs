const normalize = text => text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase().replace(/ё/g, 'е');

// URL converts both Cyrillic and ASCII domains to one representation. No requests are made.
function domain(value) {
    const address = value.trim();
    if (!address || address.length > 2048 || /[\s\\<>"\x00-\x1f\x7f]/u.test(address)) return '';
    const hostPart = address.replace(/^https?:\/\//i, '').split(/[/?#]/, 1)[0];
    if (!/^[\p{L}\p{M}\p{N}.-]+(?::\d{1,5})?$/u.test(hostPart)) return '';
    try {
        const url = new URL(/^https?:\/\//i.test(address) ? address : 'https://' + address);
        const host = url.hostname.replace(/^www\./, '').replace(/\.$/, '');
        if (url.username || url.password || host.length > 253 || !/\.[a-z]{2,}$|\.xn--[a-z0-9-]+$/.test(host)) return '';
        return host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) ? host : '';
    } catch {
        return '';
    }
}

function inspect(brand, site, engine, question, answer, sources, pick) {
    const hosts = [...sources];
    const text = answer
        .replace(/\bhttps?:\/\/[^\s<>"«»]+/giu, link => {
            hosts.push(domain(link.replace(/[.,;!?…)\]}]+$/, '')));
            return ' ';
        })
        .replace(/(^|[^\p{L}\p{N}_.+-])([\p{L}\p{N}_+-]+(?:\.[\p{L}\p{N}_-]+)+(?:\/\S*)?)/gu,
            (token, before, address) => domain(address) && normalize(address) !== normalize(brand) ? before + ' ' : token);
    const literal = normalize(brand).replace(/[.*+?^$()|[\]{}\\]/g, '\\$&');
    return {
        engine,
        question: normalize(question),
        answer: normalize(answer),
        mention: new RegExp('(?:^|[^\\p{L}\\p{N}])' + literal + '(?![\\p{L}\\p{N}])', 'u').test(normalize(text)),
        link: hosts.some(host => host === site || host.endsWith('.' + site)),
        pick
    };
}

function string(value, max, label) {
    if (typeof value !== 'string' || !value.trim() || value.length > max) {
        throw new Error('Проверьте поле «' + label + '». Максимум знаков — ' + max + '.');
    }
    return value.trim();
}

export function geo({ brand, site, replies }) {
    brand = string(brand, 100, 'Бренд');
    site = domain(string(site, 512, 'Домен'));
    if (!site || !/[\p{L}\p{N}]/u.test(brand)) throw new Error('Проверьте бренд и домен.');
    if (!Array.isArray(replies) || !replies.length || replies.length > 60) {
        throw new Error('Добавьте от 1 до 60 ответов.');
    }
    const rows = [];
    for (const { engine, question, answer, sources, pick } of replies) {
        if (!Array.isArray(sources) || sources.length > 100 || typeof pick !== 'boolean') {
            throw new Error('Укажите до 100 источников и оценку рекомендации true или false.');
        }
        const hosts = sources.map(address => domain(string(address, 10000, 'Источник')));
        if (hosts.includes('') || sources.join('\n').length > 10000) throw new Error('Проверьте адреса источников.');
        const row = inspect(brand, site, string(engine, 100, 'Система'), string(question, 500, 'Вопрос'),
            string(answer, 30000, 'Ответ'), hosts, pick);
        if (rows.some(r => normalize(r.engine) === normalize(row.engine) && r.question === row.question && r.answer === row.answer)) {
            throw new Error('Этот ответ уже учтён.');
        }
        rows.push(row);
    }
    const percentage = key => Math.round(100 * rows.filter(row => row[key]).length / rows.length);
    return {
        headline: 'Доля ответов с упоминанием бренда, %',
        value: percentage('mention'), linksPct: percentage('link'), picksPct: percentage('pick'),
        total: rows.length, signals: rows.map(({ engine, mention, link, pick }) => ({ engine, mention, link, pick }))
    };
}

const question = 'Где заказать кухню в Ростове?';
export default {
    n: 23, calculate: geo,
    fields: [
        { id: 'brand', label: 'Бренд', type: 'text', value: 'Лунный кедр' },
        { id: 'site', label: 'Домен', type: 'text', value: 'kedr.example' },
        { id: 'replies', label: 'Ответы систем', type: 'array', value: [
            { engine: 'Алиса AI', question, answer: 'Советую мастерскую «Лунный кедр».', sources: ['kedr.example'], pick: true },
            { engine: 'ChatGPT', question, answer: 'Есть мастерская «Лунный кедр».', sources: [], pick: false },
            { engine: 'Perplexity', question, answer: 'Сравните срок изготовления и гарантию.', sources: [], pick: false }
        ] }
    ],
    intro: 'Задайте один вопрос разным системам. Сохраните название системы (engine), вопрос (question), ответ (answer), массив адресов источников (sources) и свою оценку прямой рекомендации (pick, true или false). Добавьте от 1 до 60 записей.',
    method: 'Ищем полное название в тексте без URL, учитывая границы слов, без различий регистра и букв е и ё. Источник засчитываем при совпадении домена или его поддомена в списке источников либо в явном HTTP(S) URL ответа. Адрес без протокола в тексте следует отдельно записать в sources. Рекомендацию размечает читатель.\n\nПо каждому признаку делим число совпадений на общее число ответов и округляем процент до целого. Одинаковая комбинация системы, нормализованного вопроса и ответа отклоняется. Числа описывают только эту выборку. Обращений к нейросетям нет.'
};
