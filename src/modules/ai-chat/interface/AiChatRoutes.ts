import {Router} from 'express';
import {AiChatController} from './AiChatController';

export const AiChatRoutes = (controller: AiChatController) => {
    const router = Router();
    router.get('/ai-chat/personas', (req, res) => controller.listPersonas(req, res));
    router.post('/ai-chat', (req, res) => controller.chat(req, res));
    return router;
};
