const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const home = html.slice(html.indexOf('<section id="tab-home"'), html.indexOf('<!-- ================= ГРАФИК'));

test('home hides the Documents/Instructions entry and promotes Неисправности before Siemens diagnostics', () => {
    assert.doesNotMatch(home, /group-label">Документы</);
    assert.doesNotMatch(home, /openBlockModal\('other'\)/);
    assert.doesNotMatch(home, /row-title">Инструкции</);
    assert.doesNotMatch(home, /group-label">Помощь</);

    const systems = home.indexOf('<div class="group-label">Системы</div>');
    const trouble = home.indexOf('id="trouble-btn"');
    const siemens = home.indexOf('id="siemens_diag"');
    const reglab = home.indexOf('id="reglab_diag"');
    assert.ok(systems >= 0 && trouble > systems && trouble < siemens && siemens < reglab, 'troubles should be first in Systems');
    assert.match(home, /id="trouble-btn"[\s\S]*?<span class="row-title">Неисправности<\/span><span class="row-meta">Что делать при сбое<\/span>/);
});

test('the troubles dialog uses the new title', () => {
    assert.match(html, /<div class="sheet-title" id="trouble-title">Неисправности<\/div>/);
    assert.doesNotMatch(html, />Если что-то не работает</);
});
