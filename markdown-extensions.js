function utcDate(year, month, day) {
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return date;
}

function timeCounter(dateString, unit) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
    if (!match || !['y', 'm', 'd'].includes(unit)) {
        throw new Error('日期或單位格式無效');
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const target = utcDate(year, month, day);
    if (year === 0 || target.getUTCFullYear() !== year ||
        target.getUTCMonth() !== month - 1 || target.getUTCDate() !== day) {
        throw new Error('日期無效');
    }

    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric'
    }).formatToParts(new Date());
    const values = {};
    parts.forEach(part => { values[part.type] = Number(part.value); });
    const today = utcDate(values.year, values.month, values.day);
    const start = target <= today ? target : today;
    const end = target <= today ? today : target;

    if (unit === 'd') return (end - start) / 86400000;

    let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12
        + end.getUTCMonth() - start.getUTCMonth();
    const lastDay = utcDate(end.getUTCFullYear(), end.getUTCMonth() + 2, 0).getUTCDate();
    if (end.getUTCDate() < Math.min(start.getUTCDate(), lastDay)) months--;
    return unit === 'y' ? Math.floor(months / 12) : months;
}

function escapeMarkdownText(text) {
    return text.replace(/[&<>]/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;'
    })[character]);
}

function escapeHtmlAttribute(value) {
    return value.replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

const COMMAND_NAMES = ['secret', 'hide', 'link', 'url', 'pronouns', 'ruby', 'time_counter', 'time'];
const COMMAND_ALIASES = {
    secret: ['secret', 'hide'],
    link: ['link', 'url'],
    pronouns: ['pronouns', 'ruby'],
    time_counter: ['time_counter', 'time']
};
const MAX_COMMAND_DEPTH = 10;

function findCommandStart(source, names) {
    let start = -1;
    for (const name of names) {
        const index = source.indexOf(`c_${name}(`);
        if (index !== -1 && (start === -1 || index < start)) start = index;
    }
    return start === -1 ? undefined : start;
}

function parseCommand(source, names, depth = 0) {
    for (const name of names) {
        const command = parseTwoArgumentCommand(source, name, depth);
        if (command) return command;
    }
    return null;
}

function parseTwoArgumentCommand(source, name, depth = 0) {
    const command = parseCommandArguments(source, name, 2, depth);
    return command && { raw: command.raw, first: command.args[0], second: command.args[1] };
}

function readQuotedArgument(source, index, depth) {
    if (source[index++] !== '"') return null;
    let value = '';
    while (index < source.length) {
        if (source[index] === '"') return { value, end: index + 1 };
        if (source[index] === '\\') {
            const escape = /^\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})/.exec(source.slice(index));
            if (!escape) return null;
            value += JSON.parse(`"${escape[0]}"`);
            index += escape[0].length;
            continue;
        }
        const nested = parseNestedCommand(source.slice(index), depth + 1);
        if (nested) {
            value += nested.raw;
            index += nested.raw.length;
        } else {
            if (source[index] === '\n' || source[index] === '\r') return null;
            value += source[index++];
        }
    }
    return null;
}

function parseCommandArguments(source, name, argumentCount, depth = 0) {
    const prefix = `c_${name}(`;
    if (!source.startsWith(prefix)) return null;
    if (depth >= MAX_COMMAND_DEPTH) throw new Error('指令嵌套層數過多');
    let index = prefix.length;
    function skipSpaces() {
        while (index < source.length && /\s/.test(source[index])) index++;
    }
    const args = [];
    for (let argument = 0; argument < argumentCount; argument++) {
        skipSpaces();
        if (argument > 0) {
            if (source[index++] !== ',') return null;
            skipSpaces();
        }
        let value;
        if (name === 'mini_view_card' && argument === 1 && source[index] !== '"') {
            const number = /^-?\d+(?:\.\d+)?/.exec(source.slice(index));
            if (!number) return null;
            value = number[0];
            index += value.length;
        } else {
            const argument = readQuotedArgument(source, index, depth);
            if (!argument) return null;
            value = argument.value;
            index = argument.end;
        }
        args.push(value);
    }
    skipSpaces();
    if (source[index++] !== ')') return null;
    return { raw: source.slice(0, index), args };
}

