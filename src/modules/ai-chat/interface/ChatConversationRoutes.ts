import {Router} from 'express';
import {ChatConversationController} from './ChatConversationController';

export const ChatConversationRoutes = (controller: ChatConversationController) => {
    const router = Router();
    router.get('/ai-chat/conversations', (req, res) => controller.list(req, res));
    router.post('/ai-chat/conversations', (req, res) => controller.create(req, res));
    router.get('/ai-chat/conversations/:id/messages', (req, res) => controller.messages(req, res));
    router.post('/ai-chat/conversations/:id/messages', (req, res) => controller.send(req, res));
    router.delete('/ai-chat/conversations/:id', (req, res) => controller.delete(req, res));
    return router;
};
