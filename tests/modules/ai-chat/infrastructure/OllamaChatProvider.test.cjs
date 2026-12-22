const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { OllamaChatProvider } = require('../../../../src/modules/ai-chat/infrastructure/OllamaChatProvider');

const messages = [{ role: 'system', content: 'Rozmawiaj.' }, { role: 'user', content: 'Hej' }];

async function upstream(t, handler) {
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => {
        server.closeAllConnections();
        server.close(resolve);
    }));
    return `http://127.0.0.1:${server.address().port}`;
}

test('only POST /api/chat is used, without streaming, tools or downloading models', async t => {
    const requests = [];
    const baseUrl = await upstream(t, async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        requests.push({ method: req.method, url: req.url, body: JSON.parse(body) });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ done: true, message: { role: 'assistant', content: ' Siema! ' } }));
    });
    const provider = new OllamaChatProvider({ baseUrl: `${baseUrl}/`, model: 'test-model' });
    assert.equal(await provider.chat(messages), 'Siema!');
    assert.deepEqual(requests, [{
        method: 'POST', url: '/api/chat', body: { model: 'test-model', messages, stream: false },
    }]);
});

test('missing or invalid configuration is rejected when chat is requested', async () => {
    for (const [baseUrl, model] of [
        ['', ''], ['', 'test'], ['not-a-url', 'test'], ['ftp://example.invalid', 'test'],
        ['http://example.invalid', ' '], ['http://user:password@example.invalid', 'test'],
        ['http://example.invalid?url=other', 'test'], ['http://example.invalid#hash', 'test'],
    ]) {
        const provider = new OllamaChatProvider({ baseUrl, model });
        await assert.rejects(provider.chat(messages), { code: 'NOT_CONFIGURED' });
    }
});

test('HTTP errors are safe and redirects are not followed or retried', async t => {
    let status;
    let requests = 0;
    const baseUrl = await upstream(t, (_req, res) => {
        requests++;
        res.writeHead(status, { Location: '/unexpected' });
        res.end('Private upstream details: secret-test-value');
    });
    const provider = new OllamaChatProvider({ baseUrl, model: 'test-model' });
    for (status of [404, 500, 503, 302]) {
        await assert.rejects(provider.chat(messages), error => {
            assert.equal(error.code, 'UPSTREAM_ERROR');
            assert.doesNotMatch(error.message, /secret-test-value/);
            if (status === 404) assert.match(error.message, /OLLAMA_MODEL/);
            return true;
        });
    }
    assert.equal(requests, 4);
});

test('malformed, incomplete, empty, tool and oversized responses are rejected', async t => {
    let payload;
    const baseUrl = await upstream(t, (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(payload);
    });
    const provider = new OllamaChatProvider({ baseUrl, model: 'test-model' });
    const invalid = [
        'not-json', 'null', '{}',
        { done: false, message: { role: 'assistant', content: 'Hi' } },
        { done: true, message: { role: 'user', content: 'Hi' } },
        { done: true, message: { role: 'assistant', content: '  ' } },
        { done: true, message: { role: 'assistant', content: 123 } },
        { done: true, message: { role: 'assistant', content: 'Hi', tool_calls: [{}] } },
        { done: true, message: { role: 'assistant', content: 'x'.repeat(1024 * 1024) } },
    ];
    for (const value of invalid) {
        payload = typeof value === 'string' ? value : JSON.stringify(value);
        await assert.rejects(provider.chat(messages), { code: 'UPSTREAM_ERROR' });
    }
});

test('an offline host returns UNAVAILABLE', async () => {
    const server = http.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    await new Promise(resolve => server.close(resolve));
    const provider = new OllamaChatProvider({ baseUrl, model: 'test-model' });
    await assert.rejects(provider.chat(messages), { code: 'UNAVAILABLE' });
});

test('the total deadline aborts a silent server and a server sending partial data', async t => {
    for (const partial of [false, true]) {
        const baseUrl = await upstream(t, (_req, res) => {
            if (partial) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.write('{"done":');
            }
        });
        const provider = new OllamaChatProvider({ baseUrl, model: 'test-model', timeoutMs: 80 });
        await assert.rejects(provider.chat(messages), { code: 'TIMEOUT' });
    }
});
