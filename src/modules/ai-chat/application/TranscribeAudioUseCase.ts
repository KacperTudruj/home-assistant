import {AUDIO_CONTENT_TYPES, MAX_AUDIO_BYTES, SpeechError, SpeechTranscriber} from '../domain/SpeechTranscriber';

export class TranscribeAudioUseCase {
    constructor(private readonly transcriber: SpeechTranscriber) {}

    async execute(data: unknown, contentType: string): Promise<{text: string}> {
        const type = contentType.split(';')[0].trim().toLowerCase();
        if (!(AUDIO_CONTENT_TYPES as readonly string[]).includes(type)) {
            throw new SpeechError('UNSUPPORTED_AUDIO', 'Obsługiwane nagrania: WebM, Ogg i MP4 z dźwiękiem.');
        }
        if (!Buffer.isBuffer(data) || !data.length) throw new SpeechError('INVALID_AUDIO', 'Nagranie jest puste lub niepoprawne.');
        if (data.length > MAX_AUDIO_BYTES) throw new SpeechError('AUDIO_TOO_LARGE', 'Nagranie może mieć maksymalnie 5 MiB.');
        const text = (await this.transcriber.transcribe({data, contentType: type})).trim();
        if (!text) throw new SpeechError('NO_SPEECH', 'Nie rozpoznano mowy. Spróbuj ponownie, mówiąc bliżej mikrofonu.');
        return {text};
    }
}
