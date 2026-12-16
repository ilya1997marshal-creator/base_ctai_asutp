const test = require('node:test');
const assert = require('node:assert/strict');
const {siemens_diag, reglab_diag} = require('../diagnostics-data.js');
const {search, indicatorColor, indicatorBadges} = require('../diagnostics.js');
const siemens = siemens_diag.modules;
const reglab = reglab_diag.modules;

function colors(modules, query) {
    return search(modules, query).flatMap(({module, entries}) =>
        entries.map(entry => indicatorBadges(module, entry).map(badge => badge.color)));
}

test('REDF is red while steady, linking up and updating, including when filtered by rate', () => {
    assert.deepEqual(colors(siemens, 'REDF красным'), [['red'], ['red'], ['red']]);
    assert.deepEqual(colors(siemens, 'REDF горит постоянно'), [['red']]);
    assert.deepEqual(colors(siemens, 'REDF 0,5 Гц красный'), [['red']]);
    assert.deepEqual(colors(siemens, 'REDF 2 Hz'), [['red']]);
    assert.deepEqual(search(siemens, 'REDF жёлтым'), []);
});

test('SF and bus errors are red across models, but an unlit SF does not match red', () => {
    const groups = search(siemens, 'SF красный');
    assert.deepEqual(groups.map(g => g.module.name), [
        'IM 153-2', 'IM 151-1', 'PM-E ST DC 24V', '2 PULSE', 'DP/DP Coupler', 'S7-300 / S7-400', 'AI / AO'
    ]);
    for (const {module, entries} of groups) {
        assert.equal(entries.length, 1, module.name);
        const [badge] = indicatorBadges(module, entries[0]);
        assert.equal(badge.code, 'SF', module.name);
        assert.equal(badge.color, 'red', module.name);
    }
    assert.deepEqual(search(siemens, 'SF не горит красным'), []);
    assert.deepEqual(colors(siemens, 'ERR красным'), [['red'], ['red']]);
    assert.deepEqual(colors(siemens, 'IM1532 BF мигает'), [['red']]);
    assert.deepEqual(colors(siemens, 'BF горит постоянно'), [['red']]);
    assert.deepEqual(colors(siemens, 'BUSF'), [['red'], ['red']]);
    assert.deepEqual(colors(siemens, 'BF1'), [['red']]);
    assert.deepEqual(colors(siemens, 'BF2'), [['red']]);
    assert.deepEqual(colors(siemens, 'IM1532 ON горит SF не горит'), [['green']]);
});

test('a green ON on IM 153-2 also finds SF and both BF faults on the same panel', () => {
    const matches = query => search(siemens, `IM1532 ${query}`).flatMap(g => g.entries);
    const on = matches('ON горит зелёным');
    assert.deepEqual(on.map(e => e.code), ['SF', 'BF', 'BF', 'ON']);
    assert.deepEqual(on, matches('ON горит'));
    assert.deepEqual(matches('зелёный ON, красный SF').map(e => e.code), ['SF']);
    assert.deepEqual(matches('горит зеленым ON, мигает красным BF').map(e => e.state),
        ['ON горит, BF мигает']);
    assert.deepEqual(matches('ON горит красным'), []);
    assert.deepEqual(matches('BF горит зелёным'), []);
    assert.deepEqual(matches('мигает зелёным'), []);
    assert.deepEqual(matches('горит красным').map(e => e.code), ['SF', 'BF']);
});

test('SICAM distinguishes the red system ER from yellow board and internal faults', () => {
    assert.deepEqual(colors(siemens, 'SICAM INT жёлтый'), [['yellow']]);
    for (const code of ['W', 'BBD', 'EXT', 'ACT', 'CPY', 'HLT']) {
        assert.deepEqual(colors(siemens, `SICAM ${code}`), [['yellow']], code);
    }
    assert.deepEqual(colors(siemens, 'SICAM PROM error'), [['red']]);
    const [startup] = search(siemens, 'SICAM PROM error');
    assert.deepEqual(indicatorBadges(startup.module, startup.entries[0]), [{code: 'ER · PROM error', color: 'red'}]);
    assert.deepEqual(search(siemens, 'SICAM INT красный'), []);
    assert.deepEqual(colors(siemens, 'ACT'), [['yellow'], [null], ['yellow']]);
    assert.deepEqual(colors(siemens, '7FFF'), [[null]]);
});

