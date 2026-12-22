import axios from 'axios';
import {ChatError, ChatMessage, ChatProvider} from '../domain/ChatProvider';

interface OllamaConfig {
    baseUrl: string;
    model: string;
    timeoutMs?: number;
}

export class OllamaChatProvider implements ChatProvider {
    constructor(private readonly config: OllamaConfig) {}

    async chat(messages: ChatMessage[]): Promise<string> {
        const baseUrl = this.config.baseUrl.trim();
        const model = this.config.model.trim();
        let endpoint: URL;
        try {
            const url = new URL(baseUrl);
            if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
                || url.search || url.hash || !model) throw new Error('Invalid configuration');
            endpoint = new URL(`${url.href.replace(/\/$/, '')}/api/chat`);
        } catch {
            throw new ChatError('NOT_CONFIGURED', 'Skonfiguruj poprawne OLLAMA_BASE_URL i OLLAMA_MODEL na serwerze.');
        }

        const timeout = this.config.timeoutMs ?? 60000;
        try {
            const response = await axios.post(endpoint.href, {model, messages, stream: false}, {
                timeout,
                signal: AbortSignal.timeout(timeout),
                proxy: false,
                maxRedirects: 0,
                maxContentLength: 1024 * 1024,
                maxBodyLength: 128 * 1024,
                validateStatus: status => status === 200,
            });
            const data = response.data;
            if (data?.done !== true || data?.message?.role !== 'assistant'
                || typeof data.message.content !== 'string' || !data.message.content.trim()
                || data.message.tool_calls?.length) {
                throw new ChatError('UPSTREAM_ERROR', 'Ollama zwróciła niepoprawną odpowiedź tekstową.');
            }
            return data.message.content.trim();
        } catch (error) {
            if (error instanceof ChatError) throw error;
            if (axios.isAxiosError(error)) {
                if (['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(error.code ?? '')) {
                    throw new ChatError('TIMEOUT', 'Przekroczono czas oczekiwania na odpowiedź Ollamy. Spróbuj ponownie.');
                }
                if (!error.response && error.code !== 'ERR_BAD_RESPONSE') {
                    throw new ChatError('UNAVAILABLE', 'Ollama jest niedostępna. Sprawdź, czy komputer jest włączony i dostępny w sieci LAN.');
                }
                if (error.response?.status === 404) {
                    throw new ChatError('UPSTREAM_ERROR', 'Ollama nie znalazła modelu lub endpointu. Sprawdź OLLAMA_MODEL i OLLAMA_BASE_URL.');
                }
            }
            throw new ChatError('UPSTREAM_ERROR', 'Nie udało się uzyskać odpowiedzi Ollamy. Sprawdź usługę i model na komputerze z Windows.');
        }
    }
}
