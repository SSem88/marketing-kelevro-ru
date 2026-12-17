function mountSearchDelta(root, searchDelta, csv, track = () => {}) {
    const one = k => root.querySelector('[data-k="'+k+'"]');
    const periods = ['before','after'], tables = periods.map(p=>p+'Rows');
    const sample = searchDelta.example;
    const title = {beforeRows:'Первый период',afterRows:'Второй период'};
    const labels = Object.fromEntries(tables.map(k=>[k,['Адрес страницы','Клики','Показы']]));
    const tabs = [...root.querySelectorAll('[data-view]')];
    const checks = periods.flatMap(p=>[p+'.complete',p+'.absentIsZero']);
    const controls = ['rows','clicks','impressions'];
    const settings = ['closedThrough',...periods.flatMap(p=>Object.keys(sample[p]).map(k=>p+'.'+k))];
    const num = value=>value.toLocaleString('ru-RU');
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
    const changed=()=>root.dispatchEvent(new Event('searchDeltachange'));
    const focus=el=>{el.focus({preventScroll:true});el.scrollIntoView({block:'center'});};
    function cleanError() {
        one('error').hidden=true;
        one('error').textContent='';
        root.querySelectorAll('[aria-invalid]').forEach(el=>{el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby');});
    }
    one('error').id='kc26-error';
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
        anchor.setAttribute('aria-describedby','kc26-error');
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
        revision++;cleanError();dirty=true;current=null;
        one('mode').textContent='Требуется сравнение';
        one('detailTitle').textContent='Изменение по страницам';
        for(const k of ['summary','report','fix','reasons'])one(k).hidden=true;
        one('export').disabled=true;
        for(const k of ['sum','basis','compare','controls','metrics','note','reasons','table','tips','success'])one(k).replaceChildren();
        if(resetChecks)for(const k of checks)one(k).checked=false;
        changed();
    }
    function tableText(k) {
        const b=bucket[k];
        return b.raw??[searchDelta.headers[k].join(';'),...b.rows.map(r=>r.map(x=>/[;"\n\r]/.test(x)?esc(x):x).join(';'))].join('\n');
    }
    function getInput() {
        const input={closedThrough:one('closedThrough').value};
        for(const p of periods) {
            input[p]={};
            for(const field of Object.keys(sample[p])) {
                const key=p+'.'+field,el=one(key);
                if(checks.includes(key))input[p][field]=el.checked;
                else if(controls.includes(field)){
                    if(el.value && !/^\d{1,32}$/.test(el.value))throw Object.assign(new Error('Укажите целое неотрицательное число или оставьте поле пустым.'),{kind:'settings',field:key});
                    input[p][field]=el.value===''?null:Number(el.value);
                }else input[p][field]=el.value.trim();
            }
            const k=p+'Rows';
            if(!bucket[k].rows.length)throw Object.assign(new Error(title[k]+'. Загрузите отчёт или введите хотя бы одну строку.'),{kind:k});
            input[k]=tableText(k);
        }
        return input;
    }
    function clearSettings() {
        for(const k of settings) {
            if(checks.includes(k))one(k).checked=false;
            else one(k).value=k.endsWith('.source')?'gsc':k.endsWith('.timeZone')?'report':'';
        }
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
            searchDelta.headers[k].forEach((field,j)=>{
                const cell=make('td'),input=make('input',null,'ym-disable-keys'),url=field==='url';
                input.type='text';input.autocomplete='off';input.spellcheck=false;
                input.dataset.field=field;input.dataset.row=i;
                input.setAttribute('aria-label',title[k]+', строка '+line+', '+labels[k][j]);
                input.placeholder=url?'https://shop.example/a':'0';
                input.inputMode=url?'url':'numeric';
                input.maxLength=url?2048:32;input.value=b.rows[i][j];
                input.addEventListener('beforeinput',ev=>{
                    if(!ev.data || ev.isComposing)return;
                    const text=input.value.slice(0,input.selectionStart)+ev.data+input.value.slice(input.selectionEnd);
                    if((url?/[\s\\?#\p{Cc}\p{Cf}]/u.test(text):!(/^\d+$/.test(text))) || text.length>input.maxLength){
                        ev.preventDefault();fail(new Error(url?'Используйте адрес без пробелов, параметров и фрагментов.':'Укажите целое число без пробелов и знаков.'),input);
                    }
                });
                input.addEventListener('input',()=>{b.rows[i][j]=input.value;manual(k);resetResult();});
                input.addEventListener('paste',ev=>{
                    const s=ev.clipboardData.getData('text/plain');
                    if(/[\t\r\n]/.test(s)||/^\s*"?url"?\s*[;,]/i.test(s)) {ev.preventDefault();take(k,s,b.paste);}
                    else if(s.length>input.maxLength){ev.preventDefault();fail(new Error('Проверьте длину значения.'),input);}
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

        bucket[k].raw=raw;bucket[k].example=demo;bucket[k].clipboard.hidden=true;
        bucket[k].status.textContent='';bucket[k].upload.value='';
        bucket[k].rows=rows;
        bucket[k].page=0;draw(k);
    }
    function take(k,s,anchor) {
        try {
            const rows=searchDelta.parse(k,s);
            if(dirty&&!bucket[k].example&&bucket[k].rows.length&&!window.confirm('Заменить данные в блоке «'+title[k]+'»?'))return;
            const other=k==='beforeRows'?'afterRows':'beforeRows';
            const fresh=bucket[other].example;
            if(!dirty)clearSettings();
            resetResult();
            if(fresh) {
                replace(other,[]);
                bucket[other].status.textContent='Учебные строки убраны. Добавьте второй отчёт.';
            }
            replace(k,rows,s);
            one('success').textContent=title[k]+'. Прочитано строк — '+num(rows.length)+'. Сверьте настройки и итоги до выгрузки.';
            bucket[k].status.textContent=one('success').textContent;
        } catch(e) {resetResult();fail(e,anchor);}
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
            const pristine=!dirty;
            resetResult();
            const n=revision;
            try{
                if (file.size>1500000) throw new Error('Выберите файл до 1 500 000 байт.');
                const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
                if(n===revision&&!terminal){if(pristine)dirty=false;take(k,text,choose);}
            }catch(e){
                if(n===revision&&!terminal){
                    resetResult(false);
                    fail(new Error(file.size>1500000?e.message:'Проверьте, что файл сохранён в UTF-8.'),choose);
                }
            }
        });
        b.add=button('Добавить строку',()=>{
            if(b.rows.length>=10000)return;

            b.rows.push(searchDelta.headers[k].map(()=>''));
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
        actions.append(button('Скачать шаблон',()=>save(k,csv([searchDelta.headers[k]]))),choose,upload,b.add,b.paste);
        section.append(actions,clipboard,b.status,b.box,pager);
    }
    for(const key of settings) {
        const el=one(key);
        el.addEventListener('input',()=>resetResult(!checks.includes(key)));
        if(controls.includes(key.split('.')[1]))el.addEventListener('beforeinput',e=>{
            if(e.data&&!/^\d+$/.test(e.data)){
                e.preventDefault();fail(new Error('Введите целое число без разделителей.'),el);
            }
        });
    }
    one('fixBefore').addEventListener('click',()=>bucket.beforeRows.upload.click());
    one('fixAfter').addEventListener('click',()=>bucket.afterRows.upload.click());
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
        const caption=tabs.find(t=>t.dataset.view===view).textContent;
        if(sheet.rows.length)reportGrid(one('table'),sheet.headers,sheet.rows,caption);
        else one('table').replaceChildren(make('p','В разделе «'+caption+'» нет страниц.'));
    }
    for(const t of tabs)t.addEventListener('click',()=>{if(current)selectView(t.dataset.view);});
    function render(r,demo) {
        cleanError();current=r;
        const d=r.data,t=d.totals,partial=d.scope!=='full';
        one('summary').hidden=one('report').hidden=one('export').disabled=false;
        one('mode').textContent=(demo?'Учебный пример':'Ваши данные')+(partial?' · только общие страницы':' · полная сверка');
        one('headline').textContent=r.headline;
        one('sum').textContent=r.value;
        one('sum').classList.toggle('kc-long',r.value.length>11);
        one('basis').textContent=t?'Сопоставлено страниц — '+num(d.rows.length)+'. '+(partial?'Часть адресов может отсутствовать в выгрузке.':'Кликов было '+num(t.before)+', стало '+num(t.after)+'.'):'В этих файлах нет общих страниц. Сверьте фильтры и адреса.';
        one('note').textContent=r.note;
        one('compare').replaceChildren();
        const counts=t?[['Потери на страницах ('+num(t.lossPages)+')',t.loss?'−'+num(t.loss):'0','kc-loss'],
            ['Рост на страницах ('+num(t.gainPages)+')',t.gain?'+'+num(t.gain):'0','kc-income'],
            ['Без изменений',num(t.flatPages),'']]:[['Общие страницы','0',''],['Только в первом',num(d.beforeOnly),''],['Только во втором',num(d.afterOnly),'']];
        for(const [label,count,cls] of counts){
            const line=make('div',null,'kc-line');
            line.append(make('span',label),make('b',count,cls));
            one('compare').append(line);
        }
        if(t&&t.loss+t.gain){
            const bar=make('div',null,'kc-track');
            bar.setAttribute('aria-hidden','true');
            for(const amount of [t.loss,t.gain]){const part=make('span');part.style.flexGrow=String(amount);bar.append(part);}
            one('compare').append(bar);
        }
        one('metrics').replaceChildren();
        for(const [key,value] of r.metrics){const el=make('div');el.append(make('span',key),make('strong',value??'Нет данных'));one('metrics').append(el);}
        reportGrid(one('controls'),r.controls.headers,r.controls.rows,'Ожидалось и прочитано');
        one('controls').querySelectorAll('tbody tr').forEach(row=>{
            if(row.cells[2].textContent!==row.cells[3].textContent)row.dataset.warning='';
        });
        const warnings=one('reasons');
        warnings.hidden=one('fix').hidden=!partial;
        warnings.replaceChildren();
        if(partial){
            const list=make('ul');
            for(const s of r.reasons)list.append(make('li',s));
            warnings.append(make('strong','Данных для полного сравнения недостаточно'),list);
        }
        one('detailTitle').textContent=r.headline+' · '+r.value;
        selectView(['loss','gain','flat','only'].find(k=>r.tables[k].rows.length)||'only');
        one('tips').replaceChildren(...r.advice.map(x=>make('li',x)));
        one('success').textContent=(demo?'Учебный пример. ':'')+r.headline+' — '+r.value+'.';
        changed();
    }
    function load(input) {
        const result=searchDelta.calculate(input),demo=searchDelta.isExample(input);
        revision++;revoke();dirty=input!==sample;
        one('closedThrough').value=input.closedThrough;
        for(const p of periods) {
            for(const [field,value] of Object.entries(input[p])) {
                const key=p+'.'+field;
                if(checks.includes(key))one(key).checked=value;
                else one(key).value=value??'';
            }
            const k=p+'Rows';
            replace(k,searchDelta.parse(k,input[k]),input[k],input===sample);
        }
        render(result,demo);
    }
    one('demo').addEventListener('click',()=>{
        if(dirty&&!window.confirm('Заменить ваши данные учебным примером?'))return;
        load(sample);track('tool_example');focus(one('headline'));
    });
    one('clear').addEventListener('click',()=>{
        if(dirty&&!window.confirm('Удалить введённые данные из этой вкладки?'))return;
        resetResult();revoke();clearSettings();
        for(const k of tables)replace(k,[]);
        one('mode').textContent='Введите свои данные';
        dirty=false;focus(one('closedThrough'));changed();
    });
    one('run').addEventListener('click',()=>{
        try{
            const input=getInput(),r=searchDelta.calculate(input),demo=searchDelta.isExample(input);
            render(r,demo);
            if(r.data.totals)track(demo?'tool_example':'tool_result');
            focus(r.reasons.length?one('reasons'):one('detailTitle'));
        }catch(e){resetResult(false);fail(e);}
    });
    one('reasons').tabIndex=-1;
    one('details').addEventListener('click',()=>focus(one('detailTitle')));
    one('export').addEventListener('click',()=>{
        if(!current)return;
        const r=current,rows=[[r.headline,r.value],['Область сравнения',r.data.scope==='full'?'Полные отчёты':'Только общие страницы'],[r.note],
            ...r.reasons.map(s=>[s]),...r.metrics,[],r.controls.headers,...r.controls.rows,[],r.table.headers];
        for(const row of r.table.rows)rows.push(row);
        rows.push(...r.advice.map(s=>[s]));
        save('poiskovye-kliki',csv(rows));track('tool_export');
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
