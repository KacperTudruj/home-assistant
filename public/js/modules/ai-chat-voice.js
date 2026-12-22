import {chatRequest} from './ai-chat-api.js';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_RECORDING_MS = 55000;
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

export function initChatVoice({button, cancelButton, status, composer, isAvailable, onBusy}) {
    let active = null;

    function notice(text, error = false) {
        status.textContent = text;
        status.dataset.error = String(error);
    }

    function updateAvailability() {
        const state = active?.state;
        button.disabled = active ? state !== 'recording' : !isAvailable();
        button.textContent = state === 'recording' ? '■ Zakończ' : state === 'requesting' ? 'Czekam…'
            : state === 'transcribing' || state === 'stopping' ? 'Rozpoznaję…' : '🎙 Nagraj';
        button.setAttribute('aria-pressed', String(state === 'recording'));
        cancelButton.hidden = !active;
    }

    function release(job) {
        clearTimeout(job.timer);
        job.stream?.getTracks().forEach(track => track.stop());
        job.stream = null;
    }

    function finishJob(job) {
        release(job);
        job.chunks = [];
        if (active === job) {
            active = null;
            onBusy(false);
            updateAvailability();
        }
    }

    function cancel(text = 'Nagranie anulowane.') {
        const job = active;
        if (!job) return;
        job.discard = true;
        job.abort.abort();
        try { if (job.recorder?.state === 'recording') job.recorder.stop(); }
        catch { /* Always release the physical microphone, including recorder failures. */ }
        finally { finishJob(job); }
        notice(text);
    }

    async function transcribe(job) {
        release(job);
        if (active !== job || job.discard) { job.chunks = []; return; }
        job.state = 'transcribing';
        updateAvailability();
        notice('Rozpoznawanie mowy na komputerze…');
        try {
            const audio = new Blob(job.chunks, {type: job.recorder.mimeType || job.mimeType});
            job.chunks = [];
            if (!audio.size) throw new Error('Nagranie jest puste. Spróbuj ponownie.');
            if (audio.size > MAX_BYTES) throw new Error('Nagranie przekracza 5 MiB. Nagraj krótszą wypowiedź.');
            const result = await chatRequest('/transcriptions', {method: 'POST', audio, signal: job.abort.signal});
            if (active !== job || job.discard) return;
            if (typeof result.text !== 'string' || !result.text.trim()) throw new Error('Nie rozpoznano mowy. Spróbuj ponownie.');
            const previous = composer.value.trim();
            composer.value = previous ? `${previous}\n${result.text.trim()}` : result.text.trim();
            notice(composer.value.length > 4000 ? 'Tekst gotowy. Skróć wiadomość do 4000 znaków przed wysłaniem.'
                : 'Tekst gotowy. Możesz go poprawić, a potem nacisnąć „Wyślij”.');
            composer.focus?.();
        } catch (error) {
            if (active === job && !job.discard) {
                notice(error.name === 'AbortError' ? 'Przekroczono czas transkrypcji. Spróbuj krótszego nagrania.'
                    : error.message || 'Nie udało się rozpoznać mowy. Sprawdź połączenie z serwerem.', true);
            }
        } finally {
            finishJob(job);
        }
    }

    function stop(job) {
        if (active !== job || job.state !== 'recording') return;
        job.state = 'stopping';
        updateAvailability();
        try { job.recorder.stop(); }
        catch { cancel('Nie udało się zakończyć nagrania. Nagraj wypowiedź ponownie.'); }
        release(job);
    }

    async function start() {
        if (!isAvailable()) return;
        if (!globalThis.isSecureContext) {
            notice('Mikrofon wymaga zaufanego HTTPS. Otwórz czat pod adresem https://serwer:8443/ai-chat.', true);
            return;
        }
        if (!globalThis.navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
            notice('Ta przeglądarka nie obsługuje nagrywania dźwięku. Użyj aktualnego Chrome.', true);
            return;
        }
        const mimeType = MIME_TYPES.find(type => MediaRecorder.isTypeSupported(type));
        if (!mimeType) { notice('Brak obsługi formatu WebM, Ogg lub MP4 do nagrywania dźwięku.', true); return; }
        const job = {state: 'requesting', chunks: [], size: 0, mimeType, abort: new AbortController()};
        active = job;
        onBusy(true);
        updateAvailability();
        notice('Zezwól Chrome na użycie mikrofonu. Nagranie rozpocznie się po udzieleniu zgody.');
        try {
            const stream = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1}, video: false});
            if (active !== job || job.discard) { stream.getTracks().forEach(track => track.stop()); return; }
            job.stream = stream;
            job.recorder = new MediaRecorder(stream, {mimeType, audioBitsPerSecond: 64000});
            job.recorder.ondataavailable = event => {
                if (active !== job || job.discard || !event.data.size) return;
                job.size += event.data.size;
                if (job.size > MAX_BYTES) { cancel('Nagranie przekracza 5 MiB. Nagraj krótszą wypowiedź.'); return; }
                job.chunks.push(event.data);
            };
            job.recorder.onstop = () => transcribe(job);
            job.recorder.onerror = () => cancel('Wystąpił błąd mikrofonu. Nagraj wypowiedź ponownie.');
            job.recorder.start(1000);
            job.state = 'recording';
            job.timer = setTimeout(() => stop(job), MAX_RECORDING_MS);
            updateAvailability();
            notice('Nagrywanie… Naciśnij „Zakończ”, aby rozpoznać mowę. Limit: 55 sekund.');
        } catch (error) {
            if (active !== job) return;
            const errors = {
                NotAllowedError: 'Brak zgody na mikrofon. Zezwól na mikrofon w uprawnieniach Chrome i tej witryny.',
                SecurityError: 'Mikrofon jest zablokowany. Sprawdź zaufany HTTPS i uprawnienia witryny.',
                NotFoundError: 'Nie znaleziono mikrofonu. Sprawdź urządzenie i ustawienia Androida.',
                NotReadableError: 'Nie można użyć mikrofonu. Może być zajęty przez inną aplikację.',
            };
            finishJob(job);
            notice(errors[error.name] || 'Nie udało się rozpocząć nagrywania.', true);
        }
    }

    button.addEventListener('click', () => active?.state === 'recording' ? stop(active) : active ? undefined : start());
    cancelButton.addEventListener('click', () => cancel());
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && ['requesting', 'recording'].includes(active?.state)) cancel('Nagranie anulowane po opuszczeniu strony.');
    });
    globalThis.addEventListener?.('pagehide', () => cancel());
    updateAvailability();
    return {updateAvailability};
}
