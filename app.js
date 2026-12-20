/**
 * ЦТАИ АСУ ТП - Основной скрипт
 */

// ==================== ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ ТЕСТОВ ====================
let testMode = null;
let currentQuestions = [];
let userAnswers = {};
let currentIndex = 0;
let testFinished = false;
let selectedTestQuestions = allQuestions;
let answerRevealed = false;
let lastExamQuestions = [];
let orderingWidget = null;

// ==================== ПОЛЬЗОВАТЕЛЬ И ПРОГРЕСС ====================
let currentUser = null;
let accessGranted = false;

const EXCLUDED_USERS = ['Куштанов К.А.'];

function getUniqueUsers() {
    const users = new Set();
    for (const month in scheduleData) {
        scheduleData[month].forEach(p => {
            if (!EXCLUDED_USERS.includes(p.name)) {
                users.add(p.name);
            }
        });
    }
    return ['Ученик', ...Array.from(users)];
}

function loadCurrentUser() {
    const saved = localStorage.getItem('ctai_current_user');
    if (saved) {
        currentUser = saved;
        document.getElementById('current-user-name').textContent = currentUser;
        updateProgressBars();
    }
}

function selectUser(name) {
    currentUser = name;
    localStorage.setItem('ctai_current_user', name);
    document.getElementById('current-user-name').textContent = name;
    document.getElementById('user-select-modal').classList.add('hidden');
    document.body.style.overflow = '';
    updateProgressBars();
}

function cancelUserSelection() {
    document.getElementById('user-select-modal').classList.add('hidden');
    document.body.style.overflow = '';
    if (!currentUser) {
        switchTab(0);
    }
}

function openUserSelection() {
    const list = document.getElementById('user-list-container');
    const uniqueUsers = getUniqueUsers();
    list.innerHTML = '';

    const studentDiv = document.createElement('div');
    studentDiv.style.marginBottom = '14px';
    const studentBtn = document.createElement('button');
    studentBtn.className = 'user-btn';
    studentBtn.style.width = '100%';
    studentBtn.textContent = 'Ученик';
    studentBtn.onclick = () => selectUser('Ученик');
    studentDiv.appendChild(studentBtn);
    list.appendChild(studentDiv);

    const grid = document.createElement('div');
    grid.className = 'user-grid';
    uniqueUsers.forEach(name => {
        if (name === 'Ученик') return;
        const btn = document.createElement('button');
        btn.textContent = name;
        btn.className = 'user-btn';
        btn.onclick = () => selectUser(name);
        grid.appendChild(btn);
    });
    list.appendChild(grid);

    document.getElementById('user-select-modal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

function saveTestResult(testKey, mode, correct, total) {
    if (!currentUser || currentUser === 'Ученик') return;
    const storageKey = `ctai_progress_${currentUser}`;
    let data = JSON.parse(localStorage.getItem(storageKey) || '{}');
    if (!data[testKey]) data[testKey] = [];
    data[testKey].push({
        date: new Date().toISOString(),
        mode,
        correct,
        total,
        percent: Math.round((correct / total) * 100)
    });
    localStorage.setItem(storageKey, JSON.stringify(data));
    updateProgressBars();
}

function getProgressPercent(testKey) {
    if (!currentUser || currentUser === 'Ученик') return null;
    const storageKey = `ctai_progress_${currentUser}`;
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}');
    const attempts = data[testKey];
    if (!attempts || attempts.length === 0) return null;
    const avg = attempts.reduce((sum, a) => sum + a.percent, 0) / attempts.length;
    return Math.round(avg);
}

function updateProgressBars() {
    const tests = ['pte', 'fire', 'labor', 'prof'];
    tests.forEach(key => {
        const bar = document.getElementById(`${key}-progress-bar`);
        const text = document.getElementById(`${key}-progress-text`);
        if (!bar || !text) return;
        const percent = getProgressPercent(key);
        if (percent !== null) {
            bar.style.width = percent + '%';
            text.textContent = percent + '%';
        } else {
            bar.style.width = '0%';
            text.textContent = 'Нет попыток';
        }
    });
}

// ==================== ВИДЖЕТ ДНЕЙ ДО ЗАРПЛАТЫ ====================
function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// дата выплаты в конкретном месяце, с переносом с выходных на пятницу
function paydayInMonth(year, month, dayOfMonth) {
    const date = new Date(year, month, dayOfMonth);
    const dow = date.getDay();
    if (dow === 6) date.setDate(date.getDate() - 1);
    else if (dow === 0) date.setDate(date.getDate() - 2);
    return date;
}

/**
 * Ближайшая выплата: сегодняшняя, если она ещё впереди или наступила сегодня,
 * иначе — в следующем месяце. Сравнение идёт по календарным дням, а не по времени,
 * поэтому в сам день выплаты возвращается 0, а не следующий месяц.
 */
function getPaydayInfo(dayOfMonth) {
    const now = getNowKrasnoyarsk();
    const today = startOfDay(now);
    let year = today.getFullYear();
    let month = today.getMonth();

    let date = paydayInMonth(year, month, dayOfMonth);
    let days = Math.round((date - today) / 86400000);

    if (days < 0) {
        month += 1;
        if (month > 11) {
            month = 0;
            year += 1;
        }
        date = paydayInMonth(year, month, dayOfMonth);
        days = Math.round((date - today) / 86400000);
    }

    return { date: date, days: days };
}

function daysWord(n) {
    const n10 = n % 10;
    const n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return 'день';
    if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return 'дня';
    return 'дней';
}

/** Ближайшая выплата строго впереди: если сегодня день выплаты, вернём следующую. */
function nextPaydayInfo(dayOfMonth) {
    const info = getPaydayInfo(dayOfMonth);
    if (info.days > 0) return info;

    const today = startOfDay(getNowKrasnoyarsk());
    let year = today.getFullYear();
    let month = today.getMonth() + 1;
    if (month > 11) {
        month = 0;
        year += 1;
    }
    const date = paydayInMonth(year, month, dayOfMonth);
    return { date: date, days: Math.round((date - today) / 86400000) };
}

function updateSalaryWidget() {
    const salaryToday = getPaydayInfo(10);
    const advanceToday = getPaydayInfo(25);

    const salaryNext = nextPaydayInfo(10);
    const advanceNext = nextPaydayInfo(25);

    const chip = function (label, info) {
        return '<span class="metric">' +
            '<span class="metric-k">' + label + '</span>' +
            '<span class="metric-v">через ' + info.days + ' ' + daysWord(info.days) + '</span>' +
            '</span>';
    };

    // в день выплаты вместо маленького чипа — крупная плашка, второй чип остаётся
    const paydayPill = function (kind) {
        return '<span class="metric metric-payday">' +
            '<span class="payday-dot"></span>' +
            '<span class="metric-v">Сегодня ' + kind + '</span>' +
            '</span>';
    };

    const widget = document.getElementById('salary-widget');
    if (widget) {
        widget.innerHTML =
            (salaryToday.days === 0 ? paydayPill('зарплата') : chip('Зарплата', salaryNext)) +
            (advanceToday.days === 0 ? paydayPill('аванс') : chip('Аванс', advanceNext));
    }

    if (salaryToday.days === 0 || advanceToday.days === 0) {
        // задержка, чтобы обновление страницы не оборвало залпы на середине
        setTimeout(paydayFireworks, 1200);
    }
}

/**
 * Короткий фейерверк по центру экрана на выплату.
 * Рисуется на отдельном canvas, клики не перехватывает, уважает «меньше движения».
 */
let paydayFxPlayed = false;

function paydayFireworks() {
    if (paydayFxPlayed) return;
    if (!window.requestAnimationFrame) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    paydayFxPlayed = true;

    const old = document.getElementById('payday-fireworks');
    if (old) old.remove();

    const canvas = document.createElement('canvas');
    canvas.id = 'payday-fireworks';
    canvas.className = 'payday-fireworks';
    document.body.appendChild(canvas);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
        canvas.remove();
        return;
    }
    ctx.scale(dpr, dpr);

    const palette = ['#86b6e8', '#cfe3f7', '#f0d9a8', '#ffffff'];
    const particles = [];
    const bursts = [
        { cx: w / 2, cy: h * 0.38, delay: 60, count: 44, power: 3.0 },
        { cx: w / 2 - w * 0.16, cy: h * 0.31, delay: 300, count: 32, power: 2.4 },
        { cx: w / 2 + w * 0.16, cy: h * 0.31, delay: 500, count: 32, power: 2.4 }
    ];

    const start = performance.now();
    let next = 0;
    let last = start;

    function spawn(b) {
        for (let i = 0; i < b.count; i++) {
            const angle = (Math.PI * 2 * i) / b.count + Math.random() * 0.14;
            const speed = b.power * (0.5 + Math.random() * 0.6);
            particles.push({
                x: b.cx,
                y: b.cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1,
                decay: 0.009 + Math.random() * 0.01,
                r: 1.1 + Math.random() * 1.4,
                color: palette[(Math.random() * palette.length) | 0]
            });
        }
    }

    function frame(now) {
        // шаг нормализуем к 60 кадрам в секунду: на 120 Гц всё движется с той же скоростью
        const dt = Math.min(3, Math.max(0.2, (now - last) / 16.7));
        last = now;

        const elapsed = now - start;
        while (next < bursts.length && elapsed >= bursts[next].delay) {
            spawn(bursts[next]);
            next++;
        }

        ctx.clearRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'lighter';

        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.vy += 0.03 * dt;
            p.vx *= Math.pow(0.986, dt);
            p.vy *= Math.pow(0.986, dt);
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= p.decay * dt;

            if (p.life <= 0) {
                particles.splice(i, 1);
                continue;
            }

            ctx.globalAlpha = Math.min(1, p.life) * 0.85;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * (0.45 + p.life * 0.65), 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';

        if (particles.length || next < bursts.length) {
            requestAnimationFrame(frame);
        } else {
            canvas.remove();
        }
    }

    requestAnimationFrame(frame);
}

// ==================== ОСНОВНЫЕ ФУНКЦИИ ====================
function toggleTheme() {
    const isLight = document.body.classList.toggle('light-mode');
    localStorage.setItem('theme', isLight ? 'light' : 'dark');
}

function switchTab(index) {
    if (index === 4 && !accessGranted) {
        document.getElementById('access-password-modal').classList.remove('hidden');
        document.getElementById('access-password-input').value = '';
        document.getElementById('access-password-error').classList.add('hidden');
        document.body.style.overflow = 'hidden';
        return;
    }

    const tabs = ['tab-home', 'tab-schedule', 'tab-tests', 'tab-tools', 'tab-access', 'tab-help'];
    tabs.forEach((id, i) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('active', i === index);
    });
    
    document.querySelectorAll('.nav-item').forEach((btn, i) => {
        btn.classList.toggle('active', i === index);
    });

    if (window.dockSync) window.dockSync(index);

    if(index === 0) { updateOnDutyWidget(); updateCurrentDateDisplay(); updateSalaryWidget(); }
    if(index === 1) {
        renderSchedule(document.getElementById('month-selector').value);
    }
    if(index === 2) {
        if (!currentUser) {
            openUserSelection();
        } else {
            updateProgressBars();
        }
    }
    if(index === 3) {
        showToolsList();
    }
    if(index === 4) renderCredentials();
    if(index === 5) updateVersionNumber(); 
    window.scrollTo({top: 0, behavior: 'smooth'});
}

