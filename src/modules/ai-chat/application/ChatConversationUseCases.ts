import {ChatConversationRepository, StoredChatMessage} from '../domain/ChatConversationRepository';
import {ChatError, ChatMessage} from '../domain/ChatProvider';
import {PersonaCatalog} from '../domain/PersonaCatalog';
import {SendChatMessageUseCase} from './SendChatMessageUseCase';

function input(value: unknown, fields: string[]): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || Object.keys(value).some(key => !fields.includes(key))) {
        throw new ChatError('INVALID', `Dane muszą być obiektem JSON z polami: ${fields.join(', ')}.`);
    }
    return value as Record<string, unknown>;
}

function text(value: unknown, maxLength: number): string {
    if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
        throw new ChatError('INVALID', `Podaj niepusty tekst o długości do ${maxLength} znaków.`);
    }
    return value.trim();
}

function recentHistory(messages: StoredChatMessage[], currentLength: number): ChatMessage[] {
    const history: ChatMessage[] = [];
    let remaining = 16000 - currentLength;
    for (const message of messages.slice(-20).reverse()) {
        // Store the full answer in PostgreSQL; only the model's context is shortened.
        const content = message.content.slice(0, 4000).trim();
        if (content.length > remaining) break;
        if (content) {
            history.unshift({role: message.role, content});
            remaining -= content.length;
        }
    }
    return history;
}

export class ChatConversationUseCases {
    constructor(
        private readonly repository: ChatConversationRepository,
        private readonly personas: PersonaCatalog,
        private readonly sendChat: SendChatMessageUseCase,
    ) {}

    list() { return this.repository.list(); }

    create(value: unknown) {
        const body = input(value, ['personaId', 'title']);
        const personaId = text(body.personaId, 64);
        const persona = this.personas.findById(personaId);
        if (!persona) throw new ChatError('PERSONA_NOT_FOUND', 'Nie znaleziono persony czatu.');
        const title = body.title === undefined ? `Rozmowa z ${persona.name}` : text(body.title, 120);
        return this.repository.create(personaId, title);
    }

    async getMessages(id: string) {
        const result = await this.repository.getMessages(text(id, 64));
        if (!result) throw new ChatError('CONVERSATION_NOT_FOUND', 'Nie znaleziono rozmowy.');
        return result;
    }

    async sendMessage(id: string, value: unknown) {
        const conversationId = text(id, 64);
        const body = input(value, ['message']);
        const message = text(body.message, 4000);
        const turn = await this.repository.beginMessage(conversationId, message);
        try {
            const result = await this.sendChat.execute({
                personaId: turn.conversation.personaId,
                message,
                history: recentHistory(turn.history, message.length),
            });
            const assistantMessage = await this.repository.completeMessage(conversationId, turn.token, result.message.content);
            return {userMessage: turn.userMessage, assistantMessage};
        } catch (error) {
            // If cleanup fails, the lease expires after two minutes; preserve the original error.
            await this.repository.release(conversationId, turn.token).catch(() => undefined);
            if (error instanceof ChatError) throw new ChatError(error.code, error.message, true);
            throw error;
        }
    }

    async delete(id: string): Promise<void> {
        if (!await this.repository.delete(text(id, 64))) {
            throw new ChatError('CONVERSATION_NOT_FOUND', 'Nie znaleziono rozmowy.');
        }
    }
}
