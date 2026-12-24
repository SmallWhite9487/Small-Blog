(function (root) {
    const fields = new Set(['TITLE', 'DATE', 'TYPE', 'TAGS', 'LANG', 'SUMMARY', 'UPDATED']);

    function validateDate(value, field) {
        const valid = typeof value === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) &&
            !value.startsWith('0000-') && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
            new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
        if (!valid) throw new Error(`[HEAD] 的 ${field} 必須是有效的 YYYY-MM-DD 日期。`);
    }

    function parseArticleHead(source) {
        const match = /^(\uFEFF?\[HEAD\][^\r\n]*)(\r\n|\r|\n|$)/.exec(source);
        if (!match) return { metadata: null, header: '', body: source };
        let metadata;
        try {
            metadata = JSON.parse(match[1].replace(/^\uFEFF?\[HEAD\]/, ''));
        } catch {
            throw new Error('[HEAD] 必須包含單行 JSON 物件。');
        }
        if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
            throw new Error('[HEAD] 必須包含 JSON 物件。');
        }
        for (const [field, value] of Object.entries(metadata)) {
            if (!fields.has(field)) throw new Error(`[HEAD] 不支援欄位 ${field}。`);
            if (field === 'DATE' || field === 'UPDATED') {
                validateDate(value, field);
            } else if (field === 'TAGS') {
                if (!Array.isArray(value) || value.some(tag => typeof tag !== 'string' || !tag.trim())) {
                    throw new Error('[HEAD] 的 TAGS 必須是非空字串的陣列。');
                }
            } else if (typeof value !== 'string' || (field !== 'SUMMARY' && !value.trim())) {
                throw new Error(`[HEAD] 的 ${field} 必須是字串。`);
            } else if (field === 'LANG' && !/^[a-zA-Z]{1,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(value)) {
                throw new Error('[HEAD] 的 LANG 必須是語言代碼。');
            }
        }
        const header = match[0];
        return { metadata, header, body: source.slice(header.length) };
    }

    function applyArticleHead(post, metadata) {
        if (metadata === null) return post;
        return { ...post, title: metadata.TITLE ?? post.title, date: metadata.DATE ?? post.date, metadata };
    }

    const articleHead = { parseArticleHead, applyArticleHead };
    if (typeof module !== 'undefined' && module.exports) module.exports = articleHead;
    else root.articleHead = articleHead;
})(globalThis);
