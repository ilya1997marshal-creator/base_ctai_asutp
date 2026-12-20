const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');

const source = fs.readFileSync(require.resolve('../questions-prof.js'), 'utf8');
const questions = JSON.parse(vm.runInNewContext(source + '\nJSON.stringify(profQuestions)', {}));
const regular = questions.filter(q => !q.ordering);

test('банк точно переносит 40 вопросов и зелёные ответы книги', () => {
    assert.equal(questions.length, 40);
    assert.deepEqual(questions.map(q => q.id), Array.from({length: 40}, (_, i) => i + 1));
    assert.equal(regular.filter(q => !q.multiple).length, 27);
    assert.equal(regular.filter(q => q.multiple).length, 12);
    assert.equal(regular.length, 39);
    assert.equal(regular.reduce((sum, q) => sum + q.correct.length, 0), 53);
    for (const q of regular.filter(q => !q.multiple)) assert.equal(q.correct.length, 1, q.id);
    for (const q of regular.filter(q => q.multiple)) assert.ok([2, 3].includes(q.correct.length), q.id);
    assert.deepEqual(questions[0].correct, [2, 3]);
    assert.equal(questions[0].text, 'Что из перечисленного входит в состав работ по техническому обслуживанию и ремонту оборудования АСУТП?');
    const canonical = regular.map(q => ({question: q.text, options: q.options, green: q.correct}));
    const digest = crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
    assert.equal(digest, 'fb81ddf481a8bf23e3b647e73e9820d2c79c041bbeeb38aa6310f6b4398a1686');
});

test('вопрос №18 хранит подтверждённый пользователем порядок этапов', () => {
    const q = questions.find(q => q.id === 18);
    assert.ok(q, 'вопрос №18 отсутствует');
    assert.equal(q.ordering, true);
    assert.equal(q.multiple, undefined);
    assert.equal(q.correct, undefined);
    assert.deepEqual(q.options, [
        'Приемочные испытания',
        'Опытная эксплуатация',
        'Предварительные (заводские) испытания',
        'Предварительные автономные испытания на объекте',
        'Комплексные испытания на объекте'
    ]);
    assert.deepEqual(q.correctOrder, [2, 0, 3, 4, 1]);
    assert.deepEqual(q.correctOrder.map(i => q.options[i]), [
        'Предварительные (заводские) испытания',
        'Приемочные испытания',
        'Предварительные автономные испытания на объекте',
        'Комплексные испытания на объекте',
        'Опытная эксплуатация'
    ]);
});
