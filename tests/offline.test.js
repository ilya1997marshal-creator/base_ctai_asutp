const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('install includes the entire hall and its navigation uses the installed document', async () => {
    const scope = 'https://example.test/ctai/';
    const files = ['index.html','hall.css','viewer.js','room.js','stations.mjs','plan.js','fonts.css','three.js','licenses.txt']
        .map(name => scope + 'bshu1/' + name);
    const handlers = {};
    const installed = new Set();
    const cache = {
        async addAll(requests) {
            for (const r of requests) installed.add(r.url);
        },
        async match(r) {
            if (installed.has(r.url)) return new Response('installed hall');
        },
        async put() {}
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('../sw.js'),'utf8'), {
        self: {registration:{scope}, addEventListener(name,fn){handlers[name]=fn}, async skipWaiting(){}},
        URL, Response, Request: class extends Request {
            constructor(path,init){super(new URL(path,scope),init)}
        },
        caches:{open:async()=>cache},
        fetch:async()=>new Response('incompatible newer page')
    });
    await new Promise(resolve=>handlers.install({waitUntil:resolve}));
    assert.ok(files.every(path => installed.has(path)), 'all offline hall dependencies must be installed');
    const response = await new Promise(resolve=>handlers.fetch({
        request:{method:'GET',mode:'navigate',url:files[0]},respondWith:resolve
    }));
    assert.equal(await response.text(),'installed hall');
});

test('install includes the professional question bank and ordering widget', async () => {
    const scope = 'https://example.test/ctai/';
    const files = ['questions-prof.js', 'ordering.js'].map(name => scope + name);
    const handlers = {};
    const installed = new Set();
    const cache = {
        async addAll(requests) {
            for (const r of requests) installed.add(r.url);
        },
        async match(r) {
            if (installed.has(r.url)) return new Response('cached from install');
        },
        async put() {}
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('../sw.js'), 'utf8'), {
        self: {registration: {scope}, addEventListener(name, fn) { handlers[name] = fn; }, async skipWaiting() {}},
        URL, Response, Request: class extends Request {
            constructor(path, init) { super(new URL(path, scope), init); }
        },
        caches: {open: async () => cache},
        fetch: async () => { throw new Error('offline'); }
    });
    await new Promise(resolve => handlers.install({waitUntil: resolve}));
    assert.ok(files.every(path => installed.has(path)), 'new test files must be in CORE');
    for (const url of files) {
        const response = await new Promise(resolve => handlers.fetch({
            request: {method: 'GET', mode: 'cors', url, cache: 'default'},
            respondWith: resolve
        }));
        assert.equal(await response.text(), 'cached from install');
    }
});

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
