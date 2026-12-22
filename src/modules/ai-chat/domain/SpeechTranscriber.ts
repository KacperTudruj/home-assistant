export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
export const AUDIO_CONTENT_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4'] as const;

export interface AudioRecording {
    data: Buffer;
    contentType: string;
}

export interface SpeechTranscriber {
    transcribe(recording: AudioRecording): Promise<string>;
}

export type SpeechErrorCode = 'INVALID_AUDIO' | 'AUDIO_TOO_LARGE' | 'AUDIO_TOO_LONG' | 'UNSUPPORTED_AUDIO'
    | 'NO_SPEECH' | 'STT_NOT_CONFIGURED' | 'STT_UNAVAILABLE' | 'STT_TIMEOUT' | 'STT_BUSY' | 'STT_UPSTREAM_ERROR';

export class SpeechError extends Error {
    constructor(readonly code: SpeechErrorCode, message: string) { super(message); }
}
