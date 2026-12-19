const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const app = vm.createContext({allQuestions: [], navigator: {}, window: {addEventListener() {}}});
for (const path of ['../data.js', '../app.js']) {
    vm.runInContext(fs.readFileSync(require.resolve(path), 'utf8'), app);
}

test('weekday labels follow the schedule across New Year, even when viewing old shifts', () => {
    const later = new Date(2027, 0, 2);
    const december = app.scheduleCalendar('Декабрь', later);
    const january = app.scheduleCalendar('Январь', later);
    assert.equal(december.year, 2026);
    assert.equal(december.days[30].weekday, 'чт');
    assert.equal(december.days.some(day => day.isToday), false);
    assert.equal(january.year, 2027);
    assert.deepEqual(Array.from(january.days.slice(0, 7), day => day.weekday),
        ['пт', 'сб', 'вс', 'пн', 'вт', 'ср', 'чт']);
    assert.equal(january.days[1].isToday, true);
    assert.match(january.days[1].label, /суббота/);
});

test('February stops on Sunday 28 and holiday shading stays on Tuesday 23', () => {
    const {days} = app.scheduleCalendar('Февраль');
    assert.equal(days.length, 28);
    assert.equal(days[27].weekday, 'вс');
    assert.deepEqual(Array.from(days.filter(d => d.isHoliday), d => d.day),
        [6, 7, 13, 14, 20, 21, 23, 27, 28]);
});
