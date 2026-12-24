const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const extensionsSource = fs.readFileSync(path.join(root, 'markdown-extensions.js'), 'utf8');
const blogSource = fs.readFileSync(path.join(root, 'blog.js'), 'utf8');
const starsStart = blogSource.indexOf('const gitHubStarCache =');
const starsEnd = blogSource.indexOf('function initializeStateIndicators(', starsStart);
assert.ok(starsStart >= 0 && starsEnd > starsStart);

function setup(fetch) {
    const marked = {
        use(options) { this.extensions = options.extensions; },
        parseInline(raw) {
            const extension = this.extensions.find(item => item.name === 'githubStars');
            return extension.renderer(extension.tokenizer(raw));
        }
    };
    const context = vm.createContext({
        window: { marked }, marked, URL, AbortController, setTimeout, clearTimeout,
        fetch, console, secretMode: false
    });
    vm.runInContext(extensionsSource, context);
    vm.runInContext(blogSource.slice(starsStart, starsEnd), context);
    return { context, extension: marked.extensions.find(item => item.name === 'githubStars') };
}

test('parses the command, escapes its URL, and supports nested use', () => {
    const { context, extension } = setup();
    const raw = 'c_GHstars("https://github.com/owner/repo")';
    assert.equal(extension.tokenizer(raw).raw, raw);
    assert.equal(extension.tokenizer('c_GHstars(123)'), undefined);
    assert.equal(context.parseNestedCommand(raw, 0).raw, raw);
    assert.match(context.renderSecretText(raw), /class="c-gh-stars"/);
    assert.match(extension.renderer({ args: ['"><script>'] }), /&quot;&gt;&lt;script&gt;/);
});

test('accepts repository URLs and rejects other addresses', () => {
    const { context } = setup();
    assert.equal(context.githubRepositoryPath('https://github.com/owner/repo/?tab=readme'), 'owner/repo');
    assert.equal(context.githubRepositoryPath('https://www.github.com/owner/repo'), 'owner/repo');
    for (const address of [
        'owner/repo', 'http://github.com/owner/repo', 'https://github.com.evil.test/owner/repo',
        'https://github.com/owner/repo/issues', 'https://github.com/owner',
        'https://user:pass@github.com/owner/repo'
    ]) {
        assert.throws(() => context.githubRepositoryPath(address));
    }
});

test('deduplicates requests and caches validated star counts', async () => {
    let calls = 0;
    let resolveFetch;
    const { context } = setup((url, options) => {
        calls++;
        assert.equal(url, 'https://api.github.com/repos/Owner/Repo');
        assert.equal(options.credentials, 'omit');
        return new Promise(resolve => { resolveFetch = resolve; });
    });
    const first = context.getGitHubStars('https://github.com/Owner/Repo');
    const second = context.getGitHubStars('https://github.com/owner/repo/');
    assert.equal(calls, 1);
    resolveFetch({ ok: true, json: async () => ({ stargazers_count: 123 }) });
    assert.deepEqual(await Promise.all([first, second]), [123, 123]);
    assert.equal(await context.getGitHubStars('https://github.com/owner/repo'), 123);
    assert.equal(calls, 1);
});

test('shows failures and permits a later retry', async () => {
    let calls = 0;
    const { context } = setup(async () => {
        calls++;
        return calls === 1
            ? { ok: false, status: 403 }
            : { ok: true, json: async () => ({ stargazers_count: 7 }) };
    });
    const indicator = { dataset: { ghRepo: 'https://github.com/owner/repo' }, isConnected: true };
    const root = { querySelectorAll: () => [indicator] };
    context.initializeGitHubStars(root, (element, update) => update());
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(indicator.textContent, '⭐ 無法取得');
    assert.equal(await context.getGitHubStars('https://github.com/owner/repo'), 7);
    assert.equal(calls, 2);
});

test('rejects invalid API responses instead of displaying a false count', async () => {
    const { context } = setup(async () => ({
        ok: true, json: async () => ({ stargazers_count: '0' })
    }));
    await assert.rejects(context.getGitHubStars('https://github.com/owner/repo'), /有效的星數/);
});
