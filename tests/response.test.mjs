import assert from 'node:assert/strict';
import test from 'node:test';
import response from '../engine/response.mjs';

const demo = Object.fromEntries(response.fields.map(f => [f.id, f.value]));
const leadHeader = 'lead_id;channel;arrived_at;first_human_at;auto_at\n';
const shiftHeader = 'day;start;end\n';
const { hours: originalHours, ...withoutHours } = demo;
const calendar = { ...withoutHours, mode: 'calendar' };
const report = patch => response.calculate({ ...demo, ...patch });
const data = patch => report(patch).data;
const stamp = time => time ? '2026-12-14T' + time + '+03:00' : '';
const lead = (id, at, first, auto) => [id, 'WEB', stamp(at), stamp(first), stamp(auto)].join(';') + '\n';
const one = (...times) => leadHeader + lead('L', ...times);
function reject(patch, kind, field, line) {
    assert.throws(() => report(patch), e => e.kind === kind && e.field === field && e.line === line && !!e.message);
}

test('25 · восемь заявок, пять ответов, шесть оценённых', () => {
    const r = report();
    assert.deepEqual(r.data, {
        mode: 'work', autoOnly: 1, later: 1,
        summary: { n: 8, onTime: 3, lateAnswered: 2, lateOpen: 1, pending: 2, onTimePct: '50.00', latePct: '50.00', medianSec: 900, p90Sec: 1500 },
        channels: {
            CHAT: { n: 4, onTime: 2, lateAnswered: 0, lateOpen: 1, pending: 1, onTimePct: '66.67', latePct: '33.33', medianSec: 210, p90Sec: 300 },
            WEB: { n: 4, onTime: 1, lateAnswered: 2, lateOpen: 0, pending: 1, onTimePct: '33.33', latePct: '66.67', medianSec: 960, p90Sec: 1500 }
        },
        hours: [['09', 4, 3, 2, '66.67'], ['10', 1, 0, 0, null], ['14', 1, 1, 1, '100.00'], ['17', 1, 1, 0, '0.00'], ['19', 1, 1, 0, '0.00']],
        rows: [['L01', 900, 'onTime'], ['L02', 120, 'onTime'], ['L03', 960, 'lateAnswered'], ['L04', 1800, 'lateOpen'],
            ['L05', 600, 'pending'], ['L06', 300, 'onTime'], ['L07', 1500, 'lateAnswered'], ['L08', 900, 'pending']]
    });
    assert.match(r.value, /3 из 6.*50,00/);
    assert.match(r.advice.join(' '), /максимальным/);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
    for (const table of Object.values(r.tables)) {
        assert.ok(table.rows.every(row => row.length === table.headers.length && row.every(s => typeof s === 'string')));
    }
});

test('25 · календарный режим, график отсутствует, нет оценки просрочек', () => {
    const r = response.calculate(calendar);
    assert.equal(r.headline, 'Сколько ждали ответа');
    assert.equal(r.data.rows[0][1], 227700);
    assert.deepEqual(r.data.summary, { n: 8, answered: 5, open: 3, onTimePct: null, latePct: null, medianSec: 155760, p90Sec: 227700 });
    assert.ok(r.data.hours.every(row => row.slice(2).every(value => value === null)));
    assert.ok(r.data.rows.every(row => ['answered', 'open'].includes(row[2])));
    assert.deepEqual(response.calculate({ ...calendar, targetMinutes: 1 }), r);
    reject({ mode: 'calendar' }, 'settings', 'hours', 0);
    assert.throws(() => response.calculate(withoutHours));
    assert.equal(response.calculate({ ...calendar, leads: one('10:10:00') }).data.summary.medianSec, null);
});

