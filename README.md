# 26 инструментов маркетинга и продаж · КЕЛЕВРО

Сколько можно платить за заявку, если придёт 60 обращений вместо 100? Какие заявки не нашлись в CRM? Что проверить перед переездом сайта? У каждого инструмента есть методика, условный пример и контрольный результат в JSON и CSV.

**SSem88/marketing-kelevro-ru** · Версия 0.4.0. Лицензия не предоставлена.

[Автономный файл](marketing-kelevro-ru.html) · [Примеры](#examples) · [Командная строка](#cli) · [Материалы КЕЛЕВРО](#routes)

![Рабочее окно КЕЛЕВРО. Расчёт цены заявки при плане в 100 обращений](docs/preview.png)

## Новое · как пять страниц потеряли 500 кликов, когда по сайту видно только −300

В [примере № 26](examples/26/README.md) две страницы выросли на 200 кликов, скрыв часть потерь. Сначала откройте вкладку «Потери». На адрес /a пришлось 40 % всех потерянных кликов. Затем снимите отметку о полноте второго файла и пересчитайте результат.

![Потери кликов, рост и общее изменение по двум неделям](docs/searchDelta.png)

На шести общих страницах изменение составит −330. Ещё два адреса есть только в одном из файлов. Пока неизвестно, почему их нет в другом периоде, итог по всей выборке определить нельзя.

## Клиент написал в пятницу в 17:55. Ответ в понедельник в 09:10 опоздал?

В [примере № 25](examples/25/README.md) смена заканчивается в 18:00. До закрытия прошло пять минут, в понедельник до ответа ещё десять. Сотрудник уложился в норматив 15 минут, хотя клиент прождал 63 часа 15 минут. Переключите режим и сравните обе оценки.

![Первый ответ сотрудника и открытые обращения в учебной очереди](docs/response.png)

Из восьми обращений оценить можно шесть. В трёх случаях сотрудники ответили вовремя. У двух клиентов на момент проверки ещё оставалось время по графику. Начните разбор с L04. Эта заявка просрочена, и клиент пока получил только сообщение бота.

## Почему дешёвая заявка может обойтись дороже

В [примере № 24](examples/24/README.md) у одной кампании заявка стоит 200 ₽, у другой 100 ₽. После возвратов, переменных затрат, размещения и работы команды у первой остаётся 4 500 ₽, у второй получается минус 500 ₽. Взгляните на четвёртую оплату в [таблице](examples/24/payments.csv) и проверьте, как один полный возврат меняет картину.

![Условный расчёт по двум рекламным кампаниям](docs/campaigns.png)

Откройте № 24 в автономном файле. Можно вводить строки вручную или загрузить две таблицы. Расчёт покажет, какие операции остались без источника, и объяснит, когда сравнивать кампании рано.

## Руководителю · как проверить смету

Сохраните файл [marketing-kelevro-ru.html](marketing-kelevro-ru.html) на компьютер и откройте его в браузере. Внутри все 26 инструментов. Для расчётов не нужны сервер и подключение к сети.

1. В инструменте № 1 оставьте учебные значения и нажмите «Рассчитать». Предельная цена заявки для рекламы составит **1 100 ₽**.
2. Измените план по целевым заявкам со 100 до 60 и повторите расчёт. Теперь предел составляет **900 ₽**.
3. Проверьте, сколько заявок подрядчик заложил в смету. В условном примере при доле оплат 20 % на привлечение можно потратить 1 400 ₽ за заявку. Команда и сервисы стоят 30 000 ₽ за период. На каждую заявку приходится 300 ₽ по плану или 500 ₽ в слабый месяц. Отсюда разница в 200 ₽.

Для сверки данных откройте [пример № 22](examples/22/README.md). Из восьми уникальных идентификаторов сайта в CRM нашлись шесть. Два несовпадения требуют проверки по журналу доставки. Они сами по себе не доказывают потерю обращений.

«Сохранить данные» создаёт файл входных значений. Кнопки отчёта выгружают результат. При смене инструмента несохранённый ввод сбрасывается.

<a id="cli"></a>
## Разработчику · запуск без зависимостей

В корне пакета выполните команды с Node.js 24 или новее. Устанавливать библиотеки не нужно.

```sh
node calculate.mjs --list
node calculate.mjs 1
node calculate.mjs stoimost-zayavki
node calculate.mjs 22 examples/22/input.json --csv
node calculate.mjs 24 examples/24/input.json
node calculate.mjs 25 examples/25/input.json
node calculate.mjs 26 examples/26/input.json
node web/build.mjs
node --test
```

Сборка заново создаёт `marketing-kelevro-ru.html` из локальных модулей. Исходные данные и контрольные файлы находятся в `examples/`. [Как предложить изменение](CONTRIBUTING.md) · [Сообщить об ошибке](.github/ISSUE_TEMPLATE/bug_report.md) · [Предложить инструмент](.github/ISSUE_TEMPLATE/feature_request.md) · [Выпуск](RELEASE.md).

<a id="examples"></a>
## Локальные примеры

Название ведёт к методике и входным данным. Контрольное значение относится к условному примеру. Смотрите единицы и пояснение в поле `headline`.

| № | Инструмент и методика | Команда | Контрольное значение |
|---|---|---|---|
| 01 | [Допустимая цена заявки](examples/01/README.md) | `node calculate.mjs 1` | 1 100 ₽ |
| 02 | [Сравнение смет подрядчиков](examples/02/README.md) | `node calculate.mjs 2` | 120 000 ₽ |
| 03 | [Цена пропущенных звонков](examples/03/README.md) | `node calculate.mjs 3` | 36 000 ₽ – 72 000 ₽ |
| 04 | [Проверка воронки продаж](examples/04/README.md) | `node calculate.mjs 4` | 15 |
| 05 | [Проверка отчёта агентства](examples/05/README.md) | `node calculate.mjs 5` | 12 500 ₽ |
| 06 | [Бюджет от плана продаж](examples/06/README.md) | `node calculate.mjs 6` | 210 000 ₽ |
| 07 | [Срок окупаемости привлечения](examples/07/README.md) | `node calculate.mjs 7` | 3-й месяц |
| 08 | [Стоимость состоявшегося визита](examples/08/README.md) | `node calculate.mjs 8` | 1 500 ₽ |
| 09 | [Расходы вне зоны обслуживания](examples/09/README.md) | `node calculate.mjs 9` | 30 % |
| 10 | [Окупаемость CRM](examples/10/README.md) | `node calculate.mjs 10` | 6 мес. |
| 11 | [Сборка и проверка UTM-меток](examples/11/README.md) | `node calculate.mjs 11` | vk |
| 12 | [Что улучшить на сайте и в продажах](examples/12/README.md) | `node calculate.mjs 12` | +6 |
| 13 | [Окупаемость скидки](examples/13/README.md) | `node calculate.mjs 13` | 100 шт. |
| 14 | [Окупаемость автоматизации](examples/14/README.md) | `node calculate.mjs 14` | 5 мес. |
| 15 | [Загрузка отдела продаж](examples/15/README.md) | `node calculate.mjs 15` | 4 |
| 16 | [SEO-страницы с потенциалом роста](examples/16/README.md) | `node calculate.mjs 16` | 1 |
| 17 | [Конкуренция страниц в поиске](examples/17/README.md) | `node calculate.mjs 17` | 1 |
| 18 | [Проверка карты перенаправлений](examples/18/README.md) | `node calculate.mjs 18` | 3 |
| 19 | [Источники ответов нейросетей](examples/19/README.md) | `node calculate.mjs 19` | 1 |
| 20 | [Сверка сведений о компании](examples/20/README.md) | `node calculate.mjs 20` | 3 |
| 21 | [Окупаемость ведения рекламы](examples/21/README.md) | `node calculate.mjs 21` | 7 |
| 22 | [Поиск потерянных заявок](examples/22/README.md) | `node calculate.mjs 22` | 25 |
| 23 | [Видимость в нейросетях](examples/23/README.md) | `node calculate.mjs 23` | 67 |
| 24 | [Доходность рекламных кампаний](examples/24/README.md) | `node calculate.mjs 24` | 4 000 ₽ |
| 25 | [Скорость ответа клиентам](examples/25/README.md) | `node calculate.mjs 25` | 3 из 6 (50 %) |
| 26 | [Потери поисковых кликов](examples/26/README.md) | `node calculate.mjs 26` | −300 кликов |

<a id="routes"></a>
## Инструменты и услуги на сайте

Для локальных расчётов переходить на сайт не нужно. Метки ссылок обозначают инструмент и место перехода в проекте. Введённые значения в ссылки не попадают.

| № | Инструмент | Обсудить задачу с КЕЛЕВРО |
|---|---|---|
| 01 | [Допустимая цена заявки](https://kelevro.ru/instrumenty/stoimost-zayavki?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=01_readme_tool) | [Проверить цену заявки](https://kelevro.ru/uslugi/reklama/kontekstnaya-reklama?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=01_readme_service) · Настройка контекстной рекламы |
| 02 | [Сравнение смет подрядчиков](https://kelevro.ru/instrumenty/sravnenie-smet?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=02_readme_tool) | [Сопоставить сметы](https://kelevro.ru/uslugi/strategiya-i-audit/audit-marketinga?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=02_readme_service) · Аудит маркетинга |
| 03 | [Цена пропущенных звонков](https://kelevro.ru/instrumenty/propushchennye-zvonki?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=03_readme_tool) | [Разобрать пропущенные звонки](https://kelevro.ru/uslugi/otdely-prodazh/audit-otdela-prodazh?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=03_readme_service) · Аудит отдела продаж |
| 04 | [Проверка воронки продаж](https://kelevro.ru/instrumenty/voronka-prodazh?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=04_readme_tool) | [Проверить воронку](https://kelevro.ru/uslugi/otdely-prodazh/audit-otdela-prodazh?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=04_readme_service) · Аудит отдела продаж |
| 05 | [Проверка отчёта агентства](https://kelevro.ru/instrumenty/proverka-otcheta-agentstva?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=05_readme_tool) | [Разобрать отчёт агентства](https://kelevro.ru/uslugi/strategiya-i-audit/audit-marketinga?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=05_readme_service) · Аудит маркетинга |
| 06 | [Бюджет от плана продаж](https://kelevro.ru/instrumenty/byudzhet-ot-plana-prodazh?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=06_readme_tool) | [Сверить план и бюджет](https://kelevro.ru/uslugi/strategiya-i-audit/marketingovaya-strategiya?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=06_readme_service) · Маркетинговая стратегия |
| 07 | [Срок окупаемости привлечения](https://kelevro.ru/instrumenty/srok-okupaemosti-privlecheniya?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=07_readme_tool) | [Разобрать срок окупаемости](https://kelevro.ru/uslugi/analitika/skvoznaya-analitika?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=07_readme_service) · Сквозная аналитика |
| 08 | [Стоимость состоявшегося визита](https://kelevro.ru/instrumenty/stoimost-sostoyavshegosya-vizita?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=08_readme_tool) | [Сверить записи и визиты](https://kelevro.ru/uslugi/analitika/skvoznaya-analitika?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=08_readme_service) · Сквозная аналитика |
| 09 | [Расходы вне зоны обслуживания](https://kelevro.ru/instrumenty/zayavki-iz-chuzhih-gorodov?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=09_readme_tool) | [Проверить географию рекламы](https://kelevro.ru/uslugi/reklama/kontekstnaya-reklama?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=09_readme_service) · Настройка контекстной рекламы |
| 10 | [Окупаемость CRM](https://kelevro.ru/instrumenty/okupaemost-crm?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=10_readme_tool) | [Оценить внедрение CRM](https://kelevro.ru/uslugi/crm-i-avtomatizaciya/vnedrenie-crm?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=10_readme_service) · Внедрение CRM |
| 11 | [Сборка и проверка UTM-меток](https://kelevro.ru/instrumenty/proverka-utm-metok?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=11_readme_tool) | [Проверить передачу меток](https://kelevro.ru/uslugi/analitika/skvoznaya-analitika?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=11_readme_service) · Сквозная аналитика |
| 12 | [Что улучшить на сайте и в продажах](https://kelevro.ru/instrumenty/rost-konversii-sajta?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=12_readme_tool) | [Разобрать путь до заявки](https://kelevro.ru/uslugi/sajty/razrabotka-lendinga?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=12_readme_service) · Разработка лендинга |
| 13 | [Окупаемость скидки](https://kelevro.ru/instrumenty/okupaemost-skidki?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=13_readme_tool) | [Проверить условия акции](https://kelevro.ru/uslugi/strategiya-i-audit/marketingovaya-strategiya?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=13_readme_service) · Маркетинговая стратегия |
| 14 | [Окупаемость автоматизации](https://kelevro.ru/instrumenty/okupaemost-avtomatizacii?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=14_readme_tool) | [Оценить автоматизацию](https://kelevro.ru/uslugi/ii/ii-avtomatizaciya?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=14_readme_service) · ИИ-автоматизация |
| 15 | [Загрузка отдела продаж](https://kelevro.ru/instrumenty/zagruzka-otdela-prodazh?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=15_readme_tool) | [Разобрать нагрузку отдела](https://kelevro.ru/uslugi/otdely-prodazh/audit-otdela-prodazh?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=15_readme_service) · Аудит отдела продаж |
| 16 | [SEO-страницы с потенциалом роста](https://kelevro.ru/instrumenty/seo-potencial-stranic?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=16_readme_tool) | [Найти точки роста SEO](https://kelevro.ru/uslugi/seo/seo-prodvizhenie?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=16_readme_service) · SEO-продвижение |
| 17 | [Конкуренция страниц в поиске](https://kelevro.ru/instrumenty/konkurenciya-stranic?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=17_readme_tool) | [Разобрать конкуренцию страниц](https://kelevro.ru/uslugi/seo/seo-prodvizhenie?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=17_readme_service) · SEO-продвижение |
| 18 | [Проверка карты перенаправлений](https://kelevro.ru/instrumenty/proverka-redirektov?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=18_readme_tool) | [Проверить перенаправления](https://kelevro.ru/uslugi/sajty/podderzhka-sajta?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=18_readme_service) · Поддержка сайта |
| 19 | [Источники ответов нейросетей](https://kelevro.ru/instrumenty/istochniki-nejrosetej?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=19_readme_tool) | [Разобрать источники ответов](https://kelevro.ru/uslugi/seo/geo-prodvizhenie?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=19_readme_service) · GEO-продвижение |
| 20 | [Сверка сведений о компании](https://kelevro.ru/instrumenty/sverka-faktov-kompanii?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=20_readme_tool) | [Сверить карточки филиалов](https://kelevro.ru/uslugi/seo/prodvizhenie-na-kartah?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=20_readme_service) · Продвижение на картах |
| 21 | [Окупаемость ведения рекламы](https://kelevro.ru/instrumenty/okupaemost-vedeniya-direkta?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=21_readme_tool) | [Разобрать мою смету](https://kelevro.ru/uslugi/reklama/kontekstnaya-reklama/vedenie-yandeks-direkta?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=21_readme_service) · Ведение Яндекс Директа |
| 22 | [Поиск потерянных заявок](https://kelevro.ru/instrumenty/poteryannye-zayavki?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=22_readme_tool) | [Проверить путь заявки](https://kelevro.ru/uslugi/crm-i-avtomatizaciya/vnedrenie-crm?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=22_readme_service) · Внедрение CRM |
| 23 | [Видимость в нейросетях](https://kelevro.ru/instrumenty/proverka-geo?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=23_readme_tool) | [Обсудить видимость бренда](https://kelevro.ru/uslugi/seo/geo-prodvizhenie?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=23_readme_service) · GEO-продвижение |
| 24 | [Доходность рекламных кампаний](https://kelevro.ru/instrumenty/dohod-po-kampaniyam?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=24_readme_tool) | [Обсудить связь рекламы с оплатами](https://kelevro.ru/uslugi/analitika/skvoznaya-analitika?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=24_readme_service) · Сквозная аналитика |
| 25 | [Скорость ответа клиентам](https://kelevro.ru/instrumenty/srok-pervogo-otveta?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=25_readme_tool) | [Обсудить задержки первого ответа](https://kelevro.ru/uslugi/otdely-prodazh/audit-otdela-prodazh?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=25_readme_service) · Аудит отдела продаж |
| 26 | [Потери поисковых кликов](https://kelevro.ru/instrumenty/poteri-poiskovyh-klikov?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=26_readme_tool) | [Обсудить падение кликов](https://kelevro.ru/uslugi/seo/seo-prodvizhenie?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=26_readme_service) · SEO-продвижение |

## Расчёт на своих данных

1. Создайте папку `local` в корне пакета. Скопируйте в неё файл `input.json` из нужного примера. Папка исключена из Git.
2. Замените значения, сохранив ключи. Вводите долю в процентах, например 20 для одной пятой. Единицы и допустимые значения приведены у каждого примера.
3. Для первого расчёта выполните `node calculate.mjs 1 local/input.json`. Для CSV добавьте `--csv` последним аргументом. Номер выбирает методику. Если путь отсутствует, программа читает встроенный пример.
4. Сверяйте результаты за один период и по одной группе клиентов. Сценарные оценки зависят от введённых допущений.

Таблицы во входном JSON хранятся строкой. Разделяйте строки через `\n`, столбцы через точку с запятой. В примерах с таблицей есть отдельный CSV с заголовком. Чтобы подставить содержимое своего CSV в поле `rows`, сохраните его в UTF-8 как `local/rows.csv` и выполните из корня пакета следующую команду для примера № 2.

```sh
node --input-type=module -e "import {readFileSync} from 'node:fs'; import {calculate} from './engine/index.mjs'; console.log(calculate(2,{rows:readFileSync('local/rows.csv','utf8')}))"
```

В расчётах № 2 и 7 допускается до 1 000 строк, в № 15 — до 24 строк, в остальных таблицах — до 10 000. Сохраните порядок столбцов и избегайте переносов внутри ячейки. Дополните объект остальными полями из соответствующего примера.

Командная строка принимает JSON в UTF-8 размером до 8 МиБ. Вместо пути можно передать `-` и направить JSON в стандартный ввод. Для каждого расчёта также действуют собственные ограничения. Пример для PowerShell в корне проекта

```powershell
Get-Content -Raw -Encoding utf8 examples/01/input.json | node calculate.mjs 1 -
```

Для сверки заявок [№ 22](examples/22/README.md) загрузите обезличенные ID. Если выгрузка пуста, подтвердите это отдельной отметкой. Совпадение названия системы, вопроса и ответа в [№ 23](examples/23/README.md) считается повтором независимо от регистра.

В [№ 24](examples/24/README.md) нужны две таблицы с обязательными заголовками. На каждую таблицу действует ограничение в 1 500 000 байт UTF-8 и 10 000 строк данных. Управленческие выводы зависят от выбранного периода и полноты связи заявок с оплатами.

В [№ 25](examples/25/README.md) нужны время поступления и отметка о первом ответе человека. Там же описаны правила для автоответов, исключений в графике и открытых заявок. Для каждой таблицы действует тот же лимит, что у № 24.

Для [№ 26](examples/26/README.md) возьмите два отчёта по страницам и независимые контрольные числа. При неполной выгрузке сравниваются только общие страницы. Причины потерь предстоит проверить по отчётам поиска и истории изменений сайта.

## Как читать отчёт

- В `result.json` сохранён полный ответ. Поля `headline` и `value` образуют одну пару. В зависимости от задачи дополнительно выводятся метрики, пояснения, рекомендации и таблицы.
- В `result.csv` на каждое значение приходится строка с путём в JSON и значением. Нумерация элементов массива начинается с нуля. Файл содержит метку UTF-8 BOM и разделитель «точка с запятой». Перед значениями, похожими на формулы, добавлен апостроф. За исходным значением обращайтесь к JSON.
- Для вызова из JavaScript используйте `calculate(номер, объект)` из [engine/index.mjs](engine/index.mjs). При ошибке ввода командная строка завершится с кодом 1.
- В каталоге [tests](tests/) проверяются формулы, крайние случаи и воспроизводимость сохранённых примеров. Историю изменений смотрите в [журнале](CHANGELOG.md).

## Данные и ограничения

Примеры вымышлены. Расчёты идут локально. Адреса разбираются как строки без проверки доступности сайтов. Ответы нейросетей для анализа собирает сам пользователь. Используйте обезличенные данные, исключите из ссылок служебные параметры и не добавляйте личные выгрузки или отчёты в Git.

Решение о лицензии принимает правообладатель. Лицензия на распространение в этом комплекте отсутствует.

[Устройство проекта и проверка изменений](CONTRIBUTING.md) · [Безопасная работа с файлами](SECURITY.md)
