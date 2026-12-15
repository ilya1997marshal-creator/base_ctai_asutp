// ЭБ1: в скрипте только логика. Пакет с проектными данными выбирают на устройстве.
const KksDirectory = (() => {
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

        const result = rows.map(cells => {
            check(Array.isArray(cells) && cells.length === 16 &&
                cells.slice(2).every(v => typeof v === 'string' && v.length <= 1024));
            const [id, page, number, kks, name, type, kind, unit, min, max, nominal, l3, l1, h1, h3, note] = cells;
            const source = sources[id];
            check(Number.isInteger(id) && source && Number.isInteger(page) && page > 0 && page <= source.pages);
            check(/^\d+$/.test(number) && /^[A-ZА-Я0-9_]+$/i.test(kks) && keyOf(kks) && name.trim());
            check(type === 'AI' || type === 'DI');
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
            !row.unit || /^(?:-+)$|[*\n]/.test(row.unit)) return null;
        const values = [row.min, row.max];
        if (!values.every(s => /^[+-]?\d+(?:[.,]\d+)?$/.test(s))) return null;
        const [min, max] = values.map(s => Number(s.replace(',', '.')));
        return Number.isFinite(min) && Number.isFinite(max) && min < max ? {min, max, unit: row.unit} : null;
    }

    return {prepare, search, scale};
})();

if (typeof module !== 'undefined') module.exports = KksDirectory;
