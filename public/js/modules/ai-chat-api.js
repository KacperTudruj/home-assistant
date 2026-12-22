export async function chatRequest(path, {method = 'GET', body} = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
        const response = await fetch(`/api/ai-chat${path}`, {
            method, credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
            headers: body === undefined ? {} : {'Content-Type': 'application/json'},
            ...(body === undefined ? {} : {body: JSON.stringify(body)}),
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
    }
}
