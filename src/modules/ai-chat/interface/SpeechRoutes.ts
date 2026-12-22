import express, {Response, Router} from 'express';
import {TranscribeAudioUseCase} from '../application/TranscribeAudioUseCase';
import {AUDIO_CONTENT_TYPES, MAX_AUDIO_BYTES, SpeechError, SpeechErrorCode} from '../domain/SpeechTranscriber';

const statuses: Record<SpeechErrorCode, number> = {
    INVALID_AUDIO: 422, AUDIO_TOO_LARGE: 413, AUDIO_TOO_LONG: 413, UNSUPPORTED_AUDIO: 415,
    NO_SPEECH: 422, STT_NOT_CONFIGURED: 503, STT_UNAVAILABLE: 503, STT_TIMEOUT: 504,
    STT_BUSY: 503, STT_UPSTREAM_ERROR: 502,
};

function failure(res: Response, error: SpeechError): void {
    res.status(statuses[error.code]).json({error: error.message, code: error.code});
}

export const SpeechRoutes = (transcribe: TranscribeAudioUseCase) => {
    const router = Router();
    const audioBody = express.raw({type: () => true, limit: MAX_AUDIO_BYTES, inflate: false});
    router.post('/ai-chat/transcriptions', (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        const type = (req.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
        if (!(AUDIO_CONTENT_TYPES as readonly string[]).includes(type)) {
            failure(res, new SpeechError('UNSUPPORTED_AUDIO', 'Wyślij nagranie jako audio/webm, audio/ogg lub audio/mp4.'));
            return;
        }
        audioBody(req, res, error => {
            if (error) {
                const status = (error as {status?: number}).status;
                if (status === 413) failure(res, new SpeechError('AUDIO_TOO_LARGE', 'Nagranie może mieć maksymalnie 5 MiB.'));
                else failure(res, new SpeechError('INVALID_AUDIO', 'Nie można odczytać danych nagrania.'));
                return;
            }
            next();
        });
    }, async (req, res) => {
        try {
            res.json(await transcribe.execute(req.body, req.get('Content-Type') || ''));
        } catch (error) {
            if (error instanceof SpeechError) failure(res, error);
            else res.status(500).json({error: 'Nie udało się obsłużyć nagrania.', code: 'STT_INTERNAL_ERROR'});
        }
    });
    return router;
};
