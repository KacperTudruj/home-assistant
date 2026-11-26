import {Request, Response} from 'express';
import {GetFamilyTreeFileUseCase} from '../application/GetFamilyTreeFileUseCase';
import {FamilyTreeFilename} from '../domain/FamilyTreeProvider';

export class FamilyTreeController {
    constructor(private readonly getFileUseCase: GetFamilyTreeFileUseCase) {}

    async getPage(_req: Request, res: Response): Promise<void> {
        await this.sendFile('HTML_DLA_RODZICOW.html', 'text/html; charset=utf-8', res);
    }

    async getData(_req: Request, res: Response): Promise<void> {
        await this.sendFile('rodzina.json', 'application/json; charset=utf-8', res);
    }

    private async sendFile(filename: FamilyTreeFilename, contentType: string, res: Response): Promise<void> {
        res.set('Cache-Control', 'no-store');
        try {
            const content = await this.getFileUseCase.execute(filename);
            res.type(contentType).send(content);
        } catch {
            res.status(502).type('text/plain').send(
                'Nie udało się pobrać pliku Family Tree. Sprawdź konfigurację i dostępność Nextclouda.'
            );
        }
    }
}