function checkAccessPassword() {
    const input = document.getElementById('access-password-input');
    const error = document.getElementById('access-password-error');
    if (input.value === '8888') {
        accessGranted = true;
        document.getElementById('access-password-modal').classList.add('hidden');
        document.body.style.overflow = '';
        switchTab(4);
    } else {
        error.classList.remove('hidden');
        input.value = '';
    }
}

function cancelAccessPassword() {
    document.getElementById('access-password-modal').classList.add('hidden');
    document.body.style.overflow = '';
    switchTab(0);
}

/**
 * Версия приложения указана в разметке и правится при сборке.
 * Здесь ничего переписывать не нужно: раньше номер подменялся именем кэша,
 * из-за чего вместо версии кода показывался номер service worker.
 */
function updateVersionNumber() {
    const el = document.getElementById('app-version');
    if (el && !el.textContent.trim()) el.textContent = 'V107';
}

const MONTH_NAMES = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

function getMonthName(monthIndex) {
    return MONTH_NAMES[monthIndex];
}

function updateCurrentDateDisplay() {
    const dateEl = document.getElementById('current-date-display');
    if (!dateEl) return;
    const now = new Date();
    const options = { weekday: 'long', day: 'numeric', month: 'long' };
    const formatted = now.toLocaleDateString('ru-RU', options);
    dateEl.textContent = formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

// ==================== ЖИВОЙ ВИДЖЕТ «НА СМЕНЕ» ====================
function getNowKrasnoyarsk() {
    const now = new Date();
    const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
    return new Date(utc + (3600000 * 7));
}

function updateOnDutyWidget() {
    const dutyList = document.getElementById('duty-list');
    if (!dutyList) return;

    const now = getNowKrasnoyarsk();
    const currentDay = now.getDate();
    const currentMonth = now.getMonth();
    const currentHour = now.getHours();
    const currentMinutes = now.getMinutes();
    const currentTotalMinutes = currentHour * 60 + currentMinutes;

    const monthName = getMonthName(currentMonth);
    const monthData = scheduleData[monthName];
    
    if (!monthData) {
        dutyList.innerHTML = '<span class="duty-empty">нет данных</span>';
        return;
    }

    function getShift(person, day) {
        const idx = day - 1;
        if (idx < 0 || idx >= person.shifts.length) return '';
        return person.shifts[idx] || '';
    }

    function isDayShiftActive(shiftType) {
        const startMinutes = 8 * 60;
        let endMinutes;
        switch (shiftType) {
            case 'A': endMinutes = 16 * 60; break;
            case 'B': endMinutes = 13 * 60; break;
            case 'C': endMinutes = 18 * 60; break;
            default:  endMinutes = 20 * 60; break;
        }
        return currentTotalMinutes >= startMinutes && currentTotalMinutes < endMinutes;
    }

    const dayShiftNames = [];
    const nightShiftNames = [];
    const upcomingDayNames = [];
    const upcomingNightNames = [];

    monthData.forEach(person => {
        let nightActive = false;
        if (currentTotalMinutes >= 20 * 60) {
            if (getShift(person, currentDay) === 'N') {
                nightActive = true;
            }
        } else if (currentTotalMinutes < 8 * 60) {
            const yesterday = new Date(now);
            yesterday.setDate(currentDay - 1);
            const yesterdayDay = yesterday.getDate();
            if (getShift(person, yesterdayDay) === 'N') {
                nightActive = true;
            }
        }

        if (nightActive) {
            nightShiftNames.push(person.name.split(' ')[0]);
        }

        const shift = getShift(person, currentDay);
        const dayTypes = ['D', 'S', 'A', 'B', 'C'];
        if (dayTypes.includes(shift)) {
            if (isDayShiftActive(shift)) {
                dayShiftNames.push(person.name.split(' ')[0]);
            } else if (currentTotalMinutes >= 6 * 60 && currentTotalMinutes < 8 * 60) {
                upcomingDayNames.push(person.name.split(' ')[0]);
            }
        }

        if (currentTotalMinutes >= 18 * 60 && currentTotalMinutes < 20 * 60) {
            if (getShift(person, currentDay) === 'N' && !nightShiftNames.includes(person.name.split(' ')[0])) {
                upcomingNightNames.push(person.name.split(' ')[0]);
            }
        }
    });

    if (dayShiftNames.length === 0 && nightShiftNames.length === 0 && upcomingDayNames.length === 0 && upcomingNightNames.length === 0) {
        dutyList.innerHTML = '<span class="duty-empty">никого</span>';
        return;
    }

    const item = (label, names, kind) => `
        <span class="duty-item"><i class="tick ${kind}"></i><b>${label}</b><span>${names.join(', ')}</span></span>`;

    let html = '';
    if (dayShiftNames.length > 0) html += item('День', dayShiftNames, '');
    if (nightShiftNames.length > 0) html += item('Ночь', nightShiftNames, 'night');
    if (upcomingDayNames.length > 0) html += item('День, скоро', upcomingDayNames, 'soon');
    if (upcomingNightNames.length > 0) html += item('Ночь, скоро', upcomingNightNames, 'night soon');
    dutyList.innerHTML = html;
}

// ==================== ГРАФИК С ВЫДЕЛЕНИЕМ СТРОК И СТОЛБЦОВ ====================
let selectedRows = new Set();
let selectedCols = new Set();

function toggleRow(index) {
    if (selectedRows.has(index)) {
        selectedRows.delete(index);
    } else {
        selectedRows.add(index);
    }
    applySelectionStyles();
    updateClearButton();
}

function toggleCol(day) {
    const colIndex = day - 1;
    if (selectedCols.has(colIndex)) {
        selectedCols.delete(colIndex);
    } else {
        selectedCols.add(colIndex);
    }
    applySelectionStyles();
    updateClearButton();
}

function clearSelection() {
    selectedRows.clear();
    selectedCols.clear();
    applySelectionStyles();
    updateClearButton();
}

function updateClearButton() {
    const btn = document.getElementById('clear-selection-btn');
    if (!btn) return;
    if (selectedRows.size > 0 || selectedCols.size > 0) {
        btn.classList.add('show');
    } else {
        btn.classList.remove('show');
    }
}

function applySelectionStyles() {
    const container = document.getElementById('schedule-viewport');
    if (!container) return;
    
    const fixedRows = container.querySelectorAll('.schedule-fixed tbody tr');
    const scrollRows = container.querySelectorAll('.schedule-scroll tbody tr');
    const headerCells = container.querySelectorAll('.schedule-scroll thead th');
    
    // Сброс всех классов выделения
    fixedRows.forEach(row => row.classList.remove('highlighted-row', 'blurred-row'));
    scrollRows.forEach(row => row.classList.remove('highlighted-row', 'blurred-row'));
    headerCells.forEach(th => th.classList.remove('highlighted-col', 'blurred-col'));
    scrollRows.forEach(row => {
        row.querySelectorAll('td').forEach(td => {
            td.classList.remove('highlighted-col', 'blurred-col');
        });
    });
    
    const allRows = [...fixedRows, ...scrollRows];
    const daysCount = headerCells.length - 2;
    
    // Применяем выделение строк
    allRows.forEach(row => {
        const idx = parseInt(row.dataset.rowIndex, 10);
        if (isNaN(idx)) return;
        if (selectedRows.has(idx)) {
            row.classList.add('highlighted-row');
        } else if (selectedRows.size > 0) {
            row.classList.add('blurred-row');
        }
    });
    
    // Применяем выделение столбцов
    if (selectedCols.size > 0) {
        headerCells.forEach((th, index) => {
            if (index >= daysCount) return;
            const colIdx = index;
            th.classList.add(selectedCols.has(colIdx) ? 'highlighted-col' : 'blurred-col');
        });
        scrollRows.forEach(row => {
            const cells = row.querySelectorAll('td');
            cells.forEach((td, cellIndex) => {
                if (cellIndex >= daysCount) return;
                const colIdx = cellIndex;
                td.classList.add(selectedCols.has(colIdx) ? 'highlighted-col' : 'blurred-col');
            });
        });
    }
}

function attachScheduleEvents() {
    const viewport = document.getElementById('schedule-viewport');
    if (!viewport) return;

    const fixedRows = viewport.querySelectorAll('.schedule-fixed tbody tr');
    const scrollRows = viewport.querySelectorAll('.schedule-scroll tbody tr');

    function addRowClick(row) {
        const idx = parseInt(row.dataset.rowIndex, 10);
        if (isNaN(idx)) return;
        row.addEventListener('click', (e) => {
            if (e.target.tagName === 'TH') return;
            toggleRow(idx);
        });
    }

    fixedRows.forEach(addRowClick);
    scrollRows.forEach(addRowClick);

    const headerCells = viewport.querySelectorAll('.schedule-scroll thead th');
    const daysCount = headerCells.length - 2;

    headerCells.forEach((th, index) => {
        if (index >= daysCount) return;
        const day = index + 1;
        th.addEventListener('click', (e) => {
            toggleCol(day);
        });
    });
}

function scheduleCalendar(monthName, today = new Date()) {
    const month = MONTH_NAMES.indexOf(monthName);
    // В списке месяцы одного графика: апрель 2026 — март 2027.
    const year = month < 3 ? 2027 : 2026;
    const holidays = year === 2027 ? holidays2027 : holidays2026;
    const current = today.getFullYear() === year && today.getMonth() === month;
    const weekdays = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
    const fullDate = new Intl.DateTimeFormat('ru-RU', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
    });
    // День недели и ключ праздника должны относиться к одной календарной дате.
    const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const days = Array.from({length}, (_, index) => {
        const day = index + 1;
        const date = new Date(Date.UTC(year, month, day));
        const dow = date.getUTCDay();
        return {
            day, weekday: weekdays[dow], label: fullDate.format(date),
            isToday: current && day === today.getDate(),
            isHoliday: dow === 0 || dow === 6 || holidays.includes(date.toISOString().slice(0, 10))
        };
    });
    return {year, days};
}

