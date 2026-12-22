export interface ChatMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export interface ChatProvider {
    chat(messages: ChatMessage[]): Promise<string>;
}

export type ChatErrorCode = 'INVALID' | 'PERSONA_NOT_FOUND' | 'NOT_CONFIGURED'
    | 'UNAVAILABLE' | 'TIMEOUT' | 'UPSTREAM_ERROR' | 'CONVERSATION_NOT_FOUND' | 'CONVERSATION_BUSY';

export class ChatError extends Error {
    constructor(readonly code: ChatErrorCode, message: string, readonly userMessageSaved = false) {
        super(message);
    }
}
