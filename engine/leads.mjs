function parse(text, allowFirstId) {
    if (typeof text !== 'string' || text.length > 1400000) throw new Error('Нужна строка до 1 400 000 знаков.');
    const counts = new Map();
    let total = 0;
    const raw = text.replace(/^[\r\n]+|[\r\n]+$/g, '');
    if (/[\r\n]/.test(raw) && /[,;\t]/.test(raw)) throw new Error('Для таблицы выберите только один столбец ID.');
    for (const row of raw.split(/[\r\n,;\t]/)) {
        const id = row.trim().replace(/^"([^"]+)"$/, '$1');
        if (!id) continue;
        if (!total && allowFirstId !== true && /^(?:id|ид|lead[_ -]?id|id[_ -]?заявки|идентификатор)$/iu.test(id)) {
            throw new Error('Первая запись похожа на заголовок. Если это настоящий ID, укажите allowFirstId = true.');
        }
        if (++total > 10000) throw new Error('Допустимо до 10 000 записей на список.');
        if (!/^[\p{L}\p{N}_.:#-]{1,128}$/u.test(id) || !/[\p{L}\p{N}]/u.test(id)) {
            throw new Error('Проверьте ID в записи № ' + total + '.');
        }
        counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    if (!total) throw new Error('Заполните список ID.');
    return { counts, total };
}

export function leads({ site, crm, none = false, allowFirstId = false }) {
    if (typeof allowFirstId !== 'boolean') throw new Error('Укажите allowFirstId как true или false.');
    if (typeof none !== 'boolean' || (none && crm !== '' && crm !== undefined)) {
        throw new Error('Для пустой CRM укажите none = true и оставьте crm пустым.');
    }
    const a = parse(site, allowFirstId);
    const b = none ? { counts: new Map(), total: 0 } : parse(crm, allowFirstId);
    const difference = (x, y) => [...x.counts.keys()].filter(id => !y.counts.has(id));
    const repeats = x => [...x.counts].filter(([, count]) => count > 1);
    const missing = difference(a, b);
    return {
        headline: 'Доля уникальных ID сайта без совпадения в CRM, %',
        value: 100 * missing.length / a.counts.size,
        uniqueSite: a.counts.size, matched: a.counts.size - missing.length,
        missing, extra: difference(b, a),
        duplicates: a.total - a.counts.size + b.total - b.counts.size,
        siteRepeats: repeats(a), crmRepeats: repeats(b)
    };
}

export default {
    n: 22, calculate: leads,
    fields: [
        { id: 'site', type: 'text', label: 'ID принятых заявок сайта', value: 'TEST-01\nTEST-02\nTEST-03\nTEST-04\nTEST-04\nTEST-05\nTEST-06\nTEST-07\nTEST-08' },
        { id: 'crm', type: 'text', label: 'ID заявок в CRM', value: 'TEST-01\nTEST-03\nTEST-03\nTEST-04\nTEST-05\nTEST-06\nTEST-08\nTEST-09' },
        { id: 'none', type: 'boolean', label: 'Подтверждено отсутствие заявок в CRM', value: false },
        { id: 'allowFirstId', type: 'boolean', label: 'Первая запись ID является номером заявки', value: false }
    ],
    intro: 'Используйте один столбец обезличенных ID без заголовка за один период. Только для однострочного списка допустимы запятая, точка с запятой и табуляция. Сохраните начальные нули. Если первое значение ID действительно относится к заявке, укажите allowFirstId = true.',
    method: 'Сравниваем два множества ID с учётом регистра. Делим количество отсутствующих в CRM номеров на число уникальных ID сайта и умножаем на 100. Отдельно считаем лишние строки сверх первого вхождения на каждой стороне. В списках повторов каждая пара содержит ID и общее число его вхождений.\n\nПропуски требуют проверки журнала доставки, задержек и объединений карточек. Автоматической отправки заявок здесь нет. Если CRM действительно пуста, задайте none = true и пустую строку crm.'
};