test('the observed color belongs to the right lamp in a combination even if its neighbor is dark', () => {
    assert.deepEqual(colors(reglab, 'RUN не горит ERR мигает красным'), [['off', 'red']]);
    assert.deepEqual(colors(reglab, 'RUN мигает зелёным ERR не горит'), [['green', 'off']]);
    assert.deepEqual(colors(reglab, 'PF + RUN'), [['red', 'green']]);
    assert.deepEqual(colors(reglab, 'HF + MB'), [['red', 'green']]);
    assert.deepEqual(colors(siemens, 'BAF горит BATTF не горит'), [['red', 'off']]);
    assert.deepEqual(colors(siemens, 'DC5V мигает DC24V горит'), [['green']]);
    for (const query of ['ERR зелёный', 'RUN красным', 'PF зелёный RUN красный']) {
        assert.deepEqual(search(reglab, query), [], query);
    }
    assert.deepEqual(search(siemens, 'BATTF красным'), []);
});

test('a prefix after + describes the next lamp, while a shared plural verb describes both', () => {
    assert.deepEqual(colors(reglab, 'PF + зелёный RUN'), [['red', 'green']]);
    assert.deepEqual(colors(reglab, 'PF + красный RUN'), []);
    assert.deepEqual(colors(reglab, 'RUN+красный PF'), [['red', 'green']]);
    assert.deepEqual(colors(reglab, 'RUN не горит + красный ERR'), [['off', 'red'], ['off', 'red']]);
    assert.deepEqual(colors(reglab, 'RUN не горит + мигает красным ERR'), [['off', 'red']]);
    assert.deepEqual(colors(siemens, 'BATTF не горит + красный BAF'), [['red', 'off']]);
    assert.deepEqual(colors(siemens, 'IM1532 ON + мигает красным BF'), [['red']]);
    assert.deepEqual(colors(siemens, 'IM1532 ON + мигает зелёным BF'), []);
    assert.deepEqual(colors(reglab, 'RUN + ERR горят'), []);
    assert.deepEqual(colors(siemens, 'DC24V + DC5V мигают'), [['green']]);
});

test('one color after a plural verb applies to both lights in either order', () => {
    for (const pair of ['PF + RUN', 'RUN + PF']) {
        assert.deepEqual(colors(reglab, `${pair} оба мигают зелёным`), []);
        assert.deepEqual(colors(reglab, `${pair} оба мигают красным`), []);
        assert.deepEqual(colors(reglab, `${pair} оба мигают`), [['red', 'green']]);
    }
    assert.deepEqual(colors(reglab, 'HF + PF оба горят красным'), [['red']]);
    assert.deepEqual(colors(reglab, 'PF + зелёный RUN мигают'), [['red', 'green']]);
    assert.deepEqual(colors(siemens, 'DC24V + DC5V мигают зелёным'), [['green']]);
});

test('LINK and RDD flash green even for abnormal conditions, PF flashes red', () => {
    assert.deepEqual(colors(siemens, 'LINK мигает зеленым'), [['green']]);
    assert.deepEqual(colors(siemens, 'LINK не горит'), [['off']]);
    assert.deepEqual(colors(reglab, 'RDD'), [['green'], ['green'], ['green']]);
    assert.deepEqual(colors(reglab, 'PF 1 Гц'), [['red']]);
    assert.deepEqual(colors(reglab, 'MB1'), [['green']]);
    assert.deepEqual(colors(reglab, 'LD'), [['green']]);
});

test('Siemens badges follow the observed light even for informational and healthy states', () => {
    for (const [query, color] of [
        ['MSTR', 'yellow'], ['RACK0', 'yellow'], ['RY', 'yellow'], ['MAINT', 'yellow'],
        ['CPU 417-5H RUN', 'green'], ['BUS1F', 'red'], ['FMR', null]
    ]) {
        const [entry] = search(siemens, query)[0].entries;
        assert.equal(indicatorColor(entry.state), color, query);
    }
    assert.equal(indicatorColor('Мигает жёлтым'), 'yellow');
    assert.equal(indicatorColor('Мигает желтым'), 'yellow');
});

test('the same REGLAB bus badge distinguishes two colors, single colors and darkness', () => {
    const colors = new Map(search(reglab, 'B1')[0].entries.map(e => [e.state, indicatorColor(e.state)]));
    assert.equal(colors.get('Горит красным'), 'red');
    assert.equal(colors.get('Мигает красным'), 'red');
    assert.equal(colors.get('Мигает зелёным и жёлтым'), 'green-yellow');
    assert.equal(colors.get('Горит жёлтым'), 'yellow');
    assert.equal(colors.get('Горит зелёным'), 'green');
    assert.equal(colors.get('Не горит'), 'off');
});

