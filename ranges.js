// ЭБ1: контрольная сумма компактного directories/eb1.json — версия справочника.
// При обновлении пакета меняем её вместе с версией приложения и кэша.
const KksDirectory = (() => {
    const revision = '212c2dc60871f63c9182f3e0148dd2da753f5c968a73ca71278c651e838ddfaa';
    const similar = {А:'A', В:'B', С:'C', Е:'E', Н:'H', К:'K', М:'M', О:'O', Р:'P', Т:'T', Х:'X', У:'Y'};
    const keyOf = s => s.toUpperCase().replace(/[\s_‐‑–—-]+/g, '')
        .replace(/[АВСЕНКМОРТХУ]/g, c => similar[c]);
    const titleOf = s => s.replace(/-\r?\n/g, '').replace(/\s+/g, ' ').trim();
    const nameOf = s => titleOf(s).toLowerCase().replace(/ё/g, 'е');

    function prepare(data) {
        function check(valid) {
            if (!valid) throw new Error('Неверный формат или неполный справочник ЭБ1');
        }
        check(data && data.version === 1 && data.block === 1);
        const {sources, rows} = data;
        const sections = new Set(['ЭЧ', 'ОБС-1', 'КА-1', 'ТА-1']);
        check(Array.isArray(sources) && sources.length === sections.size);
        check(Array.isArray(rows) && rows.length > 0 && rows.length <= 20000);
        const counts = sources.map(s => {
            check(s && sections.delete(s.section) && typeof s.name === 'string' && /\.pdf$/i.test(s.name));
            check(Number.isInteger(s.pages) && s.pages > 0 && Number.isInteger(s.count) && s.count > 0);
            return s.count;
        });

        const seen = new Set();
        const result = rows.map(cells => {
            check(Array.isArray(cells) && cells.length === 16 &&
                cells.slice(2).every(v => typeof v === 'string' && v.length <= 1024));
            const [id, page, number, kks, name, type, kind, unit, min, max, nominal, l3, l1, h1, h3, note] = cells;
            const source = sources[id];
            check(Number.isInteger(id) && source && Number.isInteger(page) && page > 0 && page <= source.pages);
            check(/^\d+$/.test(number) && /^[A-ZА-Я0-9_]+$/i.test(kks) && keyOf(kks) && name.trim());
            check(type === 'AI' || type === 'DI');
            // В ведомости бывают разные KKS под одним печатным номером.
            const identity = `${id}:${page}:${number}:${kks}`;
            check(!seen.has(identity));
            seen.add(identity);
            counts[id]--;
            return {source, page, number, kks, name, type, kind, unit, min, max, nominal,
                limits: [l3, l1, h1, h3], note, key: keyOf(kks), title: titleOf(name), queryName: nameOf(name)};
        });
        check(counts.every(n => n === 0));
        return result;
    }

    function search(rows, query, section = '') {
        const key = keyOf(query);
        const name = nameOf(query);
        const exact = [], prefix = [], fragment = [], names = [];
        for (const row of rows) {
            // Полный KKS всегда ищем во всех документах, даже если был выбран фильтр.
            if (key && row.key === key) exact.push(row);
            else if (!section || row.source.section === section) {
                if (!name || (key && row.key.startsWith(key))) prefix.push(row);
                else if (key && row.key.includes(key)) fragment.push(row);
                else if (key && row.queryName.includes(name)) names.push(row);
            }
        }
        return exact.length ? {exact: true, hits: exact} :
            {exact: false, hits: prefix.concat(fragment, names)};
    }

    function scale(row) {
        // Не переносим условные пределы, дискретные входы и неизвестный тип преобразования.
        if (row.type !== 'AI' || !/^4-20(?:мА|mA)$/i.test(row.kind) ||
            !row.unit || /^[\s—–−-]+$|[*\r\n]/.test(row.unit)) return null;
        const values = [row.min, row.max];
        if (!values.every(s => /^[+-]?\d+(?:[.,]\d+)?$/.test(s))) return null;
        const [min, max] = values.map(s => Number(s.replace(',', '.')));
        return Number.isFinite(min) && Number.isFinite(max) && min < max ? {min, max, unit: row.unit} : null;
    }

    // IndexedDB не очищается при смене версии кэша service worker.
    // Заменяем пакет одной транзакцией, а интерфейс — только после её завершения.
    function storage(data) {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('ctai-kks', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('directories');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                try {
                    const tx = db.transaction('directories', data ? 'readwrite' : 'readonly');
                    const store = tx.objectStore('directories');
                    const op = data ? store.put(data, 1) : store.get(1);
                    tx.oncomplete = () => resolve(op.result);
                    tx.onabort = () => reject(tx.error);
                } catch (err) {
                    reject(err);
                } finally {
                    db.close();
                }
            };
        });
    }

    async function isCurrent(bytes) {
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') === revision;
    }

    function fetchRelease(signal) {
        return fetch(`./directories/eb1.json?v=${revision}`, {signal, cache: 'no-store'});
    }

    async function install(download, save) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 25000);
        let data, rows;
        try {
            const response = await download(controller.signal);
            if (response.status !== 200 || response.redirected) throw new Error('network');
            const bytes = await response.arrayBuffer();
            if (!bytes.byteLength || bytes.byteLength > 4 * 1024 * 1024) throw new Error('size');
            if (!await isCurrent(bytes)) throw new Error('revision');
            data = JSON.parse(new TextDecoder().decode(bytes));
            rows = prepare(data);
        } finally {
            clearTimeout(timeout);
        }
        return saveRelease(data, rows, save);
    }

    async function saveRelease(data, rows, save) {
        try {
            await save(data);
            return {rows, saved: true};
        } catch {
            // Повторяем только запись показанной версии, даже если сеть уже пропала.
            return {rows, saved: false, issue: 'storage', retrySave: () => saveRelease(data, rows, save)};
        }
    }

    let update;
    async function getDirectory({read = storage, save = storage, download = fetchRelease, onLocal} = {}) {
        let rows;
        try {
            const data = await read();
            if (data) {
                rows = prepare(data);
                // В IndexedDB с V123 хранится уже разобранный пакет, восстанавливаем компактный JSON.
                if (await isCurrent(new TextEncoder().encode(JSON.stringify(data)))) return {rows, saved: true};
            }
        } catch { /* Нет доступа к БД или старая запись повреждена — пробуем получить пакет. */ }
        if (rows && onLocal) onLocal(rows);
        try {
            // Два быстрых открытия одного раздела делят один запрос и одну запись.
            if (!update) update = install(download, save).finally(() => { update = null; });
            return await update;
        } catch {
            return {rows: rows || [], saved: !!rows, issue: 'download'};
        }
    }

    function el(tag, cls, text) {
        const node = document.createElement(tag);
        node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function button(cls, label, action) {
        const node = el('button', cls, label);
        node.type = 'button';
        node.onclick = action;
        return node;
    }

    function readings(labels, values) {
        const grid = el('dl', 'kks-readings');
        // В двух строках ОБС-1 подпись занимает обе графы нижних уставок.
        const sharedLow = labels[0] === 'L3/L2' && /^Уставки\s+плавающие$/i.test(values[0]) && !values[1];
        labels.forEach((label, i) => {
            if (sharedLow && i === 1) return;
            const cell = el('div', '');
            if (sharedLow && i === 0) {
                cell.style.gridColumn = 'span 2';
                label += ' · ' + labels[1];
            }
            cell.append(el('dt', '', label), el('dd', values[i] === '' ? 'kks-blank' : '', values[i] || '—'));
            grid.append(cell);
        });
        return grid;
    }

    function card(row) {
        const panel = el('article', 'kks-card card');
        const top = el('div', 'kks-line');
        top.append(el('span', 'kks-section', row.source.section),
            el('span', 'kks-meta', [row.type, row.kind].filter(Boolean).join(' · ')));
        const units = row.unit ? ` · ${row.unit}` : '';
        panel.append(top, el('h3', 'kks-code', row.kks), el('p', 'kks-name', row.title),
            el('h5', '', 'Диапазон и номинал' + units),
            readings(['Min', 'Max', 'Номинал'], [row.min, row.max, row.nominal]),
            el('h5', '', 'Проектные уставки' + units),
            readings(['L3/L2', 'L1', 'H1', 'H2/H3'], row.limits));
        if (row.note) panel.append(el('p', 'kks-note', row.note));
        if ([row.min, row.max, row.nominal, ...row.limits, row.unit].some(v => v.includes('*'))) {
            panel.append(el('p', 'kks-star-note', '* Значение определяется при ПНР.'));
        }
        const ref = el('div', 'kks-ref');
        ref.append(el('div', '', row.source.name),
            el('div', '', `Стр. ${row.page} · строка № ${row.number}`));
        panel.append(ref);
        const range = scale(row);
        if (range) panel.append(button('btn kks-calc', 'В калькулятор сигналов', () => openProjectScale(range)));
        return panel;
    }

    function savedCodes(key) {
        try {
            const codes = JSON.parse(localStorage.getItem(key));
            if (Array.isArray(codes)) return codes.filter(c => typeof c === 'string');
        } catch { /* Поиск доступен и без истории. */ }
        return [];
    }

    async function open(list) {
        list.append(document.getElementById('kks-template').content.cloneNode(true));
        const panel = list.querySelector('.kks-panel');
        const find = selector => panel.querySelector(selector);
        const input = find('input[type=search]');
        const retry = find('.kks-retry');
        const results = find('.kks-results');
        const filters = find('.kks-filters');
        const status = find('.kks-state');
        const error = find('.kks-error');
        const scroll = find('.kks-scroll');
        const favorites = savedCodes('ctai_kks_favorites');
        let recent = savedCodes('ctai_kks_recent');
        let rows, section = '', offset = 0, previous;
        const pageSize = 30;

        function warn(text) {
            error.textContent = text;
            error.hidden = !text;
        }

        function remember(key, codes) {
            try { localStorage.setItem(key, JSON.stringify(codes)); }
            catch { warn('Не удалось сохранить историю или избранное на устройстве.'); }
        }

        function showCode(code) {
            previous = {query: input.value, section, offset, top: scroll.scrollTop};
            input.value = code;
            offset = 0;
            input.blur();
            render();
        }

        function goBack() {
            const state = previous;
            previous = null;
            input.value = state.query;
            section = state.section;
            offset = state.offset;
            render();
            scroll.scrollTop = state.top;
        }

        function shortcuts(label, codes) {
            if (!codes.length) return;
            const strip = el('div', 'kks-shortcuts');
            for (const code of codes) strip.append(button('chip-btn', code, () => showCode(code)));
            results.append(el('div', 'kks-meta', label), strip);
        }

        function renderExact(hits) {
            const code = hits[0].kks;
            recent = [code, ...recent.filter(c => c !== code)].slice(0, 6);
            remember('ctai_kks_recent', recent);
            const head = el('div', 'kks-line');
            const fav = button('kks-fav', '', () => {
                const i = favorites.indexOf(code);
                if (i < 0) favorites.unshift(code);
                else favorites.splice(i, 1);
                remember('ctai_kks_favorites', favorites);
                syncFav();
            });
            function syncFav() {
                const on = favorites.includes(code);
                fav.textContent = on ? '★ В избранном' : '☆ В избранное';
                fav.setAttribute('aria-pressed', String(on));
            }
            syncFav();
            head.append(previous ? button('kks-back', '‹ К результатам', goBack) :
                el('span', 'kks-meta', 'Совпадение по KKS'), fav);
            results.append(head);
            if (hits.length > 1) results.append(el('p', 'kks-multiple',
                `Строк с этим KKS: ${hits.length}. Сверьте раздел и источник каждой записи.`));
            results.append(el('p', 'kks-hint', 'По проекту · при ПНР значения могли уточняться. Прочерк «—» означает пустую ячейку.'));
        }

        function render() {
            const query = input.value.trim();
            const {exact, hits} = search(rows, query, section);
            if (offset >= hits.length) offset = 0;
            find('.kks-clear').hidden = !input.value;
            filters.hidden = exact;
            for (const chip of filters.children) {
                const selected = chip.dataset.section === section;
                chip.classList.toggle('on', selected);
                chip.setAttribute('aria-pressed', String(selected));
            }
            results.replaceChildren();
            scroll.scrollTop = 0;
            if (exact) {
                renderExact(hits);
            } else {
                if (!query && !section && offset === 0) {
                    shortcuts('Избранное', favorites);
                    shortcuts('Недавно открывали', recent.filter(c => !favorites.includes(c)));
                }
                const label = hits.length ? `Строки ${offset + 1}–${Math.min(offset + pageSize, hits.length)} из ${hits.length}`
                    : 'Ничего не найдено. Проверьте код или измените фильтр.';
                results.append(el('div', 'kks-meta kks-count', label));
            }
            for (const row of hits.slice(offset, offset + pageSize)) {
                if (exact) {
                    results.append(card(row));
                } else {
                    const item = button('kks-item', '', () => showCode(row.kks));
                    const top = el('div', 'kks-line');
                    top.append(el('span', 'kks-code', row.kks), el('span', 'kks-section', row.source.section));
                    item.append(top, el('span', 'kks-item-name', row.title));
                    results.append(item);
                }
            }
            if (hits.length > pageSize) {
                const pager = el('div', 'btn-row');
                const prev = button('btn', 'Назад', () => { offset -= pageSize; render(); });
                const next = button('btn', 'Далее', () => { offset += pageSize; render(); });
                prev.disabled = !offset;
                next.disabled = offset + pageSize >= hits.length;
                pager.append(prev, next);
                results.append(pager);
            }
        }

        function refresh() {
            previous = null;
            offset = 0;
            render();
        }
        input.oninput = refresh;
        input.onkeydown = event => {
            if (event.key === 'Enter') input.blur();
        };
        panel.onkeydown = event => {
            if (event.key === 'Escape' && !input.value) closeBlockModal();
        };
        find('.kks-clear').onclick = () => {
            input.value = section = '';
            refresh();
            input.focus();
        };
        for (const value of ['', 'КА-1', 'ТА-1', 'ОБС-1', 'ЭЧ']) {
            const chip = button('chip-btn', value || 'Все', () => {
                section = value;
                refresh();
            });
            chip.dataset.section = value;
            filters.append(chip);
        }

        function display(records) {
            if (!panel.isConnected || rows === records) return;
            const first = !rows;
            const top = scroll.scrollTop;
            rows = records;
            panel.classList.add('kks-ready');
            find('.kks-intro').hidden = true;
            find('.kks-tools').hidden = false;
            render();
            if (first) input.focus({preventScroll: true});
            else scroll.scrollTop = top;
        }

        let retrySave;
        async function load() {
            retry.hidden = true;
            warn('');
            status.classList.remove('kks-saved');
            status.textContent = retrySave ? 'Сохраняем на устройстве…' :
                rows ? 'Обновляем справочник…' : 'Загружаем справочник…';
            const result = retrySave ? await retrySave() : await getDirectory({
                onLocal(records) {
                    if (!panel.isConnected) return;
                    if (!rows) display(records);
                    status.textContent = 'На устройстве · обновляем справочник…';
                }
            });
            if (!panel.isConnected) return;
            retrySave = result.retrySave;
            if (result.rows.length && (!rows || result.issue !== 'download')) display(result.rows);
            if (result.issue === 'download') {
                status.textContent = result.saved ? 'Сохранённая версия' : '';
                warn(rows ? 'Не удалось обновить справочник. Показаны прежние данные.' :
                    'Не удалось загрузить справочник. Проверьте интернет и повторите попытку.');
            } else if (!result.saved) {
                status.textContent = 'Только до закрытия раздела';
                warn('Поиск доступен, но сохранить справочник не удалось. Проверьте свободное место и доступ к хранилищу.');
            } else {
                status.classList.add('kks-saved');
                status.textContent = `Доступно без интернета · ${rows.length.toLocaleString('ru-RU')} строк`;
            }
            retry.hidden = !result.issue;
        }
        retry.onclick = load;
        await load();
    }

    return {prepare, search, scale, getDirectory, open};
})();

if (typeof module !== 'undefined') module.exports = KksDirectory;
