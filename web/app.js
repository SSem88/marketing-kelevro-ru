// Values from files are always data. No remote resources, local storage or HTML interpolation.
const byId = id => document.getElementById(id);
const text = (tag, value, cls) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    element.textContent = String(value ?? '');
    return element;
};
const number = n => String(n).padStart(2, '0');
const narrow = matchMedia('(max-width:980px)');
const clean = s => s.toLowerCase().replace(/ё/g,'е').replace(/сео/g,'seo').replace(/срм/g,'crm').trim();
const blocks = ['Экономика рекламы','Продажи и процессы','Поиск и видимость','Практические проверки'];
const tableTools = new Map([
    [campaigns, { key:'campaigns', mount:mountCampaigns }],
    [response, { key:'response', mount:mountResponse }],
    [searchDelta, { key:'searchDelta', mount:mountSearchDelta }]
]);
const group = n => blocks[n === campaigns.n || n < 8 ? 0 : n === response.n || n < 16 ? 1 : n === searchDelta.n || n < 21 ? 2 : 3];
const defaultInput = t => Object.fromEntries(t.fields.map(f=>[f.id,structuredClone(f.value)]));
const jsonText = obj => JSON.stringify(obj,null,2)+'\n';
let tool, data, report, revision=0, changed=false, tableEditor=null;
const byFile = f => ['array','table','textarea'].includes(f.type) || (tool.n===22 && ['site','crm'].includes(f.id));
const fields = byId('fields');
const disable = disabled => { for (const key of ['json','csv','save']) byId(key).disabled=disabled; };

