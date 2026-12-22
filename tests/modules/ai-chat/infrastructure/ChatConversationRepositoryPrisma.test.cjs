const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ChatConversationRepositoryPrisma } = require('../../../../src/modules/ai-chat/infrastructure/ChatConversationRepositoryPrisma');

test('persists user and assistant in short transactions and claims an expiring lease', async () => {
    //Given
    const updates = [];
    const created = [];
    let transactionCount = 0;
    const old = [{ id: 2, content: 'Nowsza' }, { id: 1, content: 'Starsza' }];
    const tx = {
        aiChatConversation: {
            async updateMany(query) { updates.push(query); return { count: 1 }; },
            async findUnique() { return { id: 'one', personaId: 'ziomek' }; },
        },
        aiChatMessage: {
            async findMany(query) {
                assert.equal(query.take, 20);
                assert.deepEqual(query.orderBy, { id: 'desc' });
                assert.equal(query.where.conversationId, 'one');
                return [...old];
            },
            async create(query) { created.push(query.data); return query.data; },
        },
    };
    const repository = new ChatConversationRepositoryPrisma({
        async $transaction(action) { transactionCount++; return action(tx); },
    });
    //When
    const turn = await repository.beginMessage('one', 'Hej');
    await repository.completeMessage('one', turn.token, 'Odpowiedź');
    //Then
    assert.equal(transactionCount, 2);
    assert.equal(updates[0].where.id, 'one');
    assert.ok(updates[0].data.processingUntil > new Date());
    assert.equal(updates[0].data.processingToken, turn.token);
    assert.deepEqual(updates[1].where, { id: 'one', processingToken: turn.token });
    assert.deepEqual(turn.history.map(m => m.id), [1, 2]);
    assert.deepEqual(created, [
        { conversationId: 'one', role: 'user', content: 'Hej' },
        { conversationId: 'one', role: 'assistant', content: 'Odpowiedź' },
    ]);
});

test('a busy or missing conversation cannot append a message', async () => {
    //Given
    let exists = true;
    const repository = new ChatConversationRepositoryPrisma({
        async $transaction(action) {
            return action({ aiChatConversation: {
                async updateMany() { return { count: 0 }; },
                async findUnique() { return exists ? { id: 'one' } : null; },
            } });
        },
    });
    //When / Then
    await assert.rejects(repository.beginMessage('one', 'Hej'), { code: 'CONVERSATION_BUSY' });
    await assert.rejects(repository.completeMessage('one', 'old-token', 'Hej'), { code: 'CONVERSATION_BUSY' });
    exists = false;
    await assert.rejects(repository.beginMessage('one', 'Hej'), { code: 'CONVERSATION_NOT_FOUND' });
});

test('deletion respects an active lease and public reads never expose lock tokens', async () => {
    //Given
    let deleted = 0;
    const queries = [];
    const repository = new ChatConversationRepositoryPrisma({ aiChatConversation: {
        async deleteMany(query) { queries.push(query); return { count: deleted }; },
        async findUnique(query) {
            if (query.select.id && !query.select.title) return { id: 'one' };
            assert.equal(query.select.processingToken, undefined);
            assert.deepEqual(query.select.messages.orderBy, { id: 'asc' });
            return { id: 'one', messages: [] };
        },
        async findMany(query) { assert.equal(query.select.processingToken, undefined); return []; },
    } });
    //When / Then
    await assert.rejects(repository.delete('one'), { code: 'CONVERSATION_BUSY' });
    assert.equal(queries[0].where.id, 'one');
    assert.equal(queries[0].where.OR[0].processingUntil, null);
    deleted = 1;
    assert.equal(await repository.delete('one'), true);
    assert.deepEqual(await repository.getMessages('one'), { conversation: { id: 'one' }, messages: [] });
    await repository.list();
});
