import axios from 'axios';
import {FamilyTreeFilename, FamilyTreeProvider} from '../domain/FamilyTreeProvider';

interface NextcloudFamilyTreeConfig {
    webdavUrl: string;
    username: string;
    password: string;
    directory: string;
}

export class NextcloudFamilyTreeProvider implements FamilyTreeProvider {
    constructor(private readonly config: NextcloudFamilyTreeConfig) {}

    async getFile(filename: FamilyTreeFilename): Promise<Buffer> {
        const {webdavUrl, username, password, directory} = this.config;
        if (!webdavUrl || !username || !password || !directory) {
            throw new Error('Family Tree Nextcloud configuration is missing.');
        }

        const baseUrl = webdavUrl.endsWith('/') ? webdavUrl : `${webdavUrl}/`;
        const relativePath = [...directory.split('/').filter(Boolean), filename]
            .map(segment => encodeURIComponent(segment))
            .join('/');

        const response = await axios.get<Buffer>(new URL(relativePath, baseUrl).href, {
            auth: {username, password},
            responseType: 'arraybuffer',
            timeout: 15000,
            maxContentLength: 25 * 1024 * 1024,
            maxRedirects: 0,
            validateStatus: status => status === 200,
        });

        return response.data;
    }
}
