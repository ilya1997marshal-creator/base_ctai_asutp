const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {getDirectory, prepare, search} = require('../ranges.js');

const release = () => fs.readFileSync(require.resolve('../directories/eb1.json'), 'utf8');
const legacy = () => ({
    version: 1, block: 1,
    sources: ['ТА-1', 'КА-1', 'ОБС-1', 'ЭЧ'].map(section =>
        ({section, name: `${section}.pdf`, pages: 1, count: 1})),
    rows: [0, 1, 2, 3].map(id =>
        [id, 1, '1', `OLD${id}`, 'Сигнал', 'AI', '4-20мА', '°C', '0', '10', '5', '', '', '', '', ''])
});

test('approved release installs once and a matching V123 import needs no download', async () => {
    let copy, downloads = 0, writes = 0;
    const options = {
        read: async () => copy,
        save: async data => { writes++; copy = structuredClone(data); },
        download: async () => { downloads++; return new Response(release()); }
    };
    const first = await getDirectory(options);
    assert.ok(first.saved);
    assert.equal(first.rows.length, 4989);
    assert.equal(new Set(first.rows.map(r => r.key)).size, 4759);
    assert.equal(prepare(copy).length, 4989);
    assert.equal((await getDirectory(options)).rows.length, 4989);
    copy = JSON.parse(release());
    assert.equal((await getDirectory(options)).rows.length, 4989);
    assert.equal(downloads, 1);
    assert.equal(writes, 1);
});

test('previous data appears before download and is replaced only after validation', async () => {
    const events = [];
    const result = await getDirectory({
        read: async () => legacy(),
        onLocal: rows => events.push(search(rows, 'old0').exact ? 'usable' : 'missing'),
        download: async () => { events.push('download'); return new Response(release()); },
        save: async data => events.push(`commit:${data.rows.length}`)
    });
    assert.deepEqual(events, ['usable', 'download', 'commit:4989']);
    assert.equal(result.rows.length, 4989);
    assert.ok(result.saved);
});

test('offline, HTTP errors, empty and structurally valid but wrong data keep the old directory', async () => {
    for (const download of [
        async () => { throw Error('offline'); },
        async () => new Response('busy', {status: 503}),
        async () => new Response(''),
        async () => new Response(JSON.stringify(legacy())),
        async () => new Response(release().slice(0, -1))
    ]) {
        let writes = 0;
        const result = await getDirectory({read: async () => legacy(), download, save: async () => writes++});
        assert.ok(result.issue);
        assert.equal(result.saved, true);
        assert.equal(search(result.rows, 'old2').hits.length, 1);
        assert.equal(writes, 0);
    }
});

test('no initial connection can be retried and storage failure never promises offline access', async () => {
    const read = async () => undefined;
    const first = await getDirectory({read, download: async () => { throw Error('offline'); }});
    assert.equal(first.saved, false);
    assert.equal(first.rows.length, 0);
    assert.ok(first.issue);
    const result = await getDirectory({
        read, download: async () => new Response(release()),
        save: async () => { throw Error('quota'); }
    });
    assert.equal(result.rows.length, 4989);
    assert.equal(result.saved, false);
    assert.equal(result.issue, 'storage');
});

test('a corrupt local record is repaired automatically on the next online open', async () => {
    let replacement;
    const broken = legacy();
    broken.rows.splice(0, 1);
    const result = await getDirectory({
        read: async () => broken, download: async () => new Response(release()),
        save: async data => { replacement = data; }
    });
    assert.equal(result.saved, true);
    assert.equal(replacement.rows.length, 4989);
});