test('25 · на границе и на секунду позже, ответ на срезе включён', () => {
    const leads = leadHeader + lead('a', '09:55:00', '10:10:00') + lead('b', '09:54:59', '10:10:00')
        + lead('c', '09:55:00') + lead('d', '09:54:59') + lead('e', '10:10:00', '10:10:00');
    const r = data({ leads });
    assert.deepEqual(r.rows, [['a', 900, 'onTime'], ['b', 901, 'lateAnswered'], ['c', 900, 'pending'], ['d', 901, 'lateOpen'], ['e', 0, 'onTime']]);
    assert.equal(r.summary.medianSec, 900);
    assert.equal(r.summary.p90Sec, 901);
    assert.equal(r.later, 0);
});

test('25 · пустой знаменатель и автоответ к моменту среза', () => {
    const leads = leadHeader + lead('a', '10:00:00', '10:10:01', '10:10:00') + lead('b', '10:10:00', '', '10:10:01');
    const r = report({ leads });
    assert.equal(r.data.autoOnly, 1);
    assert.equal(r.data.later, 1);
    assert.deepEqual(r.data.summary, { n: 2, onTime: 0, lateAnswered: 0, lateOpen: 0, pending: 2, onTimePct: null, latePct: null, medianSec: null, p90Sec: null });
    assert.equal(r.value, 'Нет данных');
    assert.equal(data({ leads: one('09:10:00') }).summary.onTimePct, '0.00');
    assert.equal(data({ leads: one('09:10:00', '09:11:00', '09:10:00') }).autoOnly, 0);
});

test('25 · дробная медиана, ноль до открытия, десятый ответ меняет позицию процентиля', () => {
    const half = report({ leads: leadHeader + lead('a', '08:00:00', '08:50:00') + lead('b', '08:00:00', '09:00:01') });
    assert.equal(half.data.summary.medianSec, 0.5);
    assert.equal(half.data.summary.p90Sec, 1);
    assert.match(half.tables.channels.rows[0].join(' '), /0,01 мин \(0,5 с\)/);
    const leads = leadHeader + Array.from({ length: 10 }, (_, i) => lead(i, '09:00:00', '09:00:0' + i)).join('');
    assert.equal(data({ leads }).summary.p90Sec, 8);
    assert.equal(data({ leads }).summary.medianSec, 4.5);
});

test('25 · доли округляются один раз, 3,125 % → 3,13 %', () => {
    const leads = leadHeader + Array.from({ length: 32 }, (_, i) => lead(i, '09:00:00', i ? '' : '09:00:01')).join('');
    assert.equal(data({ leads }).summary.onTimePct, '3.13');
    assert.equal(data({ leads }).summary.latePct, '96.88');
});

test('25 · замены графика по датам, перерыв и соприкасающиеся смены', () => {
    const off = data({ hours: originalHours + '2026-12-14;-;-' });
    assert.equal(off.rows[0][1], 300);
    assert.equal(off.rows[3][2], 'pending');
    const special = originalHours + '2026-12-14;09:30;10:00\n2026-12-14;09:15;09:20';
    assert.equal(data({ hours: special }).rows[6][1], 900);
    assert.match(response.describeHours(special), /2026-12-14 09:15–09:20, 09:30–10:00/);
    const extra = originalHours + '2026-12-12;14:00;14:01\n2026-12-12;14:01;14:02';
    assert.equal(data({ hours: extra }).rows[2][1], 1080);
    const split = shiftHeader + '1;09:30;10:00\n1;09:00;09:20';
    assert.equal(data({ hours: split }).rows[6][1], 900);
    assert.equal(data({ hours: split, leads: one('09:20:00', '09:30:00') }).rows[0][1], 0);
});

test('25 · ночная смена с 24:00, пятница и суббота учитываются отдельно', () => {
    const hours = shiftHeader + '5;23:58;24:00\n6;00:00;00:10';
    const leads = leadHeader + 'a;CHAT;2026-12-11T23:58:59+03:00;2026-12-12T00:01:00+03:00;';
    const r = data({ hours, leads });
    assert.deepEqual(r.rows, [['a', 121, 'onTime']]);
    assert.equal(r.hours[0][0], '23');
});

