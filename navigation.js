const backToTopButton = document.getElementById('back-to-top');
const hidNotice = document.getElementById('hid-notice');
const isHiddenRssLink = new URLSearchParams(window.location.search).get('article') === 'HID';
const backToTopThreshold = 50;
let backToTopFrame = null;

function showHiddenEntryNotice() {
    hidNotice.hidden = false;
    requestAnimationFrame(() => hidNotice.classList.add('is-visible'));
    window.setTimeout(() => {
        hidNotice.classList.remove('is-visible');
        window.setTimeout(() => {
            hidNotice.hidden = true;
            hidNotice.classList.remove('is-visible');
        }, 350);
    }, 4000);
}

if (isHiddenRssLink) showHiddenEntryNotice();

function updateBackToTop() {
    const visible = window.scrollY >= backToTopThreshold;
    backToTopButton.classList.toggle('is-visible', visible);
    backToTopButton.disabled = !visible;
}

window.addEventListener('scroll', updateBackToTop, { passive: true });
window.addEventListener('pageshow', updateBackToTop);
updateBackToTop();

function cancelBackToTop() {
    if (backToTopFrame === null) return;
    window.cancelAnimationFrame(backToTopFrame);
    backToTopFrame = null;
}

window.addEventListener('wheel', cancelBackToTop, { passive: true });
window.addEventListener('touchstart', cancelBackToTop, { passive: true });
window.addEventListener('pointerdown', cancelBackToTop, { passive: true });
window.addEventListener('keydown', event => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
        cancelBackToTop();
    }
});

backToTopButton.addEventListener('click', () => {
    cancelBackToTop();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        window.scrollTo(0, 0);
    } else {
        const startY = window.scrollY;
        const startTime = window.performance.now();
        const scroll = now => {
            const progress = Math.min((now - startTime) / 300, 1);
            window.scrollTo(0, startY * (1 - progress) ** 3);
            backToTopFrame = progress < 1 ? window.requestAnimationFrame(scroll) : null;
        };
        backToTopFrame = window.requestAnimationFrame(scroll);
    }
});
