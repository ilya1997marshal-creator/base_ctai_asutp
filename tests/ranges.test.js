const test = require('node:test');
const assert = require('node:assert/strict');
const {prepare, search, scale} = require('../ranges.js');

function fixture() {
    const sources = ['ТА-1', 'КА-1', 'ОБС-1', 'ЭЧ'].map(section =>
        ({section, name: `${section} Изм.01.pdf`, pages: 8, count: 1}));
    const rows = ['AB1234', 'XAB123', 'AB123', 'АВ123'].map((kks, i) =>
        [i, 7, '5', kks, 'Темпера-\nтура воды', 'AI', '4-20мА', '°C',
            '-10,5', '20', '12', '', '0', '+', '*', '']);
    return {version: 1, block: 1, sources, rows};
}

test('pasted full KKS shows all sources and keeps blanks, zeros and marks distinct', () => {
    const rows = prepare(fixture());
    const {exact, hits} = search(rows, ' ab-1 23 ', 'ТА-1');
    assert.ok(exact);
    assert.deepEqual(hits.map(r => [r.kks, r.source.section]), [['AB123', 'ОБС-1'], ['АВ123', 'ЭЧ']]);
    assert.deepEqual(hits[0].limits, ['', '0', '+', '*']);
    assert.equal(hits[0].page, 7);
    assert.equal(hits[0].number, '5');
});

test('a prefix ranks above a fragment and a name; a section narrows partial results', () => {
    const data = fixture();
    data.rows[0][3] = 'OTHER';
    data.rows[0][4] = 'Смесь AB12';
    const rows = prepare(data);
    assert.deepEqual(search(rows, 'ab12').hits.map(r => r.kks), ['AB123', 'АВ123', 'XAB123', 'OTHER']);
    assert.deepEqual(search(rows, 'температура', 'КА-1').hits.map(r => r.kks), ['XAB123']);
    assert.equal(search(rows, '---').hits.length, 0);
    assert.equal(search(rows, 'unknown').hits.length, 0);
});

test('incomplete or inconsistent replacements cannot become a directory', () => {
    for (const corrupt of [
        d => d.block = 2,
        d => d.sources.pop(),
        d => d.sources[0].count++,
        d => d.sources[0].section = 'ЭЧ',
        d => d.rows[0][0] = 4,
        d => d.rows[1][1] = 9,
        d => d.rows[2][3] = '  ',
        d => d.rows[2][13] = null,
        d => d.rows[3].splice(11, 1),
    ]) {
        const data = fixture();
        corrupt(data);
        assert.throws(() => prepare(data));
    }
});

test('a copied row invalidates replacement but two codes with the same printed number are valid', () => {
    const data = fixture();
    data.sources[0].count++;
    const second = [...data.rows[0]];
    second[3] = 'OTHER2';
    data.rows.push(second);
    assert.equal(prepare(data).length, 5);
    data.rows[4] = [...data.rows[0]];
    assert.throws(() => prepare(data));
});

test('missing or placeholder units cannot propagate to the calculator', () => {
    const row = prepare(fixture())[0];
    for (const unit of ['—', '–', '  ', ' -- ']) assert.equal(scale({...row, unit}), null);
});

test('calculator accepts explicit linear scales only, with signed and comma decimals', () => {
    const row = prepare(fixture())[0];
    assert.deepEqual(scale(row), {min: -10.5, max: 20, unit: '°C'});
    assert.deepEqual(scale({...row, min: '0'}), {min: 0, max: 20, unit: '°C'});
    for (const overrides of [{min: ''}, {min: '20'}, {max: '20*'}, {max: '10/20'},
        {max: '---'}, {kind: 'Pt100'}, {kind: ''}, {type: 'DI'}, {unit: '--'}]) {
        assert.equal(scale({...row, ...overrides}), null);
    }
});
