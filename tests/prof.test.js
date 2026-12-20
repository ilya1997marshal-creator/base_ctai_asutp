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
    assert.equal(q.text, 'Какова последовательность проведения испытаний в процессе приемки в эксплуатацию АСУТП?');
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

const appContext = vm.createContext({navigator: {}, window: {addEventListener() {}}, console});
for (const path of ['../questions.js', '../questions-fire.js', '../questions-labor.js', '../questions-prof.js', '../data.js', '../app.js']) {
    vm.runInContext(fs.readFileSync(require.resolve(path), 'utf8'), appContext);
}
const run = code => vm.runInContext(code, appContext);

test('движок отличает новый тест, его экзамен и точный порядок №18', () => {
    assert.equal(run('getExamSize(profQuestions)'), 15);
    assert.equal(run('getExamSize(allQuestions)'), 20);
    assert.equal(run('getExamSize(fireSafetyQuestions)'), 20);
    assert.equal(run('getExamSize(laborProtectionQuestions)'), 20);
    assert.equal(run('getTestKey(profQuestions)'), 'prof');
    assert.equal(run('getTestKey(allQuestions)'), 'pte');
    assert.equal(run('getTestKey(fireSafetyQuestions)'), 'fire');
    assert.equal(run('getTestKey(laborProtectionQuestions)'), 'labor');
    assert.equal(run('isTestAnswerCorrect({ordering:true,correctOrder:[2,0,3,4,1]},[2,0,3,4,1])'), true);
    assert.equal(run('isTestAnswerCorrect({ordering:true,correctOrder:[2,0,3,4,1]},[2,0,3,1,4])'), false);
    assert.equal(run('isTestAnswerCorrect({options:["a","b","c","d"],correct:[0,2]},[2,0])'), true);
    assert.equal(run('isTestAnswerCorrect({options:["a","b","c","d"],correct:[0,2]},[0])'), false);
});

test('новая карточка теста и подпись экзамена есть в разметке', () => {
    const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
    for (const id of ['prof-test-btn', 'prof-progress-text', 'prof-progress-bar', 'exam-mode-sub']) {
        assert.match(html, new RegExp(`id="${id}"`), id);
    }
    assert.match(html, /class="test-name">Профкомпетенции АСУ ТП</);
    const bankPosition = html.indexOf('<script src="questions-prof.js"></script>');
    const appPosition = html.indexOf('<script src="app.js"></script>');
    assert.ok(bankPosition > 0 && bankPosition < appPosition, 'банк вопросов должен подключаться перед app.js');
});
