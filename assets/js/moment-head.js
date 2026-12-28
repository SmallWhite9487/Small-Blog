(function (root) {
    function parseMomentHead(source) {
        const match = /^\uFEFF?\[HEAD\]([^\r\n]*)(?:\r\n|\r|\n|$)/.exec(source);
        if (!match) throw new Error('說說第一行必須包含 [HEAD]。');
        let metadata;
        try {
            metadata = JSON.parse(match[1]);
        } catch {
            throw new Error('說說 [HEAD] 必須包含單行 JSON 物件。');
        }
        if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
            throw new Error('說說 [HEAD] 必須包含 JSON 物件。');
        }
        let value = metadata.DATE;
        if (typeof value !== 'string') throw new Error('說說 DATE 必須包含日期與時區。');
        if (/^\d{4}-\d{2}-\d{2}$/.test(value) && typeof metadata.TIME === 'string') {
            const legacy = /^UTC([+-])(\d{1,2}) (\d{2})-(\d{2})-(\d{2})$/.exec(metadata.TIME);
            if (!legacy) throw new Error('說說 TIME 格式無效。');
            value += `T${legacy[3]}:${legacy[4]}:${legacy[5]}${legacy[1]}${legacy[2].padStart(2, '0')}:00`;
        }
        const date = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
        if (!date) throw new Error('說說 DATE 必須使用含時區的 ISO 8601 日期時間。');
        const [, y, m, d, h, min, s, zone, , oh, om] = date;
        const day = new Date(`${y}-${m}-${d}T00:00:00Z`);
        if (y === '0000' || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== `${y}-${m}-${d}` ||
            +h > 23 || +min > 59 || +s > 59 ||
            (zone !== 'Z' && (+oh > 14 || +om > 59 || (+oh === 14 && +om !== 0)))) {
            throw new Error('說說 DATE 日期、時間或時區無效。');
        }
        return { date: value, body: source.slice(match[0].length) };
    }

    const momentHead = { parseMomentHead };
    if (typeof module !== 'undefined' && module.exports) module.exports = momentHead;
    else root.momentHead = momentHead;
})(globalThis);
