// Build a portable, offline copy from a fixed list of local modules.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const read = path => readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const source = name => read('../engine/'+name+'.mjs')
    .replace(/^import [^;\n]+;\n/gm,'').replace(/^export (function|const) /gm,'$1 ');
const widgets = ['campaigns','response','searchDelta'];
const modules = ['finance','growth','discovery','direct','leads','geo',...widgets];
const digest = s => createHash('sha256').update(s).digest('base64');

function browserTool({n, name, title, text, cta, service, plannedUrl, serviceUrl}) {
    const link = (url, kind) => {
        const target = new URL(url);
        if (target.origin !== 'https://kelevro.ru' || target.username || target.password ||
            target.hash || !/^\/(instrumenty|uslugi)\/[a-z0-9/-]+$/.test(target.pathname)) {
            throw Error('Проверьте адрес в каталоге для инструмента № ' + n);
        }
        const content = String(n).padStart(2, '0') + '_browser_' + kind;
        return target.origin + target.pathname + '?utm_source=github&utm_medium=referral&utm_campaign=tools_launch&utm_content=' + content;
    };
    return {n, name, title, text, cta, service,
        plannedUrl: link(plannedUrl, 'tool'), serviceUrl: link(serviceUrl, 'service')};
}

export function render() {
    const js = [
        "(() => { 'use strict';",
        'const {prepare,csv} = (()=>{\n'+source('input')+'\nreturn {prepare,csv};})();',
        ...modules.map(name=>'const '+name+'=(()=>{\n'+source(name).replace(/^export default /m,'return ')+'\n})();'),
        source('index'),
        'const catalog = '+JSON.stringify(JSON.parse(read('../catalog.json')).map(browserTool))+';',
        ...widgets.map(key=>read(key+'.js')), read('app.js'), '})();'
    ].join('\n');
    const css = [read('styles.css'), ...widgets.map(key=>read(key+'.css'))].join('\n');
    if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw Error('Unexpected closing tag in local source');
    const csp = "default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; "+
        "script-src 'sha256-"+digest(js)+"'; style-src 'sha256-"+digest(css)+"'";
    return read('layout.html')
        .replace('CAMPAIGNS_FORM',()=>read('campaigns.html'))
        .replace('RESPONSE_FORM',()=>read('response.html'))
        .replace('SEARCH_DELTA_FORM',()=>read('searchDelta.html'))
        .replace('CSP_POLICY',()=>csp).replace('APP_CSS',()=>css).replace('APP_JS',()=>js);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    writeFileSync(new URL('../marketing-kelevro-ru.html',import.meta.url),render());
    console.log('Готово · marketing-kelevro-ru.html');
}
