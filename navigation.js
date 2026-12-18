const backToTopButton = document.getElementById('back-to-top');
const hidNotice = document.getElementById('hid-notice');
const isHiddenRssLink = new URLSearchParams(window.location.search).get('article') === 'HID';

backToTopButton.addEventListener('click', () => {
    window.scrollTo(0, 0);
    if (isHiddenRssLink && !hidNotice.open) hidNotice.showModal();
});
