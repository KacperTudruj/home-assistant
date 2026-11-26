export type FamilyTreeFilename = 'HTML_DLA_RODZICOW.html' | 'rodzina.json';

export interface FamilyTreeProvider {
    getFile(filename: FamilyTreeFilename): Promise<Buffer>;
}
