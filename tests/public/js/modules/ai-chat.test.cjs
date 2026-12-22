const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
    class Element {
        constructor(tag = '') { this.tag = tag; this.children = []; this.events = {}; this.dataset = {}; this.value = ''; this.disabled = false; this.textContent = ''; }
        append(...nodes) {
            this.children.push(...nodes);
            if (this.tag === 'select' && !this.value && nodes[0]) this.value = nodes[0].value;
        }
        replaceChildren(...nodes) { this.children = [...nodes]; }
        setAttribute(name, value) { this[name] = value; }
        addEventListener(name, callback) { this.events[name] = callback; }
        querySelectorAll(tag) { return this.children.filter(child => child.tag === tag); }
        showModal() { this.open = true; }
        close() { this.open = false; }
        async emit(name) { await this.events[name]({ preventDefault() {} }); }
    }
    const root = path.resolve(__dirname, '../../../..');
    const html = fs.readFileSync(path.join(root, 'src/pages/ai-chat.html'), 'utf8');
    const elements = new Map([...html.matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"/g)].map(([, tag, id]) => [id, new Element(tag)]));
    const requests = [];
    const conversations = [{ id: 'one', title: '<script>title</script>', personaId: 'ziomek', updatedAt: '2026-12-22T12:00:00Z' }];
    const history = [{ id: 1, role: 'assistant', content: '<img src=x onerror=alert(1)>', createdAt: '2026-12-22T12:00:00Z' }];
    const storage = new Map();
    let fail = false;
    let hold;
    const request = async (url, options = {}) => {
        requests.push({ url, ...options });
        if (url === '/personas') return [{ id: 'ziomek', name: 'Ziomek', description: 'Opis' }];
        if (url === '/conversations' && !options.method) return [...conversations];
        if (url === '/conversations' && options.method === 'POST') {
            const conversation = { id: 'two', ...options.body, updatedAt: '2026-12-22T12:00:00Z' };
            conversations.push(conversation);
            return conversation;
        }
        if (options.method === 'DELETE') { conversations.splice(0, conversations.length); history.splice(0, history.length); return; }
        if (options.method === 'POST') {
            const userMessage = { id: history.length + 1, role: 'user', content: options.body.message, createdAt: '2026-12-22T12:00:00Z' };
            history.push(userMessage);
            if (hold) await hold;
            if (fail) { const error = new Error('Ollama wyłączona'); error.userMessageSaved = true; throw error; }
            const assistantMessage = { id: history.length + 1, role: 'assistant', content: 'Hej!', createdAt: '2026-12-22T12:00:00Z' };
            history.push(assistantMessage);
            return { userMessage, assistantMessage };
        }
        return { conversation: conversations.find(c => url.includes(c.id)), messages: history.map(m => ({ ...m })) };
    };
    const context = vm.createContext({
        console, Map, Date, localStorage: {
            getItem(key) { return storage.get(key); }, setItem(key, value) { storage.set(key, value); }, removeItem(key) { storage.delete(key); },
        }, confirm: () => true, renderAppNav() {}, chatRequest: request,
        document: { getElementById(id) { assert.ok(elements.has(id), id); return elements.get(id); }, createElement: tag => new Element(tag), addEventListener() {} },
    });
    const source = fs.readFileSync(path.join(root, 'public/js/modules/ai-chat.js'), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
    const voice = fs.readFileSync(path.join(root, 'public/js/modules/ai-chat-voice.js'), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
    vm.runInContext(voice, context);
    vm.runInContext(source, context);
    return { context, elements, requests, history, conversations, async load() { await context.initAiChat(); }, setFail(value) { fail = value; }, setHold(value) { hold = value; } };
}

test('restores persisted history and renders untrusted messages and titles as text', async () => {
    //Given
    const state = setup();
    //When
    await state.load();
    //Then
    assert.equal(state.elements.get('conversation-title').textContent, '<script>title</script>');
    assert.equal(state.elements.get('chat-messages').children[0].children[1].textContent, '<img src=x onerror=alert(1)>');
    assert.equal(state.elements.get('chat-layout').dataset.view, 'messages');
    assert.equal(state.elements.get('send-message').disabled, false);
});

test('sends only the new message and restores the server history after reinitialization', async () => {
    //Given
    const state = setup();
    await state.load();
    state.elements.get('chat-message').value = 'Cześć';
    //When
    await state.elements.get('chat-message-form').emit('submit');
    await state.load();
    //Then
    const sent = state.requests.find(request => request.method === 'POST');
    assert.equal(JSON.stringify(sent.body), JSON.stringify({ message: 'Cześć' }));
    assert.equal(state.elements.get('chat-message').value, '');
    assert.equal(state.elements.get('chat-messages').children.length, 3);
});

test('an Ollama failure shows the saved user message and avoids duplicate sends while waiting', async () => {
    //Given
    const state = setup();
    await state.load();
    let release;
    state.setHold(new Promise(resolve => { release = resolve; }));
    state.setFail(true);
    state.elements.get('chat-message').value = 'Zapisz mnie';
    //When
    const sending = state.elements.get('chat-message-form').emit('submit');
    await state.elements.get('chat-message-form').emit('submit');
    //Then
    assert.equal(state.elements.get('send-message').disabled, true);
    release();
    await sending;
    assert.equal(state.requests.filter(request => request.method === 'POST').length, 1);
    assert.match(state.elements.get('chat-status').textContent, /została zapisana/);
    assert.equal(state.elements.get('chat-message').value, '');
    assert.equal(state.elements.get('chat-messages').children.at(-1).children[1].textContent, 'Zapisz mnie');
});

test('creates a conversation with a selected persona, supports the mobile list and removes the selection', async () => {
    //Given
    const state = setup();
    await state.load();
    state.elements.get('conversation-name').value = 'Weekend';
    //When
    await state.elements.get('new-conversation-form').emit('submit');
    //Then
    const created = state.requests.find(request => request.url === '/conversations' && request.method === 'POST');
    assert.equal(JSON.stringify(created.body), JSON.stringify({ personaId: 'ziomek', title: 'Weekend' }));
    assert.equal(state.elements.get('conversation-title').textContent, 'Weekend');
    await state.elements.get('show-conversations').emit('click');
    assert.equal(state.elements.get('chat-layout').dataset.view, 'list');
    await state.elements.get('delete-conversation').emit('click');
    assert.equal(state.elements.get('send-message').disabled, true);
    assert.equal(state.elements.get('chat-messages').children.length, 1);
});

test('API helper uses same-origin authentication and preserves saved-message error information', async () => {
    //Given
    let options;
    const context = vm.createContext({
        AbortController, setTimeout, clearTimeout,
        async fetch(url, config) {
            assert.equal(url, '/api/ai-chat/conversations/one/messages');
            options = config;
            return { status: 503, ok: false, async json() { return { error: 'Offline', code: 'UNAVAILABLE', userMessageSaved: true }; } };
        },
    });
    const source = fs.readFileSync(path.resolve(__dirname, '../../../../public/js/modules/ai-chat-api.js'), 'utf8').replace(/^export /gm, '');
    vm.runInContext(source, context);
    //When / Then
    await assert.rejects(context.chatRequest('/conversations/one/messages', { method: 'POST', body: { message: 'Hej' } }), { code: 'UNAVAILABLE', userMessageSaved: true });
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.body, '{"message":"Hej"}');
});