function menu() {
    const query = clean(byId('search').value).replace(/^№\s*/,'');
    const matches = catalog.filter(({n,name}) => query.split(/\s+/).every(word=>
        /^\d+$/.test(word) ? n===Number(word) : clean(name+' '+group(n)).includes(word)));
    byId('tools').replaceChildren();
    byId('count').textContent=matches.length;
    if (!matches.length) byId('tools').append(text('p','Ничего не найдено. Попробуйте другое слово.'));
    for (const {n,name} of matches) {
        const button=text('button','');
        button.dataset.tool=n;
        button.append(text('small',number(n)),text('span',name));
        if (n===tool.n) button.setAttribute('aria-current','page');
        button.onclick=()=>{
            if (n!==tool.n && (tableEditor?.isDirty() ?? changed) && !confirm('Открыть другой инструмент и сбросить несохранённые изменения?')) return;
            if (n!==tool.n) select(n);
            if (narrow.matches) byId('nav').open=false;
            byId('title').focus({preventScroll:true});
            window.scrollTo(0,0);
        };
        byId('tools').append(button);
    }
}
function message(value='', id) {
    const error=byId('error');
    error.hidden=!value;
    error.textContent=value;
    for (const field of fields.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
    const input=byId('field-'+id);
    if (value && input) {
        input.setAttribute('aria-invalid','true');
        input.focus();
    }
}
function pending() {
    changed=true;
    report=null;
    disable(true);
    message();
    byId('headline').textContent='Данные изменились';
    byId('value').textContent='—';
    byId('note').textContent='Нажмите «Рассчитать», чтобы обновить результат.';
    byId('source').textContent='Свои данные';
    byId('metrics').replaceChildren();
    byId('tables').replaceChildren();
    byId('tips').hidden=true;
}
function reading(active) {
    byId('form').setAttribute('aria-busy',String(active));
    for(const control of fields.querySelectorAll('input,select')) control.disabled=active;
    byId('form').querySelector('[type=submit]').disabled=active;
    byId('import').disabled=active;
}
async function readUpload(file) {
    if (!file || file.size > 8*1024*1024) throw Error('Выберите файл UTF-8 размером до 8 МиБ.');
    return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
}
function formatError(e) {
    if (e instanceof SyntaxError) return 'Проверьте синтаксис файла JSON.';
    if (e instanceof TypeError || e instanceof DOMException) return 'Проверьте структуру данных и кодировку UTF-8.';
    return String(e.message).slice(0,300);
}
function drawFields() {
    fields.replaceChildren();
    for (const f of tool.fields) {
        const block=text('div',''), label=text('label',f.label);
        const id='field-'+f.id;
        label.htmlFor=id;
        const input=document.createElement(f.type==='select'?'select':'input');
        input.id=id;
        input.name=f.id;
        block.append(label,input);
        if (byFile(f)) {
            const array=f.type==='array';
            input.type='file';
            input.accept=array?'.json':'.csv,.txt,.tsv';
            block.append(text('span',array?'Массив ответов в JSON.':(f.columns?'CSV или TSV · '+f.columns.join(' / '):'Текстовый файл в UTF-8, одна запись в строке.'),'help'));
            const details=text('details','');
            const preview=text('pre','');
            const update=()=>{
                const sample=array?jsonText(data[f.id]):String(data[f.id]??'');
                preview.textContent=sample.slice(0,1800)+(sample.length>1800?'\n…':'');
            };
            update();
            details.append(text('summary','Посмотреть данные'),preview);
            block.append(details);
            input.onchange=async()=>{
                if (!input.files.length) return;
                const ticket=++revision;
                pending();
                reading(true);
                try {
                    const raw=await readUpload(input.files[0]);
                    if (ticket!==revision) return;
                    const value=array?JSON.parse(raw):raw;
                    if (array && !Array.isArray(value)) throw Error('Для ответов нужен массив JSON.');
                    data[f.id]=value;
                    if (tool.n===22 && f.id==='crm') data.none=byId('field-none').checked=false;
                    update();
                } catch(e) {
                    if (ticket!==revision) return;
                    data[f.id]=array?[]:'';
                    input.value='';
                    update();
                    message(formatError(e),f.id);
                } finally {
                    if (ticket===revision) reading(false);
                }
            };
        } else if (f.type==='boolean') {
            input.type='checkbox';
            input.checked=Boolean(data[f.id]);
            label.prepend(input,document.createTextNode(' '));
            input.onchange=()=>{
                data[f.id]=input.checked;
                if (tool.n===22 && f.id==='none' && input.checked) {
                    data.crm='';
                    drawFields();
                }
                pending();
            };
        } else {
            if (f.type==='select') {
                for (const [key,v] of Object.entries(f.options)) input.add(new Option(v,key));
            } else if (!f.type || f.type==='number') {
                input.type='text';
                input.inputMode=f.step===1?'numeric':'decimal';
                input.maxLength=32;
                input.pattern='[0-9]+([.,][0-9]+)?';
            } else {
                input.type='text';
                input.maxLength=2048;
                input.spellcheck=false;
            }
            input.value=data[f.id]??'';
            input.oninput=()=>{data[f.id]=input.value;pending();};
        }
        if (f.help) {
            const help=text('span',f.help,'help');
            help.id=id+'-help';
            input.setAttribute('aria-describedby',help.id);
            block.append(help);
        }
        fields.append(block);
    }
}
function showTable({title='Подробный результат',columns,rows}) {
    if (!rows?.length) return;
    const card=text('section','','card'), scroll=text('div','','scroll');
    scroll.tabIndex=0;
    const table=text('table',''), head=table.createTHead().insertRow();
    for (const column of columns) head.append(text('th',column));
    const body=table.createTBody();
    for (const row of rows.slice(0,100)) {
        const tr=body.insertRow();
        for (const cell of row) tr.append(text('td',cell));
    }
    scroll.append(table);
    card.append(text('h2',title),scroll);
    if (rows.length>100) card.append(text('p','Показаны первые 100 строк. Полные данные есть в отчёте.','help'));
    byId('tables').append(card);
}
function show(r) {
    report=r;
    disable(false);
    message();
    byId('headline').textContent=r.headline;
    byId('value').textContent=String(r.value)+([22,23].includes(tool.n)?' %':'');
    byId('note').textContent=r.note??'';
    const metrics=byId('metrics');
    metrics.replaceChildren();
    byId('tables').replaceChildren();
    let lines=r.metrics||[];
    if (tool.n===21) {
        lines=[['Разница в расходах',r.delta.toLocaleString('ru-RU')+' ₽'],['Продаж своими силами',r.self.sales],['Продаж с агентством',r.agency.sales]];
    } else if (tool.n===22) {
        lines=[['Уникальных ID сайта',r.uniqueSite],['Совпадений',r.matched],['Нет в CRM',r.missing.length],['Есть только в CRM',r.extra.length],['Повторных строк',r.duplicates]];
        showTable({title:'Расхождения',columns:['ID','Статус'],rows:[...r.missing.map(v=>[v,'Нет в CRM']),...r.extra.map(v=>[v,'Только в CRM'])]});
    } else if (tool.n===23) {
        lines=[['Проверено ответов',r.total],['Ссылка на домен',r.linksPct+' %'],['Прямая рекомендация',r.picksPct+' %']];
        showTable({title:'Сигналы по системам',columns:['Система','Бренд','Ссылка','Рекомендация'],
            rows:r.signals.map(s=>[s.engine,...[s.mention,s.link,s.pick].map(v=>v?'Да':'Нет')])});
    }
    for (const [name,value] of lines) {
        const line=text('p','');
        line.append(text('span',name),text('b',value));
        metrics.append(line);
    }
    const tips=byId('tips');
    tips.replaceChildren(text('h2','Что проверить'));
    tips.hidden=!r.advice?.length;
    for(const tip of r.advice??[]) tips.append(text('p',tip));
    if (r.table) showTable(r.table);
    for (const t of r.tables??[]) showTable(t);
    if (typeof r.copy==='string' && r.copy) showTable({title:'Для копирования',columns:['Значение'],rows:[[r.copy]]});
}
function select(n) {
    revision++;
    if (tableEditor) {
        tableEditor.destroy();
        tableEditor=null;
        byId('editor-editor').replaceChildren();
        byId('editor-file').value='';
        byId('editor-status').textContent='';
    }
    tool=getTool(n);
    const widget=tableTools.get(tool);
    byId('standard').hidden=!!widget;
    byId('editor-panel').hidden=!widget;
    byId('intro').hidden=!!widget;
    byId('method').closest('details').hidden=!!widget;
    reading(false);
    data=null;
    report=null;
    changed=false;
    byId('category').textContent=number(n)+'  /  '+group(n);
    const entry=catalog.find(x=>x.n===n);
    byId('title').textContent=entry.name;
    byId('service').textContent=entry.service;
    byId('next-title').textContent=entry.title;
    byId('next-text').textContent=entry.text;
    byId('service-link').textContent=entry.cta;
    byId('service-link').href=entry.serviceUrl;
    byId('tool-link').href=entry.plannedUrl;
    byId('source').textContent='Условный пример';
    byId('method').textContent=tool.method;
    byId('intro').textContent=tool.intro;
    menu();
    if (widget) {
        fields.replaceChildren();
        byId('tables').replaceChildren();
        byId('metrics').replaceChildren();
        byId('tips').replaceChildren();
        for (const key of ['headline','value','note','source','error']) byId(key).textContent='';
        const panel=byId('editor-editor');
        panel.append(byId(widget.key+'-template').content.cloneNode(true));
        const root=panel.firstElementChild;
        tableEditor=widget.mount(root,tool,csv);
        root.addEventListener(widget.key+'change',syncEditor);
        syncEditor();
        return;
    }
    data=defaultInput(tool);
    drawFields();
    show(calculate(n,data));
}

function syncEditor() {
    revision++;
    const unavailable=!tableEditor?.getResult();
    for (const key of ['json','csv','save']) byId('editor-'+key).disabled=unavailable;
    byId('editor-open').disabled=false;
    byId('editor-status').textContent=unavailable?'После изменений выполните расчёт заново.':'';
}

function confirmImport(source) {
    if (tool===searchDelta) {
        const confirmFlags = key => source[key].complete && source[key].absentIsZero;
        const description = confirmFlags('before') && confirmFlags('after')
            ? 'В обоих периодах отмечена полнота и разрешено считать пропуски нулями. Проверьте это по отчётам до ограничения экспорта.'
            : 'Будут сопоставлены только общие страницы. Пропуски останутся без оценки.';
        return confirm('Сохранить из JSON периоды, контрольные суммы и подтверждения? ' + description);
    }
    if (tool===campaigns) {
        return campaigns.parse('payments',source.payments).length>0 ||
            confirm('В файле нет строк оплат. Подтверждаете, что за этот период оплат не было?');
    }
    if (tool===response) {
        if (!response.isExample(source) &&
            !confirm('Подтверждаете, что в столбце ответа сотрудника нет сообщений бота и смен статуса?')) return false;
        return source.mode==='calendar' ||
            confirm('Подтверждаете, что график учитывает праздники, переносы, перерывы и дежурства?');
    }
    return false;
}

byId('editor-open').onclick=()=>byId('editor-file').click();
byId('editor-file').onchange=async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if (!file || !tableEditor) return;
    if (tableEditor.isDirty() && !confirm('Заменить изменённые данные содержимым JSON?')) return;
    const ticket=++revision;
    const editor=tableEditor;
    const status=byId('editor-status');
    status.textContent='Проверяем файл…';
    byId('editor-open').disabled=true;
    try {
        const raw=await readUpload(file);
        if (ticket!==revision || editor!==tableEditor) return;
        const source=JSON.parse(raw);
        calculate(tool.n,source);
        if (!confirmImport(source)) {
            status.textContent='Импорт отменён. Прежние данные сохранены.';
            return;
        }
        editor.load(source);
        syncEditor();
        status.textContent='Загружен новый расчёт. Проверьте настройки и данные в таблицах.';
    } catch(error) {
        if (editor===tableEditor && ticket===revision) {
            editor.invalidate();
            status.textContent='JSON не загружен. В полях остались прежние данные. Повторите расчёт для выгрузки. '+formatError(error);
        }
    } finally {
        if (editor===tableEditor) byId('editor-open').disabled=false;
    }
};
for (const format of ['json','csv','save']) byId('editor-'+format).onclick=()=>{
    const result=tableEditor?.getResult();
    if (!result) return;
    try {
        if (format==='csv') saveFile('result.csv',resultCsv(result),'text/csv;charset=utf-8');
        else if (format==='json') saveFile('result.json',jsonText(result),'application/json');
        else saveFile('input.json',jsonText(tableEditor.getInput()),'application/json');
    } catch(error) {
        byId('editor-status').textContent=formatError(error);
    }
};
function saveFile(name, body, type) {
    const url=URL.createObjectURL(new Blob([body],{type}));
    const a=text('a','');
    a.download=number(tool.n)+'-'+name;
    a.href=url;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
}
byId('form').onsubmit=e=>{
    e.preventDefault();
    try {
        show(calculate(tool.n,data));
        if (matchMedia('(max-width:680px)').matches) byId('headline').scrollIntoView({block:'center'});
    } catch(err) {
        pending();
        message(formatError(err),err.field);
    }
};
byId('search').oninput=menu;
byId('reset').onclick=()=>select(tool.n);
byId('csv').onclick=()=>saveFile('result.csv',resultCsv(report),'text/csv;charset=utf-8');
byId('json').onclick=()=>saveFile('result.json',jsonText(report),'application/json');
byId('save').onclick=()=>saveFile('input.json',jsonText(data),'application/json');
byId('import').onclick=()=>byId('file').click();
byId('file').onchange=async e=>{
    const file=e.target.files[0];
    if (!file) return;
    e.target.value='';
    const ticket=++revision;
    pending();
    reading(true);
    try {
        const raw=await readUpload(file);
        if (ticket!==revision) return;
        const values=JSON.parse(raw);
        const result=calculate(tool.n,values);
        data=values;
        drawFields();
        show(result);
    } catch(err) {
        if (ticket===revision) {
            byId('source').textContent='Файл не загружен. В полях остались прежние значения.';
            message(formatError(err),err.field);
        }
    } finally {
        if (ticket===revision) reading(false);
    }
};
byId('nav').open=!narrow.matches;
narrow.onchange=()=>{byId('nav').open=!narrow.matches;};
select(1);
