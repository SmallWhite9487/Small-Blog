const list = document.getElementById('blog-list');
const timelineControls = document.querySelector('.timeline-controls');
const timelineSearch = document.getElementById('timeline-search');
const timelineSearchStatus = document.getElementById('timeline-search-status');
const momentStatus = document.getElementById('moment-status');
const reader = document.getElementById('article-reader');
const content = document.getElementById('article-content');
const lineNumbers = document.getElementById('article-line-numbers');
const backButton = document.getElementById('back-to-list');
const furiganaToggle = document.getElementById('show-furigana');
const furiganaModeLabel = document.getElementById('furigana-mode');
const preferenceStatus = document.getElementById('reading-preference-status');
const articleToc = document.getElementById('article-toc');
const articleTocList = document.getElementById('article-toc-list');
const posterPreview = document.getElementById('poster-preview');
const posterPreviewImage = document.getElementById('poster-preview-image');
const photoPreview = document.getElementById('photo-preview');
const photoPreviewImage = document.getElementById('photo-preview-image');
const photoPreviewComment = document.getElementById('photo-preview-comment');
const photoPreviewError = document.getElementById('photo-preview-error');
const photoPreviewClose = document.getElementById('photo-preview-close');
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
let timelineFilter = 'all';
let searchQuery = '';
let searchController = null;
const searchSources = new Map();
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
    [content, list, miniViewModal, photoPreview].forEach(root => root.querySelectorAll('rt, rp').forEach(annotation => {
        annotation.style.removeProperty('--furigana-focus-x');
        annotation.style.removeProperty('--furigana-focus-y');
    }));
}

