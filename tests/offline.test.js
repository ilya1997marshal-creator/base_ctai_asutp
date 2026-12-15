const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('a failed navigation or partial upgrade cannot replace the last fully installed offline app', async () => {
    const url = 'https://example.test/ctai/';
    let response, navigate;
    const script = new Request(url + 'app.js');
    const cache = new Map([['./index.html', new Response('installed app')], [script, new Response('installed script')]]);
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
    // A background response must not mix a new script into the installed shell.
    const loadScript = () => new Promise(resolve => navigate({request: script, respondWith: resolve}));
    response = new Response('updated script');
    assert.equal(await (await loadScript()).text(), 'installed script');
    response = null;
    assert.equal(await (await loadScript()).text(), 'installed script');
    response = new Response('<script src="new.js"></script>', {headers: {'Content-Type': 'text/html'}});
    assert.equal(await (await load()).text(), '<script src="new.js"></script>');
    // Network disappears before the new worker can install new.js.
    response = null;
    assert.equal(await (await load()).text(), 'installed app');
});
