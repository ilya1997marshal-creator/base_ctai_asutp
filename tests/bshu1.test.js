const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('operator seating: face both wall displays in the confirmed left-to-right order', async () => {
    const {spots} = await import('../bshu1/stations.mjs');
    const desks = spots.filter(s => s.group === 0);
    assert.deepEqual(desks.map(s => s.id), [48, 46, 47]);
    assert.deepEqual(desks.sort((a,b) => a.x-b.x).map(s => [s.id,s.code]),
        [[48,'01CKE11'],[46,'01CKE01'],[47,'01CKE02']]);
    assert.deepEqual(desks.map(s => s.name), ['АРМ ОБС 1','АРМ-1 ЭБ1','АРМ-2 ЭБ1']);
    const tv = spots.filter(s => s.code === '01CKE00');
    assert.equal(tv.length, 1);
    assert.equal(tv[0].screens, 2);
    assert.ok(desks.every(d => d.z > tv[0].z && d.angle === 0 && d.screens === 2));
    assert.deepEqual(spots.filter(s => s.group === 1).map(s => s.id), [49,50,51]);
    assert.deepEqual(spots.filter(s => s.group === 2).map(s => s.id), [80,81]);
    assert.equal(spots.length, 9);
});

test('code and title search distinguishes similar KKS and accepts alternate names', async () => {
    const {findSpots, spots} = await import('../bshu1/stations.mjs');
    assert.deepEqual(['00СКЕ01','01 СКЕ 01','РСО ЭЧСР ЭБ1','АРМ ЭЧСРиЗ','телевизоры']
        .map(q => findSpots(q)[0].id), [80,46,50,50,41]);
    for (const [q,id] of [['ТВ',41],['01cke00',41],['00СУЕ19GJ001',49],['арм2 эб1',47],['обс1',48],['ноутбук',81]]) {
        assert.deepEqual(findSpots(q).map(s => s.id), [id], q);
    }
    for (const spot of spots) {
        assert.deepEqual(findSpots(spot.code).map(s => s.id), [spot.id]);
    }
    assert.deepEqual(findSpots('01CKE61'), []);
    assert.equal(findSpots(' ').length, 9);
});

test('visible numbers 1 through 9 take priority over partial KKS matches', async () => {
    const {findSpots, spots} = await import('../bshu1/stations.mjs');
    assert.deepEqual(spots.map(s => s.number), [1,2,3,4,5,6,7,8,9]);
    assert.deepEqual(['1','2','3','4','5','6','7','8','9'].map(n => findSpots(n)[0]?.code),
        ['01CKE11','01CKE01','01CKE02','00CYE19GJ001','01CKE51','00CKE41','00CKE01','00CKE02','01CKE00']);
    assert.deepEqual(findSpots('№ 3').map(s=>s.id),[47]);
});

test('explicit place numbers cannot select unrelated stations via a KKS suffix', async () => {
    const {findSpots} = await import('../bshu1/stations.mjs');
    for (const q of ['№ 41','№ 51','№ 0','№ 11','№ 10','№ 01CKE51']) {
        assert.deepEqual(findSpots(q).map(s=>s.number), [], q);
    }
    assert.deepEqual(findSpots('№ 5').map(s=>s.code), ['01CKE51']);
    assert.deepEqual(findSpots('CKE51').map(s=>s.number), [5]);
});

test('block 1 sections: the hall follows ranges and is exclusive to unit 1', () => {
    const data = fs.readFileSync(require.resolve('../data.js'),'utf8');
    const blocks = vm.runInNewContext(data + '\nblockData');
    const types = Array.from(blocks.block_1.items, item => item.type);
    assert.deepEqual(types,['ranges','bshu1']);
    assert.equal(blocks.block_1.items[1].title,'Расположение АРМ');
    assert.equal(blocks.block_1.items[1].desc,'БЩУ-1 · Интерактивная 3D-схема');
    for (const [id,block] of Object.entries(blocks)) {
        if (id !== 'block_1') assert.ok(!block.items.some(s => s.type === 'bshu1'));
    }
});
