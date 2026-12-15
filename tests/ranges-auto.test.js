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

test('only the approved bytes can replace a directory, even if a JSON parser hides a conflicting block', async () => {
    const text = release();
    for (const body of [text + '\n', text.replace('"block":1', '"block":2,"block":1')]) {
        let writes = 0;
        const result = await getDirectory({
            read: async () => legacy(), download: async () => new Response(body),
            save: async () => writes++
        });
        assert.equal(writes, 0);
        assert.ok(search(result.rows, 'old0').exact);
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

test('retry saves the displayed release after a quota failure even when offline', async () => {
    let copy = legacy(), full = true, requests = 0;
    const result = await getDirectory({
        read: async () => copy,
        download: async () => ++requests === 1 ? new Response(release()) : new Response('', {status: 503}),
        save: async data => {
            if (full) throw Error('quota');
            copy = data;
        }
    });
    assert.equal(result.saved, false);
    const again = await result.retrySave();
    assert.equal(again.saved, false);
    assert.equal(again.rows, result.rows);
    assert.equal(copy.rows.length, 4);
    full = false;
    const saved = await again.retrySave();
    assert.equal(saved.saved, true);
    assert.equal(saved.rows, result.rows);
    assert.equal(prepare(copy).length, 4989);
    assert.equal(requests, 1);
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
