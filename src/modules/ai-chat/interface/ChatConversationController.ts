import {Request, Response} from 'express';
import {ChatConversationUseCases} from '../application/ChatConversationUseCases';
import {ChatError} from '../domain/ChatProvider';

export class ChatConversationController {
    constructor(private readonly useCases: ChatConversationUseCases) {}

    private async respond(res: Response, action: () => Promise<unknown>, status = 200): Promise<void> {
        res.set('Cache-Control', 'no-store');
        try {
            const result = await action();
            if (status === 204) res.status(204).send();
            else res.status(status).json(result);
        } catch (error) {
            if (!(error instanceof ChatError)) {
                res.status(500).json({error: 'Nie udało się obsłużyć rozmowy. Odśwież historię przed ponowieniem wiadomości.', code: 'INTERNAL_ERROR'});
                return;
            }
            const status = error.code === 'INVALID' ? 400
                : ['CONVERSATION_NOT_FOUND', 'PERSONA_NOT_FOUND'].includes(error.code) ? 404
                : error.code === 'CONVERSATION_BUSY' ? 409
                : error.code === 'TIMEOUT' ? 504
                : ['NOT_CONFIGURED', 'UNAVAILABLE'].includes(error.code) ? 503 : 502;
            res.status(status).json({
                error: error.message, code: error.code,
                ...(error.userMessageSaved ? {userMessageSaved: true} : {}),
            });
        }
    }

    async list(_req: Request, res: Response): Promise<void> { await this.respond(res, () => this.useCases.list()); }
    async create(req: Request, res: Response): Promise<void> { await this.respond(res, () => this.useCases.create(req.body), 201); }
    async messages(req: Request<{id: string}>, res: Response): Promise<void> { await this.respond(res, () => this.useCases.getMessages(req.params.id)); }
    async send(req: Request<{id: string}>, res: Response): Promise<void> { await this.respond(res, () => this.useCases.sendMessage(req.params.id, req.body), 201); }
    async delete(req: Request<{id: string}>, res: Response): Promise<void> { await this.respond(res, () => this.useCases.delete(req.params.id), 204); }
}
