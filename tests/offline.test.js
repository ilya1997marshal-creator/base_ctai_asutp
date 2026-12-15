const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('a failed navigation cannot overwrite the offline app with a 503 page', async () => {
    const url = 'https://example.test/ctai/';
    let response, navigate;
    const cache = new Map([['./index.html', new Response('installed app')]]);
    vm.runInNewContext(fs.readFileSync(require.resolve('../sw.js'), 'utf8'), {
        self: {
            registration: {scope: url},
            addEventListener(name, callback) { if (name === 'fetch') navigate = callback; },
        },
        URL, Response,
        caches: {open: async () => ({
            match: async key => cache.get(key)?.clone(),
            put: async (key, value) => cache.set(key, value),
        })},
        fetch: async () => {
            if (!response) throw new Error('offline');
            return response;
        },
    });
    const load = () => new Promise(resolve => navigate({
        request: {method: 'GET', mode: 'navigate', url: url + 'index.html'},
        respondWith: resolve,
    }));
    response = new Response('maintenance', {status: 503});
    const duringFailure = await load();
    response = null;
    assert.equal(await (await load()).text(), 'installed app');
    assert.equal(await duringFailure.text(), 'installed app');
    response = new Response('updated app', {headers: {'Content-Type': 'text/html'}});
    await load();
    response = null;
    assert.equal(await (await load()).text(), 'updated app');
});
