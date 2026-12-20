// Координаты плана: x вправо, z вниз; угол 0 — лицом к экранам.
export const outline = [[516,472],[1868,472],[1868,736],[1293,736],[1293,752],[1035,752],[1035,736],[645,736],[645,615],[516,615]];
export const wallPoints = [[717,566],[760,541],[814,519],[869,500],[922,487],[975,478],[1017,474],[1291,474],[1345,481],[1394,494],[1454,512],[1512,530],[1566,550],[1610,570]];
export const names = ['Стол операторов','У стены','Инженерные станции','Общие экраны'];

// Номер для пользователя — по порядку обхода. id связывает место с исходным чертежом.
export const spots = [
    {id:48, name:'АРМ ОБС 1', code:'01CKE11', x:980, z:564, angle:0, screens:2, group:0,
     where:'Левое место за столом операторов. Справа — АРМ-1 ЭБ1.'},
    {id:46, name:'АРМ-1 ЭБ1', code:'01CKE01', x:1037, z:564, angle:0, screens:2, group:0,
     where:'Среднее место за столом операторов. Слева — АРМ ОБС 1, справа — АРМ-2 ЭБ1.'},
    {id:47, name:'АРМ-2 ЭБ1', code:'01CKE02', x:1094, z:564, angle:0, screens:2, group:0,
     where:'Крайнее правое место у центрального прохода. Слева — АРМ-1 ЭБ1.'},
    {id:49, name:'АРМ АПС', code:'00CYE19GJ001', x:676, z:713, angle:Math.PI, screens:1, group:1,
     where:'У противоположной стены, с краю у перегородки. Рядом — АРМ ЭЧСРиЗ.'},
    {id:50, name:'АРМ ЭЧСРиЗ', code:'01CKE51', x:733, z:713, angle:Math.PI, screens:1, group:1,
     aliases:['РСО ЭЧСР ЭБ1'],
     where:'Между АРМ АПС и АРМ1 ЭЧ. На плане — «РСО ЭЧСР ЭБ1», на структурной схеме — «АРМ ЭЧСРиЗ».'},
    {id:51, name:'АРМ1 ЭЧ', code:'00CKE41', x:790, z:713, angle:Math.PI, screens:2, group:1,
     where:'Крайнее место у стены со стороны прохода. Рядом — АРМ ЭЧСРиЗ.'},
    {id:80, name:'АРМ ИС', code:'00CKE01', x:535, z:507, angle:Math.PI/2, screens:1, group:2,
     aliases:['Инженерная станция'],
     where:'Стационарная инженерная станция в боковом помещении. Справа от переносной ИС, если сидеть за столом.'},
    {id:81, name:'Переносная ИС', code:'00CKE02', x:535, z:564, angle:Math.PI/2, screens:0, group:2,
     aliases:['Инженерная станция','ИСП','Ноутбук'],
     where:'Ноутбук в боковом помещении. Слева от стационарной инженерной станции, если сидеть за столом.'},
    {id:41, name:'ЭКП ЭБ1', code:'01CKE00', x:1023, z:483, angle:0, screens:2, group:3,
     aliases:['Телевизоры','Экраны','ТВ'],
     where:'Два телевизора на стене напротив стола операторов ЭБ1. Оба экрана имеют общее обозначение 01CKE00.'}
].map((spot,index) => ({...spot,number:index+1}));

const normalize = value => value.toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');
const similar = {с:'c',е:'e',к:'k',у:'y',о:'o',х:'x',а:'a'};

export function findSpots(query) {
    // «№» явно задаёт номер на схеме, а не фрагмент кода оборудования.
    if (query.trimStart().startsWith('№')) {
        const number = query.trim().slice(1).trim();
        return spots.filter(s => String(s.number) === number);
    }
    const text = normalize(query);
    if (!text) return query.trim() ? [] : spots;
    const kks = text.replace(/[секуоха]/g, c => similar[c]);
    if (/^[1-9]$/.test(text)) return spots.filter(s => String(s.number) === text);
    return spots.filter(s => [s.name, names[s.group], ...(s.aliases || [])]
        .some(t => normalize(t).includes(text)) || s.code.toLowerCase().includes(kks));
}
