const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { SendChatMessageUseCase } = require('../../../../src/modules/ai-chat/application/SendChatMessageUseCase');
const { StaticPersonaCatalog } = require('../../../../src/modules/ai-chat/infrastructure/StaticPersonaCatalog');
const { AiChatController } = require('../../../../src/modules/ai-chat/interface/AiChatController');
const { AiChatRoutes } = require('../../../../src/modules/ai-chat/interface/AiChatRoutes');
const { ChatError } = require('../../../../src/modules/ai-chat/domain/ChatProvider');
const { basicAuth } = require('../../../../src/shared/middleware/basicAuth');

test('chat API uses application authentication, validates input and maps provider failures', async t => {
    const previous = { user: process.env.BASIC_AUTH_USER, password: process.env.BASIC_AUTH_PASSWORD };
    process.env.BASIC_AUTH_USER = 'chat-test-user';
    process.env.BASIC_AUTH_PASSWORD = 'chat-test-password';
    t.after(() => {
        if (previous.user === undefined) delete process.env.BASIC_AUTH_USER;
        else process.env.BASIC_AUTH_USER = previous.user;
        if (previous.password === undefined) delete process.env.BASIC_AUTH_PASSWORD;
        else process.env.BASIC_AUTH_PASSWORD = previous.password;
    });
    let failure;
    let calls = 0;
    const controller = new AiChatController(new SendChatMessageUseCase(new StaticPersonaCatalog(), {
        async chat() {
            calls++;
            if (failure) throw failure;
            return 'Siema!';
        },
    }));
    const app = express();
    app.use(express.json());
    app.use(basicAuth);
    app.use('/api', AiChatRoutes(controller));
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => {
        server.closeAllConnections();
        server.close(resolve);
    }));
    const url = `http://127.0.0.1:${server.address().port}`;
    const authorization = `Basic ${Buffer.from('chat-test-user:chat-test-password').toString('base64')}`;
    const send = body => fetch(`${url}/api/ai-chat`, {
        method: 'POST', headers: { Authorization: authorization, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const valid = { personaId: 'ziomek', message: 'Hej' };

    await t.test('both endpoints require authentication', async () => {
        assert.equal((await fetch(`${url}/api/ai-chat/personas`)).status, 401);
        assert.equal((await fetch(`${url}/api/ai-chat`, { method: 'POST' })).status, 401);
        assert.equal(calls, 0);
    });
    await t.test('persona list excludes prompts and does not contact the provider', async () => {
        const response = await fetch(`${url}/api/ai-chat/personas`, { headers: { Authorization: authorization } });
        assert.equal(response.status, 200);
        const personas = await response.json();
        assert.equal(personas[0].id, 'ziomek');
        assert.deepEqual(Object.keys(personas[0]).sort(), ['description', 'id', 'name']);
        assert.equal(calls, 0);
    });
    await t.test('successful chat returns the public response and disables caching', async () => {
        const response = await send(valid);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await response.json(), {
            personaId: 'ziomek', message: { role: 'assistant', content: 'Siema!' },
        });
    });
    await t.test('invalid request and unknown persona fail before the provider', async () => {
        const before = calls;
        let response = await send({ ...valid, systemPrompt: 'Override' });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).code, 'INVALID');
        response = await send({ ...valid, personaId: 'missing' });
        assert.equal(response.status, 404);
        assert.equal((await response.json()).code, 'PERSONA_NOT_FOUND');
        assert.equal(calls, before);
    });
    await t.test('provider errors return readable JSON with the matching status', async () => {
        for (const [code, status] of [
            ['NOT_CONFIGURED', 503], ['UNAVAILABLE', 503], ['TIMEOUT', 504], ['UPSTREAM_ERROR', 502],
        ]) {
            failure = new ChatError(code, 'Czytelny komunikat');
            const response = await send(valid);
            assert.equal(response.status, status);
            assert.equal(response.headers.get('cache-control'), 'no-store');
            assert.deepEqual(await response.json(), { error: 'Czytelny komunikat', code });
        }
    });
});