test('a dark lamp in a mixed combination does not make the entire badge dark', () => {
    assert.equal(indicatorColor('Все три не горят'), 'off');
    assert.equal(indicatorColor('RUN мигает, ERR не горит'), null);
    assert.equal(indicatorColor('ON горит, SF не горит, BF не горит'), null);
    assert.equal(indicatorColor('Мигает быстро — 2 раза в секунду'), null);
});

test('SF keeps the module context; INTF on a CPU is distinct from INTF on a power supply', () => {
    const groups = search(siemens, 'sf');
    assert.ok(groups.length > 1);
    for (const name of ['IM 153-2', 'IM 151-1', 'DP/DP Coupler']) {
        assert.ok(groups.some(group => group.module.name === name));
    }
    const ps = search(siemens, 'PS407 INTF');
    assert.deepEqual(ps.map(group => group.module.name), ['PS 407']);
    assert.ok(search(siemens, 'ERR').every(group => group.entries.every(e => e.code === 'ERR')));
    assert.ok(search(siemens, 'CPU 417–5H INTF')[0].entries[0].meaning.includes('CPU'));
    assert.equal(search(siemens, 'несуществующий').length, 0);
});

test('model punctuation, combinations and symptoms narrow the result rather than hiding a model', () => {
    assert.deepEqual(search(siemens, 'im1532'), search(siemens, 'IM 153-2'));
    assert.equal(search(siemens, 'im1532')[0].module.name, 'IM 153-2');
    assert.equal(search(siemens, 'ошибка контрольной суммы')[0].module.name, 'SICAM AK 3');
    const cpu = reglab.find(m => m.name === 'CU 00 051');
    const power = reglab.find(m => m.name === 'PP 00 011');
    assert.ok(cpu && power);
    assert.equal(search(reglab, 'PF + RUN', power).length, 0);
    const combo = search(reglab, 'PF + RUN', cpu)[0].entries;
    assert.equal(combo.length, 1);
    assert.match(combo[0].meaning, /EXCEPTION/);
    assert.match(combo[0].source, /69/);
    assert.deepEqual(search(reglab, 'run pf'), search(reglab, 'PF+RUN'));
});

test('the same bus LED steady or flashing red leads to different checks', () => {
    const flash = search(reglab, 'AI16011 B1 мигает красным');
    assert.equal(flash[0].module.name, 'AI 16 011');
    assert.equal(flash[0].entries.length, 1);
    const steady = search(reglab, 'B2 горит красным')[0].entries;
    assert.equal(steady.length, 1);
    assert.match(flash[0].entries[0].meaning, /конфигурац/);
    assert.match(steady[0].meaning, /связь|связи/i);
    assert.notEqual(flash[0].entries[0].check, steady[0].check);
});

test('blink rates read as flashes per second and remain searchable by manual frequency', () => {
    for (const [modules, code, hz, speed, rhythm] of [
        [siemens, 'REDF', '0,5', 'медленно', '1 раз в 2 секунды'],
        [siemens, 'REDF', '2', 'быстро', '2 раза в секунду'],
        [reglab, 'RDD', '1', 'медленно', '1 раз в секунду'],
        [reglab, 'RDD', '5', 'быстро', '5 раз в секунду'],
        [reglab, 'PF', '1', 'медленно', '1 раз в секунду']
    ]) {
        const byRate = search(modules, `${code} ${hz} Гц`).flatMap(g => g.entries);
        assert.equal(byRate.length, 1);
        assert.ok(byRate[0].state.includes(rhythm), byRate[0].state);
        assert.doesNotMatch(byRate[0].state, /гц|hz/i);
        for (const query of [`${code} ${speed} мигает`, `${code} ${rhythm}`]) {
            assert.deepEqual(search(modules, query).flatMap(g => g.entries), byRate, query);
        }
    }
    assert.match(search(siemens, 'REDF 0.5Hz')[0].entries[0].meaning, /связ/);
});

