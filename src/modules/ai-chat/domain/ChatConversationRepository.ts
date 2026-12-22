export interface ChatConversation {
    id: string;
    title: string;
    personaId: string;
    createdAt: Date;
    updatedAt: Date;
}

export interface StoredChatMessage {
    id: number;
    conversationId: string;
    role: 'user' | 'assistant';
    content: string;
    createdAt: Date;
}

export interface ConversationMessages {
    conversation: ChatConversation;
    messages: StoredChatMessage[];
}

export interface ChatConversationRepository {
    list(): Promise<ChatConversation[]>;
    create(personaId: string, title: string): Promise<ChatConversation>;
    getMessages(id: string): Promise<ConversationMessages | null>;
    beginMessage(id: string, content: string): Promise<{
        token: string;
        conversation: ChatConversation;
        userMessage: StoredChatMessage;
        history: StoredChatMessage[];
    }>;
    completeMessage(id: string, token: string, content: string): Promise<StoredChatMessage>;
    release(id: string, token: string): Promise<void>;
    delete(id: string): Promise<boolean>;
}
