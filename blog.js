const list = document.getElementById('blog-list');
const reader = document.getElementById('article-reader');
const content = document.getElementById('article-content');
const backButton = document.getElementById('back-to-list');
const furiganaToggle = document.getElementById('show-furigana');
const preferenceStatus = document.getElementById('reading-preference-status');
const articleToc = document.getElementById('article-toc');
const articleTocList = document.getElementById('article-toc-list');
const posterPreview = document.getElementById('poster-preview');
const posterPreviewImage = document.getElementById('poster-preview-image');
const miniViewModal = document.getElementById('mini-view-modal');
const miniViewModalPoster = document.getElementById('mini-view-modal-poster');
const miniViewModalTitle = document.getElementById('mini-view-modal-title');
const miniViewModalRating = document.getElementById('mini-view-modal-rating');
const miniViewModalComment = document.getElementById('mini-view-modal-comment');
const mobileReviewLayout = matchMedia('(max-width: 700px), (max-width: 960px) and (hover: none) and (pointer: coarse)');
const furiganaPreferenceKey = 'furigana-mode';
const legacyFuriganaPreferenceKey = 'show-furigana';
const furiganaModes = ['off', 'focus', 'on'];
let furiganaMode = 'off';
let furiganaFocusPoint = null;
let furiganaFocusFrame = null;
let currentRequest;
let currentRequestPost;
let lastLink;
let currentArticle;
let articlePosts = [];
const articleCards = new Map();
const cardPreviews = new Map();

function reportPreferenceError(error) {
    console.error('假名顯示設定無法儲存或讀取:', error);
    preferenceStatus.textContent = '無法讀取或儲存假名設定，本次選擇僅在此頁面生效。';
    preferenceStatus.hidden = false;
}

try {
    const preference = localStorage.getItem(furiganaPreferenceKey);
    if (furiganaModes.includes(preference)) {
        furiganaMode = preference;
    } else {
        const legacyPreference = localStorage.getItem(legacyFuriganaPreferenceKey);
        if (legacyPreference === 'true') furiganaMode = 'on';
        if (legacyPreference === 'false') furiganaMode = 'off';
    }
} catch (error) {
    reportPreferenceError(error);
}

function clearFuriganaFocus() {
    furiganaFocusPoint = null;
    if (furiganaFocusFrame !== null) {
        cancelAnimationFrame(furiganaFocusFrame);
        furiganaFocusFrame = null;
    }
    [content, miniViewModal].forEach(root => root.querySelectorAll('rt, rp').forEach(annotation => {
        annotation.style.removeProperty('--furigana-focus-x');
        annotation.style.removeProperty('--furigana-focus-y');
    }));
}

function updateFuriganaFocus() {
    furiganaFocusFrame = null;
    if (furiganaMode !== 'focus' || !furiganaFocusPoint) return;
    const root = miniViewModal.open ? miniViewModal : content;
    const annotations = Array.from(root.querySelectorAll('rt, rp'));
    const bounds = annotations.map(annotation => annotation.getBoundingClientRect());
    annotations.forEach((annotation, index) => {
        annotation.style.setProperty(
            '--furigana-focus-x',
            `${furiganaFocusPoint.x - bounds[index].left}px`
        );
        annotation.style.setProperty(
            '--furigana-focus-y',
            `${furiganaFocusPoint.y - bounds[index].top}px`
        );
    });
}

function scheduleFuriganaFocus() {
    if (furiganaMode === 'focus' && furiganaFocusPoint && furiganaFocusFrame === null) {
        furiganaFocusFrame = requestAnimationFrame(updateFuriganaFocus);
    }
}

function setFuriganaFocusPoint(x, y) {
    if (furiganaMode !== 'focus') return;
    furiganaFocusPoint = { x, y };
    scheduleFuriganaFocus();
}

function updateFurigana() {
    for (const root of [content, miniViewModal]) {
        root.classList.toggle('hide-furigana', furiganaMode === 'off');
        root.classList.toggle('focus-furigana', furiganaMode === 'focus');
    }
    furiganaToggle.setAttribute('aria-pressed',
        furiganaMode === 'focus' ? 'mixed' : String(furiganaMode === 'on'));
    furiganaToggle.textContent = {
        off: '顯示假名：關閉',
        focus: '顯示假名：焦點',
        on: '顯示假名：開啟'
    }[furiganaMode];
    clearFuriganaFocus();
}
updateFurigana();

