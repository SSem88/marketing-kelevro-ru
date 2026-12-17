import test from 'node:test';
import assert from 'node:assert/strict';
import {prepare,csv,rowsFrom} from '../engine/input.mjs';
import a from '../engine/finance.mjs';
import b from '../engine/growth.mjs';
import c from '../engine/discovery.mjs';
test('Проверка типов до отображения файла с координатами ошибки', () => {
    for (const [id, sample, column] of [
        [2,'А;Работа;месяц;один',3], [7,'1;100;200;100;1,234',4],
        [9,'Курск;200;1,2;0',2], [15,'25:00;1;2',0],
        [16,'тест;/a;тип;0;10;2',3], [17,'2026-02-29;тест;/a;100',0]
    ]) {
        const tool=[...a,...b,...c].find(t=>t.n===id);
        const field=tool.fields.find(f=>f.id==='rows');
        assert.throws(()=>prepare({n:id,fields:[field]},{rows:sample}),
            e=>e.field==='rows'&&e.row===0&&e.column===column);
    }
});
for (const t of [...a,...b,...c]) test('Ввод и экспорт примера №' + t.n, () => {
    const values = Object.fromEntries(t.fields.map(f=>[f.id,String(f.value)]));
    const data=prepare(t,values);
    const result=t.calculate(data);
    assert.ok(result.headline);
    assert.doesNotMatch(JSON.stringify(result), /NaN|undefined|Infinity/);
    for (const f of t.fields.filter(f=>f.type==='table')) {
        const file=csv([f.columns,...data[f.id]]);
        assert.deepEqual(rowsFrom(file,f.columns),data[f.id]);
        assert.deepEqual(rowsFrom(data[f.id].map(row=>row.join('\t')).join('\n'),f.columns),data[f.id]);
    }
});
test('20. Нестандартный заголовок убирается по явному выбору, стандартный только один раз', () => {
    const headers = ['Источник','Поле','Значение'];
    const raw = 'Площадка;Ключ;Данные\r\nОфис;Цена;1000\r\nКарты;Цена;1000';
    const rows = rowsFrom(raw, headers, true);
    assert.equal(rowsFrom(raw, headers).length, 3);
    assert.equal(rows.length, 2);
    assert.equal(c.find(t => t.n === 20).calculate({reference:'Офис', rows}).value, '0');
    assert.equal(rowsFrom(headers.join(';') + '\n' + raw, headers, true).length, 3);
});

test('17. Импорт различает строку файла и координаты в редакторе', () => {
    const tool = c.find(t => t.n === 17);
    const raw = 'Дата;Запрос;Страница;Показы\n2026-07-01;матрас;/x;1\n\n2026-07-02;матрас;/y;нет';
    const rows = rowsFrom(raw, tool.fields[0].columns);
    assert.deepEqual(rows.sourceLines, [2,4]);
    assert.throws(() => prepare(tool, {rows}), {field:'rows',row:1,column:3,message:/таблицы 4/});
});

test('Блокировка формул в CSV',()=>{
    for (const v of ['-2+3','  +1234','=1','@x']) assert.ok(csv([[v]]).startsWith('\uFEFF"\''));
    assert.equal(csv([['-']]),'\uFEFF"-"');
});
test('Запятые между колонками и точка с запятой в названии подрядчика', () => {
    const text = '"И;кс",Запуск,разово,10000\r\nИгрек,Запуск,разово,8000';
    const t = a.find(x => x.n === 2);
    const input = prepare(t, {rows:text});
    assert.equal(input.rows[0][0], 'И;кс');
    assert.equal(t.calculate(input).value.replace(/\s/g,''), '2000₽');
});
test('Кавычки и табуляция в первой ячейке не задают разделитель', () => {
    assert.deepEqual(rowsFrom('"Студия ""А""; Б\tВ",100', ['Кто','Сумма']), [['Студия "А"; Б\tВ','100']]);
    assert.deepEqual(rowsFrom('"Ростов, центр";1,50', ['Кто','Сумма']), [['Ростов, центр','1,50']]);
    assert.deepEqual(rowsFrom('А\tБ; В\t1,5', ['Кто','Что','Сумма']), [['А','Б; В','1,5']]);
});
test('Пустая крайняя ячейка TSV остаётся на своём месте', () => {
    assert.deepEqual(rowsFrom('\tБ\nВ\t\r\n', ['Лево','Право']), [['','Б'],['В','']]);
});

const allTools = [...a, ...b, ...c];
function checked(n, override) {
    const t = allTools.find(x => x.n === n);
    return prepare(t, {...Object.fromEntries(t.fields.map(f => [f.id, f.value])), ...override});
}

