const Diagnostics = (() => {
    function words(text) {
        return text.toLowerCase().replace(/ё/g, 'е')
            .replace(/в(?=[12](?!\d))/g, 'b')
            .replace(/\b(b|pw|mb|bf|batt|rack|bus|ifm)[\s–—-]+(\d+f?)\b/g, '$1$2')
            .replace(/(\d),(\d)/g, '$1.$2')
            .replace(/\bdc\s*(5|24)\s*v\b/g, 'dc$1v')
            .replace(/(\d)\s*(?:гц|hz)/g, '$1гц')
            .replace(/редко/g, 'медленно').replace(/часто(?![а-я])/g, 'быстро')
            .replace(/не\s+(?:горит|горят|светится|светятся)/g, 'погашен')
            .replace(/горит|горят|светится|светятся/g, 'горит')
            .replace(/(?:мига|морга)(?:ет|ют|ние)/g, 'мигает')
            .replace(/(красн|зелен|желт)(?:ый|ыми?|ая|ое)/g, '$1')
            .replace(/(внутренн|внешн)(?:яя|юю|ей|ий|его|ее)(?![а-я])/g, '$1')
            .replace(/(питани|связ|ошибк|батаре)(?:е|я|и|ь|а|у)(?![а-я])/g, '$1')
            .match(/[a-zа-я0-9]+(?:\.\d+)*(?:гц)?/g) || [];
    }

    // Маркировку вводят как с разделителями, так и слитно: IM 153-2, IM1532, DC5V.
    function labels(text) {
        const range = /^Канал (\d+)[–-](\d+)$/.exec(text);
        if (range) {
            const channels = words(text);
            for (let n = Number(range[1]); n <= Number(range[2]); n++) channels.push(`канал${n}`);
            return channels;
        }
        return text.split(/[+/,·]/).flatMap(part => {
            const tokens = words(part);
            return [...tokens, tokens.join(''), tokens.slice(1).join('')];
        });
    }

    const verbs = new Set(['горит', 'мигает', 'погашен']);

    // «Мигает RUN, не горит ERR» и «RUN мигает ERR не горит» дают одни и те же пары.
    function observations(query, codes) {
        const pairs = [];
        for (const phrase of query.split(/[,;](?!\d)/)) {
            const tokens = words(phrase).filter(t => codes.has(t) || verbs.has(t));
            const actions = tokens.filter(t => verbs.has(t));
            if (actions.length === 1 && /горят|мигают|моргают|светятся/i.test(phrase)) {
                for (const id of tokens.filter(t => codes.has(t))) pairs.push([id, actions[0]]);
                continue;
            }
            for (let i = 0; i + 1 < tokens.length; i++) {
                const a = tokens[i], b = tokens[i + 1];
                if (codes.has(a) && verbs.has(b)) pairs.push([a, b]);
                else if (verbs.has(a) && codes.has(b)) pairs.push([b, a]);
                else continue;
                i++;
            }
        }
        return pairs;
    }

    function search(modules, query, selected = null) {
        const terms = words(query.replace(/канал\s*№?\s*(\d+)/gi, 'канал$1'));
        // Точный код важнее части слова (ERR ≠ error) или упоминания в подсказке.
        const codes = new Set(modules.flatMap(m => m.entries.flatMap(e => labels(e.code)))
            .filter(label => /^[a-z][a-z0-9]*$/.test(label)));
        const pairs = observations(query, codes);
        const results = [];
        for (const module of modules) {
            if (selected && selected !== module) continue;
            const model = labels(`${module.name} · ${module.description}`);
            const remaining = terms.filter(term => !(term === 'постоянно' && terms.includes('горит'))
                && !model.some(label => label.startsWith(term)));
            const entries = remaining.length ? module.entries.filter(entry => {
                const identifiers = labels(entry.code);
                const state = words(entry.state);
                if (entry.lights && pairs.length) {
                    const actual = Object.entries(entry.lights).map(([id, value]) => [words(id)[0], words(value)[0]]);
                    if (!pairs.every(([id, verb]) => actual.some(([key, value]) => key === id && value === verb))) return false;
                }
                const detail = words(`${entry.meaning} ${entry.check}`);
                return remaining.every(term => {
                    if (term.endsWith('гц')) return term === `${entry.hz}гц`;
                    if (verbs.has(term)) return state.includes(term);
                    if (codes.has(term)) return identifiers.includes(term) || state.includes(term);
                    if (identifiers.some(label => label.startsWith(term))) return true;
                    if (state.includes(term)) return true;
                    if (/^\d+(?:\.\d+)?(?:гц)?$/.test(term)) return false;
                    return [...state, ...detail].some(word => word.startsWith(term));
                });
            }) : module.entries;
            if (entries.length) results.push({module, entries});
        }
        return results;
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    const paths = {
        cpu: 'M6 6h12v12H6z M10 10h4v4h-4z M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3M18 9h3m-3 6h3',
        power: 'M14 2 4 14h7l-1 8 10-12h-7z',
        network: 'M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4M6 16v-4h12v4',
        signal: 'M2 12h4l3-9 5 18 3-9h5',
        next: 'm9 5 7 7-7 7',
        book: 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14'
    };

    function icon(name, className) {
        const wrap = el('span', className);
        wrap.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
        return wrap;
    }

    function countLabel(n) {
        const one = n % 10 === 1 && n % 100 !== 11;
        const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
        return `${n} ${one ? 'состояние' : few ? 'состояния' : 'состояний'}`;
    }

    function moduleButton(module) {
        const button = el('button', 'row diag-module');
        const label = el('span', 'row-main');
        label.append(el('span', 'row-title', module.name), el('span', 'row-meta', module.description));
        const count = el('span', 'diag-num', String(module.entries.length));
        count.setAttribute('aria-label', countLabel(module.entries.length));
        button.append(icon(module.icon, 'row-icon'), label, count, icon('next', 'chev'));
        return button;
    }

    // Цвет лампы не равен важности сообщения: жёлтый MSTR может быть штатным.
    function indicatorColor(state) {
        const terms = new Set(words(state));
        if (terms.has('погашен') && !terms.has('горит') && !terms.has('мигает')) return 'off';
        if (terms.has('красн')) return 'red';
        if (terms.has('зелен')) return terms.has('желт') ? 'green-yellow' : 'green';
        if (terms.has('желт')) return 'yellow';
        return null;
    }

    function card(module, entry, showModel) {
        const details = el('details', 'diag-entry');
        const summary = el('summary', 'diag-summary');
        const label = el('span', 'diag-label');
        const badge = el('span', 'diag-id', entry.code);
        const color = indicatorColor(entry.state);
        if (color) badge.dataset.light = color;
        label.append(badge);
        if (showModel) label.append(el('span', 'diag-model', module.name));
        const text = el('span', 'diag-text');
        text.append(label, el('span', 'diag-state', entry.state));
        summary.append(text, icon('next', 'diag-chevron'));
        const body = el('div', 'diag-body');
        const source = el('div', entry.source ? 'diag-source' : 'diag-source diag-general');
        source.append(icon('book', 'diag-book'),
            el('span', '', entry.source || 'Общая подсказка · уточните исполнение по руководству модуля.'));
        body.append(el('p', 'diag-meaning', entry.meaning), el('h4', '', 'Что проверить'),
            el('p', 'diag-check', entry.check), source);
        details.append(summary, body);
        details.ontoggle = () => {
            if (details.open) details.scrollIntoView({block: 'nearest'});
        };
        return details;
    }

    function open(list, directory) {
        list.append(document.getElementById('diagnostics-template').content.cloneNode(true));
        const modal = list.closest('.modal');
        const find = selector => list.querySelector(selector);
        const input = find('input');
        const clear = find('.diag-clear');
        const back = find('.diag-back');
        const scroll = find('.diag-scroll');
        const shortcuts = find('.diag-shortcuts');
        const results = find('.diag-results');
        const empty = find('.diag-empty');
        const close = modal.querySelector('[aria-label="Закрыть"]');
        let selected = null;
        let previousScroll = 0;

        function render() {
            const query = input.value.trim();
            const browsing = !query && !selected;
            const groups = search(directory.modules, query, selected);
            const count = groups.reduce((sum, group) => sum + group.entries.length, 0);
            clear.hidden = !input.value;
            shortcuts.hidden = !browsing;
            find('.diag-scope').hidden = !selected;
            find('.diag-selected').textContent = selected?.name || '';
            input.placeholder = selected ? 'Код или симптом' : 'Модель, код или симптом';
            find('.diag-heading h3').textContent = browsing ? 'Модули' : query ? 'Результаты' : 'Индикация';
            find('.diag-count').textContent = countLabel(count);
            empty.hidden = !!count;
            if (!count) {
                find('.diag-empty p').textContent = selected ? `В разделе «${selected.name}» нет совпадений.`
                    : 'Проверьте маркировку или сократите запрос.';
                find('.diag-empty button').textContent = selected ? 'Искать во всех модулях' : 'Сбросить поиск';
            }
            results.classList.toggle('diag-modules', browsing);
            results.replaceChildren();
            for (const {module, entries} of groups) {
                if (browsing) {
                    const button = moduleButton(module);
                    button.onclick = () => {
                        previousScroll = scroll.scrollTop;
                        selected = module;
                        input.value = '';
                        render();
                        back.focus({preventScroll: true});
                    };
                    results.append(button);
                } else {
                    for (const entry of entries) results.append(card(module, entry, !selected));
                }
            }
            scroll.scrollTop = 0;
        }

        function reset() {
            input.value = '';
            render();
            input.focus({preventScroll: true});
        }

        for (const code of directory.shortcuts) {
            const button = el('button', '', code);
            button.onclick = () => {
                input.value = code;
                render();
                find('summary')?.focus({preventScroll: true});
            };
            shortcuts.append(button);
        }
        back.onclick = () => {
            const index = directory.modules.indexOf(selected);
            selected = null;
            input.value = '';
            render();
            scroll.scrollTop = previousScroll;
            results.children[index]?.focus({preventScroll: true});
        };
        input.oninput = render;
        input.onkeydown = event => {
            if (event.key === 'Enter') find('summary')?.focus({preventScroll: true});
        };
        clear.onclick = reset;
        find('.diag-empty button').onclick = () => {
            if (!selected) return reset();
            selected = null;
            render();
            (find('summary') || input).focus({preventScroll: true});
        };
        modal.onkeydown = event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                if (input.value) reset();
                else if (selected) back.click();
                else close.click();
            } else if (event.key === 'Tab') {
                const controls = [...modal.querySelectorAll('button, input, summary')].filter(node => node.offsetWidth);
                const first = controls[0], last = controls[controls.length - 1];
                if (event.target === (event.shiftKey ? first : last)) {
                    event.preventDefault();
                    (event.shiftKey ? last : first).focus();
                }
            }
        };
        render();
        (matchMedia('(pointer: fine)').matches ? input : close).focus({preventScroll: true});
    }

    return {search, indicatorColor, open};
})();

if (typeof module !== 'undefined') module.exports = Diagnostics;
