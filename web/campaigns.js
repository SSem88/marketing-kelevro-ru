function mountCampaigns(root, campaigns, csv, track = () => {}) {
    const one = k => root.querySelector('[data-k="'+k+'"]');
    const tables = ['costs','payments'];
    const dates = ['cohortFrom','cohortTo','windowDays','cutoff'];
    const checks = ['comparable','coverageConfirmed'];
    const sample = Object.fromEntries(campaigns.fields.map(f=>[f.id,f.value]));
    const labels = {costs:['Кампания','Реклама, ₽','Команда, ₽','Заявки'],payments:['Операция','Кампания','Оплачено, ₽','Возврат, ₽','Переменные, ₽']};
    const title = {costs:'Расходы',payments:'Оплаты'};
    const esc = value => '"'+String(value).replace(/"/g,'""')+'"';
    const make = (tag,text,cls) => {
        const el=document.createElement(tag);
        if (text!=null) el.textContent=text;
        if (cls) el.className=cls;
        return el;
    };
    const button=(text,fn)=>{
        const el=make('button',text);
        el.type='button';
        el.addEventListener('click',fn);
        return el;
    };
    const pageSize=100, bucket={}, urls=new Set();
    let current=null, dirty=false, revision=0, terminal=false;
    const changed=()=>root.dispatchEvent(new Event('campaignschange'));
    const focus=el=>{el.focus({preventScroll:true});el.scrollIntoView({block:'center'});};
    function cleanError() {
        one('error').hidden=true;
        one('error').textContent='';
        root.querySelectorAll('[aria-invalid]').forEach(el=>{el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby');});
    }
    one('error').id='kc24-error';
    function fail(e,anchor) {
        cleanError();
        if (!anchor && e.kind==='settings') anchor=one(e.field);
        if (!anchor && tables.includes(e.kind)) {
            const k=e.kind, b=bucket[k], i=Math.max(0,(e.line || 2)-2);
            b.page=Math.floor(i/pageSize);
            draw(k);
            anchor=b.body.querySelector('[data-row="'+i+'"][data-field="'+e.field+'"]') || b.add;
        }
        anchor=anchor||one('run');
        const box=one('error');
        (anchor.closest('.kc-block')||root).append(box);
        box.hidden=false;
        box.textContent=e.message || 'Проверьте данные.';
        anchor.setAttribute('aria-invalid','true');
        anchor.setAttribute('aria-describedby','kc24-error');
        focus(anchor);
        if (anchor.closest('td')) anchor.closest('.kc-scroll').after(box);
    }
    function revoke() {
        for (const u of urls) URL.revokeObjectURL(u);
        urls.clear();
    }
    function save(name,content) {
        const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
        urls.add(url);
        const a=make('a');
        a.href=url; a.download=name+'.csv';root.append(a);a.click();a.remove();
        setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},2000);
    }
    function resetResult(resetChecks=true) {
        revision++; cleanError(); dirty=true; current=null;
        one('mode').textContent='Ваши данные · нужен расчёт';
        one('summary').hidden=one('report').hidden=one('export').disabled=true;
        for (const key of ['sum','compare','metrics','note','reasons','table','unlinked','tips','success']) one(key).replaceChildren();
        if (resetChecks) for (const k of checks) one(k).checked=false;
        changed();
    }
    function showWindow() {
        const date=one('cohortTo').valueAsNumber,days=one('windowDays').valueAsNumber;
        one('window').textContent=Number.isFinite(date)&&one('windowDays').validity.valid&&one('cohortTo').validity.valid
            ? 'Для последней заявки нужны данные по '+new Date(date+(days-1)*86400000).toLocaleDateString('ru-RU',{timeZone:'UTC'})+' включительно.'
            : 'День прихода заявки входит в срок оплаты.';
    }
    function getInput() {
        const input={};
        if (!/^\d{1,32}$/.test(one('windowDays').value)) {
            throw Object.assign(new Error('Укажите срок цифрами от 1 до 366 без дробной части.'),{kind:'settings',field:'windowDays'});
        }
        for (const k of dates) input[k]=k==='windowDays'?one(k).valueAsNumber:one(k).value;
        for (const k of checks) input[k]=one(k).checked;
        for (const k of tables) {
            const rows=bucket[k].rows;
            if (!rows.length && !(k==='payments'&&one('none').checked)) throw Object.assign(new Error(k==='payments'?'Добавьте оплаты или отметьте, что их не было.':'Добавьте хотя бы одну кампанию.'),{kind:k});
            input[k]=bucket[k].raw ?? [campaigns.headers[k].join(';'),...rows.map(r=>r.map(x=>/[;"\n\r]/.test(x)?esc(x):x).join(';'))].join('\n');
        }
        return input;
    }
    function pagebar(el,total,index,go) {
        el.replaceChildren();
        if (!total) return;
        const prev=button('Назад',()=>go(index-1)),next=button('Дальше',()=>go(index+1));
        prev.disabled=index===0;next.disabled=(index+1)*pageSize>=total;
        const note=make('span', (index*pageSize+1)+'–'+Math.min(total,(index+1)*pageSize)+' из '+total);
        if (total>pageSize) el.append(prev,note,next); else el.append(note);
    }
    function grid(headers,caption) {
        const box=make('div',null,'kc-scroll'),t=make('table'),h=make('tr'),body=make('tbody');
        box.setAttribute('role','region');box.setAttribute('aria-label',caption);box.tabIndex=0;
        t.setAttribute('aria-label',caption);
        for(const v of headers) {const cell=make('th',v);cell.scope='col';h.append(cell);}
        t.createTHead().append(h);t.append(body);box.append(t);
        return {box,body};
    }
    function draw(k) {
        const b=bucket[k],count=b.rows.length;
        b.page=Math.min(Math.max(0,b.page),Math.max(0,Math.ceil(count/pageSize)-1));
        b.body.replaceChildren();b.box.hidden=count===0;
        b.add.disabled=count>=10000;
        const offset=b.page*pageSize;
        for(let i=offset;i<Math.min(count,offset+pageSize);i++){
            const r=make('tr'),line=b.raw ? (b.rows.sourceLines?.[i]??i+2) : i+2;
            r.append(make('td',line));
            campaigns.headers[k].forEach((field,j)=>{
                const cell=make('td'),input=make('input',null,'ym-disable-keys'),id=field.endsWith('_id');
                input.type='text';input.autocomplete='off';input.spellcheck=false;
                input.dataset.field=field;input.dataset.row=i;
                input.setAttribute('aria-label',title[k]+', строка '+line+', '+labels[k][j]);
                input.inputMode=id?'text':field==='leads'?'numeric':'decimal';
                input.maxLength=id?64:32;input.value=b.rows[i][j];
                input.addEventListener('beforeinput',ev=>{
                    if (!ev.data || ev.isComposing) return;
                    const text=input.value.slice(0,input.selectionStart)+ev.data+input.value.slice(input.selectionEnd);
                    if (!(id?/^[A-Za-z0-9][A-Za-z0-9_-]*$/:field==='leads'?/^\d+$/:/^\d+(?:[.,]\d{0,2})?$/).test(text)) {
                        ev.preventDefault();fail(new Error(id?'Начните код с латинской буквы или цифры. Допустимы дефис и нижнее подчёркивание.':'Введите число без пробелов и знаков, до двух знаков после запятой. Для заявок укажите целое число.'),input);
                    }
                });
                input.addEventListener('input',()=>{b.rows[i][j]=input.value;manual(k);resetResult();});
                input.addEventListener('paste',ev=>{
                    const s=ev.clipboardData.getData('text/plain');
                    if (/[\t;\r\n]/.test(s)||s.split(',').length>=4) {ev.preventDefault();take(k,s,b.paste);}
                    else if(s.length>input.maxLength){ev.preventDefault();fail(new Error('Значение слишком длинное. Проверьте число символов.'),input);}
                });
                input.addEventListener('drop',e=>e.preventDefault());
                cell.append(input);r.append(cell);
            });
            const last=make('td'),remove=button('×',()=>{
                b.rows.splice(i,1);manual(k);resetResult();draw(k);
                focus(b.body.querySelector('[data-row="'+i+'"]')||b.add);
            });
            remove.setAttribute('aria-label','Удалить строку '+line+' из таблицы «'+title[k]+'»');
            last.append(remove);r.append(last);b.body.append(r);
        }
        pagebar(b.pager,count,b.page,x=>{b.page=x;draw(k);focus(b.box);});
    }
    function manual(k) {
        const b=bucket[k];
        b.raw=null;b.example=false;b.status.textContent='';
        for(const tr of b.body.rows)tr.cells[0].textContent=Number(tr.querySelector('input').dataset.row)+2;
    }
    function replace(k,rows,raw=null,demo=false) {
        if(k==='payments')one('none').checked=!rows.length;
        bucket[k].raw=raw;bucket[k].example=demo;bucket[k].clipboard.hidden=true;
        bucket[k].status.textContent='';bucket[k].upload.value='';
        bucket[k].rows=rows;
        bucket[k].page=0;draw(k);
    }
    function take(k,s,anchor) {
        try {
            const rows=campaigns.parse(k,s);
            if (k==='payments'&&!rows.length&&!window.confirm('В таблице только заголовок. Подтверждаете, что оплат за период не было?'))return;
            if (dirty && bucket[k].rows.length && rows.length && !window.confirm('Заменить таблицу «'+title[k]+'»?'))return;
            const other=k==='payments'?'costs':'payments';
            const fresh=bucket[other].example;
            resetResult();
            if(fresh){
                replace(other,[]);
                if(other==='payments')one('none').checked=false;
                bucket[other].status.textContent='Данные примера убраны. Заполните таблицу и проверьте даты.';
            }
            replace(k,rows,s);
            one('success').textContent=title[k]+'. Загружено строк: '+rows.length+'. Проверьте обе таблицы.';
            bucket[k].status.textContent='Загружено строк: '+rows.length+'.'+(fresh?' Заполните вторую таблицу и проверьте даты.':'');
        } catch(e) { resetResult(false);fail(e,anchor); }
    }
    for(const k of tables) {
        const section=one(k),actions=make('div',null,'kc-actions'),pager=make('div',null,'kc-pages');
        const b=bucket[k]={rows:[],page:0,pager,...grid(['№',...labels[k],''],title[k])};
        b.status=make('span',null,'kc-muted');b.status.setAttribute('role','status');
        const upload=make('input');upload.type='file';upload.accept='.csv,.tsv,.txt';upload.hidden=true;
        b.upload=upload;
        const choose=button('Выбрать файл',()=>upload.click());
        upload.addEventListener('change',async()=>{
            const file=upload.files[0];
            upload.value='';
            if(!file)return;
            const n=++revision;
            try{
                if (file.size>1500000) throw new Error('Выберите файл до 1 500 000 байт.');
                const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
                if(n===revision&&!terminal)take(k,text,choose);
            }catch(e){
                if(n===revision&&!terminal){
                    resetResult(false);
                    fail(new Error(file.size>1500000?e.message:'Проверьте, что файл сохранён в UTF-8.'),choose);
                }
            }
        });
        b.add=button('Добавить строку',()=>{
            if(b.rows.length>=10000)return;
            if(k==='payments')one('none').checked=false;
            b.rows.push(campaigns.headers[k].map(()=>''));
            b.page=Math.floor((b.rows.length-1)/pageSize);
            manual(k);resetResult();draw(k);
            focus(b.body.querySelector('[data-row="'+(b.rows.length-1)+'"]'));
        });
        const clipboard=make('input',null,'ym-disable-keys');
        clipboard.hidden=true;clipboard.autocomplete='off';clipboard.readOnly=true;
        clipboard.placeholder='Вставьте таблицу с заголовком сюда';clipboard.setAttribute('aria-label',title[k]+'. Вставьте таблицу с заголовком');
        b.clipboard=clipboard;
        b.paste=button('Вставить таблицу',()=>{clipboard.hidden=false;focus(clipboard);});
        clipboard.addEventListener('paste',e=>{e.preventDefault();clipboard.hidden=true;take(k,e.clipboardData.getData('text/plain'),b.paste);});
        clipboard.addEventListener('keydown',e=>{if(e.key==='Escape'){clipboard.hidden=true;b.paste.focus();}});
        actions.append(button('Скачать шаблон',()=>save(k,csv([campaigns.headers[k]]))),choose,upload,b.add,b.paste);
        section.append(actions,clipboard,b.status,b.box,pager);
    }
    one('none').addEventListener('change',()=>{
        if(one('none').checked && bucket.payments.rows.length && !window.confirm('Убрать строки оплат и подтвердить, что оплат за период не было?')) {
            one('none').checked=false;return;
        }
        if(one('none').checked)replace('payments',[]);
        resetResult();
    });
    for (const k of dates)one(k).addEventListener('input',()=>{resetResult();showWindow();});
    for (const k of checks)one(k).addEventListener('change',()=>resetResult(false));
    function reportGrid(target,headers,rows,label){
        const {box,body}=grid(headers,label),pager=make('div',null,'kc-pages');
        function paint(index) {
            body.replaceChildren();
            for (const row of rows.slice(index*pageSize,(index+1)*pageSize)) {
                const tr=make('tr');
                for(const value of row)tr.append(make('td',value??'Нет данных'));
                body.append(tr);
            }
            pagebar(pager,rows.length,index,n=>{paint(n);focus(box);});
        }
        paint(0);target.replaceChildren(make('h3',label),box,pager);
    }
    function render(r,demo) {
        cleanError();current=r;
        one('summary').hidden=one('report').hidden=one('export').disabled=false;
        one('mode').textContent=demo?'Учебный пример':'Ваши данные';
        one('sum').textContent=r.value;
        one('note').textContent=r.note;
        const d=r.data, money=n=>(n/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
        const map=new Map(d.rows.map(x=>[x.id,x]));
        one('compareTitle').textContent=d.rankAllowed?'Остаток по кампаниям':'Суммы без рейтинга';
        one('compare').replaceChildren();
        for(const code of (d.rankAllowed?d.order:d.rows.map(x=>x.id)).slice(0,3)){
            const row=map.get(code),line=make('div',null,'kc-line');
            line.append(make('strong',row.id),make('span',row.cplCents==null?'Цена заявки неизвестна':'Заявка '+money(row.cplCents)),make('b',money(row.netCents),row.netCents<0?'kc-loss':'kc-income'));
            one('compare').append(line);
        }
        if(d.rows.length>3)one('compare').append(make('p','Все кампании — в подробной таблице.'));
        one('metrics').replaceChildren();
        for(const [key,value] of r.metrics){const el=make('div');el.append(make('span',key),make('strong',value??'Нет данных'));one('metrics').append(el);}
        const warnings=one('reasons');
        warnings.hidden=!r.rankReasons.length;warnings.replaceChildren();
        if(r.rankReasons.length)warnings.append(make('strong','Почему нет рейтинга'),...r.rankReasons.map(s=>make('p',s)));
        reportGrid(one('table'),r.table.headers,r.table.rows,'Сравнение кампаний');
        one('unlinked').replaceChildren();
        if(r.unlinkedRows.length)reportGrid(one('unlinked'),['Строка','Операция','Причина'],r.unlinkedRows,'Оплаты без связи с кампанией');
        one('tips').replaceChildren(...r.advice.map(x=>make('li',x)));
        one('success').textContent=(demo?'Учебный пример. ':'')+'Остаток после маркетинга: '+r.value+'.';
        changed();
    }
    function load(input){
        const result=campaigns.calculate(input);
        const demo=campaigns.isExample(input);
        revision++;revoke();dirty=!demo;
        for(const k of dates)one(k).value=input[k];
        for(const k of checks)one(k).checked=input[k]===true;
        for(const k of tables)replace(k,campaigns.parse(k,input[k]),input[k],demo);
        showWindow();render(result,demo);
    }
    one('demo').addEventListener('click',()=>{
        if(dirty&&!window.confirm('Заменить ваши данные учебным примером?'))return;
        load(sample);track('tool_example');focus(one('headline'));
    });
    one('clear').addEventListener('click',()=>{
        if(dirty&&!window.confirm('Удалить введённые данные из этой вкладки?'))return;
        resetResult();revoke();
        for(const k of dates)one(k).value='';
        for(const k of tables)replace(k,[]);
        one('none').checked=false;one('mode').textContent='Введите свои данные';
        dirty=false;showWindow();focus(one('cohortFrom'));changed();
    });
    one('run').addEventListener('click',()=>{
        try{
            const input=getInput(),r=campaigns.calculate(input),demo=campaigns.isExample(input);
            render(r,demo);track(demo?'tool_example':'tool_result');focus(one('detailTitle'));
        }catch(e){resetResult(false);fail(e);}
    });
    one('details').addEventListener('click',()=>focus(one('detailTitle')));
    one('export').addEventListener('click',()=>{
        if(!current)return;
        const r=current,rows=[[r.headline,r.value],[r.note],...r.metrics,...r.rankReasons.map(s=>[s]),r.table.headers,...r.table.rows];
        if(r.unlinkedRows.length)rows.push(['Строка','Операция','Причина'],...r.unlinkedRows);
        rows.push(...r.advice.map(s=>[s]));
        save('kampanii-rezultat',csv(rows));track('tool_export');
    });
    root.addEventListener('keydown',e=>{
        if(e.key==='Enter'&&e.target.matches('input[type=text]:not([readonly]),input[type=number]')&&!e.isComposing){
            e.preventDefault();one('run').click();
        }
    });
    root.querySelectorAll('input').forEach(el=>{el.classList.add('ym-disable-keys');el.autocomplete='off';});
    load(sample);
    return {isDirty:()=>dirty, getInput, getResult:()=>current, load, invalidate:()=>resetResult(false),
        destroy(){terminal=true;revision++;revoke();current=null;for(const k of tables)bucket[k].rows=[];root.replaceChildren();}};
}
