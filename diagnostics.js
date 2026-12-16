const Diagnostics = (() => {
    function words(text) {
        return text.toLowerCase().replace(/ё/g, 'е')
            .replace(/в(?=[12](?!\d))/g, 'b')
            .replace(/\b(b|pw|mb|lk|rx|tx|rs|ld|bf|batt|rack|bus|ifm)[\s–—-]+(\d+f?)\b/g, '$1$2')
            .replace(/(\d),(\d)/g, '$1.$2')
            .replace(/\bdc\s*(5|24)\s*v\b/g, 'dc$1v')
            .replace(/(\d)\s*(?:гц|hz)/g, '$1гц')
            .replace(/редко/g, 'медленно').replace(/часто(?![а-я])/g, 'быстро')
            .replace(/не\s+(?:горит|горят|светится|светятся)/g, 'погашен')
            .replace(/горит|горят|светится|светятся/g, 'горит')
            .replace(/(?:мига|морга)(?:ет|ют|ние)/g, 'мигает')
            .replace(/(красн|зелен|желт)(?:ый|ыми?|ая|ое)/g, '$1')
            // «Не мигает» не значит «не горит». Не искать отдельное «не» в пояснении.
            .replace(/(^|[^а-я])не\s+(мигает|красн|зелен|желт)(?![а-я])/g, '$1не$2')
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

    const verbs = new Set(['горит', 'мигает', 'немигает', 'погашен']);
    const colorWords = new Map([['красн', 'red'], ['желт', 'yellow'], ['зелен', 'green']]);
    const colorTerms = new Set([...colorWords.keys()].flatMap(word => [word, 'не' + word]));

    function matchesColor(color, term) {
        // «Не зелёным» требует известного цвета свечения, а не погашенной лампы.
        if (!color || color === 'off') return false;
        const negative = term.startsWith('не');
        const expected = colorWords.get(negative ? term.slice(2) : term);
        return color.split('-').includes(expected) !== negative;
    }

    // «Мигает RUN, не горит ERR» и «RUN мигает ERR не горит» дают одни и те же пары.
    function observations(query, codes, values = verbs) {
        const pairs = [];
        for (const phrase of query.split(/[,;](?!\d)/)) {
            const parts = phrase.split('+').map(part => words(part).filter(t => codes.has(t) || values.has(t)));
            // «PF + RUN мигают зелёным» задаёт один цвет обеим лампам.
            // В «PF + зелёный RUN мигают» цвет назван до глагола и относится только к RUN.
            const actions = parts.flat().filter(t => values.has(t));
            const plural = /горят|мигают|моргают|светятся/i.exec(phrase);
            if (actions.length === 1 && plural && (values === verbs || parts.length === 1 ||
                words(phrase.slice(plural.index)).includes(actions[0]))) {
                for (const id of parts.flat().filter(t => codes.has(t))) pairs.push([id, actions[0]]);
                continue;
            }
            for (const tokens of parts) {
                for (let i = 0; i + 1 < tokens.length; i++) {
                    const a = tokens[i], b = tokens[i + 1];
                    if (codes.has(a) && values.has(b)) pairs.push([a, b]);
                    else if (values.has(a) && codes.has(b)) pairs.push([b, a]);
                    else continue;
                    i++;
                }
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
        const colors = terms.filter(term => colorTerms.has(term));
        const colorPairs = colors.length ? observations(query, codes, colorTerms) : [];
        const colorVerb = !colorPairs.length && terms.find(term => verbs.has(term));
        const results = [];
        for (const module of modules) {
            if (selected && selected !== module) continue;
            const model = labels(`${module.name} · ${module.description}`);
            const remaining = terms.filter(term => !(term === 'постоянно' && terms.includes('горит'))
                && !model.some(label => label.startsWith(term)));
            const entries = remaining.length ? module.entries.filter(entry => {
                const identifiers = labels(entry.code);
                if (entry.indicator) identifiers.push(...labels(entry.indicator));
                const state = words(entry.state);
                if (colors.length) {
                    // При «ON горит, BF мигает» зелёный относится к ON, красный — к BF.
                    // Сопутствующие лампы бывают только в подписи, а не в заголовке.
                    const lamps = entry.lights ? Object.keys(entry.lights) : entry.code.split(' + ');
                    const matches = (term, id) => lamps.some(code => {
                        if (id && !(entry.indicator ? identifiers : labels(code)).includes(id)) return false;
                        if (entry.lights && colorVerb && !words(entry.lights[code]).includes(colorVerb)) return false;
                        return matchesColor(lampColor(module, entry, code), term);
                    });
                    if (!colors.every(term => matches(term)) ||
                        !colorPairs.every(([id, term]) => matches(term, id))) return false;
                }
                if (entry.lights && pairs.length) {
                    const actual = Object.entries(entry.lights).map(([id, value]) => [words(id)[0], words(value)[0]]);
                    if (!pairs.every(([id, verb]) => actual.some(([key, value]) => key === id && value === verb))) return false;
                }
                const detail = words(`${entry.meaning} ${entry.check}`);
                return remaining.every(term => {
                    if (term.endsWith('гц')) return term === `${entry.hz}гц`;
                    if (colorTerms.has(term)) return true;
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

    function lampColor(module, entry, code) {
        return indicatorColor(entry.lights?.[code] ?? entry.state) ?? module.colors?.[entry.indicator ?? code] ?? null;
    }

    function indicatorBadges(module, entry) {
        // «+» соединяет отдельные лампы. «B1 / B2» — один вариант наблюдения для любой из шин.
        const badges = entry.code.split(' + ').map(code => {
            return {code: entry.title ?? entry.indicator ?? code, color: lampColor(module, entry, code)};
        });
        if (badges.length > 1 && badges.every(b => b.color === badges[0].color)) {
            return [{code: entry.code, color: badges[0].color}];
        }
        // Если известно только мигание, показываем импульс вместо цвета лампы.
        if (badges.length === 1 && !badges[0].color && words(entry.state).includes('мигает')) {
            badges[0].flashing = true;
        }
        return badges;
    }

    function appendCodes(label, badges, className) {
        for (const {code, color, flashing} of badges) {
            if (label.childElementCount) label.append(' + ');
            const badge = el('span', className, code);
            if (color) badge.dataset.light = color;
            if (flashing) {
                badge.classList.add('diag-activity');
                badge.prepend(icon('signal', 'diag-wave'));
            }
            label.append(badge);
        }
    }

    function card(module, entry, showModel) {
        const details = el('details', 'diag-entry');
        const summary = el('summary', 'diag-summary');
        const label = el('span', 'diag-label');
        appendCodes(label, indicatorBadges(module, entry), 'diag-id');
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
            const exact = query.toUpperCase();
            const related = [];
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
                    for (const entry of entries) {
                        const item = card(module, entry, !selected);
                        // Сначала сам индикатор SF, затем сочетания, где SF может быть погашен.
                        if (!query || entry.code.toUpperCase() === exact || entry.indicator === exact) results.append(item);
                        else related.push(item);
                    }
                }
            }
            results.append(...related);
            scroll.scrollTop = 0;
        }

        function reset() {
            input.value = '';
            render();
            input.focus({preventScroll: true});
        }

        for (const code of directory.shortcuts) {
            const button = el('button', '');
            // У многоцветных ламп (B1, PWR) без выбора состояния нет единого цвета.
            const module = directory.modules.find(m => m.entries.some(e => e.code === code));
            appendCodes(button, indicatorBadges(module ?? {}, {code, state: ''}), 'diag-quick-code');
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

    return {search, indicatorColor, indicatorBadges, open};
})();

if (typeof module !== 'undefined') module.exports = Diagnostics;
