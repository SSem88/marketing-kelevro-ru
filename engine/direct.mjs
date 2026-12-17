import { prepare } from './input.mjs';

const rubles = (id, label, value, min = 0) => ({ id, label, value, min, max: 100000000, step: 1 });
const fields = [
    rubles('start', 'Лендинг и запуск, ₽ разово', 61000),
    rubles('ads', 'Бюджет на клики, ₽ в месяц', 30000),
    rubles('fee', 'Работа агентства, ₽ в месяц', 49000),
    rubles('own', 'Своё время или сотрудник, ₽ в месяц', 0),
    rubles('other', 'Прочие расходы за три месяца, ₽', 0),
    rubles('margin', 'Маржинальный доход с продажи, ₽', 21000, 1),
    { id: 'rate', label: 'Доля заявок, дошедших до оплаты, %', value: 20, min: 0.1, max: 100, step: 0.1 }
];

export function direct(values) {
    const { start, ads, own, fee, other, margin, rate } = prepare({ fields }, values);
    const common = start + 3 * ads + other;
    function scenario(monthly) {
        const total = common + 3 * monthly;
        const sales = Math.ceil(total / margin);
        return { total, sales, leads: Math.ceil(sales * 1000 / Math.round(rate * 10)) };
    }
    const self = scenario(own);
    const agency = scenario(fee);
    const delta = agency.total - self.total;
    return {
        headline: delta === 0 ? 'Оба варианта стоят одинаково'
            : delta > 0 ? 'Продаж для покрытия доплаты агентству' : 'Продаж для покрытия доплаты своей команде',
        value: Math.ceil(Math.abs(delta) / margin),
        delta, self, agency
    };
}

export default {
    n: 21, fields, calculate: direct,
    intro: 'Задайте одинаковую стоимость запуска и кликов в обоих вариантах. Учтите время сотрудника по стоимости его работы.',
    method: 'К запуску и прочим расходам прибавляем три месячных бюджета на клики. Для каждого варианта добавляем три месячных платежа за ведение. Общие расходы делим на маржинальный доход с заказа и округляем вверх. Затем делим целое число продаж на долю оплат и снова округляем вверх.\n\nВ delta хранится разница расходов агентства и своей команды в рублях. Делим её модуль на доход с заказа и округляем вверх один раз. Разница двух округлённых порогов продаж может дать другую величину. Порог не предсказывает будущий спрос.'
};