test('Структурированные данные дают те же результаты, что и исходные таблицы', () => {
    for (const t of allTools) {
        const values = checked(t.n);
        assert.deepEqual(checked(t.n, values), values);
        assert.deepEqual(t.calculate(checked(t.n, values)), t.calculate(values));
    }
    const columns = c.find(t => t.n === 20).fields.find(f => f.id === 'rows').columns;
    assert.deepEqual(checked(20, {rows:[columns]}).rows, [columns]);
    const rows = [['И;кс', 'Работа «А, Б»', 'разово', ''], ['Игрек', 'Работа «А, Б»', 'разово', '?']];
    assert.deepEqual(checked(2, {rows}).rows, rows);
});

test('Некорректные строки и ячейки не приводятся к строкам автоматически', () => {
    for (const rows of [[], [{}], [null], [['Город']], [['А','Б','В','Г']], Array(1)]) {
        assert.throws(() => checked(20, {rows}), {field:'rows'});
    }
    for (const value of [null, 123, {}, ['В'], '', 'А\nБ', 'А\u0007Б', 'А\u202eБ', '<b>текст</b>', 'А'.repeat(2049)]) {
        assert.throws(() => checked(20, {rows:[['Офис','Город','Тула'], ['Карты','Город',value]]}),
            {field:'rows', row:1, column:2});
    }
    assert.throws(() => checked(20, {rows:'Офис;Город;Тула\nКарты;Город;<b>текст</b>'}),
        {field:'rows', row:1, column:2});
    assert.throws(() => checked(20, {rows:'Офис;Город;Тула\u000b\nКарты;Город;Тула'}),
        {field:'rows', row:0});
    assert.throws(() => checked(19, {brand:{}}), {field:'brand'});
    assert.throws(() => checked(19, {brand:'Св\u200bет'}), {field:'brand'});
    assert.throws(() => checked(19, {brand:'<b>Свет</b>'}), {field:'brand'});
    assert.throws(() => checked(1, {margin:[123]}), {field:'margin'});
    assert.throws(() => checked(1, {margin:'100.00000001'}), {field:'margin'});
    assert.equal(checked(1, {margin:'123,50'}).margin, 123.5);
});

test('Названия, кириллица и реквизиты не теряют знаки препинания', () => {
    const rows = [['Офис', 'График', 'Пн–Пт 09:00–18:00'], ['Офис', 'Цена', 'от 1 500 ₽'],
        ['Офис','Услуги','Мытьё | Укладка'], ['Офис','Телефон','+7 (000) 000-00-00'], ['Сайт','Цена','-']];
    assert.deepEqual(checked(20, {rows}).rows, rows);
    assert.equal(checked(9, {zone:'Ростов-на-Дону, Йошкар-Ола'}).zone, 'Ростов-на-Дону, Йошкар-Ола');
    assert.equal(checked(19, {brand:"Зал «А & Б» — L'été"}).brand, "Зал «А & Б» — L'été");
});

test('Проверка адресов учитывает назначение каждого поля', () => {
    const url = 'https://пример.рф/цены?вид=стрижка%20и%20уход&город=Тула#лето';
    assert.equal(checked(11, {url}).url, url);
    assert.equal(checked(11, {links:[]}).links, '');
    assert.equal(checked(11, {links:[url, url]}).links, url + '\n' + url);
    assert.equal(checked(18, {old:['/путь?тест=1', url]}).old, '/путь?тест=1\n' + url);
    assert.deepEqual(checked(19, {rows:[['1','А','пример.рф/блог'], ['2','Б','-']]}).rows[0], ['1','А','пример.рф/блог']);
    for (const line of ['//пример.рф', 'строка', 'https:///нет', 'https://<текст>', 'https://сайт.рф/мой раздел']) {
        assert.throws(() => checked(11, {links:[url, line]}), {field:'links', row:1, column:0});
        assert.throws(() => checked(18, {rows:[['/тест', line]]}), {field:'rows', row:0, column:1});
    }
    assert.throws(() => checked(18, {old:[]}), {field:'old'});
    assert.throws(() => checked(11, {links:Array(501).fill(url)}), {field:'links'});
});

test('Лимиты таблиц одинаковы для файлов и формы', () => {
    const row = ['Офис', 'Цена', 'от 1 500 ₽'];
    const rows = Array(10000).fill(row);
    assert.equal(checked(20, {rows}).rows.length, 10000);
    assert.throws(() => checked(20, {rows:[...rows, row]}), {field:'rows'});
    assert.throws(() => checked(20, {rows:('А;Б;В\n').repeat(10001)}), {field:'rows'});
    assert.throws(() => checked(20, {rows:Array(1000).fill(['А','Б','В'.repeat(1600)])}), /1,5 млн/);
    assert.throws(() => rowsFrom('А'.repeat(1500001), ['Значение']), /1,5 млн/);
});

test('CSV сохраняет ячейки с разделителем и защищает полноширинные префиксы', () => {
    for (const v of ['＋123', '＝123', '－1', '＠название', '\tслово', '\u200b=1']) {
        assert.ok(csv([[v]]).startsWith('\uFEFF"\''));
    }
    const name = 'Зал "А; Б"';
    assert.deepEqual(rowsFrom(csv([[name, 'от 1500']]), ['Название', 'Цена']), [[name,'от 1500']]);
});
