const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { ChatConversationController } = require('../../../../src/modules/ai-chat/interface/ChatConversationController');
const { ChatConversationRoutes } = require('../../../../src/modules/ai-chat/interface/ChatConversationRoutes');
const { ChatError } = require('../../../../src/modules/ai-chat/domain/ChatProvider');
const { basicAuth } = require('../../../../src/shared/middleware/basicAuth');

test('conversation routes inherit Basic Auth and return the documented response shapes', async t => {
    //Given
    const previousUser = process.env.BASIC_AUTH_USER;
    const previousPassword = process.env.BASIC_AUTH_PASSWORD;
    process.env.BASIC_AUTH_USER = 'chat-test';
    process.env.BASIC_AUTH_PASSWORD = 'password-test';
    t.after(() => {
        if (previousUser === undefined) delete process.env.BASIC_AUTH_USER;
        else process.env.BASIC_AUTH_USER = previousUser;
        if (previousPassword === undefined) delete process.env.BASIC_AUTH_PASSWORD;
        else process.env.BASIC_AUTH_PASSWORD = previousPassword;
    });
    let failure;
    const conversation = { id: 'one', title: 'Rozmowa', personaId: 'ziomek' };
    const messages = [{ id: 1, role: 'user', content: 'Hej' }, { id: 2, role: 'assistant', content: 'Siema' }];
    const calls = [];
    const useCases = {
        async list() { return [conversation]; },
        async create(body) { calls.push(['create', body]); return conversation; },
        async getMessages(id) { calls.push(['get', id]); return { conversation, messages }; },
        async sendMessage(id, body) {
            calls.push(['send', id, body]);
            if (failure) throw failure;
            return { userMessage: messages[0], assistantMessage: messages[1] };
        },
        async delete(id) { calls.push(['delete', id]); },
    };
    const app = express();
    app.use(express.json());
    app.use(basicAuth);
    app.use('/api', ChatConversationRoutes(new ChatConversationController(useCases)));
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const base = `http://127.0.0.1:${server.address().port}/api/ai-chat/conversations`;
    const request = (path = '', method = 'GET', body) => fetch(`${base}${path}`, {
        method, headers: { Authorization: `Basic ${Buffer.from('chat-test:password-test').toString('base64')}`, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    //When / Then
    for (const [path, method] of [['', 'GET'], ['', 'POST'], ['/one/messages', 'GET'], ['/one/messages', 'POST'], ['/one', 'DELETE']]) {
        assert.equal((await fetch(`${base}${path}`, { method })).status, 401);
    }
    assert.equal(calls.length, 0);
    const listed = await request();
    assert.equal(listed.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await listed.json(), [conversation]);
    const created = await request('', 'POST', { personaId: 'ziomek', title: 'Rozmowa' });
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), conversation);
    assert.deepEqual(await (await request('/one/messages')).json(), { conversation, messages });
    const sent = await request('/one/messages', 'POST', { message: 'Hej' });
    assert.equal(sent.status, 201);
    assert.deepEqual(await sent.json(), { userMessage: messages[0], assistantMessage: messages[1] });
    assert.equal((await request('/one', 'DELETE')).status, 204);
    for (const [code, status] of [['INVALID', 400], ['CONVERSATION_NOT_FOUND', 404], ['CONVERSATION_BUSY', 409],
        ['UPSTREAM_ERROR', 502], ['UNAVAILABLE', 503], ['NOT_CONFIGURED', 503], ['TIMEOUT', 504]]) {
        failure = new ChatError(code, 'Problem', code === 'TIMEOUT');
        const response = await request('/one/messages', 'POST', { message: 'Hej' });
        assert.equal(response.status, status);
        assert.deepEqual(await response.json(), { code, error: 'Problem', ...(code === 'TIMEOUT' ? { userMessageSaved: true } : {}) });
    }
    failure = new Error('Private database details');
    const internal = await request('/one/messages', 'POST', { message: 'Hej' });
    assert.equal(internal.status, 500);
    assert.doesNotMatch(JSON.stringify(await internal.json()), /Private/);
    assert.ok(calls.some(call => call[0] === 'send' && call[1] === 'one' && call[2].message === 'Hej'));
});