furiganaToggle.addEventListener('click', () => {
    furiganaMode = furiganaModes[(furiganaModes.indexOf(furiganaMode) + 1) % furiganaModes.length];
    updateFurigana();
    try {
        localStorage.setItem(furiganaPreferenceKey, furiganaMode);
        preferenceStatus.hidden = true;
    } catch (error) {
        reportPreferenceError(error);
    }
});

for (const root of [content, miniViewModal]) {
    root.addEventListener('pointermove', event => {
        setFuriganaFocusPoint(event.clientX, event.clientY);
    });
    root.addEventListener('pointerleave', () => {
        if (!root.contains(document.activeElement)) clearFuriganaFocus();
    });
    root.addEventListener('focusin', event => {
        if (!(event.target instanceof Element)) return;
        const bounds = event.target.getBoundingClientRect();
        setFuriganaFocusPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    });
    root.addEventListener('focusout', event => {
        if (!event.relatedTarget || !root.contains(event.relatedTarget)) clearFuriganaFocus();
    });
}
miniViewModalComment.addEventListener('scroll', scheduleFuriganaFocus, { passive: true });
window.addEventListener('scroll', scheduleFuriganaFocus, { passive: true });
window.addEventListener('resize', scheduleFuriganaFocus);

function articleUrl(file) {
    return file.split('/').map(encodeURIComponent).join('/');
}

function articleTags(file) {
    let name = file.split('/').pop();
    let priority = 0;
    let secret = false;
    let match;
    while ((match = /^\[(T[1-3]?|S)\]/.exec(name))) {
        if (match[1] === 'S') {
            secret = true;
        } else {
            const level = match[1] === 'T' ? 1 : Number(match[1].slice(1));
            priority = Math.max(priority, 4 - level);
        }
        name = name.slice(match[0].length);
    }
    return { name, priority, secret };
}

function articleHtml(post, source) {
    if (!window.DOMPurify || (!post.file.toLowerCase().endsWith('.html') &&
        (!window.marked || !window.markdownExtensionsReady))) {
        throw new Error('文章解析工具載入失敗');
    }
    const html = post.file.toLowerCase().endsWith('.html') ? source : marked.parse(source);
    return DOMPurify.sanitize(html);
}

function disableExcerptTabStops(root) {
    root.querySelectorAll('a, button, input, select, textarea, .c-state').forEach(element => {
        element.tabIndex = -1;
    });
}

function initializeStateIndicators(root, updateIndicator = (indicator, update) => update(), post) {
    root.querySelectorAll('.c-state[data-state-url]').forEach(indicator => {
        if (indicator.dataset.stateStarted) return;
        if (post) indicator.dataset.stateArticle = post.file;
        indicator.dataset.stateStarted = 'true';
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const label = indicator.querySelector('.c-state-text');
        async function check() {
            let online = false;
            try {
                if (indicator.dataset.stateUrl === 'localhost') {
                    await Promise.resolve();
                } else {
                    const url = new URL(indicator.dataset.stateUrl);
                    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
                        throw new Error('狀態網址必須是 HTTP(S) 網址且不能包含使用者憑證。');
                    }
                    const response = await fetch(url.href, {
                        signal: controller.signal, credentials: 'omit', cache: 'no-store', redirect: 'error'
                    });
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    const data = await response.json();
                    if (!data || data.status !== 'ok') throw new Error('健康檢查未回傳 status: ok。');
                }
                online = true;
            } catch (error) {
                console.warn('狀態檢查失敗：', indicator.dataset.stateUrl, error);
                if (error instanceof TypeError) {
                    console.warn('請確認狀態網址有效、網路可用，且 API 允許目前網頁的 CORS 來源。');
                }
            } finally {
                clearTimeout(timer);
            }
            if (!indicator.isConnected) return;
            updateIndicator(indicator, () => {
                indicator.classList.add(online ? 'c-state-online' : 'c-state-offline');
                try {
                    const text = online ? indicator.dataset.stateOnline : indicator.dataset.stateOffline;
                    label.innerHTML = DOMPurify.sanitize(renderSecretText(text, !indicator.closest('a')));
                    const article = indicator.dataset.stateArticle && { file: indicator.dataset.stateArticle };
                    if (article) resolveArticleUrls(label, article);
                    if (indicator.closest('.article-excerpt')) disableExcerptTabStops(label);
                    initializeStateIndicators(label, updateIndicator, article);
                } catch (error) {
                    console.error('狀態文字渲染失敗：', error);
                    label.textContent = '[狀態文字無法顯示]';
                }
            });
        }
        check();
    });
}

