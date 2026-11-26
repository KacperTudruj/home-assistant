import {FamilyTreeFilename, FamilyTreeProvider} from '../domain/FamilyTreeProvider';

export class GetFamilyTreeFileUseCase {
    constructor(private readonly provider: FamilyTreeProvider) {}

    async execute(filename: FamilyTreeFilename): Promise<Buffer> {
        return this.provider.getFile(filename);
    }
}
