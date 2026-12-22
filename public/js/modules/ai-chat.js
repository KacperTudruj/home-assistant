import {renderAppNav} from './navigation.js';
import {chatRequest} from './ai-chat-api.js';
import {initChatVoice} from './ai-chat-voice.js';

export function initAiChat() {
    renderAppNav();
    const byId = id => document.getElementById(id);
    const list = byId('conversation-list');
    const messages = byId('chat-messages');
    const composer = byId('chat-message');
    const dialog = byId('new-conversation-dialog');
    const personaSelect = byId('conversation-persona-select');
    const status = byId('chat-status');
    const drafts = new Map();
    let personas = [];
    let conversations = [];
    let selected = null;
    let history = [];
    let busy = false;
    let loadingVersion = 0;
    let voice;

    function notice(text, error = false) {
        status.textContent = text;
        status.dataset.error = String(error);
    }

    function personaName(id) { return personas.find(persona => persona.id === id)?.name || id; }

    function controls(value) {
        busy = value;
        byId('send-message').disabled = value || !selected;
        composer.disabled = !selected;
        composer.readOnly = value;
        byId('delete-conversation').disabled = value || !selected;
        byId('new-conversation').disabled = value || !personas.length;
        byId('refresh-conversations').disabled = value;
        for (const button of list.querySelectorAll('button')) button.disabled = value;
        byId('send-message').textContent = value ? 'Czekaj…' : 'Wyślij ↗';
        voice?.updateAvailability();
    }

    function renderList() {
        list.replaceChildren();
        for (const conversation of conversations) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'chat-conversation';
            button.setAttribute('aria-current', String(conversation.id === selected?.id));
            button.disabled = busy;
            const title = document.createElement('strong');
            title.textContent = conversation.title;
            const details = document.createElement('span');
            details.textContent = `${personaName(conversation.personaId)} · ${new Date(conversation.updatedAt).toLocaleDateString('pl-PL')}`;
            button.append(title, details);
            button.addEventListener('click', () => selectConversation(conversation.id));
            list.append(button);
        }
        if (!conversations.length) {
            const empty = document.createElement('p');
            empty.className = 'chat-empty';
            empty.textContent = 'Nie masz jeszcze rozmów. Wybierz „Nowa rozmowa”.';
            list.append(empty);
        }
    }

    function renderMessages() {
        messages.replaceChildren();
        for (const message of history) {
            const row = document.createElement('li');
            row.className = 'chat-message';
            row.dataset.role = message.role;
            const label = document.createElement('strong');
            label.className = 'chat-message-label';
            label.textContent = message.role === 'user' ? 'Ty' : personaName(selected.personaId);
            const content = document.createElement('p');
            content.className = 'chat-message-content';
            content.textContent = message.content;
            const time = document.createElement('time');
            time.dateTime = message.createdAt;
            time.textContent = new Date(message.createdAt).toLocaleString('pl-PL', {dateStyle: 'short', timeStyle: 'short'});
            row.append(label, content, time);
            messages.append(row);
        }
        if (!history.length) {
            const empty = document.createElement('li');
            empty.className = 'chat-empty';
            empty.textContent = selected ? `Przywitaj się — ${personaName(selected.personaId)} czeka na wiadomość.` : 'Wybierz rozmowę lub utwórz nową.';
            messages.append(empty);
        }
        messages.scrollTop = messages.scrollHeight;
    }

    async function refreshList() {
        conversations = await chatRequest('/conversations');
        renderList();
    }

    function rememberSelection(id) {
        try {
            if (id) localStorage.setItem('ai-chat-conversation', id);
            else localStorage.removeItem('ai-chat-conversation');
        } catch { /* Chat remains available when browser storage is disabled. */ }
    }

    async function selectConversation(id) {
        if (busy) return;
        const version = ++loadingVersion;
        if (selected) drafts.set(selected.id, composer.value);
        controls(true);
        notice('Ładowanie rozmowy…');
        try {
            const data = await chatRequest(`/conversations/${encodeURIComponent(id)}/messages`);
            if (version !== loadingVersion) return;
            selected = data.conversation;
            history = data.messages;
            composer.value = drafts.get(id) || '';
            byId('conversation-title').textContent = selected.title;
            byId('conversation-persona').textContent = personaName(selected.personaId);
            byId('chat-layout').dataset.view = 'messages';
            rememberSelection(id);
            renderList();
            renderMessages();
            notice('');
        } catch (error) {
            notice(error.message || 'Nie udało się wczytać rozmowy.', true);
        } finally {
            if (version === loadingVersion) controls(false);
        }
    }

    function resetConversation() {
        selected = null;
        history = [];
        composer.value = '';
        byId('conversation-title').textContent = 'Wybierz rozmowę';
        byId('conversation-persona').textContent = 'Lub rozpocznij nową z wybraną personą.';
        byId('chat-layout').dataset.view = 'list';
        rememberSelection(null);
        renderMessages();
        controls(false);
    }

    byId('show-conversations').addEventListener('click', () => { byId('chat-layout').dataset.view = 'list'; });
    byId('refresh-conversations').addEventListener('click', async () => {
        if (busy) return;
        controls(true);
        try {
            await refreshList();
            if (selected && !conversations.some(item => item.id === selected.id)) resetConversation();
            notice('Lista rozmów odświeżona.');
        } catch (error) { notice(error.message, true); }
        finally { controls(false); }
    });
    byId('new-conversation').addEventListener('click', () => {
        byId('new-conversation-error').textContent = '';
        dialog.showModal();
    });
    byId('cancel-conversation').addEventListener('click', () => dialog.close());
    personaSelect.addEventListener('change', () => {
        byId('persona-description').textContent = personas.find(persona => persona.id === personaSelect.value)?.description || '';
    });

    byId('new-conversation-form').addEventListener('submit', async event => {
        event.preventDefault();
        const create = byId('create-conversation');
        if (create.disabled) return;
        create.disabled = true;
        byId('cancel-conversation').disabled = true;
        byId('new-conversation-error').textContent = '';
        try {
            const title = byId('conversation-name').value.trim();
            const conversation = await chatRequest('/conversations', {
                method: 'POST', body: {personaId: personaSelect.value, ...(title ? {title} : {})},
            });
            conversations.unshift(conversation);
            renderList();
            byId('conversation-name').value = '';
            dialog.close();
            await selectConversation(conversation.id);
        } catch (error) {
            byId('new-conversation-error').textContent = error.message || 'Nie udało się utworzyć rozmowy.';
        } finally {
            create.disabled = false;
            byId('cancel-conversation').disabled = false;
        }
    });

    byId('chat-message-form').addEventListener('submit', async event => {
        event.preventDefault();
        const text = composer.value.trim();
        if (busy || !selected || !text) return;
        if (text.length > 4000) { notice('Skróć wiadomość do 4000 znaków przed wysłaniem.', true); return; }
        const id = selected.id;
        const previousId = history.at(-1)?.id || 0;
        controls(true);
        notice('Wysyłanie wiadomości i oczekiwanie na odpowiedź…');
        try {
            const result = await chatRequest(`/conversations/${encodeURIComponent(id)}/messages`, {
                method: 'POST', body: {message: text},
            });
            history.push(result.userMessage, result.assistantMessage);
            composer.value = '';
            drafts.delete(id);
            renderMessages();
            notice('');
            try { await refreshList(); }
            catch { notice('Wiadomości zapisane. Nie udało się odświeżyć listy rozmów.', true); }
        } catch (error) {
            let saved = error.userMessageSaved;
            try {
                const data = await chatRequest(`/conversations/${encodeURIComponent(id)}/messages`);
                history = data.messages;
                saved ||= history.some(message => message.id > previousId && message.role === 'user' && message.content === text);
                renderMessages();
            } catch { /* Preserve the draft when the result of the request is uncertain. */ }
            if (saved) {
                composer.value = '';
                drafts.delete(id);
            }
            notice(`${error.message || 'Brak połączenia z serwerem.'} ${saved ? 'Twoja wiadomość została zapisana.' : 'Odśwież historię przed ponownym wysłaniem.'}`, true);
        } finally {
            controls(false);
        }
    });

    byId('delete-conversation').addEventListener('click', async () => {
        if (busy || !selected || !confirm('Usunąć tę rozmowę wraz z całą historią?')) return;
        const id = selected.id;
        controls(true);
        try {
            await chatRequest(`/conversations/${encodeURIComponent(id)}`, {method: 'DELETE'});
            conversations = conversations.filter(conversation => conversation.id !== id);
            drafts.delete(id);
            resetConversation();
            renderList();
            notice('Rozmowa usunięta.');
        } catch (error) { notice(error.message, true); }
        finally { controls(false); }
    });

    voice = initChatVoice({
        button: byId('record-message'), cancelButton: byId('cancel-recording'), status: byId('voice-status'),
        composer, isAvailable: () => Boolean(selected) && !busy, onBusy: controls,
    });

    async function load() {
        controls(true);
        try {
            [personas, conversations] = await Promise.all([chatRequest('/personas'), chatRequest('/conversations')]);
            personaSelect.replaceChildren();
            for (const persona of personas) {
                const option = document.createElement('option');
                option.value = persona.id;
                option.textContent = persona.name;
                personaSelect.append(option);
            }
            byId('persona-description').textContent = personas[0]?.description || '';
            renderList();
            let remembered;
            try { remembered = localStorage.getItem('ai-chat-conversation'); } catch { /* Optional selection memory. */ }
            const initial = conversations.find(conversation => conversation.id === remembered) || conversations[0];
            controls(false);
            if (initial) await selectConversation(initial.id);
            else { resetConversation(); notice('Utwórz pierwszą rozmowę i wybierz personę.'); }
        } catch (error) {
            notice(error.message || 'Nie udało się załadować czatu. Odśwież stronę.', true);
            controls(false);
        }
    }
    return load();
}

document.addEventListener('DOMContentLoaded', () => initAiChat());
