import {randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
import {ChatConversationRepository} from '../domain/ChatConversationRepository';
import {ChatError} from '../domain/ChatProvider';

const conversationFields = {id: true, title: true, personaId: true, createdAt: true, updatedAt: true} as const;

export class ChatConversationRepositoryPrisma implements ChatConversationRepository {
    constructor(private readonly prisma: PrismaClient) {}

    list() {
        return this.prisma.aiChatConversation.findMany({
            select: conversationFields, orderBy: [{updatedAt: 'desc'}, {id: 'asc'}],
        });
    }

    create(personaId: string, title: string) {
        return this.prisma.aiChatConversation.create({data: {personaId, title}, select: conversationFields});
    }

    async getMessages(id: string) {
        const row = await this.prisma.aiChatConversation.findUnique({
            where: {id}, select: {...conversationFields, messages: {orderBy: {id: 'asc'}}},
        });
        if (!row) return null;
        const {messages, ...conversation} = row;
        return {conversation, messages};
    }

    async beginMessage(id: string, content: string) {
        const token = randomUUID();
        const now = new Date();
        return this.prisma.$transaction(async tx => {
            // A short database lease survives multiple API processes, without holding a transaction during HTTP.
            const claimed = await tx.aiChatConversation.updateMany({
                where: {id, OR: [{processingUntil: null}, {processingUntil: {lte: now}}]},
                data: {processingToken: token, processingUntil: new Date(now.getTime() + 120000)},
            });
            const conversation = await tx.aiChatConversation.findUnique({where: {id}, select: conversationFields});
            if (!conversation) throw new ChatError('CONVERSATION_NOT_FOUND', 'Nie znaleziono rozmowy.');
            if (!claimed.count) throw new ChatError('CONVERSATION_BUSY', 'Ta rozmowa czeka już na odpowiedź. Spróbuj ponownie za chwilę.');
            const history = await tx.aiChatMessage.findMany({
                where: {conversationId: id}, orderBy: {id: 'desc'}, take: 20,
            });
            const userMessage = await tx.aiChatMessage.create({data: {conversationId: id, role: 'user', content}});
            return {token, conversation, userMessage, history: history.reverse()};
        });
    }

    completeMessage(id: string, token: string, content: string) {
        return this.prisma.$transaction(async tx => {
            const released = await tx.aiChatConversation.updateMany({
                where: {id, processingToken: token}, data: {processingToken: null, processingUntil: null},
            });
            if (!released.count) throw new ChatError('CONVERSATION_BUSY', 'Nie można zapisać odpowiedzi do zmienionej rozmowy. Odśwież historię.');
            return tx.aiChatMessage.create({data: {conversationId: id, role: 'assistant', content}});
        });
    }

    async release(id: string, token: string): Promise<void> {
        await this.prisma.aiChatConversation.updateMany({
            where: {id, processingToken: token}, data: {processingToken: null, processingUntil: null},
        });
    }

    async delete(id: string): Promise<boolean> {
        const result = await this.prisma.aiChatConversation.deleteMany({
            where: {id, OR: [{processingUntil: null}, {processingUntil: {lte: new Date()}}]},
        });
        if (result.count) return true;
        if (await this.prisma.aiChatConversation.findUnique({where: {id}, select: {id: true}})) {
            throw new ChatError('CONVERSATION_BUSY', 'Poczekaj na zakończenie odpowiedzi przed usunięciem rozmowy.');
        }
        return false;
    }
}