function articleText(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const blocks = /^(ADDRESS|ARTICLE|BLOCKQUOTE|BR|DIV|H[1-6]|HR|LI|P|PRE|SECTION|TABLE|TD|TH|TR)$/;
    function textOf(node) {
        if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
        if (node.nodeType === Node.ELEMENT_NODE && /^(RT|RP)$/.test(node.tagName)) return '';
        const text = Array.from(node.childNodes, textOf).join('');
        return node.nodeType === Node.ELEMENT_NODE && blocks.test(node.tagName)
            ? ` ${text} `
            : text;
    }
    return textOf(template.content).replace(/\s+/g, ' ').trim();
}

function markdownPreview(source) {
    const tokens = marked.lexer(source);
    let excerpt = '';
    let lineCount = 0;
    let truncated = false;
    for (const token of tokens) {
        if (token.type === 'heading') continue;
        const raw = token.type === 'sortHelper'
            ? token.entries.flatMap(entry => entry.type === 'miniViewSeries' ? entry.cards : [entry])
                .map(card => `${card.raw.replace(/\r?\n[ \t]*/g, ' ')}\n`).join('')
            : token.raw;
        const lines = raw.match(/[^\n]*\n|[^\n]+$/g) || [];
        const containerLine = line => line.replace(/^(?:(?: {0,3}> ?)|(?: {0,3}(?:[-+*]|\d+[.)])\s+))*/, '');
        let fence = null;
        for (let index = 0; index < lines.length; index++) {
            const line = lines[index];
            const nested = token.type === 'blockquote' || token.type === 'list';
            const text = nested ? containerLine(line) : line;
            if (nested) {
                const marker = /^ {0,3}(`{3,}|~{3,})/.exec(text);
                if (marker && !fence) {
                    fence = marker[1];
                } else if (marker && fence && marker[1][0] === fence[0] && marker[1].length >= fence.length) {
                    fence = null;
                } else if (!fence) {
                    if (/^ {0,3}#{1,6}(?:\s|$)/.test(text)) continue;
                    if (text.trim() && index + 1 < lines.length &&
                        /^ {0,3}(?:=+|-+)\s*$/.test(containerLine(lines[index + 1]))) {
                        index++;
                        continue;
                    }
                }
            }
            if (text.trim()) lineCount++;
            if (lineCount > 3) {
                truncated = true;
                break;
            }
            if (lineCount < 3 || text.trim()) excerpt += line;
        }
        if (truncated) break;
    }

    const lexer = new marked.Lexer();
    lexer.tokens.links = tokens.links;
    const template = document.createElement('template');
    template.innerHTML = DOMPurify.sanitize(marked.parser(lexer.lex(excerpt)));
    template.content.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(heading => heading.remove());
    return { html: template.innerHTML, truncated };
}

function updateHtmlPreviewOverflow() {
    list.querySelectorAll('.html-excerpt').forEach(excerpt => {
        excerpt.classList.toggle('is-truncated', excerpt.scrollHeight > excerpt.clientHeight + 1);
    });
}

function resolveArticleUrls(container, post) {
    const url = new URL(articleUrl(post.file), document.baseURI);
    container.querySelectorAll('[href], [src]').forEach(element => {
        const attribute = element.hasAttribute('href') ? 'href' : 'src';
        const value = element.getAttribute(attribute);
        if (value && !value.startsWith('#')) {
            element.setAttribute(attribute, new URL(value, url).href);
        }
    });
}

function openMiniViewModal(card, trigger) {
    const poster = card.querySelector('.mini-view-poster[src]:not([src=""])');
    const title = card.querySelector('.mini-view-title');
    const rating = card.querySelector('.mini-view-rating');
    const comment = card.querySelector('.mini-view-comment');
    if (!title || !rating || !comment) {
        console.error('作品詳情缺少標題、評分或評論。', card);
        return;
    }
    if (poster) {
        miniViewModalPoster.alt = poster.alt;
        miniViewModalPoster.src = poster.currentSrc || poster.src;
    } else {
        miniViewModalPoster.removeAttribute('src');
    }
    miniViewModalPoster.hidden = !poster;
    miniViewModalTitle.replaceChildren(...title.cloneNode(true).childNodes);
    miniViewModalRating.replaceChildren(rating.cloneNode(true));
    miniViewModalComment.replaceChildren(...comment.cloneNode(true).childNodes);
    miniViewModal.querySelectorAll('.c-state:not(.c-state-online):not(.c-state-offline)').forEach(indicator => {
        delete indicator.dataset.stateStarted;
    });
    initializeStateIndicators(miniViewModal);
    if (!trigger) card.tabIndex = -1;
    (trigger || card).focus({ preventScroll: true });
    miniViewModal.showModal();
    miniViewModalComment.scrollTop = 0;
}

function updatePosterPreviewLabels() {
    content.querySelectorAll('.mini-view-poster-trigger').forEach(trigger => {
        const poster = trigger.querySelector('.mini-view-poster');
        const title = trigger.closest('.mini-view-card').querySelector('.mini-view-title');
        const label = mobileReviewLayout.matches && title
            ? `查看${plainArticleTitle(title)}詳情`
            : `放大${poster.alt}`;
        trigger.setAttribute('aria-label', label);
    });
}

function enablePosterPreview() {
    content.querySelectorAll('.mini-view-card > img.mini-view-poster[src]:not([src=""])').forEach(poster => {
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'mini-view-poster-trigger';
        trigger.setAttribute('aria-haspopup', 'dialog');
        poster.before(trigger);
        trigger.appendChild(poster);
        trigger.addEventListener('click', event => {
            event.preventDefault();
            if (mobileReviewLayout.matches) {
                openMiniViewModal(trigger.closest('.mini-view-card'), trigger);
                return;
            }
            trigger.focus({ preventScroll: true });
            posterPreviewImage.alt = poster.alt;
            posterPreviewImage.src = poster.currentSrc || poster.src;
            posterPreview.showModal();
        });
    });
    updatePosterPreviewLabels();
}

mobileReviewLayout.addEventListener('change', updatePosterPreviewLabels);
content.addEventListener('click', event => {
    if (!mobileReviewLayout.matches || event.defaultPrevented || !(event.target instanceof Element)) return;
    const card = event.target.closest('.mini-view-card');
    if (!card || event.target.closest('a, button, input, select, textarea, summary')) return;
    if (window.getSelection()?.isCollapsed === false) return;
    openMiniViewModal(card, card.querySelector('.mini-view-poster-trigger'));
});

for (const dialog of [posterPreview, miniViewModal]) {
    dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
    });
}
posterPreview.addEventListener('close', () => {
    if (!posterPreview.open) posterPreviewImage.removeAttribute('src');
});
miniViewModal.addEventListener('close', () => {
    if (miniViewModal.open) return;
    miniViewModalPoster.removeAttribute('src');
    miniViewModalTitle.replaceChildren();
    miniViewModalRating.replaceChildren();
    miniViewModalComment.replaceChildren();
});

function clearArticleToc() {
    articleToc.hidden = true;
    articleTocList.replaceChildren();
}

function renderMarkdownArticle(source) {
    if (!window.DOMPurify || !window.marked || !window.markdownExtensionsReady) {
        throw new Error('文章解析工具載入失敗');
    }
    const tokens = marked.lexer(source.replace(/\r\n?|\n/g, '\n'));
    for (const token of tokens) {
        if (token.type === 'heading' && token.depth <= 3 &&
            /^ {0,3}#{1,3}(?:[ \t]|$)/.test(token.raw)) {
            token.tokens.push({
                type: 'html',
                raw: '',
                text: '<span data-toc-heading></span>'
            });
        }
    }
    content.innerHTML = DOMPurify.sanitize(marked.parser(tokens));
    updateArticleToc();
    enableCardSorting();
}

function plainArticleTitle(element) {
    const title = element.cloneNode(true);
    title.querySelectorAll('rt, rp').forEach(annotation => annotation.remove());
    return title.textContent.trim();
}

const seriesTocDetails = new WeakMap();

function updateArticleToc() {
    const root = document.createDocumentFragment();
    const seriesLists = new Map();
    const tocEntries = content.querySelectorAll(
        'h1 > [data-toc-heading], h2 > [data-toc-heading], h3 > [data-toc-heading], ' +
        '.mini-view-series > .mini-view-series-title, ' +
        '.mini-view-card > .mini-view-details > .mini-view-title'
    );
    tocEntries.forEach(entry => {
        const item = document.createElement('li');
        if (entry.matches('.mini-view-series-title')) {
            const series = entry.parentElement;
            const details = document.createElement('details');
            details.open = seriesTocDetails.get(series)?.open ?? false;
            const summary = document.createElement('summary');
            summary.className = 'toc-level-2';
            summary.textContent = plainArticleTitle(entry) || '（無標題）';
            const children = document.createElement('ul');
            details.append(summary, children);
            item.appendChild(details);
            root.appendChild(item);
            seriesTocDetails.set(series, details);
            seriesLists.set(series, children);
            return;
        }
        const card = entry.matches('.mini-view-title') ? entry.closest('.mini-view-card') : null;
        const target = card || entry.parentElement;
        const children = card && seriesLists.get(card.closest('.mini-view-series'));
        const level = children ? '3' : card ? '2' : target.tagName.slice(1);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `toc-level-${level}`;
        const label = document.createElement('span');
        label.className = 'toc-title';
        label.textContent = plainArticleTitle(card ? entry : target) || '（無標題）';
        button.appendChild(label);
        button.addEventListener('click', () => {
            target.scrollIntoView({ block: 'start' });
            target.setAttribute('tabindex', '-1');
            target.focus({ preventScroll: true });
        });
        item.appendChild(button);
        (children || root).appendChild(item);
    });
    articleTocList.replaceChildren(root);
    articleToc.hidden = !articleTocList.children.length;
}

function captureSortList(list) {
    return Array.from(list.children, node => {
        const series = node.matches('.mini-view-series');
        const title = series
            ? node.querySelector(':scope > .mini-view-series-title')
            : node.querySelector(':scope > .mini-view-details > .mini-view-title');
        const seriesList = series ? node.querySelector(':scope > .mini-view-series-list') : null;
        return {
            node,
            name: title ? plainArticleTitle(title) : null,
            rating: node.matches('.mini-view-card[data-rating]') ? Number(node.dataset.rating) : null,
            seriesList,
            children: seriesList ? captureSortList(seriesList) : null
        };
    });
}

function reorderSortList(list, entries, canSort, compare) {
    const sorted = entries.filter(canSort).sort(compare);
    let index = 0;
    list.replaceChildren(...entries.map(entry => (canSort(entry) ? sorted[index++] : entry).node));
}

function enableCardSorting() {
    const names = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
    content.querySelectorAll('.mini-view-sort > .mini-view-sort-list').forEach(group => {
        const entries = captureSortList(group);
        if (!entries.some(entry => entry.name !== null)) return;
        group.insertAdjacentHTML('beforebegin', `
            <div class="mini-view-sort-toolbar" role="group" aria-label="評分卡排序">
                <label>排序依據
                    <select class="mini-view-sort-key">
                        <option value="original">默認</option>
                        <option value="name">名稱</option>
                        <option value="rating">評分</option>
                    </select>
                </label>
                <label>排序方向
                    <select class="mini-view-sort-direction" disabled>
                        <option value="asc">升序</option>
                        <option value="desc">降序</option>
                    </select>
                </label>
            </div>`);
        const toolbar = group.previousElementSibling;
        const key = toolbar.querySelector('.mini-view-sort-key');
        const direction = toolbar.querySelector('.mini-view-sort-direction');
        toolbar.addEventListener('change', () => {
            direction.disabled = key.value === 'original';
            const sign = direction.value === 'desc' ? -1 : 1;
            const hasRating = entry => entry.rating !== null;
            const byRating = (a, b) => sign * (a.rating - b.rating);
            if (key.value === 'name') {
                reorderSortList(group, entries, entry => entry.name !== null, (a, b) => sign * names.compare(a.name, b.name));
            } else if (key.value === 'rating') {
                reorderSortList(group, entries, hasRating, byRating);
            } else {
                group.replaceChildren(...entries.map(entry => entry.node));
            }
            for (const { seriesList, children } of entries) {
                if (!seriesList) continue;
                if (key.value === 'rating') reorderSortList(seriesList, children, hasRating, byRating);
                else seriesList.replaceChildren(...children.map(entry => entry.node));
            }
            updateArticleToc();
        });
    });
}

function renderCardPreview(preview) {
    preview.article.hidden = preview.post.secret && !secretMode;
    try {
        const html = articleHtml(preview.post, preview.source);
        const text = articleText(html);
        if (preview.post.file.toLowerCase().endsWith('.html')) {
            preview.excerpt.textContent = text;
            preview.excerpt.classList.add('html-excerpt');
            updateHtmlPreviewOverflow();
        } else {
            const result = markdownPreview(preview.source);
            preview.excerpt.innerHTML = result.html;
            if (!preview.article.hidden) initializeStateIndicators(preview.excerpt, undefined, preview.post);
            preview.excerpt.classList.toggle('is-truncated', result.truncated);
            resolveArticleUrls(preview.excerpt, preview.post);
            disableExcerptTabStops(preview.excerpt);
        }
        let characters = 0;
        for (const character of text) {
            if (/[\p{L}\p{N}]/u.test(character)) characters++;
        }
        preview.count.textContent = `${characters} 字`;
    } catch (err) {
        console.error('載入文章預覽失敗:', err);
        preview.excerpt.textContent = '文章預覽載入失敗。 / Failed to load article preview.';
        preview.count.textContent = '字數無法取得 / Word count unavailable.';
    }
}

async function loadCardPreview(preview) {
    try {
        const response = await fetch(articleUrl(preview.post.file), {
            signal: preview.controller.signal
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const source = await response.text();
        if (preview.controller.signal.aborted || (preview.post.secret && !secretMode)) return;
        preview.source = source;
        renderCardPreview(preview);
    } catch (err) {
        if (preview.controller.signal.aborted) return;
        console.error('載入文章預覽失敗:', err);
        preview.excerpt.textContent = '文章預覽載入失敗。 / Failed to load article preview.';
        preview.count.textContent = '字數無法取得 / Word count unavailable.';
    }
}

function renderOpenArticle() {
    const { post, source } = currentArticle;
    if (posterPreview.open) posterPreview.close();
    if (miniViewModal.open) miniViewModal.close();
    clearArticleToc();
    if (post.secret && !secretMode) {
        content.textContent = '此文章僅在隱藏模式下顯示。';
        return;
    }
    try {
        if (!source.trim()) {
            content.textContent = '這篇文章目前沒有內容。';
            return;
        }
        if (post.file.toLowerCase().endsWith('.html')) {
            content.innerHTML = articleHtml(post, source);
        } else {
            renderMarkdownArticle(source);
        }
        resolveArticleUrls(content, post);
        initializeStateIndicators(content, undefined, post);
        enablePosterPreview();
    } catch (err) {
        clearArticleToc();
        console.error('載入文章失敗:', err);
        content.textContent = '文章載入失敗，請稍後再試。';
    }
}

async function openArticle(post, link) {
    if (post.secret && !secretMode) return;
    if (currentRequest) currentRequest.abort();
    const request = new AbortController();
    currentRequest = request;
    currentRequestPost = post;
    currentArticle = null;
    clearArticleToc();
    lastLink = link;
    list.hidden = true;
    reader.hidden = false;
    content.textContent = '文章載入中… / Loading article…';
    backButton.focus();

    try {
        const url = new URL(articleUrl(post.file), document.baseURI);
        const response = await fetch(url, { signal: request.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const source = await response.text();
        if (request.signal.aborted || (post.secret && !secretMode)) return;
        currentArticle = { post, source };
        renderOpenArticle();
    } catch (err) {
        if (request.signal.aborted) return;
        console.error('載入文章失敗:', err);
        content.textContent = '文章載入失敗，請稍後再試。 / Failed to load article. Please try again later.';
    } finally {
        if (currentRequest === request) currentRequestPost = null;
    }
}

backButton.addEventListener('click', () => {
    if (currentRequest) currentRequest.abort();
    currentRequest = null;
    currentRequestPost = null;
    reader.hidden = true;
    list.hidden = false;
    currentArticle = null;
    clearArticleToc();
    updateHtmlPreviewOverflow();
    if (lastLink) lastLink.focus();
});

document.addEventListener('secret-mode-change', () => {
    syncArticleCards();
    if (!secretMode && (currentArticle?.post.secret || currentRequestPost?.secret)) {
        if (currentRequest) currentRequest.abort();
        currentRequest = null;
        currentRequestPost = null;
        currentArticle = null;
        clearArticleToc();
        content.textContent = '此文章僅在隱藏模式下顯示。';
    } else if (currentArticle) {
        renderOpenArticle();
    }
});

function createArticleCard(post) {
    const article = document.createElement('article');
    article.className = 'card-blogs';
    if (post.secret) article.dataset.secretOnly = 'true';

    const header = document.createElement('div');
    header.className = 'card-header';
    const title = document.createElement('h2');
    const link = document.createElement('a');
    link.href = articleUrl(post.file);
    link.textContent = post.title;
    link.addEventListener('click', event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openArticle(post, link);
    });
    title.appendChild(link);
    const date = document.createElement('div');
    date.className = 'card-types';
    date.textContent = post.date;
    header.append(title, date);

    const excerpt = document.createElement('div');
    excerpt.className = 'article-excerpt';
    excerpt.textContent = '文章預覽載入中… / Loading article preview…';
    const preview = document.createElement('div');
    preview.className = 'excerpt-preview';
    preview.appendChild(excerpt);
    const count = document.createElement('div');
    count.className = 'article-word-count';
    count.textContent = '字數計算中… / Calculating word count…';
    article.append(header, preview, count);

    const cardPreview = {
        post,
        source: null,
        excerpt,
        count,
        article,
        controller: new AbortController()
    };
    articleCards.set(post.file, article);
    cardPreviews.set(post.file, cardPreview);
    loadCardPreview(cardPreview);
    return article;
}

function syncArticleCards() {
    const visiblePosts = articlePosts.filter(post => secretMode || !post.secret);
    const visibleFiles = new Set(visiblePosts.map(post => post.file));
    for (const [file, preview] of cardPreviews) {
        if (visibleFiles.has(file)) continue;
        preview.controller.abort();
        preview.source = null;
        cardPreviews.delete(file);
        articleCards.delete(file);
    }

    list.replaceChildren(...visiblePosts.map(post =>
        articleCards.get(post.file) || createArticleCard(post)
    ));
    for (const preview of cardPreviews.values()) {
        if (preview.source !== null) renderCardPreview(preview);
    }
}

async function renderArticleCards() {
    try {
        const response = await fetch('posts.json');
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        articlePosts = (await response.json()).map(post => {
            const tags = articleTags(post.file);
            return {
                ...post,
                priority: tags.priority || (post.pinned === true ? 3 : 0),
                secret: tags.secret || post.secret === true,
                title: tags.name
                    .replace(/\.(md|html)$/i, '')
                    .replace(/^\d{4}-\d{2}-\d{2}[-_\s]+/, '')
            };
        });
        articlePosts.sort((a, b) => b.priority - a.priority);
        syncArticleCards();
        const requestedFile = new URLSearchParams(location.search).get('article');
        if (requestedFile) {
            const post = articlePosts.find(item => item.file === requestedFile && !item.secret);
            if (post) openArticle(post, articleCards.get(post.file)?.querySelector('.card-header h2 a'));
        }
    } catch (err) {
        console.error('載入文章列表失敗:', err);
        list.textContent = location.protocol === 'file:'
            ? '請使用本地 HTTP 伺服器開啟網站，無法直接從檔案載入文章列表。'
            : '文章列表載入失敗，請稍後再試。 / Failed to load article list. Please try again later.';
    }
}

new ResizeObserver(updateHtmlPreviewOverflow).observe(list);
renderArticleCards();