function renderSchedule(monthName) {
    const display = document.getElementById('current-month-display');
    const viewport = document.getElementById('schedule-viewport');
    const {year, days} = scheduleCalendar(monthName);
    if(display) display.textContent = monthName + " " + year;
    if(!viewport) return;

    localStorage.setItem('lastSelectedMonth', monthName);

    const data = scheduleData[monthName];
    if (!data) {
        viewport.innerHTML = `<div class="py-20 text-center opacity-20 font-black uppercase">Нет данных</div>`;
        return;
    }

    const hourMap = { 'A': '8', 'B': '5', 'C': '10', 'E': '9' };

    clearSelection();

    let fixedHtml = `<div class="schedule-fixed"><table class="schedule-table"><thead><tr><th class="col-name head-fio">Ф.И.О.</th></tr></thead><tbody>`;
    data.forEach((p, idx) => {
        fixedHtml += `<tr data-row-index="${idx}"><td class="col-name text-center font-medium">${p.name}</td></tr>`;
    });
    fixedHtml += `</tbody></table></div>`;

    let scrollHtml = `<div class="schedule-scroll"><table class="schedule-table"><thead><tr>`;
    for (const {day, weekday, label, isToday, isHoliday} of days) {
        scrollHtml += `<th scope="col" title="${label}" aria-label="${label}"
            class="schedule-date ${isToday ? 'today-header' : ''} ${isHoliday ? 'holiday-header' : ''}">
            ${day}<span class="schedule-weekday">${weekday}</span></th>`;
    }
    scrollHtml += `<th class="col-stat">СМ.</th><th class="col-stat">ЧАС.</th></tr></thead><tbody>`;

    data.forEach((p, idx) => {
        let shiftsCount = 0, hours = 0;
        scrollHtml += `<tr data-row-index="${idx}">`;
        for (const {day, isToday, isHoliday} of days) {
            const s = p.shifts[day-1] || '';

            // === НОВЫЙ БЛОК: обработка больничного ===
            if (s === 'Б') {
                scrollHtml += `<td class="shift-Б ${isToday ? 'today-column' : ''} ${isHoliday ? 'holiday-column' : ''}">Б</td>`;
            } else if (s === 'ПХ') {
                // ПХ из графика: не смена, в кол-во смен и часы не входит
                scrollHtml += `<td class="shift-ПХ ${isToday ? 'today-column' : ''} ${isHoliday ? 'holiday-column' : ''}">ПХ</td>`;
            } else if (hourMap[s]) {
                scrollHtml += `<td class="shift-D ${isToday ? 'today-column' : ''} ${isHoliday ? 'holiday-column' : ''}"><span class="hour-num">${hourMap[s]}</span></td>`;
            } else {
                const known = !s || s === 'D' || s === 'N' || s === 'S' || s === 'О' || s === 'K';
                const code = known ? '' : `<span class="shift-code">${s}</span>`;
                scrollHtml += `<td class="shift-${s} ${isToday ? 'today-column' : ''} ${isHoliday ? 'holiday-column' : ''}">${code}</td>`;
            }

            if(['D', 'N', 'S', 'A', 'B', 'C', 'E'].includes(s)) {
                shiftsCount++;
                if (s === 'S') hours += 12;
                else if (s === 'A') hours += 8;
                else if (s === 'B') hours += 5;
                else if (s === 'C') hours += 10;
                else if (s === 'E') hours += 9;
                else hours += 12;
            }
        }
        scrollHtml += `<td class="col-stat font-bold">${shiftsCount}</td><td class="col-stat font-bold">${hours}</td></tr>`;
    });
    scrollHtml += `</tbody></table></div>`;

    viewport.innerHTML = fixedHtml + scrollHtml;

    attachScheduleEvents();

    const fixedRows = viewport.querySelectorAll('.schedule-fixed tbody tr');
    const scrollRows = viewport.querySelectorAll('.schedule-scroll tbody tr');
    fixedRows.forEach((row, i) => {
        if (scrollRows[i]) {
            row.style.height = scrollRows[i].offsetHeight + 'px';
        }
    });

    const todayHeader = viewport.querySelector('.today-header');
    if (todayHeader?.offsetWidth) {
        // Прокручиваем на целые столбцы, чтобы слева читалась первая дата.
        const scroll = viewport.querySelector('.schedule-scroll');
        const width = todayHeader.offsetWidth;
        const before = Math.floor(scroll.clientWidth / (2 * width));
        const first = Math.max(0, todayHeader.cellIndex - before);
        scroll.scrollTo({left: first * width, behavior: 'smooth'});
    }
    
    applySelectionStyles();
}