function parseMiniViewCard(source) {
    const command = parseCommandArguments(source, 'mini_view_card', 4);
    return command && { type: 'miniViewCard', ...command };
}

function parseImages(source) {
    const opening = /^c_images\(\s*/.exec(source);
    if (!opening) return null;
    let index = opening[0].length;
    const args = [];
    function skipSpaces() {
        while (index < source.length && /\s/.test(source[index])) index++;
    }
    while (index < source.length) {
        const paired = source[index] === '[';
        if (paired) {
            index++;
            skipSpaces();
        }
        const path = readQuotedArgument(source, index, 0);
        if (!path || !path.value.trim()) return null;
        index = path.end;
        skipSpaces();
        let comment = '';
        if (paired) {
            if (source[index++] !== ',') return null;
            skipSpaces();
            const value = readQuotedArgument(source, index, 0);
            if (!value) return null;
            comment = value.value;
            index = value.end;
            skipSpaces();
            if (source[index++] !== ']') return null;
            skipSpaces();
        }
        args.push([path.value, comment]);
        if (source[index] === ')') {
            return { type: 'images', raw: source.slice(0, index + 1), args };
        }
        if (source[index++] !== ',') return null;
        skipSpaces();
    }
    return null;
}

function parseSortEntries(source, readEntry) {
    const entries = [];
    let index = 0;
    while (index < source.length) {
        index += /^\s*/.exec(source.slice(index))[0].length;
        if (source[index] === ')' && entries.length) return { entries, end: index + 1 };
        const entry = readEntry(source.slice(index));
        if (!entry) return null;
        entries.push(entry);
        index += entry.raw.length;
        index += /^\s*/.exec(source.slice(index))[0].length;
        if (source[index] === ')') return { entries, end: index + 1 };
        if (source[index++] !== ',') return null;
    }
    return null;
}

function parseMiniViewSeries(source) {
    const opening = /^c_series\(\s*/.exec(source);
    if (!opening) return null;
    const title = readQuotedArgument(source, opening[0].length, 0);
    if (!title || !title.value.trim()) return null;
    const separator = /^\s*,/.exec(source.slice(title.end));
    if (!separator) return null;
    const start = title.end + separator[0].length;
    const cards = parseSortEntries(source.slice(start), parseMiniViewCard);
    if (!cards) return null;
    return { type: 'miniViewSeries', title: title.value, cards: cards.entries, raw: source.slice(0, start + cards.end) };
}

function parseNestedCommand(source, depth) {
    return parseCommandArguments(source, 'mini_view_card', 4, depth)
        || parseCommandArguments(source, 'state', 4, depth)
        || parseCommandArguments(source, 'GHstars', 1, depth)
        || parseCommand(source, COMMAND_NAMES, depth);
}

function githubRepositoryPath(address) {
    let url;
    try {
        url = new URL(address);
    } catch {
        throw new Error('請輸入完整的 GitHub 倉庫網址。');
    }
    const path = /^\/([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\/([a-z0-9_.-]+)\/?$/i.exec(url.pathname);
    if (url.protocol !== 'https:' || !['github.com', 'www.github.com'].includes(url.hostname) ||
        url.username || url.password || url.port || !path) {
        throw new Error('請輸入有效的 GitHub 倉庫網址。');
    }
    return `${path[1]}/${path[2]}`;
}

function parseTextDivider(source) {
    if (!source.startsWith('[--')) return null;
    let depth = 1;
    for (let index = 3; index < source.length;) {
        if (source[index] === '\n' || source[index] === '\r') return null;
        if (source[index] === '\\' && index + 1 < source.length) {
            index += 2;
            continue;
        }
        const command = parseNestedCommand(source.slice(index));
        if (command) {
            index += command.raw.length;
        } else if (source.startsWith('[--', index)) {
            if (++depth >= MAX_COMMAND_DEPTH) throw new Error('指令嵌套層數過多');
            index += 3;
        } else if (source.startsWith('--]', index)) {
            if (--depth === 0) return { raw: source.slice(0, index + 3), text: source.slice(3, index) };
            index += 3;
        } else {
            index++;
        }
    }
    return null;
}

function renderTextDivider(html) {
    return `<span class="text-divider"><span class="text-divider-label">${html}</span></span>`;
}

function parseSecret(source, depth = 0) {
    const command = parseCommand(source, COMMAND_ALIASES.secret, depth);
    return command && {
        type: 'secret',
        raw: command.raw,
        normal: command.first,
        secret: command.second
    };
}

let secretRenderDepth = 0;
function renderSecretText(text, allowLinks = true) {
    if (secretRenderDepth >= MAX_COMMAND_DEPTH) throw new Error('指令嵌套層數過多');
    secretRenderDepth++;
    try {
        let result = '';
        let index = 0;
        const pattern = allowLinks
            ? /c_(?:pronouns|ruby|time_counter|time|link|url|secret|hide|mini_view_card|state|GHstars)\(|\[--/g
            : /c_(?:pronouns|ruby|time_counter|time|secret|hide|state|GHstars)\(|\[--/g;
        let match;
        while ((match = pattern.exec(text))) {
            const remaining = text.slice(match.index);
            const divider = parseTextDivider(remaining);
            const command = divider || parseNestedCommand(remaining);
            if (!command) continue;
            result += escapeMarkdownText(text.slice(index, match.index));
            result += divider ? renderTextDivider(renderSecretText(divider.text, allowLinks))
                : marked.parseInline(command.raw);
            index = match.index + command.raw.length;
            pattern.lastIndex = index;
        }
        return result + escapeMarkdownText(text.slice(index));
    } finally {
        secretRenderDepth--;
    }
}

if (window.marked) {
    marked.use({
        extensions: [{
            // c_sort_helper 以逗號分隔卡片或 c_series("系列名", 卡片, 卡片)，末尾逗號可省略。
            name: 'sortHelper',
            level: 'block',
            start(source) {
                return source.search(/^ {0,3}c_sort_helper\([ \t]*\n/m);
            },
            tokenizer(source) {
                const opening = /^ {0,3}c_sort_helper\([ \t]*\n/.exec(source);
                if (!opening) return;
                const list = parseSortEntries(source.slice(opening[0].length), text =>
                    parseMiniViewCard(text) || parseMiniViewSeries(text));
                const end = list && opening[0].length + list.end;
                const lineEnd = list && /^[ \t]*(?:\n|$)/.exec(source.slice(end));
                if (!lineEnd) {
                    console.error('排序區塊格式無效：請用英文逗號分隔卡片或系列，並確認括號完整。');
                    return;
                }
                return { type: 'sortHelper', raw: source.slice(0, end + lineEnd[0].length), entries: list.entries };
            },
            renderer(token) {
                const entries = token.entries.map(entry => entry.type === 'miniViewSeries'
                    ? `<section class="mini-view-series"><h3 class="mini-view-series-title">${renderSecretText(entry.title)}</h3>` +
                        `<div class="mini-view-series-list">${this.parser.parseInline(entry.cards)}</div></section>`
                    : this.parser.parseInline([entry])).join('');
                return `<div class="mini-view-sort"><div class="mini-view-sort-list">${entries}</div></div>\n`;
            }
        }, {
            // [--文字--] 生成可包含行內語法的置中分隔線。
            name: 'textDivider',
            level: 'inline',
            start(source) {
                return source.indexOf('[--');
            },
            tokenizer(source) {
                const divider = parseTextDivider(source);
                if (divider) return { type: 'textDivider', ...divider, tokens: this.lexer.inlineTokens(divider.text) };
            },
            renderer(token) {
                return renderTextDivider(this.parser.parseInline(token.tokens));
            }
        }, {
            // [PlaceHolder] 在正文保留一個字寬；作為連結標籤時由 Markdown 處理。
            name: 'placeholder',
            level: 'inline',
            start(source) {
                return source.indexOf('[PlaceHolder]');
            },
            tokenizer(source) {
                const match = /^\[PlaceHolder\](?![(\[])/.exec(source);
                if (match) return { type: 'placeholder', raw: match[0] };
            },
            renderer() {
                return '<span class="markdown-placeholder" aria-hidden="true"></span>';
            }
        }, {
            // c_images(["照片路徑", "留言"], ...) 依順序堆疊照片。
            name: 'images',
            level: 'inline',
            start(source) {
                return source.indexOf('c_images(');
            },
            tokenizer(source) {
                return parseImages(source) || undefined;
            },
            renderer(token) {
                const direction = Math.random() < 0.5 ? -1 : 1;
                const angles = token.args.map((_, index) => {
                    if (token.args.length === 1) return -15 + Math.random() * 30;
                    if (index === 0) return -0.5 + Math.random();
                    const magnitude = 1 + (index - 0.8 + Math.random() * 0.6) * 14 / (token.args.length - 1);
                    return direction * (index % 2 ? 1 : -1) * magnitude;
                });
                const images = token.args.map(([path, comment], index) => {
                    const renderedComment = renderSecretText(comment);
                    const label = document.createElement('template');
                    label.innerHTML = renderedComment;
                    label.content.querySelectorAll('rt, rp').forEach(annotation => annotation.remove());
                    const text = label.content.textContent;
                    return `<span class="c-images-item" style="--image-angle:${angles[index]}deg;--image-layer:${token.args.length - index}">` +
                        `<button type="button" class="c-images-trigger" aria-haspopup="dialog" ` +
                        `aria-label="${escapeHtmlAttribute(`查看照片 ${index + 1}${text ? `：${text}` : ''}`)}">` +
                        `<img src="${escapeHtmlAttribute(path)}" alt="照片 ${index + 1}" loading="lazy"></button>` +
                        `<span class="c-images-comment" aria-hidden="true">${renderedComment}</span></span>`;
                }).join('');
                const controls = token.args.length > 1
                    ? '<button type="button" class="c-images-nav c-images-prev" aria-label="上一張照片"></button>' +
                      '<button type="button" class="c-images-nav c-images-next" aria-label="下一張照片"></button>' +
                      `<span class="c-images-status" role="status">照片 1 / ${token.args.length}</span>`
                    : '';
                return `<span class="c-images">${images}${controls}</span>`;
            }
        }, {
            // c_mini_view_card("標題", 4.5, "評論", "海報 URL"); 標題和評論可嵌套 c_ruby，評分也可加雙引號。
            name: 'miniViewCard',
            level: 'inline',
            start(source) {
                return source.indexOf('c_mini_view_card(');
            },
            tokenizer(source) {
                return parseMiniViewCard(source) || undefined;
            },
            renderer(token) {
                const [title, ratingText, comment, poster] = token.args;
                const rating = Number(ratingText);
                if (!/^\d+(?:\.\d+)?$/.test(ratingText) ||
                    !Number.isFinite(rating) || rating < 1 || rating > 5) {
                    console.error('評分卡分數無效:', ratingText);
                    return '<span role="alert">[評分無效：請輸入 1.0–5.0]</span>';
                }
                const stars = '&#9733;&#9733;&#9733;&#9733;&#9733;';
                const ratingLabel = Number.isInteger(rating) ? rating.toFixed(1) : String(rating);
                const renderedTitle = renderSecretText(title);
                const posterTitle = document.createElement('template');
                posterTitle.innerHTML = renderedTitle;
                posterTitle.content.querySelectorAll('rt, rp').forEach(annotation => annotation.remove());
                return `<span class="mini-view-card" data-rating="${rating}">` +
                    `<img class="mini-view-poster" src="${escapeHtmlAttribute(poster)}" alt="${escapeHtmlAttribute(posterTitle.content.textContent)} 海報" loading="lazy">` +
                    `<span class="mini-view-details">` +
                    `<strong class="mini-view-title">${renderedTitle}</strong>` +
                    `<span class="mini-view-rating" role="img" aria-label="評分：${rating} / 5">` +
                    `<span class="mini-view-stars" aria-hidden="true">${stars}<span class="mini-view-stars-fill" style="width:${rating * 20}%">${stars}</span></span>` +
                    `<span aria-hidden="true">${ratingLabel} / 5</span></span>` +
                    `<span class="mini-view-comment">${renderSecretText(comment)}</span>` +
                    `</span></span>`;
            }
        }, {
            // c_state("網址", "在線文字", "離線文字", "r/l")；r 表示文字在圓點右側。
            name: 'state',
            level: 'inline',
            start(source) {
                return source.indexOf('c_state(');
            },
            tokenizer(source) {
                const command = parseCommandArguments(source, 'state', 4);
                if (command) return { type: 'state', ...command };
            },
            renderer(token) {
                const [url, online, offline, position] = token.args;
                if (!['r', 'l'].includes(position)) {
                    console.error('狀態指令位置無效：', position);
                    return '<span role="alert">[狀態位置無效：請使用 r 或 l]</span>';
                }
                return `<span class="c-state c-state-${position}" data-state-url="${escapeHtmlAttribute(url)}" ` +
                    `data-state-online="${escapeHtmlAttribute(online)}" data-state-offline="${escapeHtmlAttribute(offline)}" ` +
                    `title="${escapeHtmlAttribute(url)}" tabindex="0" role="status">` +
                    '<span class="c-state-dot" aria-hidden="true">⬤⠀</span>' +
                    '<span class="c-state-text">檢查中…</span></span>';
            }
        }, {
            // c_GHstars("GitHub 倉庫網址") 顯示公開倉庫的星數。
            name: 'githubStars',
            level: 'inline',
            start(source) {
                return source.indexOf('c_GHstars(');
            },
            tokenizer(source) {
                const command = parseCommandArguments(source, 'GHstars', 1);
                if (command) return { type: 'githubStars', ...command };
            },
            renderer(token) {
                return `<span class="c-gh-stars" data-gh-repo="${escapeHtmlAttribute(token.args[0])}" role="status">✪ 少女祈祷中…</span>`;
            }
        }, {
            name: 'customLink',
            level: 'inline',
            start(source) {
                return findCommandStart(source, COMMAND_ALIASES.link);
            },
            tokenizer(source) {
                const command = parseCommand(source, COMMAND_ALIASES.link);
                if (command) {
                    return {
                        type: 'customLink',
                        raw: command.raw,
                        text: command.first,
                        url: command.second
                    };
                }
            },
            renderer(token) {
                return `<a class="c-link" href="${escapeHtmlAttribute(token.url)}">${renderSecretText(token.text, false)}</a>`;
            }
        }, {
            name: 'pronouns',
            level: 'inline',
            start(source) {
                return findCommandStart(source, COMMAND_ALIASES.pronouns);
            },
            tokenizer(source) {
                const command = parseCommand(source, COMMAND_ALIASES.pronouns);
                if (command) {
                    return {
                        type: 'pronouns',
                        raw: command.raw,
                        base: command.first,
                        reading: command.second
                    };
                }
            },
            renderer(token) {
                return `<ruby>${escapeMarkdownText(token.base)}<rt>${escapeMarkdownText(token.reading)}</rt></ruby>`;
            }
        }, {
            name: 'secret',
            level: 'inline',
            start(source) {
                return findCommandStart(source, COMMAND_ALIASES.secret);
            },
            tokenizer(source) {
                return parseSecret(source) || undefined;
            },
            renderer(token) {
                return renderSecretText(secretMode ? token.secret : token.normal);
            }
        }, {
            name: 'timeCounter',
            level: 'inline',
            start(source) {
                return findCommandStart(source, COMMAND_ALIASES.time_counter);
            },
            tokenizer(source) {
                const command = parseCommand(source, COMMAND_ALIASES.time_counter);
                if (command) return {
                    type: 'timeCounter',
                    raw: command.raw,
                    date: command.first,
                    unit: command.second
                };
            },
            renderer(token) {
                try {
                    return String(timeCounter(token.date, token.unit));
                } catch (error) {
                    console.error('日期計算失敗:', error);
                    return '[日期或單位無效]';
                }
            }
        }]
    });
    window.markdownExtensionsReady = true;
}