function updateFuriganaFocus() {
    furiganaFocusFrame = null;
    if (furiganaMode !== 'focus' || !furiganaFocusPoint) return;
    const root = photoPreview.open ? photoPreview : miniViewModal.open ? miniViewModal : reader.hidden ? list : content;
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
    for (const root of [content, list, miniViewModal, photoPreview]) {
        root.classList.toggle('hide-furigana', furiganaMode === 'off');
        root.classList.toggle('focus-furigana', furiganaMode === 'focus');
    }
    furiganaToggle.setAttribute('aria-pressed',
        furiganaMode === 'focus' ? 'mixed' : String(furiganaMode === 'on'));
    furiganaModeLabel.textContent = {
        off: '關閉',
        focus: '焦點',
        on: '開啟'
    }[furiganaMode];
    furiganaToggle.setAttribute('aria-label', `顯示假名：${furiganaModeLabel.textContent}`);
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

for (const root of [content, list, miniViewModal, photoPreview]) {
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
photoPreviewComment.addEventListener('scroll', scheduleFuriganaFocus, { passive: true });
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
    while ((match = /^\[(T[1-3]?|\*?S)\]/.exec(name))) {
        if (match[1] === 'S' || match[1] === '*S') {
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
    const body = articleHead.parseArticleHead(source).body;
    const html = post.file.toLowerCase().endsWith('.html') ? body : marked.parse(body);
    return DOMPurify.sanitize(html);
}

function disableExcerptTabStops(root) {
    root.querySelectorAll('a, button, input, select, textarea, .c-state').forEach(element => {
        element.tabIndex = -1;
    });
}

const gitHubStarCache = new Map();
const initializedGitHubStars = new WeakSet();

function getGitHubStars(address) {
    const repository = githubRepositoryPath(address);
    const key = repository.toLowerCase();
    const cached = gitHubStarCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const promise = (async () => {
        try {
            const response = await fetch(`https://api.github.com/repos/${repository}`, {
                headers: { Accept: 'application/vnd.github+json' },
                credentials: 'omit', redirect: 'error', signal: controller.signal
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (!Number.isSafeInteger(data?.stargazers_count) || data.stargazers_count < 0) {
                throw new Error('GitHub 未回傳有效的星數。');
            }
            return data.stargazers_count;
        } finally {
            clearTimeout(timer);
        }
    })();
    const entry = { promise, expiresAt: Infinity };
    gitHubStarCache.set(key, entry);
    promise.then(
        () => { entry.expiresAt = Date.now() + 5 * 60 * 1000; },
        () => { if (gitHubStarCache.get(key) === entry) gitHubStarCache.delete(key); }
    );
    return promise;
}

function initializeGitHubStars(root, updateIndicator) {
    root.querySelectorAll('.c-gh-stars[data-gh-repo]').forEach(indicator => {
        if (initializedGitHubStars.has(indicator)) return;
        initializedGitHubStars.add(indicator);
        (async () => {
            try {
                const stars = await getGitHubStars(indicator.dataset.ghRepo);
                if (indicator.isConnected) updateIndicator(indicator, () => {
                    indicator.textContent = `✪ ${stars}`;
                });
            } catch (error) {
                console.warn('GitHub 星數載入失敗:', error);
                if (indicator.isConnected) updateIndicator(indicator, () => {
                    indicator.textContent = '✪ 無法取得';
                });
            }
        })();
    });
}

function initializeStateIndicators(root, updateIndicator = (indicator, update) => update(), post) {
    initializeGitHubStars(root, updateIndicator);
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

function countCharacters(text) {
    let count = 0;
    for (const character of text) {
        if (/[\p{L}\p{N}]/u.test(character)) count++;
    }
    return count;
}

let lineNumberFrame = null;
function scheduleLineNumbers() {
    if (lineNumberFrame === null) lineNumberFrame = requestAnimationFrame(updateLineNumbers);
}

function updateLineNumbers() {
    lineNumberFrame = null;
    if (reader.hidden || !content.getClientRects().length) {
        lineNumbers.replaceChildren();
        return;
    }
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const rects = [];
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
        if (element.closest('rt, rp, script, style, button, select, textarea, [hidden], [aria-hidden="true"], .c-images')) continue;
        if (node.nodeType === Node.TEXT_NODE) {
            if (!node.nodeValue.trim()) continue;
            range.selectNodeContents(node);
        } else if (node.tagName === 'BR') {
            range.selectNode(node);
        } else {
            continue;
        }
        for (const rect of range.getClientRects()) {
            if (!rect.height || (node.nodeType === Node.TEXT_NODE && !rect.width)) continue;
            let visible = true;
            for (let parent = element; parent && parent !== content; parent = parent.parentElement) {
                const style = getComputedStyle(parent);
                if (style.visibility === 'hidden' || Number(style.opacity) === 0) {
                    visible = false;
                    break;
                }
                if (/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) {
                    const bounds = parent.getBoundingClientRect();
                    if (rect.bottom <= bounds.top || rect.top >= bounds.bottom ||
                        rect.right < bounds.left || rect.left > bounds.right) {
                        visible = false;
                        break;
                    }
                }
            }
            if (visible) rects.push(rect);
        }
    }
    rects.sort((a, b) => a.top - b.top || a.left - b.left);
    const lines = [];
    for (const rect of rects) {
        const line = lines[lines.length - 1];
        const overlap = line && Math.min(line.bottom, rect.bottom) - Math.max(line.top, rect.top);
        if (line && overlap >= Math.min(line.height, rect.height) / 2) {
            line.top = Math.min(line.top, rect.top);
            line.bottom = Math.max(line.bottom, rect.bottom);
            line.height = line.bottom - line.top;
        } else {
            lines.push({ top: rect.top, bottom: rect.bottom, height: rect.height });
        }
    }
    const top = reader.getBoundingClientRect().top + reader.clientTop;
    const markers = document.createDocumentFragment();
    lines.forEach((line, index) => {
        if ((index + 1) % 5 !== 0) return;
        const marker = document.createElement('span');
        marker.textContent = String(index + 1);
        marker.style.top = `${line.top - top}px`;
        markers.appendChild(marker);
    });
    lineNumbers.replaceChildren(markers);
}

new MutationObserver(scheduleLineNumbers).observe(content, {
    childList: true, characterData: true, subtree: true, attributes: true,
    attributeFilter: ['class', 'hidden', 'open', 'contenteditable']
});
new ResizeObserver(scheduleLineNumbers).observe(content);
content.addEventListener('load', scheduleLineNumbers, true);
content.addEventListener('toggle', scheduleLineNumbers, true);
window.addEventListener('resize', scheduleLineNumbers);
document.fonts.ready.then(scheduleLineNumbers);
document.fonts.addEventListener('loadingdone', scheduleLineNumbers);

function markdownPreview(source) {
    const tokens = marked.lexer(articleHead.parseArticleHead(source).body);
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
    document.querySelectorAll('.mini-view-poster-trigger').forEach(trigger => {
        const poster = trigger.querySelector('.mini-view-poster');
        const title = trigger.closest('.mini-view-card').querySelector('.mini-view-title');
        const label = mobileReviewLayout.matches && title
            ? `查看${plainArticleTitle(title)}詳情`
            : `放大${poster.alt}`;
        trigger.setAttribute('aria-label', label);
    });
}

function enablePosterPreview(root = content) {
    root.querySelectorAll('.mini-view-card > img.mini-view-poster[src]:not([src=""])').forEach(poster => {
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

let photoTrigger = null;
let photoFlight = null;
let photoClosing = false;
let photoSession = 0;

function photoOrigin(trigger) {
    if (!trigger?.isConnected || !trigger.offsetWidth || !trigger.offsetHeight) return null;
    const rect = trigger.getBoundingClientRect();
    const buttonTransform = new DOMMatrixReadOnly(getComputedStyle(trigger).transform);
    const scale = Math.hypot(buttonTransform.a, buttonTransform.b);
    const itemTransform = new DOMMatrixReadOnly(getComputedStyle(trigger.closest('.c-images-item')).transform);
    const width = trigger.offsetWidth * scale;
    const height = trigger.offsetHeight * scale;
    return {
        left: rect.left + rect.width / 2 - width / 2,
        top: rect.top + rect.height / 2 - height / 2,
        width, height,
        angle: Math.atan2(itemTransform.b, itemTransform.a) * 180 / Math.PI
    };
}

function photoTarget() {
    const rect = photoPreviewImage.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, angle: 0 };
}

function stopPhotoFlight() {
    if (!photoFlight) return;
    photoFlight.animation.cancel();
    photoFlight.image.remove();
    photoFlight = null;
}

function animatePhoto(from, to, done) {
    if (!from || !to || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        done();
        return;
    }
    const image = document.createElement('img');
    image.className = 'photo-preview-flight';
    image.src = photoPreviewImage.currentSrc || photoPreviewImage.src;
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    photoPreview.appendChild(image);
    const frame = bounds => ({
        left: `${bounds.left}px`, top: `${bounds.top}px`,
        width: `${bounds.width}px`, height: `${bounds.height}px`,
        transform: `rotate(${bounds.angle}deg)`
    });
    const animation = image.animate([frame(from), frame(to)], {
        duration: 360, easing: 'ease-in-out', fill: 'both'
    });
    photoFlight = { image, animation };
    animation.onfinish = () => {
        image.remove();
        photoFlight = null;
        done();
    };
}

async function openPhotoPreview(trigger) {
    if (photoPreview.open) return;
    const item = trigger.closest('.c-images-item');
    const image = trigger.querySelector('img');
    const comment = item?.querySelector('.c-images-comment');
    if (!item || !image || !comment) {
        console.error('照片堆疊缺少圖片或留言。');
        return;
    }
    const origin = photoOrigin(trigger);
    const session = ++photoSession;
    photoTrigger = trigger;
    photoClosing = false;
    photoPreviewImage.style.visibility = 'hidden';
    photoPreviewImage.alt = image.alt;
    photoPreviewImage.src = image.currentSrc || image.src;
    photoPreviewComment.replaceChildren(...comment.cloneNode(true).childNodes);
    photoPreviewComment.querySelectorAll('.c-state:not(.c-state-online):not(.c-state-offline)').forEach(indicator => {
        delete indicator.dataset.stateStarted;
    });
    initializeStateIndicators(photoPreviewComment);
    photoPreviewError.textContent = '少女祈祷中… / Loading photo…';
    photoPreviewError.hidden = false;
    item.classList.add('is-previewed');
    photoPreview.showModal();
    photoPreviewClose.focus();
    try {
        await photoPreviewImage.decode();
        if (session !== photoSession || !photoPreview.open || photoClosing) return;
        photoPreviewError.hidden = true;
        photoPreviewImage.style.setProperty('--photo-ratio',
            photoPreviewImage.naturalWidth / photoPreviewImage.naturalHeight);
        animatePhoto(origin, photoTarget(), () => { photoPreviewImage.style.visibility = ''; });
    } catch (error) {
        if (session !== photoSession || !photoPreview.open || photoClosing) return;
        console.error('照片預覽載入失敗:', image.src, error);
        photoPreviewError.hidden = false;
        photoPreviewError.textContent = '照片載入失敗，請檢查圖片路徑。';
    }
}

function closePhotoPreview() {
    if (!photoPreview.open || photoClosing) return;
    photoClosing = true;
    ++photoSession;
    const ready = photoPreviewImage.naturalWidth > 0 && photoPreviewError.hidden;
    stopPhotoFlight();
    if (!ready) {
        photoPreview.close();
        return;
    }
    const start = photoTarget();
    const end = photoOrigin(photoTrigger);
    photoPreviewImage.style.visibility = 'hidden';
    animatePhoto(start, end, () => photoPreview.close());
}

for (const root of [content, list]) {
    root.addEventListener('click', event => {
        if (root.isContentEditable || event.defaultPrevented || !(event.target instanceof Element)) return;
        const trigger = event.target.closest('.c-images-trigger');
        if (!trigger || !root.contains(trigger)) return;
        event.preventDefault();
        openPhotoPreview(trigger);
    });
}
photoPreviewClose.addEventListener('click', closePhotoPreview);
photoPreview.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closePhotoPreview();
});
photoPreview.addEventListener('cancel', event => {
    event.preventDefault();
    closePhotoPreview();
});
photoPreview.addEventListener('click', event => {
    if (event.target === photoPreview) closePhotoPreview();
});
photoPreview.addEventListener('close', () => {
    if (photoPreview.open) return;
    ++photoSession;
    stopPhotoFlight();
    const trigger = photoTrigger;
    trigger?.closest('.c-images-item')?.classList.remove('is-previewed');
    photoTrigger = null;
    photoClosing = false;
    photoPreviewImage.removeAttribute('src');
    photoPreviewComment.replaceChildren();
    photoPreviewError.hidden = true;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
});

function rotatePhotoStack(stack, forward) {
    if (stack.classList.contains('is-rotating')) return;
    const items = Array.from(stack.querySelectorAll(':scope > .c-images-item'));
    if (items.length < 2) return;
    const ordered = items.slice().sort((a, b) =>
        Number(b.style.getPropertyValue('--image-layer')) - Number(a.style.getPropertyValue('--image-layer')));
    const moving = forward ? ordered.shift() : ordered.pop();
    const updateLayers = () => {
        if (forward) ordered.push(moving);
        else ordered.unshift(moving);
        ordered.forEach((item, index) => {
            item.style.setProperty('--image-layer', items.length - index);
        });
        const status = stack.querySelector('.c-images-status');
        if (status) status.textContent = `照片 ${items.indexOf(ordered[0]) + 1} / ${items.length}`;
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        updateLayers();
        return;
    }
    stack.classList.add('is-rotating');
    const angle = moving.style.getPropertyValue('--image-angle');
    const distance = Math.min(moving.offsetWidth * 0.65, stack.clientWidth * 0.3) * (forward ? -1 : 1);
    const center = `rotate(${angle})`;
    const side = `translateX(${distance}px) rotate(${angle})`;
    const outgoing = moving.animate([{ transform: center }, { transform: side }],
        { duration: 230, easing: 'ease-in-out', fill: 'both' });
    outgoing.onfinish = () => {
        updateLayers();
        const incoming = moving.animate([{ transform: side }, { transform: center }],
            { duration: 230, easing: 'ease-in-out', fill: 'both' });
        outgoing.cancel();
        incoming.onfinish = () => {
            incoming.cancel();
            stack.classList.remove('is-rotating');
        };
    };
}

for (const root of [content, list]) {
    root.addEventListener('click', event => {
        if (root.isContentEditable || event.defaultPrevented || !(event.target instanceof Element)) return;
        const button = event.target.closest('.c-images-nav');
        if (!button || !root.contains(button)) return;
        event.preventDefault();
        rotatePhotoStack(button.closest('.c-images'), button.classList.contains('c-images-next'));
    });
    root.addEventListener('click', event => {
        if (!mobileReviewLayout.matches || event.defaultPrevented || !(event.target instanceof Element)) return;
        const card = event.target.closest('.mini-view-card');
        if (!card || event.target.closest('a, button, input, select, textarea, summary')) return;
        if (window.getSelection()?.isCollapsed === false) return;
        openMiniViewModal(card, card.querySelector('.mini-view-poster-trigger'));
    });
}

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

function renderMarkdownArticle(source, kind = 'article') {
    if (!window.DOMPurify || !window.marked || !window.markdownExtensionsReady) {
        throw new Error('文章解析工具載入失敗');
    }
    const body = kind === 'moment'
        ? momentHead.parseMomentHead(source).body
        : articleHead.parseArticleHead(source).body;
    const tokens = marked.lexer(body.replace(/\r\n?|\n/g, '\n'));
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

function enableCardSorting(root = content) {
    const names = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
    root.querySelectorAll('.mini-view-sort > .mini-view-sort-list').forEach(group => {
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
            if (root === content) updateArticleToc();
        });
    });
}

function updateMomentPreview(preview) {
    if (!preview.article.isConnected || !preview.article.getClientRects().length) return;
    const overflowing = preview.hasMore || [...preview.excerpt.children].some(element =>
        element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1
    );
    preview.viewport.classList.toggle('is-collapsed', overflowing);
}

function renderCardPreview(preview) {
    preview.article.hidden = preview.post.secret && !secretMode;
    try {
        if (preview.post.kind === 'moment') {
            if (!window.DOMPurify || !window.marked || !window.markdownExtensionsReady || !window.momentHead) {
                throw new Error('說說解析工具載入失敗');
            }
            const { body } = momentHead.parseMomentHead(preview.source);
            const template = document.createElement('template');
            template.innerHTML = DOMPurify.sanitize(marked.parse(body, { breaks: true }));
            preview.count.textContent = `${countCharacters(articleText(template.innerHTML))} 字`;
            const blocks = [...template.content.children];
            preview.hasMore = blocks.length > 2;
            blocks.slice(2).forEach(block => block.remove());
            if (blocks.length > 1) {
                for (const block of blocks.slice(0, 2)) {
                    const lineBreak = block.querySelector('br');
                    if (!lineBreak) continue;
                    const rest = document.createRange();
                    rest.selectNodeContents(block);
                    rest.setStartBefore(lineBreak);
                    rest.deleteContents();
                    preview.hasMore = true;
                }
            }
            preview.excerpt.replaceChildren(template.content);
            const description = articleText(preview.excerpt.innerHTML).slice(0, 140);
            preview.link.setAttribute('aria-label',
                `閱讀雑記 ${preview.post.date.replace('T', ' ').slice(0, 19)}${description ? `：${description}` : ''}`);
            resolveArticleUrls(preview.excerpt, preview.post);
            if (!preview.article.hidden) initializeStateIndicators(preview.excerpt, undefined, preview.post);
            enableCardSorting(preview.excerpt);
            enablePosterPreview(preview.excerpt);
            updateMomentPreview(preview);
            return;
        }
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
        preview.count.textContent = `${countCharacters(text)} 字`;
    } catch (err) {
        console.error('載入文章預覽失敗:', err);
        preview.excerpt.textContent = preview.post.kind === 'moment' ? '說說載入失敗。' : '文章預覽載入失敗。 / Failed to load article preview.';
        if (preview.count) preview.count.textContent = '字數無法取得 / Word count unavailable.';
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
        preview.excerpt.textContent = preview.post.kind === 'moment' ? '說說載入失敗。' : '文章預覽載入失敗。 / Failed to load article preview.';
        if (preview.count) preview.count.textContent = '字數無法取得 / Word count unavailable.';
    }
}

function renderOpenArticle() {
    const { post, source } = currentArticle;
    const type = post.kind === 'moment' ? '雑記' : '文章';
    if (photoPreview.open) photoPreview.close();
    if (posterPreview.open) posterPreview.close();
    if (miniViewModal.open) miniViewModal.close();
    clearArticleToc();
    if (post.secret && !secretMode) {
        content.textContent = `此${type}僅在隱藏模式下顯示。`;
        return;
    }
    try {
        const body = post.kind === 'moment'
            ? momentHead.parseMomentHead(source).body
            : articleHead.parseArticleHead(source).body;
        if (!body.trim()) {
            content.textContent = post.kind === 'moment' ? '這則雑記目前沒有內容。' : '這篇文章目前沒有內容。';
            return;
        }
        if (post.file.toLowerCase().endsWith('.html')) {
            content.innerHTML = articleHtml(post, source);
        } else {
            renderMarkdownArticle(source, post.kind);
        }
        resolveArticleUrls(content, post);
        initializeStateIndicators(content, undefined, post);
        enablePosterPreview();
    } catch (err) {
        clearArticleToc();
        console.error(`載入${type}失敗:`, err);
        content.textContent = `${type}載入失敗，請稍後再試。`;
    }
}

async function openArticle(post, link) {
    if (post.secret && !secretMode) return;
    const type = post.kind === 'moment' ? '雑記' : '文章';
    if (currentRequest) currentRequest.abort();
    const request = new AbortController();
    currentRequest = request;
    currentRequestPost = post;
    currentArticle = null;
    clearArticleToc();
    lastLink = link;
    list.hidden = true;
    reader.hidden = false;
    content.textContent = post.kind === 'moment' ? '少女祈祷中… / 載入雑記…' : '少女祈祷中…/ Loading article…';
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
        console.error(`載入${type}失敗:`, err);
        content.textContent = post.kind === 'moment'
            ? '雑記載入失敗，請稍後再試。'
            : '文章載入失敗，請稍後再試。 / Failed to load article. Please try again later.';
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
    if (photoPreview.open) photoPreview.close();
    if (posterPreview.open) posterPreview.close();
    if (miniViewModal.open) miniViewModal.close();
    searchSources.clear();
    searchTimeline();
    if (!secretMode && (currentArticle?.post.secret || currentRequestPost?.secret)) {
        const type = (currentArticle?.post || currentRequestPost).kind === 'moment' ? '雑記' : '文章';
        if (currentRequest) currentRequest.abort();
        currentRequest = null;
        currentRequestPost = null;
        currentArticle = null;
        clearArticleToc();
        content.textContent = `此${type}僅在隱藏模式下顯示。`;
    } else if (currentArticle) {
        renderOpenArticle();
    }
});

function createArticleCard(post) {
    const article = document.createElement('article');
    article.className = `card-blogs ${post.kind === 'moment' ? 'card-moment' : 'card-article'}`;
    if (post.secret) article.dataset.secretOnly = 'true';
    const badge = document.createElement('span');
    badge.className = 'timeline-badge';
    const badgeText = document.createElement('span');
    badgeText.textContent = post.kind === 'moment' ? '雑記' : '文章';
    badge.appendChild(badgeText);

    if (post.kind === 'moment') {
        const date = document.createElement('time');
        date.className = 'card-types moment-date';
        date.dateTime = post.date;
        date.textContent = post.date.slice(0, 19).replace('T', ' ');
        const viewport = document.createElement('div');
        viewport.className = 'article-content moment-content';
        const body = document.createElement('div');
        body.className = 'moment-body';
        body.textContent = '少女祈祷中… / Loading moment…';
        viewport.appendChild(body);
        body.inert = true;
        const link = document.createElement('a');
        link.className = 'moment-card-link';
        link.href = articleUrl(post.file);
        link.setAttribute('aria-label', `閱讀雑記 ${post.date.replace('T', ' ').slice(0, 19)}`);
        link.addEventListener('click', event => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            openArticle(post, link);
        });
        const details = document.createElement('div');
        details.className = 'article-details';
        const count = document.createElement('span');
        count.className = 'article-word-count';
        count.textContent = '字數計算中… / Calculating word count…';
        details.appendChild(count);
        article.append(date, viewport, details, link, badge);
        const preview = { post, source: null, excerpt: body, viewport, link,
            count, article, controller: new AbortController() };
        preview.observer = new ResizeObserver(() => updateMomentPreview(preview));
        preview.observer.observe(body);
        articleCards.set(post.file, article);
        cardPreviews.set(post.file, preview);
        loadCardPreview(preview);
        return article;
    }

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
    const titleGroup = document.createElement('div');
    titleGroup.className = 'card-title-group';
    titleGroup.appendChild(title);
    if (post.metadata?.TYPE) {
        const type = document.createElement('span');
        type.className = 'article-type';
        type.textContent = post.metadata.TYPE;
        titleGroup.appendChild(type);
    }
    const date = document.createElement('div');
    date.className = 'card-types';
    date.textContent = post.date;
    header.append(titleGroup, date);

    const excerpt = document.createElement('div');
    excerpt.className = 'article-excerpt';
    excerpt.textContent = '少女祈祷中… / Loading article preview…';
    const preview = document.createElement('div');
    preview.className = 'excerpt-preview';
    preview.appendChild(excerpt);
    const details = document.createElement('div');
    details.className = 'article-details';
    const count = document.createElement('span');
    count.className = 'article-word-count';
    count.textContent = '字數計算中… / Calculating word count…';
    details.appendChild(count);
    if (post.metadata?.TAGS?.length) {
        const tags = document.createElement('span');
        tags.className = 'article-tags';
        tags.textContent = post.metadata.TAGS.join('・');
        details.appendChild(tags);
    }
    if (post.metadata?.LANG) {
        const language = document.createElement('span');
        language.className = 'article-language';
        language.textContent = post.metadata.LANG;
        details.appendChild(language);
    }
    article.append(header, preview, details, badge);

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
    const visiblePosts = articlePosts.filter(post => (secretMode || !post.secret) &&
        (timelineFilter === 'all' || timelineFilter === post.kind) && matchesTimelineSearch(post));
    const visibleFiles = new Set(visiblePosts.map(post => post.file));
    for (const [file, preview] of cardPreviews) {
        if (visibleFiles.has(file)) continue;
        preview.controller.abort();
        preview.observer?.disconnect();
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

timelineControls.addEventListener('click', event => {
    const button = event.target.closest('button[data-timeline-filter]');
    if (!button || !timelineControls.contains(button)) return;
    timelineFilter = button.dataset.timelineFilter;
    timelineControls.querySelectorAll('button').forEach(item =>
        item.setAttribute('aria-pressed', String(item === button)));
    searchTimeline();
});

timelineSearch.addEventListener('input', () => searchTimeline());

function matchesTimelineSearch(post) {
    if (!searchQuery) return true;
    return [post.title || '', post.date || '', JSON.stringify(post.metadata || {}),
        searchSources.get(post.file) || ''].join('\n').toLocaleLowerCase().includes(searchQuery);
}

function searchableTimelineContent(post, source) {
    if (post.kind !== 'moment') return articleText(articleHtml(post, source));
    if (!window.DOMPurify || !window.marked || !window.markdownExtensionsReady || !window.momentHead) {
        throw new Error('說說解析工具載入失敗');
    }
    const { body } = momentHead.parseMomentHead(source);
    return articleText(DOMPurify.sanitize(marked.parse(body)));
}

async function searchTimeline() {
    if (searchController) searchController.abort();
    const controller = new AbortController();
    searchController = controller;
    searchQuery = timelineSearch.value.trim().toLocaleLowerCase();
    syncArticleCards();
    if (!searchQuery) {
        timelineSearchStatus.hidden = true;
        return;
    }
    timelineSearchStatus.textContent = '搜尋中…';
    timelineSearchStatus.hidden = false;
    const candidates = articlePosts.filter(post => (secretMode || !post.secret) &&
        (timelineFilter === 'all' || timelineFilter === post.kind) && !searchSources.has(post.file));
    const results = await Promise.allSettled(candidates.map(async post => {
        const response = await fetch(articleUrl(post.file), { signal: controller.signal });
        if (!response.ok) throw new Error(`${post.file}: HTTP ${response.status}`);
        const source = await response.text();
        return { file: post.file, content: searchableTimelineContent(post, source) };
    }));
    if (controller.signal.aborted) return;
    let failed = false;
    for (const result of results) {
        if (result.status === 'fulfilled') {
            searchSources.set(result.value.file, result.value.content);
        } else {
            failed = true;
            console.error('搜尋內容載入失敗:', result.reason);
        }
    }
    syncArticleCards();
    if (failed) {
        timelineSearchStatus.textContent = '部分內容載入失敗，搜尋結果可能不完整。';
    } else if (!list.children.length) {
        timelineSearchStatus.textContent = '沒有符合的文章或雑記。';
    } else {
        timelineSearchStatus.hidden = true;
    }
}

function timelineTime(post) {
    const value = post.kind === 'moment' ? post.date : `${post.date}T00:00:00+09:00`;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return -Infinity;
    if (post.kind === 'article' &&
        new Date(time + 9 * 3600000).toISOString().slice(0, 10) !== post.date) return -Infinity;
    return time;
}

async function refreshArticleCards() {
    const response = await fetch('posts.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const posts = (await response.json()).map(post => {
        const tags = articleTags(post.file);
        return {
            ...post,
            kind: 'article',
            priority: tags.priority || (post.pinned === true ? 3 : 0),
            secret: tags.secret || post.secret === true,
            title: post.metadata?.TITLE ?? tags.name
                .replace(/\.(md|html)$/i, '')
                .replace(/^\d{4}-\d{2}-\d{2}[-_\s]+/, '')
        };
    });
    try {
        const response = await fetch('moments.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const moments = await response.json();
        if (!Array.isArray(moments)) throw new Error('說說索引格式無效');
        const parsedMoments = moments.map(moment => {
            if (typeof moment.file !== 'string' || !moment.file.startsWith('Moments/') ||
                typeof moment.date !== 'string') throw new Error('說說索引項目格式無效');
            const { date } = momentHead.parseMomentHead(`[HEAD]${JSON.stringify({ DATE: moment.date })}\n`);
            const tags = articleTags(moment.file);
            return { ...moment, kind: 'moment', date, priority: tags.priority, secret: tags.secret };
        });
        posts.push(...parsedMoments);
        momentStatus.hidden = true;
    } catch (error) {
        console.error('載入說說列表失敗:', error);
        momentStatus.textContent = '說說列表載入失敗，文章仍可正常瀏覽。';
        momentStatus.hidden = false;
    }
    posts.sort((a, b) => {
        const pinned = Number(b.priority > 0) - Number(a.priority > 0);
        if (pinned) return pinned;
        if (a.priority > 0 && a.kind !== b.kind) return a.kind === 'article' ? -1 : 1;
        return b.priority - a.priority || timelineTime(b) - timelineTime(a) ||
            (a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
    });
    for (const preview of cardPreviews.values()) {
        preview.controller.abort();
        preview.observer?.disconnect();
    }
    cardPreviews.clear();
    articleCards.clear();
    searchSources.clear();
    articlePosts = posts;
    await searchTimeline();
}

async function renderArticleCards() {
    try {
        await refreshArticleCards();
        const requestedFile = new URLSearchParams(location.search).get('article')?.replace(/^articles\//, 'Articles/');
        if (requestedFile) {
            const post = articlePosts.find(item => item.kind === 'article' && item.file === requestedFile && !item.secret);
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
