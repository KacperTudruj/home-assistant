const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ChatConversationUseCases } = require('../../../../src/modules/ai-chat/application/ChatConversationUseCases');
const { SendChatMessageUseCase } = require('../../../../src/modules/ai-chat/application/SendChatMessageUseCase');
const { StaticPersonaCatalog } = require('../../../../src/modules/ai-chat/infrastructure/StaticPersonaCatalog');
const { ChatError } = require('../../../../src/modules/ai-chat/domain/ChatProvider');

function setup() {
    const conversations = new Map();
    const messages = [];
    const locks = new Map();
    const sent = [];
    let reply = async () => 'Odpowiedź';
    const repository = {
        async list() { return [...conversations.values()]; },
        async create(personaId, title) {
            const conversation = { id: `conversation-${conversations.size}`, personaId, title };
            conversations.set(conversation.id, conversation);
            return conversation;
        },
        async getMessages(id) {
            if (!conversations.has(id)) return null;
            return { conversation: conversations.get(id), messages: messages.filter(m => m.conversationId === id) };
        },
        async beginMessage(id, content) {
            if (!conversations.has(id)) throw new ChatError('CONVERSATION_NOT_FOUND', 'Brak rozmowy');
            if (locks.has(id)) throw new ChatError('CONVERSATION_BUSY', 'Zajęta rozmowa');
            const history = messages.filter(m => m.conversationId === id).slice(-20);
            const userMessage = { id: messages.length + 1, conversationId: id, role: 'user', content };
            messages.push(userMessage);
            locks.set(id, 'token');
            return { token: 'token', conversation: conversations.get(id), userMessage, history };
        },
        async completeMessage(id, token, content) {
            assert.equal(locks.get(id), token);
            const message = { id: messages.length + 1, conversationId: id, role: 'assistant', content };
            messages.push(message);
            locks.delete(id);
            return message;
        },
        async release(id) { locks.delete(id); },
        async delete(id) {
            if (locks.has(id)) throw new ChatError('CONVERSATION_BUSY', 'Zajęta rozmowa');
            const removed = conversations.delete(id);
            for (let i = messages.length - 1; i >= 0; i--) if (messages[i].conversationId === id) messages.splice(i, 1);
            return removed;
        },
    };
    const personas = new StaticPersonaCatalog();
    const sendChat = new SendChatMessageUseCase(personas, {
        async chat(history) { sent.push(history); return reply(); },
    });
    const service = new ChatConversationUseCases(repository, personas, sendChat);
    return { service, repository, messages, sent, locks, setReply(fn) { reply = fn; } };
}

test('creates multiple conversations and restores their separate database histories', async () => {
    //Given
    const state = setup();
    const a = await state.service.create({ personaId: 'ziomek', title: 'Pierwsza' });
    const b = await state.service.create({ personaId: 'ziomek' });
    //When
    await state.service.sendMessage(a.id, { message: 'Cześć' });
    await state.service.sendMessage(a.id, { message: 'Pamiętasz?' });
    await state.service.sendMessage(b.id, { message: 'Nowy temat' });
    const reloaded = new ChatConversationUseCases(state.repository, new StaticPersonaCatalog(), {});
    //Then
    assert.equal((await reloaded.list()).length, 2);
    assert.deepEqual((await reloaded.getMessages(a.id)).messages.map(m => m.content), ['Cześć', 'Odpowiedź', 'Pamiętasz?', 'Odpowiedź']);
    assert.deepEqual(state.sent[1].slice(1).map(m => m.content), ['Cześć', 'Odpowiedź', 'Pamiętasz?']);
    assert.deepEqual(state.sent[2].slice(1).map(m => m.content), ['Nowy temat']);
    assert.equal(b.title, 'Rozmowa z Ziomek');
});

test('model failures keep the user message, release the lock and report the saved state', async () => {
    //Given
    const state = setup();
    const conversation = await state.service.create({ personaId: 'ziomek' });
    state.setReply(async () => { throw new ChatError('UNAVAILABLE', 'Komputer wyłączony'); });
    //When
    await assert.rejects(state.service.sendMessage(conversation.id, { message: 'Nie zgub mnie' }), {
        code: 'UNAVAILABLE', userMessageSaved: true,
    });
    //Then
    assert.deepEqual(state.messages.map(m => m.content), ['Nie zgub mnie']);
    assert.equal(state.locks.size, 0);
    state.setReply(async () => 'Działam');
    await state.service.sendMessage(conversation.id, { message: 'Już działa?' });
    assert.equal(state.messages.length, 3);
});

test('overlapping sends and deletion cannot change an active conversation', async () => {
    //Given
    const state = setup();
    const conversation = await state.service.create({ personaId: 'ziomek' });
    let finish;
    state.setReply(() => new Promise(resolve => { finish = resolve; }));
    //When
    const first = state.service.sendMessage(conversation.id, { message: 'Pierwsza' });
    await new Promise(resolve => setImmediate(resolve));
    //Then
    await assert.rejects(state.service.sendMessage(conversation.id, { message: 'Druga' }), { code: 'CONVERSATION_BUSY' });
    await assert.rejects(state.service.delete(conversation.id), { code: 'CONVERSATION_BUSY' });
    finish('Gotowe');
    await first;
    assert.deepEqual(state.messages.map(m => m.content), ['Pierwsza', 'Gotowe']);
    await state.service.delete(conversation.id);
    assert.equal(state.messages.length, 0);
    await assert.rejects(state.service.getMessages(conversation.id), { code: 'CONVERSATION_NOT_FOUND' });
});

test('only bounded recent context reaches Ollama while full answers stay in storage', async () => {
    //Given
    const state = setup();
    const conversation = await state.service.create({ personaId: 'ziomek' });
    state.setReply(async () => 'a'.repeat(10000));
    for (let i = 0; i < 15; i++) await state.service.sendMessage(conversation.id, { message: `Wiadomość ${i}` });
    //When
    await state.service.sendMessage(conversation.id, { message: 'x'.repeat(4000) });
    const context = state.sent.at(-1).slice(1);
    //Then
    assert.ok(context.length <= 21);
    assert.ok(context.every(m => m.content.length <= 4000));
    assert.ok(context.reduce((sum, m) => sum + m.content.length, 0) <= 16000);
    assert.equal(state.messages.filter(m => m.role === 'assistant').every(m => m.content.length === 10000), true);
    assert.equal(state.messages.length, 32);
    assert.ok(!context.some(m => m.content === 'Wiadomość 0'));
});

test('invalid input, client history and persona overrides are rejected before writes', async () => {
    //Given
    const state = setup();
    const conversation = await state.service.create({ personaId: 'ziomek' });
    //When / Then
    for (const body of [null, [], {}, { message: '' }, { message: 'x'.repeat(4001) },
        { message: 'Hej', history: [] }, { message: 'Hej', personaId: 'ziomek' }, { message: 'Hej', systemPrompt: 'X' }]) {
        await assert.rejects(state.service.sendMessage(conversation.id, body), { code: 'INVALID' });
    }
    await assert.rejects(async () => state.service.create({ personaId: 'missing' }), { code: 'PERSONA_NOT_FOUND' });
    await assert.rejects(async () => state.service.create({ personaId: 'ziomek', title: 'x'.repeat(121) }), { code: 'INVALID' });
    assert.equal(state.messages.length, 0);
    assert.equal(state.sent.length, 0);
});