test('PP 00 011 power lights are green only when lit, including in color searches', () => {
    for (const id of ['PWE', 'PWI']) {
        assert.deepEqual(colors(reglab, id), [['off'], ['green']], id);
        assert.deepEqual(colors(reglab, `PP00011 ${id} горит зелёным`), [['green']]);
        assert.deepEqual(colors(reglab, `${id} не горит`), [['off']]);
        assert.deepEqual(search(reglab, `${id} не горит зелёным`), []);
        assert.deepEqual(search(reglab, `${id} жёлтый`), []);
    }
});

test('CU 00 051 Ethernet activity is green on ports 3 through 6', () => {
    for (const label of ['Lk', 'Lk3', 'Lk 4', 'LK-5', 'Lk6']) {
        assert.deepEqual(colors(reglab, `CU00051 ${label} мигает зелёным`), [['green']], label);
    }
    assert.deepEqual(search(reglab, 'Lk мигает красным'), []);
    assert.deepEqual(search(reglab, 'Lk2'), []);
    assert.deepEqual(search(reglab, 'Lk7'), []);
});

test('CU 00 051 has no SD indicator for a type II processor', () => {
    assert.deepEqual(search(reglab, 'CU00051 SD').flatMap(g => g.entries.map(e => e.code)), []);
});

test('RX and TX on CU 00 051 show activity without guessing a lamp color from a different module', () => {
    for (const id of ['RX', 'TX']) {
        const [{module, entries}] = search(reglab, `CU00051 ${id} мигает`);
        const [badge] = indicatorBadges(module, entries[0]);
        assert.equal(badge.flashing, true);
        assert.equal(badge.color, null);
        for (const color of ['красным', 'зелёным', 'жёлтым']) {
            assert.deepEqual(search(reglab, `CU00051 ${id} мигает ${color}`), []);
        }
    }
});

test('a negated observation cannot match a positive one via an unrelated «не» in the text', () => {
    for (const q of ['RX не мигает', 'не моргает TX2', 'Lk4 мигает не зелёным', 'PWI горит не зеленым',
        'RX мигает не зелёным', 'PWI не горит не красным']) {
        assert.deepEqual(colors(reglab, q), [], q);
    }
    assert.deepEqual(colors(reglab, 'PWI не горит'), [['off']]);
    assert.deepEqual(colors(reglab, 'PWI горит не красным'), [['green']]);
    assert.deepEqual(colors(reglab, 'B1 мигает не зелёным'), [['red']]);
    assert.deepEqual(colors(reglab, 'B1 мигает не красным'), [['green-yellow']]);
});

test('both serial interfaces printed in the CU 00 051 check lead back to RX and TX', () => {
    for (const q of ['RS-232', 'RS 232', 'rs232', 'RS-485', 'RS 485', 'rs485']) {
        assert.deepEqual(search(reglab, q).flatMap(g => g.entries.map(e => e.code)), ['RX / TX'], q);
    }
    assert.deepEqual(search(reglab, 'RS-422'), []);
});

test('the numbered serial and user LEDs on CU 00 051 can be found from the faceplate', () => {
    const serial = search(reglab, 'RX / TX мигает').flatMap(g => g.entries);
    assert.equal(serial.length, 1);
    for (const label of ['RX1', 'TX 1', 'RX-2', 'TX2', 'TX RX']) {
        assert.deepEqual(search(reglab, `CU00051 ${label} мигает`).flatMap(g => g.entries), serial, label);
    }
    for (const label of ['LD1', 'LD 2', 'LD-3', 'LD4']) {
        assert.deepEqual(colors(reglab, label), [['green']], label);
    }
    for (const label of ['RX3', 'TX3', 'LD5']) assert.deepEqual(search(reglab, label), []);
});

test('power indicators distinguish absence from presence and FMR is a button', () => {
    const pp = search(reglab, 'pp00011')[0];
    assert.match(pp.module.description, /питания/);
    assert.deepEqual([...new Set(pp.entries.map(e => e.code))].sort(), ['PWE', 'PWI']);
    assert.equal(search(reglab, 'PWE не горит')[0].entries.length, 1);
    assert.notEqual(search(reglab, 'PWE не горит')[0].entries[0].meaning,
        search(reglab, 'PWE горит')[0].entries[0].meaning);
    const fmr = search(siemens, 'FMR')[0].entries[0];
    assert.match(fmr.meaning, /кнопка/i);
    assert.equal(fmr.tone, 'info');
    assert.match(fmr.source, /3\.4/);
});

