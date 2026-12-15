const Diagnostics = (() => {
    function words(text) {
        return text.toLowerCase().replace(/ё/g, 'е')
            .replace(/в(?=[12](?!\d))/g, 'b')
            .replace(/(\d),(\d)/g, '$1.$2')
            .replace(/\bdc\s*(5|24)\s*v\b/g, 'dc$1v')
            .replace(/(\d)\s*гц/g, '$1гц')
            .replace(/не\s+(?:горит|горят|светится|светятся)/g, 'погашен')
            .replace(/горит|горят|светится|светятся/g, 'горит')
            .replace(/(?:мига|морга)(?:ет|ют|ние)/g, 'мигает')
            .replace(/(красн|зелен|желт)(?:ый|ыми?|ая|ое)/g, '$1')
            .replace(/(питани|связ|ошибк|батаре)(?:е|я|и|ь|а|у)(?![а-я])/g, '$1')
            .match(/[a-zа-я0-9]+(?:\.\d+)*(?:гц)?/g) || [];
    }

    // Маркировку вводят как с разделителями, так и слитно: IM 153-2, IM1532, DC5V.
    function labels(text) {
        return text.split(/[+/,·]/).flatMap(part => {
            const tokens = words(part);
            return [...tokens, tokens.join(''), tokens.slice(1).join('')];
        });
    }

    // В паре RUN/ERR нужно сопоставить глагол именно со своей лампой.
    function matchesState(state, terms) {
        const parts = state.split(/,\s+/).map(words);
        const verbs = ['горит', 'мигает', 'погашен'];
        return terms.every((term, i) => {
            if (!verbs.includes(term)) return true;
            const previous = terms[i - 1];
            const own = parts.find(part => part[0] === previous);
            return own ? own.includes(term) : parts.some(part => part.includes(term));
        });
    }

    function search(modules, query, selected = null) {
        const terms = words(query);
        // Точный код важнее части слова (ERR ≠ error) или упоминания в подсказке.
        const codes = new Set(modules.flatMap(m => m.entries.flatMap(e => labels(e.code)))
            .filter(label => /^[a-z][a-z0-9]*$/.test(label)));
        const results = [];
        for (const module of modules) {
            if (selected && selected !== module) continue;
            const model = labels(`${module.name} · ${module.description}`);
            const remaining = terms.filter(term => !model.some(label => label.startsWith(term)));
            const entries = remaining.length ? module.entries.filter(entry => {
                const identifiers = labels(entry.code);
                const state = words(entry.state);
                const detail = words(`${entry.meaning} ${entry.check}`);
                return remaining.every(term => {
                    if (codes.has(term)) return identifiers.includes(term) || state.includes(term);
                    if (identifiers.some(label => label.startsWith(term))) return true;
                    if (state.includes(term)) return true;
                    if (/^\d+(?:\.\d+)?(?:гц)?$/.test(term)) return false;
                    return [...state, ...detail].some(word => word.startsWith(term));
                }) && matchesState(entry.state, remaining);
            }) : module.entries;
            if (entries.length) results.push({module, entries});
        }
        return results;
    }

    return {search};
})();

if (typeof module !== 'undefined') module.exports = Diagnostics;
