function mountResponse(root, response, csv, track = () => {}) {
    const one = k => root.querySelector('[data-k="'+k+'"]');
    const tables = ['leads','hours'];
    const dates = ['utcOffset','method','cutoff','targetMinutes'];
    const checks = ['human','confirmed'];
    const sample = Object.fromEntries(response.fields.map(f=>[f.id,f.value]));
    const labels = {leads:['Заявка','Канал','Поступила','Ответ сотрудника','Автоответ'],hours:['День или дата','Начало','Конец']};
    const title = {leads:'Заявки',hours:'График'};
    const tabs = [...root.querySelectorAll('[data-view]')];
    const work=()=>one('method').value==='work';
    function fullStamp(s) {
        const m=/^(20\d\d-\d\d-\d\d)[T ](\d\d:\d\d)(:\d\d)?$/.exec(s.trim());
        return m?m[1]+'T'+m[2]+(m[3]||':00')+one('utcOffset').value:s;
    }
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
    const changed=()=>root.dispatchEvent(new Event('responsechange'));
    const focus=el=>{el.focus({preventScroll:true});el.scrollIntoView({block:'center'});};
    function cleanError() {
        one('error').hidden=true;
        one('error').textContent='';
        root.querySelectorAll('[aria-invalid]').forEach(el=>{el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby');});
    }
    one('error').id='kc25-error';
    function fail(e,anchor) {
        cleanError();
        if (!anchor && e.kind==='settings') anchor=one(e.field);
        if (!anchor && tables.includes(e.kind)) {
            const k=e.kind, b=bucket[k], i=b.raw&&b.rows.sourceLines?Math.max(0,b.rows.sourceLines.indexOf(e.line)):Math.max(0,(e.line||2)-2);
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
        anchor.setAttribute('aria-describedby','kc25-error');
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
        for (const key of ['sum','compare','metrics','note','reasons','table' ,'basis','tips','success']) one(key).replaceChildren();
        if (resetChecks) for (const k of checks) one(k).checked=false;
        changed();
    }
    function tableText(k) {
        const b=bucket[k];
        if(b.raw!=null)return b.raw;
        return [response.headers[k].join(';'),...b.rows.map(r=>r.map((x,j)=>{
            const text=k==='leads'&&j>=2?fullStamp(x):x;
            return /[;"\n\r]/.test(text)?esc(text):text;
        }).join(';'))].join('\n');
    }
    function showWindow() {
        const active=work();
        one('hours').hidden=one('scheduleLabel').hidden=one('targetMinutes').disabled=!active;
        one('run').textContent=active?'Проверить сроки':'Посчитать ожидание';
        one('window').textContent='Срез — момент, на который вы проверяете очередь. Ответы после него не засчитываются. '+
            (active?'Считаем секунды в пределах смен.':'Без графика считаем всё время, включая ночи. Оценка просрочки отключена.');
        if(active) {
            try {one('schedule').textContent=response.describeHours(tableText('hours'));}
            catch {one('schedule').textContent='Укажите хотя бы одну смену в неделю и проверьте интервалы.';}
        }
    }
    function getInput() {
        const bad=(field,s)=>{throw Object.assign(new Error(s),{kind:'settings',field});};
        const minutes=one('targetMinutes');
        if(!/^\d+$/.test(minutes.value)||minutes.valueAsNumber<1||minutes.valueAsNumber>1440)
            bad(work()?'targetMinutes':'method','Задайте целое число минут от 1 до 1440 в режиме «По графику».');
        const input={mode:one('method').value,utcOffset:one('utcOffset').value,
            cutoff:fullStamp(one('cutoff').value),targetMinutes:minutes.valueAsNumber};
        for (const k of tables) {
            if(k==='hours'&&!work())continue;
            if(!bucket[k].rows.length)throw Object.assign(new Error(k==='leads'?'Добавьте хотя бы одну заявку.':'Добавьте недельный график или выберите расчёт без него.'),{kind:k});
            input[k]=tableText(k);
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
            response.headers[k].forEach((field,j)=>{
                const cell=make('td'),input=make('input',null,'ym-disable-keys'),id=j<2&&k==='leads';
                input.type='text';input.autocomplete='off';input.spellcheck=false;
                input.dataset.field=field;input.dataset.row=i;
                input.setAttribute('aria-label',title[k]+', строка '+line+', '+labels[k][j]);
                input.placeholder=id?(j?'WEB':'L01'):k==='leads'?'ГГГГ-ММ-ДД ЧЧ:ММ':j===0?'1 или дата':j===1?'09:00':'18:00';
                input.maxLength=id?64:k==='leads'?25:j===0?10:5;input.value=b.rows[i][j];
                input.addEventListener('beforeinput',ev=>{
                    if (!ev.data || ev.isComposing) return;
                    const text=input.value.slice(0,input.selectionStart)+ev.data+input.value.slice(input.selectionEnd);
                    const ok=id?/^[A-Za-z0-9][A-Za-z0-9_-]*$/:k==='leads'?/^[0-9T+ :\-]+$/:/^[0-9:\-]+$/;
                    if (!ok.test(text)||text.length>input.maxLength) {
                        ev.preventDefault();fail(new Error(id?'Начните код с латинской буквы или цифры. Допустимы дефис и нижнее подчёркивание.':'Проверьте формат по образцу и длину поля.'),input);
                    }
                });
                input.addEventListener('input',()=>{b.rows[i][j]=input.value;manual(k);resetResult();if(k==='hours')showWindow();});
                input.addEventListener('paste',ev=>{
                    const s=ev.clipboardData.getData('text/plain');
                    if (/[\t;\r\n]/.test(s)||s.includes(',')) {ev.preventDefault();take(k,s,b.paste);}
                    else if(s.length>input.maxLength){ev.preventDefault();fail(new Error('Значение слишком длинное. Проверьте число символов.'),input);}
                });
                input.addEventListener('drop',e=>e.preventDefault());
                cell.append(input);r.append(cell);
            });
            const last=make('td'),remove=button('×',()=>{
                b.rows.splice(i,1);manual(k);resetResult();if(k==='hours')showWindow();draw(k);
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

        bucket[k].raw=raw;bucket[k].example=demo;bucket[k].clipboard.hidden=true;
        bucket[k].status.textContent='';bucket[k].upload.value='';
        bucket[k].rows=rows;
        bucket[k].page=0;draw(k);
    }
    function take(k,s,anchor) {
        try {
            const rows=response.parse(k,s);

            if (dirty && bucket[k].rows.length && rows.length && !window.confirm('Заменить таблицу «'+title[k]+'»?'))return;
            const other=k==='leads'?'hours':'leads';
            const fresh=bucket[other].example;
            resetResult();
            if(fresh){
                replace(other,[]);

                bucket[other].status.textContent='Данные примера убраны. Заполните таблицу и проверьте даты.';
            }
            replace(k,rows,s);showWindow();
            one('success').textContent=title[k]+'. Загружено строк — '+rows.length+'. Проверьте данные.';
            bucket[k].status.textContent='Загружено строк — '+rows.length+'.'+(fresh&&work()?' Заполните вторую таблицу и проверьте даты.':'');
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

            b.rows.push(response.headers[k].map(()=>''));
            b.page=Math.floor((b.rows.length-1)/pageSize);
            manual(k);resetResult();if(k==='hours')showWindow();draw(k);
            focus(b.body.querySelector('[data-row="'+(b.rows.length-1)+'"]'));
        });
        const clipboard=make('input',null,'ym-disable-keys');
        clipboard.hidden=true;clipboard.autocomplete='off';clipboard.readOnly=true;
        clipboard.placeholder='Вставьте таблицу с заголовком сюда';clipboard.setAttribute('aria-label',title[k]+'. Вставьте таблицу с заголовком');
        b.clipboard=clipboard;
        b.paste=button('Вставить таблицу',()=>{clipboard.hidden=false;focus(clipboard);});
        clipboard.addEventListener('paste',e=>{e.preventDefault();clipboard.hidden=true;take(k,e.clipboardData.getData('text/plain'),b.paste);});
        clipboard.addEventListener('keydown',e=>{if(e.key==='Escape'){clipboard.hidden=true;b.paste.focus();}});
        actions.append(button('Скачать шаблон',()=>save(k,csv([response.headers[k]]))),choose,upload,b.add,b.paste);
        section.append(actions,clipboard,b.status,b.box,pager);
    }
    for(const k of dates)one(k).addEventListener('input',()=>{
        if(k==='method'&&!work()&&(!one('targetMinutes').validity.valid||!/^\d+$/.test(one('targetMinutes').value)))one('targetMinutes').value=15;
        resetResult();showWindow();
    });
    for(const k of checks)one(k).addEventListener('change',()=>resetResult(false));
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
    function selectView(view) {
        for(const t of tabs)t.setAttribute('aria-pressed',String(t.dataset.view===view));
        const sheet=current.tables[view];
        reportGrid(one('table'),sheet.headers,sheet.rows,tabs.find(t=>t.dataset.view===view).textContent);
    }
    for(const t of tabs)t.addEventListener('click',()=>{if(current)selectView(t.dataset.view);});
    function render(r,demo) {
        cleanError();current=r;
        const d=r.data,s=d.summary,active=d.mode==='work';
        one('summary').hidden=one('report').hidden=one('export').disabled=false;
        one('mode').textContent=demo?'Учебный пример':'Ваши данные';
        one('headline').textContent=r.headline;
        one('sum').textContent=r.value;
        one('basis').textContent=active?'Принято заявок — '+s.n+'. '+(s.pending?'Пока исключаем из доли тех, кто ждёт в пределах срока ('+s.pending+').':'У всех уже можно оценить срок.'):'Медиана по ответам с учётом ночей и выходных.';
        one('note').textContent=r.note;
        one('rule').hidden=!active;
        one('compare').replaceChildren();
        const counts=active?[['Ждут в пределах срока',s.pending],['Ответили поздно',s.lateAnswered],['Просрочены без ответа',s.lateOpen]]:[['Ответили',s.answered],['Ждут ответа',s.open],['Из них получили только автоответ',d.autoOnly]];
        counts.forEach(([label,count],i)=>{
            const line=make('div',null,'kc-line');
            line.append(make('span',label),make('b',String(count),count&&active&&i>0?'kc-loss':''));
            one('compare').append(line);
        });
        one('metrics').replaceChildren();
        for(const [key,value] of r.metrics){const el=make('div');el.append(make('span',key),make('strong',value??'Нет данных'));one('metrics').append(el);}
        const warnings=one('reasons');
        const backlog=d.rows.filter(row=>row[2]===(active?'lateOpen':'open'));
        warnings.hidden=!backlog.length;
        warnings.textContent=backlog.length?'Проверьте очередь в CRM. '+(active?'Уже просрочены':'Без ответа')+' — '+backlog.slice(0,5).map(row=>row[0]).join(', ')+(backlog.length>5?' и ещё '+(backlog.length-5):'')+'.':'';
        selectView('channels');
        one('tips').replaceChildren(...r.advice.map(x=>make('li',x)));
        one('success').textContent=(demo?'Учебный пример. ':'')+r.headline+' — '+r.value+'.';
        changed();
    }
    function load(input){
        const result=response.calculate(input),demo=response.isExample(input);
        revision++;revoke();dirty=input!==sample;
        one('method').value=input.mode;
        one('utcOffset').value=input.utcOffset;
        one('targetMinutes').value=input.targetMinutes;
        one('cutoff').value=input.cutoff.slice(0,19);
        one('human').checked=true;
        one('confirmed').checked=work();
        for(const k of tables) {
            if(k==='hours'&&!work())replace(k,[]);
            else replace(k,response.parse(k,input[k]),input[k],input===sample);
        }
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
        one('method').value='work';one('targetMinutes').value='15';one('utcOffset').value='+03:00';
        for(const k of tables)replace(k,[]);
        one('mode').textContent='Введите свои данные';
        dirty=false;showWindow();focus(one('method'));changed();
    });
    one('run').addEventListener('click',()=>{
        try{
            const input=getInput();
            if(!one('human').checked)throw Object.assign(new Error('Сначала отделите ответы сотрудников от автоматических и подтвердите это.'),{kind:'settings',field:'human'});
            if(work()&&!one('confirmed').checked)throw Object.assign(new Error('Подтвердите график или выберите режим без графика.'),{kind:'settings',field:'confirmed'});
            const r=response.calculate(input),demo=response.isExample(input);
            render(r,demo);track(demo?'tool_example':'tool_result');focus(one('detailTitle'));
        }catch(e){resetResult(false);fail(e);}
    });
    one('details').addEventListener('click',()=>focus(one('detailTitle')));
    one('export').addEventListener('click',()=>{
        if(!current)return;
        const r=current,rows=[[r.headline,r.value],[r.note],...r.metrics];
        for(const sheet of Object.values(r.tables)) {
            rows.push([],sheet.headers);
            for(const row of sheet.rows)rows.push(row);
        }
        rows.push(...r.advice.map(s=>[s]));
        save('pervyy-otvet',csv(rows));track('tool_export');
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
