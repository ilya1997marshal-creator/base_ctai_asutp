const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const help = html.slice(html.indexOf('<section id="tab-help"'), html.indexOf('<!-- НИЖНЯЯ НАВИГАЦИЯ'));

test('Help keeps only reset-cache-and-update instead of the manual update check', () => {
    assert.doesNotMatch(help, /id="manual-update-check"/);
    assert.doesNotMatch(help, /Проверить обновления/);
    assert.match(help, /id="reset-app-cache"[\s\S]*?<span class="row-title">Сбросить кэш и обновить<\/span>/);
});
