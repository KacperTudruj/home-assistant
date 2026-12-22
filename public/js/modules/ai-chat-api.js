export async function chatRequest(path, {method = 'GET', body, audio, signal} = {}) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, {once: true});
    if (signal?.aborted) controller.abort();
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
        const response = await fetch(`/api/ai-chat${path}`, {
            method, credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
            headers: audio ? {'Content-Type': audio.type} : body === undefined ? {} : {'Content-Type': 'application/json'},
            ...(audio ? {body: audio} : body === undefined ? {} : {body: JSON.stringify(body)}),
        });
        if (response.status === 204) return undefined;
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const error = new Error(response.status === 401 ? 'Sesja wymaga logowania. Odśwież stronę i zaloguj się ponownie.'
                : data.error || 'Nie udało się obsłużyć żądania. Odśwież historię przed ponowieniem.');
            error.code = data.code;
            error.userMessageSaved = data.userMessageSaved === true;
            throw error;
        }
        return data;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
    }
}