// ==================== БЛОКИ И ДИАГНОСТИКА ====================
function openBshu1(button) {
    if (document.querySelector('.bshu1-dialog')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'bshu1-dialog';
    dialog.setAttribute('aria-label', 'БЩУ-1 · Расположение АРМ');
    dialog.innerHTML = `
        <div class="bshu1-loading">
            <p role="status">Загрузка схемы…</p>
            <button type="button" class="ghost-btn">Назад к разделам ЭБ1</button>
        </div>`;
    const frame = document.createElement('iframe');
    frame.title = 'Расположение АРМ · БЩУ-1';
    frame.allowFullscreen = true;
    frame.dataset.theme = document.body.classList.contains('light-mode') ? 'light' : 'dark';
    const loading = dialog.querySelector('.bshu1-loading');
    // The parent keeps its own way out until the frame's controls are wired.
    dialog.querySelector('button').onclick = () => dialog.close();
    frame.addEventListener('bshu1-ready', () => {
        loading.remove();
        frame.focus();
    }, {once: true});
    frame.onload = () => {
        if (loading.isConnected) loading.querySelector('p').textContent = 'Не удалось открыть схему.';
    };
    frame.addEventListener('bshu1-back', () => dialog.close());
    frame.addEventListener('bshu1-theme', toggleTheme);
    dialog.onclose = () => {
        dialog.remove();
        button.focus({preventScroll: true});
    };
    frame.src = './bshu1/index.html';
    dialog.appendChild(frame);
    document.body.appendChild(dialog);
    dialog.showModal();
}

function openBlockModal(key) {
    const mData = blockData[key] || DiagnosticData[key];
    const modal = document.getElementById('block-modal');
    const list = document.getElementById('instructions-list');
    const title = document.getElementById('modal-block-title');
    if (!mData || !list) return;

    title.textContent = mData.title;
    modal.classList.remove('kks-open', 'hidden');
    modal.classList.toggle('diag-open', !!mData.modules);
    modal.onkeydown = null;
    delete modal.dataset.diagnostic;
    document.body.style.overflow = 'hidden';
    list.onscroll = null;
    list.replaceChildren();
    list.scrollTop = 0;

    if (mData.modules) {
        modal.dataset.diagnostic = key;
        Diagnostics.open(list, mData);
        return;
    }

    if (!mData.items.length) {
        list.innerHTML += `<div class="duty-empty" style="padding:36px 0;text-align:center">Раздел пока пуст</div>`;
    } else {
        mData.items.forEach(item => {
            if (item.type === 'bshu1') {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'row bshu1-link';
                button.setAttribute('aria-haspopup', 'dialog');
                button.innerHTML = `
                    <span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10"/><path d="m7.5 4.5 9 5v5" opacity=".65"/></svg></span>
                    <span class="row-main"><span class="row-title">${item.title}</span><span class="row-meta">${item.desc}</span></span>
                    <span class="chev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></span>`;
                button.onclick = () => openBshu1(button);
                list.appendChild(button);
            } else if (item.type === 'ranges') {
                const button = document.createElement('button');
                button.className = 'row ranges-link';
                button.innerHTML = `
                    <span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17a10 10 0 1 1 18 0M12 14l5-6M5 14h1M12 5v1M18 14h1"/><circle cx="12" cy="14" r="1.5"/></svg></span>
                    <span class="row-main"><span class="row-title">${item.title}</span><span class="row-meta">${item.desc}</span></span>
                    <span class="chev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></span>`;
                button.onclick = () => {
                    title.textContent = 'ЭБ 1 · Диапазоны и уставки';
                    modal.classList.add('kks-open');
                    list.onscroll = null;
                    list.replaceChildren();
                    KksDirectory.open(list);
                };
                list.appendChild(button);
            } else {
                const div = document.createElement('div');
                div.className = "doc-row";
                if (item.link) {
                    const btnId = `share-${Math.random().toString(36).substr(2, 9)}`;
                    div.innerHTML = `
                        <button class="doc-open" onclick="window.open('${item.link}', '_blank')">
                            <span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3.5h6.5V10"/><path d="M20.5 3.5 11 13"/><path d="M18 14v5.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1H11"/></svg></span>
                            <span class="row-main"><span class="doc-title">${item.title}</span><span class="doc-note">PDF, открыть</span></span>
                        </button>
                        <button id="${btnId}" class="ghost-btn">Поделиться</button>`;
                    list.appendChild(div);
                    const shareBtn = div.querySelector(`#${btnId}`);
                    shareBtn.onclick = async () => {
                        if (navigator.share) {
                            try {
                                await navigator.share({ title: item.title, url: item.link });
                            } catch (err) {
                                if (err.name !== 'AbortError') window.open(item.link, '_blank');
                            }
                        } else {
                            window.open(item.link, '_blank');
                        }
                    };
                } else {
                    div.className = "diag-card";
                    div.innerHTML = `
                        <div class="diag-code" style="display:inline-block;margin-bottom:8px">${item.title}</div>
                        <div class="diag-desc">${item.desc}</div>`;
                    list.appendChild(div);
                }
            }
        });
    }

    list.querySelector('.ranges-link')?.focus({preventScroll: true});
    if (mData.items.length < 2 || key === 'block_1') return;

    const scrollTopBtn = document.createElement('div');
    scrollTopBtn.className = 'modal-sticky-top';
    scrollTopBtn.innerHTML = '<button aria-label="Наверх"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 6-6 6 6"/></svg></button>';
    scrollTopBtn.onclick = (e) => {
        e.stopPropagation();
        list.scrollTo({ top: 0, behavior: 'smooth' });
    };
    list.insertBefore(scrollTopBtn, list.firstChild);

    const toggleScrollBtn = () => {
        if (list.scrollTop > 150) {
            scrollTopBtn.classList.add('visible');
        } else {
            scrollTopBtn.classList.remove('visible');
        }
    };
    list.onscroll = toggleScrollBtn;
    toggleScrollBtn();
}

function closeBlockModal() {
    const modal = document.getElementById('block-modal');
    modal.classList.add('hidden');
    if (modal.dataset.diagnostic) {
        modal.classList.remove('diag-open');
        modal.onkeydown = null;
        document.getElementById('instructions-list').replaceChildren();
        document.getElementById(modal.dataset.diagnostic).focus({preventScroll: true});
        delete modal.dataset.diagnostic;
    } else if (modal.classList.contains('kks-open') || modal.querySelector('.ranges-link')) {
        modal.classList.remove('kks-open');
        document.getElementById('instructions-list').replaceChildren();
        document.getElementById('block-1-btn').focus({preventScroll: true});
    }
    document.body.style.overflow = '';
}

// ==================== ИНСТРУМЕНТЫ ====================
function showToolsList() {
    document.getElementById('tools-list-screen').classList.remove('hidden');
    document.getElementById('calc-4-20ma-screen').classList.add('hidden');
    document.getElementById('converter-screen').classList.add('hidden');
    document.getElementById('s7calc-screen').classList.add('hidden');
}

function openCalc4_20mA() {
    document.getElementById('tools-list-screen').classList.add('hidden');
    document.getElementById('calc-4-20ma-screen').classList.remove('hidden');
    document.getElementById('converter-screen').classList.add('hidden');
    document.getElementById('s7calc-screen').classList.add('hidden');
    // При повторном открытии сохраняем единицу из карточки, включая нестандартную.
    if (!sigEl('calc-unit-select').options.length) updateUnitSelect();
    sigRecalc('raw');
}

function openProjectScale(range) {
    closeBlockModal();
    switchTab(3);
    openCalc4_20mA();
    sigEl('sig-type').value = '4-20';
    const matches = Object.keys(UNIT_PRESETS).filter(k => UNIT_PRESETS[k].units.includes(range.unit));
    const category = matches.length === 1 ? matches[0] : null;
    sigEl('calc-unit-type').value = category || 'custom';
    updateUnitSelect();
    const units = sigEl('calc-unit-select');
    if (!category) units.add(new Option(range.unit, range.unit));
    units.value = range.unit;
    sigEl('calc-min-val').value = range.min;
    sigEl('calc-max-val').value = range.max;
    sigRecalc('raw');
}

function openConverter() {
    document.getElementById('tools-list-screen').classList.add('hidden');
    document.getElementById('calc-4-20ma-screen').classList.add('hidden');
    document.getElementById('converter-screen').classList.remove('hidden');
    document.getElementById('s7calc-screen').classList.add('hidden');
    updateConverterUnits();
    convertUnits();
}

const unitMap = {
    pressure: ['бар', 'МПа', 'кПа', 'кгс/см²', 'атм', 'Па', 'psi'],
    temperature: ['°C', '°F', 'K'],
    level: ['м', 'см', 'мм', '%'],
    flow: ['м³/ч', 'л/мин', 'л/с']
};

const unitConversion = {
    pressure: {
        'бар': 1,
        'МПа': 10,
        'кПа': 0.01,
        'кгс/см²': 0.980665,
        'атм': 1.01325,
        'Па': 0.00001,
        'psi': 0.0689476
    },
    temperature: {
        '°C': { toBase: (v) => v, fromBase: (v) => v, base: '°C' },
        '°F': { toBase: (v) => (v - 32) * 5/9, fromBase: (v) => v * 9/5 + 32, base: '°C' },
        'K': { toBase: (v) => v - 273.15, fromBase: (v) => v + 273.15, base: '°C' }
    },
    level: {
        'м': 1,
        'см': 0.01,
        'мм': 0.001
    },
    flow: {
        'м³/ч': 1,
        'л/мин': 0.06,
        'л/с': 3.6,
        'т/ч': null
    }
};


// ==================== КАЛЬКУЛЯТОР СИГНАЛОВ ====================
const SIGNAL_FULL_SCALE = 27648;

const SIGNAL_TYPES = {
    '4-20': { lo: 4, hi: 20, label: 'Ток, мА' },
    '0-20': { lo: 0, hi: 20, label: 'Ток, мА' },
    '0-10': { lo: 0, hi: 10, label: 'Напряжение, В' }
};

const UNIT_PRESETS = {
    pressure: { units: ['бар', 'кгс/см²', 'МПа', 'кПа'], min: 0, max: 100 },
    temperature: { units: ['°C'], min: 0, max: 600 },
    level: { units: ['мм', 'м', '%'], min: 0, max: 1000 },
    flow: { units: ['т/ч', 'м³/ч', '%'], min: 0, max: 500 },
    custom: { units: ['ед.'], min: 0, max: 100 }
};

function sigEl(id) {
    return document.getElementById(id);
}

function sigNum(id, def) {
    const el = sigEl(id);
    if (!el) return def;
    const v = parseFloat(el.value);
    return isFinite(v) ? v : def;
}

function sigFmt(n) {
    if (!isFinite(n)) return '0';
    const r = Math.round(n * 100) / 100;
    return String(r);
}

function sigType() {
    const el = sigEl('sig-type');
    return (el && SIGNAL_TYPES[el.value]) ? el.value : '4-20';
}

function updateUnitSelect() {
    const el = sigEl('calc-unit-type');
    const sel = sigEl('calc-unit-select');
    if (!el || !sel) return;
    const preset = UNIT_PRESETS[el.value] || UNIT_PRESETS.custom;
    const prev = sel.value;
    sel.innerHTML = preset.units.map(function (u) { return '<option>' + u + '</option>'; }).join('');
    if (preset.units.indexOf(prev) >= 0) sel.value = prev;
}

function onCalcUnitTypeChange() {
    const el = sigEl('calc-unit-type');
    const preset = (el && UNIT_PRESETS[el.value]) || UNIT_PRESETS.custom;
    const minEl = sigEl('calc-min-val');
    const maxEl = sigEl('calc-max-val');
    if (minEl) minEl.value = preset.min;
    if (maxEl) maxEl.value = preset.max;
    updateUnitSelect();
    sigRecalc('raw');
}

function sigOnTypeChange() {
    const cfg = SIGNAL_TYPES[sigType()];
    const label = sigEl('sig-cur-label');
    if (label) label.textContent = cfg.label;
    sigRecalc('raw');
}

/**
 * Пересчёт между кодом АЦП (0…27648), током/напряжением и инженерной величиной.
 * source — поле, которое правит пользователь; остальные два обновляются.
 */
function sigRecalc(source) {
    const cfg = SIGNAL_TYPES[sigType()];
    const min = sigNum('calc-min-val', 0);
    const max = sigNum('calc-max-val', 100);
    let pct = 0;

    if (source === 'cur') {
        const cur = sigNum('sig-cur', cfg.lo);
        pct = (cur - cfg.lo) / (cfg.hi - cfg.lo);
    } else if (source === 'val') {
        const val = sigNum('sig-val', min);
        pct = (max === min) ? 0 : (val - min) / (max - min);
    } else {
        pct = sigNum('sig-raw', 0) / SIGNAL_FULL_SCALE;
    }

    const raw = Math.round(pct * SIGNAL_FULL_SCALE);
    const cur = cfg.lo + pct * (cfg.hi - cfg.lo);
    const val = min + pct * (max - min);

    if (source !== 'raw' && sigEl('sig-raw')) sigEl('sig-raw').value = raw;
    if (source !== 'cur' && sigEl('sig-cur')) sigEl('sig-cur').value = sigFmt(cur);
    if (source !== 'val' && sigEl('sig-val')) sigEl('sig-val').value = sigFmt(val);

    const label = sigEl('sig-cur-label');
    if (label) label.textContent = cfg.label;

    sigInfo(pct, raw);
}

function sigInfo(pct, raw) {
    const el = sigEl('sig-info');
    if (!el) return;

    let status = 'В пределах диапазона';
    let cls = '';
    if (raw < 0) {
        status = 'Ниже диапазона — недобор линии (8000)';
        cls = 'sig-err';
    } else if (raw > SIGNAL_FULL_SCALE) {
        status = 'Выше диапазона — переполнение (7FFF)';
        cls = 'sig-err';
    } else if (raw === 0) {
        status = 'Нижняя граница сигнала';
    } else if (raw === SIGNAL_FULL_SCALE) {
        status = 'Верхняя граница сигнала';
    }

    el.innerHTML = '<span class="sig-pct">' + (pct * 100).toFixed(1) + ' % диапазона</span>' +
        '<span class="' + cls + '">' + status + '</span>';
}

function sigCopy(what) {
    const el = what === 'raw' ? sigEl('sig-raw') : sigEl('sig-val');
    if (!el) return;
    const v = el.value;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(v).then(function () {
            showCopyToast('Скопировано: ' + v);
        }).catch(function () {
            showCopyToast('Не удалось скопировать');
        });
    } else {
        showCopyToast('Буфер обмена недоступен');
    }
}

/** Заполняет списки единиц для выбранного типа величины. */
function updateConverterUnits() {
    const typeEl = document.getElementById('conv-unit-type');
    const fromSelect = document.getElementById('conv-from-unit');
    const toSelect = document.getElementById('conv-to-unit');
    if (!typeEl || !fromSelect || !toSelect) return;

    const conv = unitConversion[typeEl.value];
    if (!conv) return;

    const units = Object.keys(conv);
    const prevFrom = fromSelect.value;
    const prevTo = toSelect.value;

    fromSelect.innerHTML = '';
    toSelect.innerHTML = '';

    units.forEach(function (unit) {
        const o1 = document.createElement('option');
        o1.value = unit;
        o1.textContent = unit;
        fromSelect.appendChild(o1);

        const o2 = document.createElement('option');
        o2.value = unit;
        o2.textContent = unit;
        toSelect.appendChild(o2);
    });

    if (units.indexOf(prevFrom) >= 0) fromSelect.value = prevFrom;
    if (units.indexOf(prevTo) >= 0 && prevTo !== fromSelect.value) {
        toSelect.value = prevTo;
    } else if (units.length > 1) {
        toSelect.selectedIndex = 1;
    }
}

/** Пересчёт значения из одной единицы в другую. */
function convertUnits() {
    const typeEl = document.getElementById('conv-unit-type');
    const valueEl = document.getElementById('conv-value');
    const resultEl = document.getElementById('conv-result');
    if (!typeEl || !valueEl || !resultEl) return;

    const fromSelect = document.getElementById('conv-from-unit');
    const toSelect = document.getElementById('conv-to-unit');
    const fromUnit = fromSelect ? fromSelect.value : '';
    const toUnit = toSelect ? toSelect.value : '';

    // плотность нужна только при пересчёте массы и объёма
    const densityWrap = document.getElementById('conv-density-wrap');
    if (densityWrap) {
        const massUsed = (fromUnit === 'т/ч' || toUnit === 'т/ч');
        densityWrap.classList.toggle('hidden', !massUsed);
    }

    const value = parseFloat(valueEl.value);
    if (!fromUnit || !toUnit || !isFinite(value)) {
        resultEl.value = '';
        return;
    }

    const conv = unitConversion[typeEl.value];
    if (!conv || !(fromUnit in conv) || !(toUnit in conv)) {
        resultEl.value = '';
        return;
    }

    let result;
    if (typeEl.value === 'temperature') {
        result = conv[toUnit].fromBase(conv[fromUnit].toBase(value));
    } else if (typeEl.value === 'flow') {
        // база — м³/ч; тонны переводим через плотность (кг/м³ -> т/м³)
        const densityEl = document.getElementById('conv-density');
        const rho = Math.max(1e-6, (parseFloat(densityEl && densityEl.value) || 1000) / 1000);
        const toBase = function (v, unit) { return unit === 'т/ч' ? v / rho : v * conv[unit]; };
        const fromBase = function (v, unit) { return unit === 'т/ч' ? v * rho : v / conv[unit]; };
        result = fromBase(toBase(value, fromUnit), toUnit);
    } else {
        result = (value * conv[fromUnit]) / conv[toUnit];
    }

    resultEl.value = convFormat(result);
}

