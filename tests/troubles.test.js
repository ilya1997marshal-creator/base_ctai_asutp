const test = require('node:test');
const assert = require('node:assert/strict');
const Troubles = require('../troubles.js');

function ids(query, block) {
    return Troubles.search(query, block).map(item => item.id);
}

test('every case belongs to its own section and empty units remain selectable', () => {
    assert.ok(Troubles.sections, 'Нет разделов по энергоблокам');
    assert.deepEqual(Troubles.sections.map(section => section.count), [1, 0, 0, 0, 1, 1, 2]);
    assert.deepEqual(Troubles.sections.map(section => ids('', section.block)), [
        ['plc-stop'], [], [], [], ['konceviki'], ['arm-tg5'], ['rk-vd', 'kaskad']
    ]);
    assert.equal(ids('').length, 5);
});

test('search respects the selected unit, including common cases and empty units', () => {
    assert.deepEqual(ids('STOP', 0), ['plc-stop']);
    assert.deepEqual(ids('STOP', 6), []);
    assert.deepEqual(ids('РК ВД', 0), []);
    assert.deepEqual(ids('РК ВД', 5), []);
    assert.deepEqual(ids('КАСКАД не запускается', 5), []);
    assert.deepEqual(ids('арм', 1), []);
    assert.deepEqual(ids('КАСКАД не запускается', 6), ['kaskad']);
});

test('unit numbers in search are not confused with model numbers or percentages', () => {
    for (const q of ['ЭБ 6', 'эб6', 'Энергоблок 6', 'блок №6', 'ТГ 6', 'ТГ-6']) {
        assert.deepEqual(ids(q), ['rk-vd', 'kaskad'], q);
    }
    assert.deepEqual(ids('эб 1'), []);
    assert.deepEqual(ids('блок 3'), []);
    assert.deepEqual(ids('ЭБ5 арм'), ['arm-tg5']);
    assert.deepEqual(ids('ЭБ 6 положение 0%'), ['rk-vd']);
    assert.deepEqual(ids('Общие S7 300'), ['plc-stop']);
    assert.deepEqual(ids('котел   8 концевик'), ['konceviki']);
});

test('tags, steps and notes still lead to the complete case', () => {
    assert.deepEqual(ids('reboot'), ['arm-tg5']);
    assert.deepEqual(ids('сессии закрылись', 6), ['kaskad']);
    const [item] = Troubles.search('регистрация событий');
    assert.equal(item.id, 'arm-tg5');
    assert.ok(item.steps.length);
    assert.match(item.caution, /регистрация событий/);
});
