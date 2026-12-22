import {Request, Response} from 'express';
import {SendChatMessageUseCase} from '../application/SendChatMessageUseCase';
import {ChatError, ChatErrorCode} from '../domain/ChatProvider';

const errorStatuses: Record<ChatErrorCode, number> = {
    INVALID: 400,
    PERSONA_NOT_FOUND: 404,
    NOT_CONFIGURED: 503,
    UNAVAILABLE: 503,
    TIMEOUT: 504,
    UPSTREAM_ERROR: 502,
    CONVERSATION_NOT_FOUND: 404,
    CONVERSATION_BUSY: 409,
};

export class AiChatController {
    constructor(private readonly sendMessage: SendChatMessageUseCase) {}

    listPersonas(_req: Request, res: Response): void {
        res.json(this.sendMessage.listPersonas());
    }

    async chat(req: Request, res: Response): Promise<void> {
        res.set('Cache-Control', 'no-store');
        try {
            res.json(await this.sendMessage.execute(req.body));
        } catch (error) {
            if (!(error instanceof ChatError)) throw error;
            res.status(errorStatuses[error.code]).json({error: error.message, code: error.code});
        }
    }
}