test('a power rail or bus fault stays tied to the correct LED and supply', () => {
    const dc = search(siemens, 'PS 407 DC5V мигает');
    assert.equal(dc[0].module.name, 'PS 407');
    assert.ok(dc[0].entries.every(e => e.source && /перегруз/.test(e.meaning)));
    assert.equal(search(siemens, 'PS407 DC5V горит')[0].entries.length, 1);
    assert.deepEqual(search(reglab, 'PWR красный')[0].entries.map(e => e.code), ['PWR']);
    assert.match(search(siemens, 'BUSF')[0].entries[0].meaning, /шин/);
    const yellow = search(reglab, 'PWR желтый')[0].entries;
    assert.equal(yellow.length, 1);
    assert.match(yellow[0].meaning, /одной/);
    assert.ok(search(reglab, 'нет связи').some(group => group.module.name === 'AI 16 011'));
});

test('two LEDs in opposite states cannot match each other', () => {
    const off = search(reglab, 'RUN не горит ERR мигает')[0].entries;
    const on = search(reglab, 'RUN мигает ERR не горит')[0].entries;
    assert.equal(off.length, 1);
    assert.equal(on.length, 1);
    assert.match(off[0].meaning, /внутреннюю ошибку/);
    assert.match(on[0].meaning, /связь с ЦП/);
    assert.equal(search(reglab, 'ERR горит RUN мигает').length, 0);
    assert.equal(search(reglab, 'В1 моргает красным')[0].entries.length, 1);
});

test('a verb before its LED and a verb after it describe the same observation', () => {
    for (const query of ['мигает RUN, не горит ERR', 'мигает RUN ERR не горит', 'ERR не горит, мигает RUN']) {
        const found = search(reglab, query).flatMap(g => g.entries);
        assert.deepEqual(found.map(e => e.state), ['RUN мигает, ERR не горит'], query);
    }
    assert.equal(search(siemens, 'IM153-2 ON не горит BF горит').length, 0);
    assert.equal(search(siemens, 'PS407 DC5V мигает DC24V не горит').length, 0);
    assert.equal(search(siemens, 'PS407 DC5V мигает DC24V горит')[0].entries.length, 1);
    assert.equal(search(siemens, 'IM153-2 ON горит BF не горит')[0].entries[0].tone, 'ok');
});

test('separator inside an indicator cannot turn a bus number into a supply voltage', () => {
    for (const query of ['PW-2', 'PW 2', 'PW2']) {
        const groups = search(reglab, query);
        assert.deepEqual(groups.flatMap(g => g.entries.map(e => e.code)), ['PW1 / PW2', 'PW1 / PW2'], query);
    }
    for (const query of ['B 2 мигает красным', 'B-2 мигает красным']) {
        assert.equal(search(reglab, query)[0].entries[0].code, 'B1 / B2');
    }
    assert.equal(search(siemens, 'PS407 BATT-1F')[0].entries[0].code, 'BATT1F');
});

test('all sixteen analog inputs and only those inputs match the channel range', () => {
    for (let n = 1; n <= 16; n++) {
        const entries = search(reglab, `канал ${n} горит красным`).flatMap(g => g.entries);
        assert.deepEqual(entries.map(e => e.code), ['Канал 1–16'], `канал ${n}`);
    }
    for (const n of [0, 17, 161]) assert.equal(search(reglab, `канал ${n} горит красным`).length, 0);
});

test('a steady red bus light and a Russian internal error description are searchable as observed', () => {
    for (const query of ['B1 горит постоянно красным', 'B2 постоянно горит красным']) {
        assert.deepEqual(search(reglab, query).flatMap(g => g.entries.map(e => e.state)), ['Горит красным']);
    }
    const internal = search(reglab, 'внутренняя ошибка модуля').flatMap(g => g.entries);
    assert.deepEqual(internal.map(e => e.state), ['RUN не горит, ERR мигает']);
});

test('module list, nested and empty searches never remove records from the directory', () => {
    const initial = structuredClone(reglab);
    const selected = reglab.find(m => m.name === 'AI 16 011');
    assert.ok(selected);
    assert.equal(search(reglab, 'RUN', selected).length, 1);
    assert.ok(search(reglab, 'RUN').length > 1);
    assert.deepEqual(search(reglab, '', selected)[0].entries, selected.entries);
    assert.deepEqual(search(reglab, '   ').map(group => group.module), initial);
    assert.deepEqual(reglab, initial);
});