test('25 · допустимы неизменные смещения с минутами и граничные ±14 часов', () => {
    for (const utcOffset of ['+14:00', '-14:00', '+00:00', '-00:30', '-11:45', '+05:30']) {
        const cutoff = demo.cutoff.replace('+03:00', utcOffset);
        const leads = demo.leads.replaceAll('+03:00', utcOffset);
        assert.deepEqual(data({ utcOffset, cutoff, leads }), data());
    }
});

test('25 · високосный день и граница 366 суток', () => {
    const cutoff = '2025-02-28T09:00:00+03:00';
    const leads = leadHeader + 'L;WEB;2024-02-28T09:00:00+03:00;2024-02-29T09:01:00+03:00;';
    assert.equal(data({ leads, cutoff }).rows[0][1], 32460);
    reject({ leads: leads.replace('09:00:00', '08:59:59'), cutoff }, 'leads', 'arrived_at', 2);
    reject({ leads: leads.replace('2024-02-29', '2025-02-29'), cutoff }, 'leads', 'first_human_at', 2);
});

test('25 · ошибки настроек и формата времени', () => {
    for (const utcOffset of ['-00:00', '+03', '+15:00', '-14:01', '+04:60', 'Z', '', true]) reject({ utcOffset }, 'settings', 'utcOffset', 0);
    for (const targetMinutes of [0, 1441, -2, true, '2.5', 1.1, null, '3e2', '0'.repeat(32) + '1']) reject({ targetMinutes }, 'settings', 'targetMinutes', 0);
    for (const mode of ['foo', 'WORK', 1]) reject({ mode }, 'settings', 'mode', 0);
    for (const cutoff of ['1999-12-31T23:59:59+03:00', '2100-01-01T00:00:00+03:00', '2026-02-30T10:10:00+03:00', '2026-12-14 10:10:00+03:00',
        stamp('24:00:00'), stamp('10:60:00'), stamp('10:10:60'), stamp('10:10'), '2026-12-14T10:10:00Z', '2026-12-14T10:10:00+04:00', null]) {
        reject({ cutoff }, 'settings', 'cutoff', 0);
    }
    reject({ unknown: false }, 'settings', 'settings', 0);
    for (const k of Object.keys(demo)) {
        const partial = { ...demo };
        delete partial[k];
        assert.throws(() => response.calculate(partial));
    }
    assert.deepEqual(data({ targetMinutes: '015' }), data());
});

test('25 · хронология и единое смещение у всех ответов, в том числе после среза', () => {
    reject({ leads: one('10:10:01') }, 'leads', 'arrived_at', 2);
    reject({ leads: one('09:10:00', '09:09:59') }, 'leads', 'first_human_at', 2);
    reject({ leads: one('09:10:00', '', '09:09:59') }, 'leads', 'auto_at', 2);
    reject({ leads: one('09:10:00', '10:50:00').replace('10:50:00+03', '10:50:00+02') }, 'leads', 'first_human_at', 2);
    reject({ leads: one('09:10:00', '', '10:50:00').replace('10:50:00+03', '10:50:00+00') }, 'leads', 'auto_at', 2);
    reject({ leads: one('09:10:00').replace('+03', '-00') }, 'leads', 'arrived_at', 2);
    reject({ leads: one('09:10:00').replace('+03', '+02') }, 'leads', 'arrived_at', 2);
});