/** Короткая запись результата: без хвостовых нулей, но и без потери точности. */
function convFormat(n) {
    if (!isFinite(n)) return '';
    if (n === 0) return '0';
    const abs = Math.abs(n);
    if (abs >= 1e9 || abs < 1e-6) return n.toExponential(4);
    return String(parseFloat(n.toPrecision(10)));
}

function copyConvResult() {
    const result = document.getElementById('conv-result').value;
    if (result && navigator.clipboard) {
        navigator.clipboard.writeText(result).then(() => alert('Результат скопирован'));
    } else if (result) {
        alert('Буфер обмена недоступен');
    }
}

// ==================== КАЛЬКУЛЯТОР S7 ====================
let s7Last = null;

function s7ValidDigits(digits, radix) {
    const allowed = {
        2: /^[01]+$/,
        8: /^[0-7]+$/,
        10: /^\d+$/,
        16: /^[0-9a-f]+$/i
    };
    return allowed[radix] ? allowed[radix].test(digits) : false;
}

/**
 * Разбирает запись вида W#16#00E1, B#16#FF, DW#16#..., 16#00E1,
 * 2#1010, 0x00E1, а также обычное число.
 */
function s7Parse(raw) {
    const s = String(raw || '').trim().replace(/[\s_]/g, '');
    if (!s) return null;

    // REAL: число с точкой или запятой — как float32 в PLC (старший байт первым)
    if (/^-?\d+[.,]\d+$/.test(s)) {
        const v = parseFloat(s.replace(',', '.'));
        const buf = new DataView(new ArrayBuffer(4));
        buf.setFloat32(0, v, false);
        return { value: buf.getUint32(0, false), width: 32, real: v };
    }


    // B#16#FF / W#16#00E1 / DW#16#00E1_0000
    let m = s.match(/^(B|W|DW)#(\d+)#([0-9A-Fa-f]+)$/i);
    if (m) {
        const type = m[1].toUpperCase();
        const width = type === 'B' ? 8 : (type === 'W' ? 16 : 32);
        const radix = parseInt(m[2], 10);
        if ([2, 8, 10, 16].indexOf(radix) < 0) return { error: 'Основание — 2, 8, 10 или 16' };
        if (!s7ValidDigits(m[3], radix)) return { error: 'Недопустимые цифры для основания ' + radix };
        const v = parseInt(m[3], radix);
        if (v >= Math.pow(2, width)) return { error: 'Не влезает в ' + width + ' бит' };
        return { value: v, width: width };
    }

    // 16#00E1 / 2#1010 / 8#17
    m = s.match(/^(16|2|8)#([0-9A-Fa-f]+)$/i);
    if (m) {
        const radix = parseInt(m[1], 10);
        if (!s7ValidDigits(m[2], radix)) return { error: 'Недопустимые цифры для основания ' + radix };
        const n = m[2].length;
        let width;
        if (radix === 16) width = n <= 2 ? 8 : (n <= 4 ? 16 : 32);
        else if (radix === 2) width = n <= 8 ? 8 : (n <= 16 ? 16 : 32);
        else width = n <= 3 ? 8 : (n <= 6 ? 16 : 32);
        const v = parseInt(m[2], radix);
        // если по числу цифр не влезает — берём следующий разряд
        while (v >= Math.pow(2, width) && width < 32) width *= 2;
        if (v >= Math.pow(2, width)) return { error: 'Слишком большое число' };
        return { value: v, width: width };
    }

    // 0x00E1
    m = s.match(/^0x([0-9a-f]+)$/i);
    if (m) {
        const digits = m[1].length;
        const width = digits <= 2 ? 8 : (digits <= 4 ? 16 : 32);
        return { value: parseInt(m[1], 16), width: width };
    }

    // десятичное, в том числе отрицательное
    if (/^-?\d+$/.test(s)) {
        const n = parseInt(s, 10);
        if (n < 0) {
            const width = n >= -32768 ? 16 : 32;
            return { value: (n + Math.pow(2, width)) % Math.pow(2, width), width: width, signedIn: n };
        }
        const width = n <= 255 ? 8 : (n <= 65535 ? 16 : 32);
        if (n >= Math.pow(2, width)) return { error: 'Слишком большое число' };
        return { value: n, width: width };
    }

    // голый шестнадцатеричный вид, если есть буквы a-f
    if (/^[0-9a-f]{1,8}$/i.test(s) && /[a-f]/i.test(s)) {
        const sig = s.replace(/^0+(?=.)/, '');
        const width = sig.length <= 2 ? 8 : (sig.length <= 4 ? 16 : 32);
        return { value: parseInt(s, 16), width: width };
    }

    return { error: 'Не понял формат записи' };
}

function s7TypeLetter(width) {
    return width === 8 ? 'B' : (width === 16 ? 'W' : 'DW');
}

function s7Pad(hex, width) {
    return '0'.repeat(Math.max(0, width / 4 - hex.length)) + hex;
}

function s7RenderBits(value, width) {
    const el = document.getElementById('s7-bits');
    if (!el) return;
    let html = '';
    const perRow = 16;
    for (let start = width - 1; start >= 0; start -= perRow) {
        html += '<div class="s7-bit-row">';
        for (let bit = start; bit > start - perRow && bit >= 0; bit--) {
            const on = (value >>> bit) & 1;
            html += '<span class="s7-bit' + (on ? ' on' : '') + '"><i>' + bit + '</i><b>' + on + '</b></span>';
        }
        html += '</div>';
    }
    el.innerHTML = html;
}

function s7Update() {
    const input = document.getElementById('s7-input');
    const out = document.getElementById('s7-out');
    if (!input || !out) return;

    const res = s7Parse(input.value);
    s7Last = null;

    if (!res) {
        out.innerHTML = '<div class="s7-empty">Введите значение, например W#16#00E1</div>';
        s7RenderBits(0, 0);
        return;
    }
    if (res.error) {
        out.innerHTML = '<div class="s7-err">' + res.error + '</div>';
        s7RenderBits(0, 0);
        return;
    }

    const width = res.width;
    const value = res.value;
    const hex = value.toString(16).toUpperCase();
    const bin = value.toString(2);
    const oct = value.toString(8);
    const signed = value >= Math.pow(2, width - 1) ? value - Math.pow(2, width) : value;
    const type = s7TypeLetter(width);
    const s7hex = type + '#16#' + s7Pad(hex, width);
    // двоичное — по ширине разряда, сгруппировано по полубайту для чтения
    const binPadded = '0'.repeat(Math.max(0, width - bin.length)) + bin;
    const s7bin = type + '#2#' + binPadded.replace(/(.{4})(?=.)/g, '$1 ');
    const s7dec = type + '#' + value;

    const scaleEl = document.getElementById('s7-scale');
    const divisor = Math.max(1e-9, parseFloat(scaleEl && scaleEl.value) || 1);
    const byteHex = s7Pad(hex, width).match(/.{2}/g).join(' ');

    const line = (k, v, extra) =>
        '<div class="s7-line' + (extra ? ' ' + extra : '') + '"><span class="s7-k">' + k + '</span><span class="s7-v">' + v + '</span></div>';

    // делитель — это масштаб канала: 672 при ÷100 и есть 6,72 °C
    const scaledText = convFormat((res.real !== undefined ? res.real : value) / divisor);
    const scaleLine = divisor !== 1
        ? line('С делителем ÷' + convFormat(divisor), scaledText, 'big')
        : '';

    if (res.real !== undefined) {
        s7Last = { dec: divisor !== 1 ? scaledText : String(res.real), hex: byteHex.replace(/ /g, '') };
        out.innerHTML = scaleLine +
            line('REAL (float32)', String(res.real), divisor !== 1 ? '' : 'big') +
            line('Hex в PLC', byteHex.replace(/ /g, '')) +
            line('Байты (старший · младший)', byteHex) +
            line('S7, hex', s7hex) +
            line('S7, двоичное', s7bin);
        s7RenderBits(value, 32);
        renderS7Scales(res.real);
        return;
    }

    s7Last = { dec: divisor !== 1 ? scaledText : String(value), hex: s7hex };

    out.innerHTML = scaleLine +
        line(divisor !== 1 ? 'Код в PLC' : 'Десятичное (без знака)', String(value), divisor !== 1 ? '' : 'big') +
        line('Знаковое, ' + width + ' бит', String(signed)) +
        line('S7, hex', s7hex) +
        line('Байты (старший · младший)', byteHex) +
        line('S7, десятичное', s7dec) +
        line('S7, двоичное', s7bin) +
        line('Восьмеричное', '8#' + oct);

    s7RenderBits(value, width);
    renderS7Scales(value);


}

/** Частые масштабы канала: видно все варианты сразу, выбор запоминается. */
function renderS7Scales(raw) {
    const el = document.getElementById('s7-scales');
    if (!el) return;
    const scaleEl = document.getElementById('s7-scale');
    const current = Math.max(1e-9, parseFloat(scaleEl && scaleEl.value) || 1);
    const variants = [1, 10, 100, 1000];
    el.innerHTML = '';
    variants.forEach(function (d) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 's7-scale-btn' + (current === d ? ' on' : '');
        b.innerHTML = '<span class="s7-scale-label">' + (d === 1 ? 'как есть' : '÷' + d) + '</span>' +
            '<span class="s7-scale-val">' + convFormat(raw / d) + '</span>';
        b.onclick = function () {
            if (scaleEl) scaleEl.value = d;
            try { localStorage.setItem('ctai_s7_scale', String(d)); } catch (e) {}
            s7Update();
        };
        el.appendChild(b);
    });
}


function s7Copy(kind) {
    if (!s7Last) {
        alert('Сначала введите значение');
        return;
    }
    const text = kind === 'hex' ? s7Last.hex : s7Last.dec;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(function () { alert('Скопировано: ' + text); });
    } else {
        alert('Буфер обмена недоступен');
    }
}

function openS7Calc() {
    document.getElementById('tools-list-screen').classList.add('hidden');
    document.getElementById('calc-4-20ma-screen').classList.add('hidden');
    document.getElementById('converter-screen').classList.add('hidden');
    document.getElementById('s7calc-screen').classList.remove('hidden');
    const input = document.getElementById('s7-input');
    if (input && !input.value) input.value = 'W#16#00E1';
    s7Update();
}

// ==================== ПОГОДА ====================
const WEATHER_CONFIG = {
    lat: 69.4865,
    lon: 88.3972,
    timezone: "Asia/Krasnoyarsk"
};

const weatherCodeMap = {
    0: "Ясно", 1: "Преимущественно ясно", 2: "Переменная облачность", 3: "Пасмурно",
    45: "Туман", 48: "Изморозь", 51: "Легкая морось", 53: "Морось", 55: "Сильная морось",
    56: "Легкая ледяная морось", 57: "Сильная ледяная морось", 61: "Небольшой дождь",
    63: "Дождь", 65: "Сильный дождь", 66: "Легкий ледяной дождь", 67: "Сильный ледяной дождь",
    71: "Небольшой снег", 73: "Снег", 75: "Сильный снегопад", 77: "Снежные зерна",
    80: "Небольшой ливень", 81: "Ливень", 82: "Сильный ливень",
    85: "Небольшой снегопад", 86: "Сильный снегопад", 95: "Гроза", 96: "Гроза с градом", 99: "Сильная гроза с градом"
};

