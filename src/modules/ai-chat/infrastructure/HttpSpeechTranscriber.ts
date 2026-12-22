import axios from 'axios';
import {AudioRecording, MAX_AUDIO_BYTES, SpeechError, SpeechTranscriber} from '../domain/SpeechTranscriber';

interface SttConfig {
    baseUrl: string;
    token: string;
    timeoutMs?: number;
}

export class HttpSpeechTranscriber implements SpeechTranscriber {
    constructor(private readonly config: SttConfig) {}

    async transcribe(recording: AudioRecording): Promise<string> {
        let endpoint: URL;
        const token = this.config.token.trim();
        try {
            const url = new URL(this.config.baseUrl.trim());
            if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash
                || token.length < 32 || /\s/.test(token)) throw new Error('Invalid configuration');
            endpoint = new URL(`${url.href.replace(/\/$/, '')}/transcribe`);
        } catch {
            throw new SpeechError('STT_NOT_CONFIGURED', 'Skonfiguruj STT_BASE_URL i STT_API_TOKEN w backendzie.');
        }
        const timeout = this.config.timeoutMs ?? 60000;
        try {
            const response = await axios.post(endpoint.href, recording.data, {
                headers: {Authorization: `Bearer ${token}`, 'Content-Type': recording.contentType},
                timeout, signal: AbortSignal.timeout(timeout), proxy: false, maxRedirects: 0,
                maxBodyLength: MAX_AUDIO_BYTES, maxContentLength: 64 * 1024,
                validateStatus: status => status === 200,
            });
            if (typeof response.data?.text !== 'string' || response.data.text.length > 4000) {
                throw new SpeechError('STT_UPSTREAM_ERROR', 'Usługa STT zwróciła niepoprawny lub zbyt długi tekst. Nagraj krótszą wypowiedź.');
            }
            return response.data.text;
        } catch (error) {
            if (error instanceof SpeechError) throw error;
            if (axios.isAxiosError(error)) {
                if (['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(error.code ?? '')) {
                    throw new SpeechError('STT_TIMEOUT', 'Przekroczono czas rozpoznawania mowy. Spróbuj krótszego nagrania.');
                }
                const status = error.response?.status;
                if (status === 401 || status === 403) throw new SpeechError('STT_NOT_CONFIGURED', 'Sprawdź zgodność STT_API_TOKEN na serwerze i komputerze z Windows.');
                if (status === 429) throw new SpeechError('STT_BUSY', 'Usługa STT przetwarza inne nagranie. Spróbuj za chwilę.');
                if (status === 413) {
                    if (error.response?.data?.code === 'AUDIO_TOO_LONG') throw new SpeechError('AUDIO_TOO_LONG', 'Nagranie może trwać maksymalnie 60 sekund.');
                    throw new SpeechError('AUDIO_TOO_LARGE', 'Nagranie może mieć maksymalnie 5 MiB.');
                }
                if (status === 415) throw new SpeechError('UNSUPPORTED_AUDIO', 'Usługa STT nie obsługuje tego formatu nagrania.');
                if (status === 422) {
                    if (error.response?.data?.code === 'NO_SPEECH') throw new SpeechError('NO_SPEECH', 'Nie rozpoznano mowy. Spróbuj ponownie.');
                    throw new SpeechError('INVALID_AUDIO', 'Nie można odczytać nagrania. Nagraj wypowiedź ponownie.');
                }
                if (!error.response && error.code !== 'ERR_BAD_RESPONSE') {
                    throw new SpeechError('STT_UNAVAILABLE', 'Usługa STT jest niedostępna. Sprawdź komputer z Windows i połączenie LAN.');
                }
            }
            throw new SpeechError('STT_UPSTREAM_ERROR', 'Nie udało się rozpoznać mowy. Sprawdź usługę STT na komputerze z Windows.');
        }
    }
}