test('25 · ошибки графика, выходные и наложение смен', () => {
    for (const [rows, field, line] of [
        ['1;09:00;09:00', 'end', 2], ['1;23:30;01:00', 'end', 2], ['1;24:00;24:00', 'start', 2],
        ['1;00:00;24:01', 'end', 2], ['1;9:00;10:00', 'start', 2], ['1;09:00;10:60', 'end', 2],
        ['1;-;-', 'day', 2], ['0;09:00;18:00', 'day', 2], ['2026-12-14;09:00;10:00', 'day', 2],
        ['1;09:00;17:00\n1;16:59;18:00', 'start', 3], ['1;09:00;17:00\n1;07:00;10:00', 'start', 3],
        ['1;08:00;17:00\n2026-12-14;-;-\n2026-12-14;09:00;10:00', 'day', 4],
        ['1;08:00;17:00\n2026-12-14;09:00;10:00\n2026-12-14;-;-', 'day', 4],
        ['1;08:00;17:00\n2026-12-14;-;-\n2026-12-14;-;-', 'day', 4],
        ['1;08:00;17:00\n2026-12-14;10:00;11:00\n2026-12-14;10:00;12:00', 'start', 4]
    ]) reject({ hours: shiftHeader + rows }, 'hours', field, line);
});

test('25 · импорт BOM, CRLF, TSV, кавычки и распознавание примера', () => {
    const rows = demo.leads.trim().split('\n');
    const tsv = '\uFEFF' + [rows[0], '', ...rows.slice(1).reverse()].join('\r\n').replaceAll(';', '\t');
    const withQuotes = rows.map(row => row.split(';').map(v => '"' + v + '"').join(',')).join('\n');
    assert.deepEqual(data({ leads: withQuotes, hours: originalHours.replaceAll(';', ',') }), data());
    assert.deepEqual(response.parse('leads', tsv).sourceLines, [3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(response.isExample({ ...demo, leads: tsv, targetMinutes: 10 }), true);
    assert.equal(response.isExample({ ...calendar, leads: withQuotes }), true);
    assert.equal(response.isExample({ ...demo, leads: demo.leads.replace('L01', 'L1') }), false);
    assert.equal(response.isExample({ ...demo, leads: '' }), false);
    const blank = one('09:10:00').replace('L;WEB', '   L  ;  WEB ');
    assert.equal(data({ leads: blank }).rows[0][0], 'L');
});

test('25 · ошибки структуры с исходной строкой и без утечки содержимого', () => {
    reject({ leads: '' }, 'leads', 'lead_id', 1);
    reject({ leads: leadHeader }, 'leads', 'lead_id', 1);
    reject({ hours: shiftHeader }, 'hours', 'day', 1);
    reject({ leads: demo.leads + leadHeader }, 'leads', 'lead_id', 10);
    reject({ leads: demo.leads + '\n\n' + lead('L01', '09:10:00') }, 'leads', 'lead_id', 12);
    reject({ leads: one('09:10:00').replace('WEB', '"WEB') }, 'leads', 'channel', 2);
    reject({ leads: one('09:10:00').replace('WEB', '"W""EB"') }, 'leads', 'channel', 2);
    reject({ leads: one('09:10:00').replace('lead_id;channel', 'channel;lead_id') }, 'leads', 'lead_id', 1);
    reject({ leads: one('09:10:00').replace('WEB', 'X\tY') }, 'leads', 'lead_id', 2);
    reject({ leads: one('09:10:00').replace('WEB', 'X\u200dY') }, 'leads', 'lead_id', 2);
    reject({ leads: one('09:10:00').replace(';;', ';') }, 'leads', 'auto_at', 2);
    reject({ leads: one('09:10:00').replace(';;', ';;;') }, 'leads', 'auto_at', 2);
    for (const value of ['=MARKER', '-MARKER', '+MARKER', '@MARKER', '<MARKER>', 'A'.repeat(65), 'КОД', '']) {
        assert.throws(() => report({ leads: one('09:00:00').replace('WEB', value) }),
            e => e.field === 'channel' && !e.message.includes('MARKER'));
    }
});

test('25 · коды чувствительны к регистру и ведущим нулям, безопасны имена свойств JS', () => {
    const ids = ['01', '1', 'a', 'A', 'A'.repeat(64)];
    const groups = ['constructor', 'hasOwnProperty', 'toString', '1', '01'];
    const leads = leadHeader + ids.map((id, i) => lead(id, '10:09:00').replace('WEB', groups[i])).join('');
    const r = data({ leads });
    assert.deepEqual(r.rows.map(([id]) => id), ids);
    assert.ok(groups.every(k => r.channels[k].n === 1));
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test('25 · 10 000 заявок и полная выгрузка, пределы строк и байтов', () => {
    const leads = leadHeader + Array.from({ length: 10000 }, (_, i) => lead(i, '09:00:00', i % 2 ? '09:00:00' : '')).join('');
    const r = report({ leads });
    assert.equal(r.data.rows.length, 10000);
    assert.equal(r.tables.rows.rows.length, 10000);
    assert.equal(r.data.summary.onTime, 5000);
    assert.equal(r.data.summary.lateOpen, 5000);
    reject({ leads: leads + lead('extra', '09:00:00') }, 'leads', 'lead_id', 10002);
    const full = leads.padEnd(1500000, ' ');
    assert.equal(response.parse('leads', full).length, 10000);
    reject({ leads: full + ' ' }, 'leads', 'lead_id', 1);
    reject({ leads: '\uFEFF' + full.slice(0, -2) }, 'leads', 'lead_id', 1);
    reject({ hours: originalHours.padEnd(1500001, ' ') }, 'hours', 'day', 1);
});

test('25 · на 1000 заявках накопленные секунды равны прямой сумме пересечений', () => {
    const hours = shiftHeader + '1;09:00;12:00\n1;12:30;20:00\n2;00:00;24:00\n5;23:00;24:00\n6;00:00;01:00\n'
        + '2026-12-11;-;-\n2026-12-12;13:00;14:00\n2026-12-14;08:00;10:00\n';
    const start = Date.UTC(2026, 10, 29) / 1000;
    const end = Date.UTC(2026, 11, 14, 10, 10) / 1000;
    const iso = s => new Date(s * 1000).toISOString().slice(0, 19) + '+03:00';
    const shifts = [];
    for (let d = start; d < end; d += 86400) {
        const day = new Date(d * 1000);
        const weekly = { 1: [[9, 12], [12.5, 20]], 2: [[0, 24]], 5: [[23, 24]], 6: [[0, 1]] };
        const exceptions = { 11: [], 12: [[13, 14]], 14: [[8, 10]] };
        const spans = exceptions[day.getUTCDate()] || weekly[day.getUTCDay()] || [];
        for (const [a, b] of spans) shifts.push([d + a * 3600, d + b * 3600]);
    }
    let seed = 101;
    function random(n) {
        seed = (48271 * seed) % 2147483647;
        return seed % n;
    }
    const expected = [];
    let leads = leadHeader;
    for (let i = 0; i < 1000; i++) {
        const a = start + random(end - start), b = i % 6 ? a + random(end - a + 40000) : null;
        const until = Math.min(end, b || end);
        const seconds = shifts.reduce((n, [s, t]) => n + Math.max(0, Math.min(t, until) - Math.max(s, a)), 0);
        const onTime = seconds <= 900;
        const status = b && b <= end ? (onTime ? 'onTime' : 'lateAnswered') : (onTime ? 'pending' : 'lateOpen');
        leads += [i, 'C' + (i % 13), iso(a), b ? iso(b) : '', ''].join(';') + '\n';
        expected.push([String(i), seconds, status]);
    }
    const r = data({ leads, hours });
    assert.deepEqual(r.rows, expected);
    for (const key of ['n', 'onTime', 'lateAnswered', 'lateOpen', 'pending']) {
        assert.equal(Object.values(r.channels).reduce((n, c) => n + c[key], 0), r.summary[key]);
    }
    const total = index => r.hours.reduce((n, row) => n + row[index], 0);
    assert.equal(total(1), r.summary.n);
    assert.equal(total(2), r.summary.n - r.summary.pending);
    assert.equal(total(3), r.summary.lateAnswered + r.summary.lateOpen);
});