async function fetchAndDisplayWeather() {
    const weatherEl = document.getElementById('weather-widget');
    if (!weatherEl) return;

    try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER_CONFIG.lat}&longitude=${WEATHER_CONFIG.lon}&current=temperature_2m,weather_code&timezone=${WEATHER_CONFIG.timezone}`;
        const response = await fetch(url);
        if (!response.ok) throw new Error('Ошибка сети');
        
        const data = await response.json();
        const current = data.current;
        
        const temp = Math.round(current.temperature_2m);
        const weatherCode = current.weather_code;
        const description = weatherCodeMap[weatherCode] || "";
        
        weatherEl.textContent = `${description}, ${temp}°C`;
    } catch (error) {
        console.error('Не удалось загрузить погоду:', error);
        weatherEl.textContent = '';
    }
}

function startWeatherUpdates() {
    fetchAndDisplayWeather();
    setInterval(fetchAndDisplayWeather, 15 * 60 * 1000);
}

// ==================== ТЕСТИРОВАНИЕ ====================
function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function getExamSize(questions) {
    return typeof profQuestions !== 'undefined' && questions === profQuestions ? 15 : 20;
}

function getTestKey(questions) {
    if (typeof profQuestions !== 'undefined' && questions === profQuestions) return 'prof';
    if (typeof fireSafetyQuestions !== 'undefined' && questions === fireSafetyQuestions) return 'fire';
    if (typeof laborProtectionQuestions !== 'undefined' && questions === laborProtectionQuestions) return 'labor';
    return 'pte';
}

function isTestAnswerCorrect(question, selected) {
    const picks = Array.isArray(selected) ? selected : [];
    if (question.ordering) return arraysEqual(picks, question.correctOrder);
    return arraysEqual(
        [...picks].sort((a, b) => a - b),
        [...question.correct].sort((a, b) => a - b)
    );
}

function destroyOrderingWidget() {
    if (orderingWidget) {
        orderingWidget.destroy();
        orderingWidget = null;
    }
    const container = document.getElementById('ordering-container');
    if (container) container.classList.add('hidden');
}

function showModeSelector() {
    destroyOrderingWidget();
    document.getElementById('test-list-screen').classList.add('hidden');
    document.getElementById('test-mode-selector').classList.remove('hidden');
    document.getElementById('test-runner').classList.add('hidden');
    document.getElementById('test-results').classList.add('hidden');
    document.getElementById('exam-mode-sub').textContent = `${getExamSize(selectedTestQuestions)} случайных вопросов, до 2 ошибок`;
}

function backToTestList() {
    destroyOrderingWidget();
    document.getElementById('test-list-screen').classList.remove('hidden');
    document.getElementById('test-mode-selector').classList.add('hidden');
    document.getElementById('test-runner').classList.add('hidden');
    document.getElementById('test-results').classList.add('hidden');
    updateProgressBars();
}

function startExamMode() {
    testMode = 'exam';
    const shuffled = shuffleArray([...selectedTestQuestions]);
    currentQuestions = shuffled.slice(0, getExamSize(selectedTestQuestions));
    lastExamQuestions = [...currentQuestions];
    userAnswers = {};
    currentIndex = 0;
    testFinished = false;
    answerRevealed = false;
    destroyOrderingWidget();
    showTestRunner();
    renderQuestion();
}

function startAllMode() {
    testMode = 'all';
    currentQuestions = [...selectedTestQuestions];
    userAnswers = {};
    currentIndex = 0;
    testFinished = false;
    answerRevealed = false;
    destroyOrderingWidget();
    showTestRunner();
    renderQuestion();
}

function showTestRunner() {
    document.getElementById('test-list-screen').classList.add('hidden');
    document.getElementById('test-mode-selector').classList.add('hidden');
    document.getElementById('test-runner').classList.remove('hidden');
    document.getElementById('test-results').classList.add('hidden');
    document.getElementById('total-q-num').textContent = currentQuestions.length;
    updateProgress();
}

function exitTest() {
    if (confirm('Выйти из теста? Прогресс будет потерян.')) {
        destroyOrderingWidget();
        document.getElementById('test-mode-selector').classList.remove('hidden');
        document.getElementById('test-runner').classList.add('hidden');
        document.getElementById('test-results').classList.add('hidden');
    }
}

function renderQuestion() {
    const q = currentQuestions[currentIndex];
    if (!q) return;
    
    document.getElementById('current-q-num').textContent = currentIndex + 1;
    document.getElementById('question-id-display').textContent = q.id;
    document.getElementById('question-text').textContent = q.text;
    
    const hintEl = document.getElementById('multiple-hint');
    const container = document.getElementById('options-container');
    const orderingContainer = document.getElementById('ordering-container');
    destroyOrderingWidget();

    if (q.ordering) {
        hintEl.textContent = 'Перетащите овалы сверху вниз: верхний — шаг 1. Можно использовать стрелки ↑ и ↓.';
        container.innerHTML = '';
        container.classList.add('hidden');
        orderingContainer.classList.remove('hidden');
        orderingWidget = OrderingWidget.create(orderingContainer, {
            options: q.options,
            order: userAnswers[q.id],
            locked: testMode === 'review' || (testMode === 'all' && answerRevealed),
            correctOrder: q.correctOrder,
            idPrefix: 'prof-order'
        });
    } else {
        if (q.multiple) {
            const count = q.correct.length;
            hintEl.textContent = `Выберите ${count} верных ${count === 1 ? 'утверждение' : (count < 5 ? 'утверждения' : 'утверждений')}`;
        } else {
            hintEl.textContent = '';
        }
        container.classList.remove('hidden');
        const saved = userAnswers[q.id] || [];
        const isMultiple = q.multiple;

        let html = '';
        q.options.forEach((opt, idx) => {
            const checked = saved.includes(idx) ? 'checked' : '';
            const disabledAttr = (testMode === 'all' && answerRevealed) || testMode === 'review' ? 'disabled' : '';
            const type = isMultiple ? 'checkbox' : 'radio';
            html += `
                <label>
                    <input type="${type}" name="option" value="${idx}" ${checked} ${disabledAttr}>
                    <span>${opt}</span>
                </label>
            `;
        });
        container.innerHTML = html;
    }
    
    if (testMode === 'all' && answerRevealed) {
        highlightAnswers(q);
    }
    if (testMode === 'review') {
        highlightAnswers(q);
    }
    
    document.getElementById('prev-question').disabled = (currentIndex === 0);
    
    const nextBtn = document.getElementById('next-question');
    const finishBtn = document.getElementById('finish-test');
    
    if (testMode === 'all' && !answerRevealed) {
        nextBtn.textContent = 'Ответить →';
        nextBtn.onclick = () => revealAnswer();
    } else {
        nextBtn.textContent = 'Далее →';
        nextBtn.onclick = () => nextQuestion();
    }
    
    if (currentIndex === currentQuestions.length - 1) {
        nextBtn.classList.add('hidden');
        finishBtn.classList.remove('hidden');
        finishBtn.textContent = (testMode === 'all' && !answerRevealed) ? 'Завершить и показать результат' : 'Завершить тест';
        finishBtn.onclick = () => {
            if (testMode === 'all' && !answerRevealed) {
                revealAnswer();
            } else {
                finishTest();
            }
        };
    } else {
        nextBtn.classList.remove('hidden');
        finishBtn.classList.add('hidden');
    }
    
    updateProgress();
}

function revealAnswer() {
    const q = currentQuestions[currentIndex];
    saveCurrentAnswer();
    answerRevealed = true;
    highlightAnswers(q);
    
    const nextBtn = document.getElementById('next-question');
    const finishBtn = document.getElementById('finish-test');
    
    if (currentIndex === currentQuestions.length - 1) {
        nextBtn.classList.add('hidden');
        finishBtn.classList.remove('hidden');
        finishBtn.textContent = 'Завершить тест';
        finishBtn.onclick = () => finishTest();
    } else {
        nextBtn.classList.remove('hidden');
        finishBtn.classList.add('hidden');
        nextBtn.textContent = 'Далее →';
        nextBtn.onclick = () => nextQuestion();
    }
    
    const container = document.getElementById('options-container');
    const inputs = container.querySelectorAll('input');
    inputs.forEach(input => input.disabled = true);
}

function highlightAnswers(q) {
    if (q.ordering) {
        if (orderingWidget) orderingWidget.showResult(q.correctOrder);
        return;
    }
    const selected = userAnswers[q.id] || [];
    const container = document.getElementById('options-container');
    const labels = container.querySelectorAll('label');
    labels.forEach((label, idx) => {
        const isCorrect = q.correct.includes(idx);
        const isSelected = selected.includes(idx);
        label.classList.remove('correct-answer', 'wrong-answer');
        if (isSelected) {
            label.classList.add(isCorrect ? 'correct-answer' : 'wrong-answer');
        } else if (isCorrect && (testMode === 'all' || testMode === 'review')) {
            label.classList.add('correct-answer');
        }
    });
}

function saveCurrentAnswer() {
    const q = currentQuestions[currentIndex];
    if (!q) return;
    if (q.ordering) {
        userAnswers[q.id] = orderingWidget ? orderingWidget.getOrder() : [];
        return;
    }
    const container = document.getElementById('options-container');
    const inputs = container.querySelectorAll('input[type="checkbox"], input[type="radio"]');
    const selected = [];
    inputs.forEach(input => {
        if (input.checked) selected.push(parseInt(input.value));
    });
    userAnswers[q.id] = selected;
}

function nextQuestion() {
    if (testMode === 'all') {
        answerRevealed = false;
    }
    saveCurrentAnswer();
    if (currentIndex < currentQuestions.length - 1) {
        currentIndex++;
        renderQuestion();
    }
}

function prevQuestion() {
    if (testMode === 'all') {
        answerRevealed = false;
    }
    saveCurrentAnswer();
    if (currentIndex > 0) {
        currentIndex--;
        renderQuestion();
    }
}

function finishTest() {
    saveCurrentAnswer();
    testFinished = true;
    
    if (testMode === 'exam' || testMode === 'all') {
        let correctCount = 0;
        const mistakes = [];
        currentQuestions.forEach(q => {
            const selected = userAnswers[q.id] || [];
            if (isTestAnswerCorrect(q, selected)) correctCount++;
            else mistakes.push(q.id);
        });
        const total = currentQuestions.length;
        const testKey = getTestKey(selectedTestQuestions);
        
        saveTestResult(testKey, testMode, correctCount, total);
        
        if (testMode === 'exam') {
            const wrongCount = total - correctCount;
            const passed = wrongCount <= 2;
            showExamResult(passed, correctCount, total, mistakes);
        } else {
            backToTestList();
        }
    } else {
        backToTestList();
    }
}

function arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

function showExamResult(passed, correct, total, mistakes) {
    document.getElementById('test-runner').classList.add('hidden');
    const resultsDiv = document.getElementById('test-results');
    resultsDiv.classList.remove('hidden');
    
    const icon = document.getElementById('result-icon');
    const title = document.getElementById('result-title');
    const details = document.getElementById('result-details');
    
    const okSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>';
    const failSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';

    icon.innerHTML = passed ? okSvg : failSvg;
    icon.className = 'result-icon ' + (passed ? 'ok' : 'fail');
    title.className = 'result-title';
    title.textContent = passed ? 'Экзамен сдан' : 'Экзамен не сдан';
    details.textContent = `Правильных ${correct} из ${total}. Ошибок ${total - correct}, допустимо 2.`;
    
    const reviewBtn = document.getElementById('review-mistakes');
    reviewBtn.textContent = 'Просмотреть ответы';
    reviewBtn.classList.remove('hidden');
    reviewBtn.onclick = showFullReview;
}

function showFullReview() {
    currentQuestions = lastExamQuestions;
    currentIndex = 0;
    testMode = 'review';
    showTestRunner();
    renderQuestion();
}

function updateProgress() {
    const progress = ((currentIndex + 1) / currentQuestions.length) * 100;
    document.getElementById('test-progress').style.width = progress + '%';
}

// ==================== ДОСТУП (КАТЕГОРИИ) ====================
// ==================== ДОСТУП (учётные данные) ====================
// ==================== ДОСТУП (учётные данные) ====================
let accessBlock = null;          // null — экран блоков
let accessKind = 'all';
let accessIndex = null;
let copyToastTimer = 0;

function accessAllItems() {
    if (accessIndex) return accessIndex;
    const out = [];
    (credentialsData.blocks || []).forEach(function (b) {
        (b.items || []).forEach(function (it) {
            out.push({
                block: b.id,
                blockTitle: b.title,
                k: it.k || 'Прочее',
                s: it.s || '',
                l: it.l || '',
                p: it.p || '',
                i: it.i || '',
                g: it.g || '',
                n: it.n || ''
            });
        });
    });
    accessIndex = out;
    return out;
}

function accessFiltered(q) {
    return accessAllItems().filter(function (it) {
        if (accessBlock !== null && it.block !== accessBlock) return false;
        if (accessKind !== 'all' && it.k !== accessKind) return false;
        if (!q) return true;
        const hay = [it.s, it.l, it.p, it.i, it.n, it.g, it.blockTitle].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
    });
}

function accessEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
}

function accessChip(label, active, onclick) {
    const b = accessEl('button', 'chip-btn' + (active ? ' on' : ''), label);
    b.onclick = onclick;
    return b;
}

function renderAccessBlocks() {
    const list = document.getElementById('access-block-list');
    if (!list) return;
    list.innerHTML = '';
    (credentialsData.blocks || []).forEach(function (b) {
        const btn = accessEl('button', 'row');
        const main = accessEl('span', 'row-main');
        main.appendChild(accessEl('span', 'row-title', b.title));
        btn.appendChild(main);
        btn.appendChild(accessEl('span', 'row-count', String((b.items || []).length)));
        const chev = accessEl('span', 'chev');
        chev.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>';
        btn.appendChild(chev);
        btn.onclick = function () {
            accessBlock = b.id;
            accessKind = 'all';
            try { history.pushState({ accessBlock: b.id }, ''); } catch (e) {}
            renderAccess();
        };
        list.appendChild(btn);
    });
}

function renderAccessFilters() {
    const el = document.getElementById('access-kinds');
    if (!el) return;
    el.innerHTML = '';

    const pool = accessAllItems().filter(function (it) {
        return accessBlock === null || it.block === accessBlock;
    });
    const kinds = [];
    pool.forEach(function (it) {
        if (kinds.indexOf(it.k) < 0) kinds.push(it.k);
    });
    if (kinds.length < 2) return;

    el.appendChild(accessChip('Все типы', accessKind === 'all', function () {
        accessKind = 'all';
        renderAccess();
    }));
    kinds.forEach(function (k) {
        el.appendChild(accessChip(k, accessKind === k, function () {
            accessKind = k;
            renderAccess();
        }));
    });
}

function accessRow(it, showBlock) {
    const btn = accessEl('button', 'acc-row');

    const top = accessEl('span', 'acc-top');
    top.appendChild(accessEl('span', 'acc-sys', it.s || '—'));
    top.appendChild(accessEl('span', 'acc-type', it.k));
    btn.appendChild(top);

    const creds = accessEl('span', 'acc-creds');
    creds.appendChild(accessEl('span', 'acc-login', it.l || '—'));
    creds.appendChild(accessEl('span', 'acc-pass', it.p || '—'));
    btn.appendChild(creds);

    const meta = [showBlock ? it.blockTitle : '', it.i, it.g].filter(Boolean).join(' · ');
    if (meta) btn.appendChild(accessEl('span', 'acc-meta', meta));

    if (it.p) {
        btn.onclick = function () { copyCred(it.p); };
    }
    return btn;
}

function accessAccount(it) {
    const btn = accessEl('button', 'acc-item');
    btn.appendChild(accessEl('span', 'acc-login', it.l || '—'));
    btn.appendChild(accessEl('span', 'acc-pass', it.p || '—'));

    const meta = [it.i, it.g, it.n].filter(Boolean).join(' · ');
    if (meta) btn.appendChild(accessEl('span', 'acc-meta', meta));

    if (it.p) {
        btn.onclick = function () { copyCred(it.p); };
    }
    return btn;
}

function accessGrouped(items) {
    const map = new Map();
    items.forEach(function (it) {
        const key = it.block + '|' + it.s;
        if (!map.has(key)) {
            map.set(key, { system: it.s, blockTitle: it.blockTitle, kinds: [], accounts: [] });
        }
        const g = map.get(key);
        if (g.kinds.indexOf(it.k) < 0) g.kinds.push(it.k);
        g.accounts.push(it);
    });
    return Array.from(map.values());
}

function accessGroup(g) {
    const wrap = accessEl('div', 'acc-group');

    const head = accessEl('div', 'acc-group-head');
    head.appendChild(accessEl('span', 'acc-sys', g.system || '—'));
    head.appendChild(accessEl('span', 'acc-type', g.kinds.join(' · ')));
    wrap.appendChild(head);

    g.accounts.forEach(function (it) {
        wrap.appendChild(accessAccount(it));
    });
    return wrap;
}

function renderAccessRows(q) {
    const rowsEl = document.getElementById('access-rows');
    const titleEl = document.getElementById('access-title');
    if (!rowsEl) return;

    const block = accessBlock === null ? null : (credentialsData.blocks || []).filter(function (b) {
        return b.id === accessBlock;
    })[0];
    if (titleEl) titleEl.textContent = q ? 'результаты поиска' : (block ? block.title : '');

    renderAccessFilters();

    const items = accessFiltered(q);
    rowsEl.innerHTML = '';
    if (!items.length) {
        const e = accessEl('div', 'duty-empty', 'Ничего не найдено');
        e.style.padding = '20px 0';
        rowsEl.appendChild(e);
        return;
    }
    if (q) {
        items.forEach(function (it) {
            rowsEl.appendChild(accessRow(it, true));
        });
    } else {
        accessGrouped(items).forEach(function (g) {
            rowsEl.appendChild(accessGroup(g));
        });
    }
}

function renderAccess() {
    const input = document.getElementById('access-search');
    const q = (input ? input.value : '').trim().toLowerCase();
    if (q) accessBlock = null;

    const blocksScreen = document.getElementById('access-blocks-screen');
    const listScreen = document.getElementById('access-list-screen');
    if (!blocksScreen || !listScreen) return;

    const showBlocks = !q && accessBlock === null;
    blocksScreen.classList.toggle('hidden', !showBlocks);
    listScreen.classList.toggle('hidden', showBlocks);

    if (showBlocks) renderAccessBlocks();
    else renderAccessRows(q);

    const countEl = document.getElementById('access-count');
    if (countEl) {
        const total = accessAllItems().length;
        const shown = accessFiltered(q).length;
        countEl.textContent = (q || accessBlock !== null || accessKind !== 'all')
            ? 'Найдено: ' + shown + ' из ' + total
            : 'Всего записей: ' + total + ' · сверено ' + (credentialsData.updated || '');
    }
}

function accessBack() {
    if (history.state && history.state.accessBlock) {
        history.back();
        return;
    }
    accessBlock = null;
    accessKind = 'all';
    renderAccess();
}

// системная кнопка «назад» на телефоне возвращает из блока к списку блоков
window.addEventListener('popstate', function () {
    if (accessBlock !== null) {
        accessBlock = null;
        accessKind = 'all';
        renderAccess();
    }
});

function clearAccessSearch() {
    const el = document.getElementById('access-search');
    if (el) el.value = '';
    accessBlock = null;
    accessKind = 'all';
    renderAccess();
}

function showCopyToast(text) {
    const t = document.getElementById('copy-toast');
    if (!t) return;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(copyToastTimer);
    copyToastTimer = setTimeout(function () { t.classList.remove('show'); }, 1500);
}

function copyCred(text) {
    if (!text) return;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(function () {
            showCopyToast('Пароль скопирован');
        }).catch(function () {
            showCopyToast('Не удалось скопировать');
        });
    } else {
        showCopyToast('Буфер обмена недоступен');
    }
}

function renderCredentials() {
    renderAccess();
}

// ==================== ЧТО ДЕЛАТЬ, ЕСЛИ НЕ РАБОТАЕТ ====================
let troubleBlock = null;

function troubleSections() {
    const grid = accessEl('div', 'grid-2 tr-sections');
    for (const {block, title, count} of Troubles.sections) {
        const button = accessEl('button', 'tile-btn');
        button.appendChild(accessEl('span', 'tile-title', title));
        button.appendChild(accessEl('span', 'row-count', count));
        button.setAttribute('aria-label', `${title}. Случаев: ${count}`);
        button.onclick = () => selectTroubleBlock(block);
        grid.appendChild(button);
    }
    return grid;
}

function troubleItem(t) {
    const wrap = accessEl('details', 'tr-item');
    wrap.setAttribute('name', 'trouble');
    const head = accessEl('summary', 'tr-head');
    const main = accessEl('span', 'tr-main');
    if (troubleBlock === null) {
        main.appendChild(accessEl('span', 'tr-unit', Troubles.sections[t.block].title));
    }
    main.appendChild(accessEl('span', 'tr-title', t.title));
    if (t.summary) main.appendChild(accessEl('span', 'tr-sum', t.summary));
    head.appendChild(main);
    head.appendChild(accessEl('span', 'tr-chev', '›'));
    wrap.appendChild(head);

    const body = accessEl('div', 'tr-body');
    const ol = accessEl('ol', 'tr-steps');
    t.steps.forEach(s => ol.appendChild(accessEl('li', '', s)));
    body.appendChild(ol);
    if (t.caution) body.appendChild(accessEl('div', 'tr-caution', t.caution));
    wrap.appendChild(body);
    return wrap;
}

function renderTroubles() {
    const list = document.getElementById('trouble-list');
    const input = document.getElementById('trouble-search');
    const q = input.value.trim();
    const items = Troubles.search(q, troubleBlock);
    document.getElementById('trouble-clear').hidden = !input.value;
    list.replaceChildren();
    list.scrollTop = 0;
    if (troubleBlock === null && !q) {
        const heading = accessEl('div', 'tr-heading');
        heading.appendChild(accessEl('h3', '', 'Разделы'));
        heading.appendChild(accessEl('span', '', `Случаев: ${items.length}`));
        list.append(heading, troubleSections());
        return;
    }
    if (!items.length) {
        const empty = accessEl('div', 'tr-empty', q ? 'Ничего не найдено' : 'Случаев пока нет');
        if (!q && troubleBlock !== 0) {
            const button = accessEl('button', 'chip-btn', 'Перейти в «Общие»');
            button.onclick = () => selectTroubleBlock(0);
            empty.appendChild(button);
        }
        list.appendChild(empty);
        return;
    }
    items.forEach(t => list.appendChild(troubleItem(t)));
}

function selectTroubleBlock(block) {
    const previous = troubleBlock;
    troubleBlock = block;
    const input = document.getElementById('trouble-search');
    const section = Troubles.sections[block];
    document.getElementById('trouble-scope').hidden = !section;
    document.getElementById('trouble-section').textContent = section ? section.title : '';
    input.placeholder = section ? 'Поиск в разделе' : 'Поиск по всем разделам';
    input.setAttribute('aria-label', section ? `Поиск: ${section.title}` : input.placeholder);
    input.value = '';
    renderTroubles();
    if (section) document.querySelector('#trouble-scope button').focus({preventScroll: true});
    else if (previous !== null) document.querySelectorAll('#trouble-list .tile-btn')[previous]?.focus();
}

function clearTroubleSearch() {
    const input = document.getElementById('trouble-search');
    input.value = '';
    renderTroubles();
    input.focus();
}

function openTroubles() {
    const m = document.getElementById('trouble-modal');
    if (!m) return;
    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    selectTroubleBlock(null);
    m.querySelector('.icon-btn').focus({preventScroll: true});
}

function closeTroubles() {
    const m = document.getElementById('trouble-modal');
    if (!m) return;
    troubleBlock = null;
    m.classList.add('hidden');
    document.body.style.overflow = '';
    document.getElementById('trouble-btn').focus({preventScroll: true});
}

// ==================== SERVICE WORKER ====================
/** Жёсткий сброс: удаляет кэши и регистрацию service worker, затем перезагружает. */
function resetAppCache() {
    const reload = function () { location.reload(); };
    if (!('serviceWorker' in navigator) || !window.caches) { reload(); return; }
    caches.keys()
        .then(function (keys) { return Promise.all(keys.map(function (k) { return caches.delete(k); })); })
        .then(function () { return navigator.serviceWorker.getRegistrations(); })
        .then(function (regs) { return Promise.all(regs.map(function (r) { return r.unregister(); })); })
        .then(reload)
        .catch(reload);
}


function manualCheckForUpdates() {
    if (!('serviceWorker' in navigator)) return;
    
    // тянем сам sw.js мимо кэша, чтобы браузер увидел новую версию
    fetch('./sw.js', { cache: 'no-store' }).catch(function () {});

    navigator.serviceWorker.getRegistration().then(reg => {
        if (!reg) return;
        
        const toast = document.querySelector('.update-toast');
        if (toast) {
            toast.innerHTML = `
                <span class="update-toast-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/></svg></span>
                <span class="update-toast-text">Проверка обновлений</span>
            `;
            toast.classList.add('show');
        }
        
        reg.update().then(() => {
            setTimeout(() => {
                if (reg.waiting) {
                    reg.waiting.postMessage({ action: 'skipWaiting' });
                } else if (reg.installing) {
                    reg.installing.addEventListener('statechange', function onStateChange() {
                        if (this.state === 'installed') {
                            this.postMessage({ action: 'skipWaiting' });
                            this.removeEventListener('statechange', onStateChange);
                        }
                    });
                } else {
                    if (toast) {
                        toast.innerHTML = `
                            <span class="update-toast-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg></span>
                            <span class="update-toast-text">Обновлений нет</span>
                            <button class="update-action-btn">Ок</button>
                        `;
                        const okBtn = toast.querySelector('.update-action-btn');
                        okBtn.onclick = () => toast.classList.remove('show');
                        setTimeout(() => toast.classList.remove('show'), 3000);
                    }
                }
            }, 500);
        });
    });
}

if ('serviceWorker' in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
    });

    window.addEventListener('load', () => {
        const appVerText = (document.getElementById('app-version') || {}).textContent || '0';
        // версия в адресе скрипта заставляет браузер скачать новый service worker,
        // а не брать старый из HTTP-кэша (это и держало старую версию на iPhone)
        navigator.serviceWorker.register('./sw.js?v=' + encodeURIComponent(appVerText.trim())).then(reg => {
            setInterval(() => reg.update(), 600000);
            
            if (reg.waiting) {
                reg.waiting.postMessage({ action: 'skipWaiting' });
                return;
            }

            reg.addEventListener('updatefound', () => {
                const newWorker = reg.installing;
                newWorker.addEventListener('statechange', () => {
                    if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                        newWorker.postMessage({ action: 'skipWaiting' });
                    }
                });
            });
        });

        const toast = document.querySelector('.update-toast');
        if (toast && !navigator.serviceWorker.controller) {
            toast.classList.remove('show');
        }
    });

    navigator.serviceWorker.addEventListener('message', event => {
        if (event.data && event.data.action === 'skipWaiting') {
            self.skipWaiting();
        }
    });
}

window.checkForUpdates = manualCheckForUpdates;

// ==================== МОДАЛКА УСТАНОВКИ ====================
function openInstallModal() {
    document.getElementById('install-modal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    switchInstallGuide('ios');
}

function closeInstallModal() {
    document.getElementById('install-modal').classList.add('hidden');
    document.body.style.overflow = '';
}

function switchInstallGuide(platform) {
    const iosBtn = document.getElementById('select-ios');
    const androidBtn = document.getElementById('select-android');
    const content = document.getElementById('install-guide-content');
    if (!iosBtn || !androidBtn || !content) return;

    const isIos = platform === 'ios';
    iosBtn.classList.toggle('on', isIos);
    androidBtn.classList.toggle('on', !isIos);

    const steps = isIos ? [
        ['Откройте сайт в Safari', 'Скопируйте адрес и откройте его в Safari'],
        ['Нажмите «Поделиться»', 'Кнопка в нижней панели браузера'],
        ['Выберите «На экран Домой»', 'Пункт в нижней части меню'],
        ['Нажмите «Добавить»', 'Значок появится на рабочем столе']
    ] : [
        ['Откройте сайт в Chrome', 'Скопируйте адрес и откройте его в Chrome'],
        ['Откройте меню', 'Три точки в правом верхнем углу'],
        ['Выберите «Установить приложение»', 'Название пункта может отличаться'],
        ['Подтвердите установку', 'Значок появится на главном экране']
    ];

    content.innerHTML = '<div class="steps">' + steps.map(function (s, i) {
        return '<div class="step">' +
            '<span class="step-num">' + (i + 1) + '</span>' +
            '<div class="step-text"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>' +
            '</div>';
    }).join('') + '</div>';
}

window.onload = () => {
    if(localStorage.getItem('theme') === 'light') document.body.classList.add('light-mode');
    
    updateCurrentDateDisplay();
    updateOnDutyWidget();
    updateSalaryWidget();
    updateVersionNumber();
    startWeatherUpdates();
    
    const monthSelector = document.getElementById('month-selector');
    if (monthSelector) {
        const today = new Date();
        const currentMonthName = getMonthName(today.getMonth());
        monthSelector.value = currentMonthName;
    }
    
    loadCurrentUser();
    switchTab(0);
    
    const checkBtn = document.getElementById('manual-update-check');
    if (checkBtn) checkBtn.addEventListener('click', manualCheckForUpdates);

    document.getElementById('pte-test-btn').addEventListener('click', () => {
        if (!currentUser || currentUser === 'Ученик') {
            openUserSelection();
            return;
        }
        selectedTestQuestions = allQuestions;
        showModeSelector();
    });
    document.getElementById('fire-test-btn').addEventListener('click', () => {
        if (!currentUser || currentUser === 'Ученик') {
            openUserSelection();
            return;
        }
        selectedTestQuestions = fireSafetyQuestions;
        showModeSelector();
    });
    document.getElementById('labor-test-btn').addEventListener('click', () => {
        if (!currentUser || currentUser === 'Ученик') {
            openUserSelection();
            return;
        }
        selectedTestQuestions = laborProtectionQuestions;
        showModeSelector();
    });
    document.getElementById('prof-test-btn').addEventListener('click', () => {
        if (!currentUser || currentUser === 'Ученик') {
            openUserSelection();
            return;
        }
        selectedTestQuestions = profQuestions;
        showModeSelector();
    });
    document.getElementById('back-to-test-list').addEventListener('click', backToTestList);
    document.getElementById('start-exam-mode').addEventListener('click', startExamMode);
    document.getElementById('start-all-mode').addEventListener('click', startAllMode);
    document.getElementById('exit-test').addEventListener('click', exitTest);
    document.getElementById('prev-question').addEventListener('click', prevQuestion);
    document.getElementById('back-to-mode').addEventListener('click', () => {
        document.getElementById('test-results').classList.add('hidden');
        showModeSelector();
    });

    document.getElementById('calc-4-20ma-btn').addEventListener('click', openCalc4_20mA);
    document.getElementById('converter-btn').addEventListener('click', openConverter);
    document.getElementById('s7calc-btn').addEventListener('click', openS7Calc);
    document.getElementById('back-to-tools-list').addEventListener('click', showToolsList);
    document.getElementById('back-to-tools-from-converter').addEventListener('click', showToolsList);
    document.getElementById('back-to-tools-from-s7').addEventListener('click', showToolsList);
    
    showToolsList();
    
    const unitTypeEl = document.getElementById('calc-unit-type');
    if (unitTypeEl) {
        unitTypeEl.addEventListener('change', updateUnitSelect);
        updateUnitSelect();
    }
    
    document.getElementById('install-guide-btn').addEventListener('click', openInstallModal);
    document.getElementById('change-user-btn').addEventListener('click', openUserSelection);

    const loader = document.getElementById('app-loader');
    if (loader) {
        const MIN_LOADER_TIME = 1000;
        const startTime = performance.now();
        const elapsed = performance.now() - startTime;
        const remaining = Math.max(0, MIN_LOADER_TIME - elapsed);
        setTimeout(() => {
            loader.style.transition = 'opacity 0.3s ease';
            loader.style.opacity = '0';
            setTimeout(() => {
                loader.style.display = 'none';
            }, 300);
        }, remaining);
    }
};
