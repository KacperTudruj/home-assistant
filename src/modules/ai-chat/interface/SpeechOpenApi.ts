/**
 * @openapi
 * components:
 *   schemas:
 *     AiChatSpeechError:
 *       type: object
 *       required: [error, code]
 *       properties:
 *         error: { type: string }
 *         code:
 *           type: string
 *           enum: [INVALID_AUDIO, AUDIO_TOO_LARGE, AUDIO_TOO_LONG, UNSUPPORTED_AUDIO, NO_SPEECH, STT_NOT_CONFIGURED, STT_UNAVAILABLE, STT_TIMEOUT, STT_BUSY, STT_UPSTREAM_ERROR, STT_INTERNAL_ERROR]
 *   responses:
 *     AiChatSpeechFailure:
 *       description: Czytelny błąd STT; nagranie nie jest zapisywane trwale.
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AiChatSpeechError' }
 * /api/ai-chat/transcriptions:
 *   post:
 *     tags: [AI Chat]
 *     security: [{ AiChatBasicAuth: [] }]
 *     summary: Rozpoznaj polską mowę przez usługę STT na Windows PC
 *     description: Surowe audio w body (bez multipart). Limit pliku to 5 MiB. Usługa Windows dekoduje i sprawdza twardy limit 60 sekund. UI kończy nagranie po 55 sekundach. Backend jest tylko klientem HTTP, używa STT_BASE_URL i STT_API_TOKEN. Timeout STT to 60 sekund. Tekst nie jest automatycznie wysyłany do Ollamy ani zapisywany jako wiadomość; użytkownik sprawdza go przed wysłaniem.
 *     requestBody:
 *       required: true
 *       content:
 *         audio/webm:
 *           schema: { type: string, format: binary }
 *         audio/ogg:
 *           schema: { type: string, format: binary }
 *         audio/mp4:
 *           schema: { type: string, format: binary }
 *     responses:
 *       200:
 *         description: Rozpoznany tekst, gotowy do poprawienia w polu wiadomości.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [text]
 *               properties:
 *                 text: { type: string, minLength: 1, maxLength: 4000 }
 *       401: { description: Wymagane dotychczasowe Basic Auth aplikacji. }
 *       413:
 *         description: Nagranie przekracza 5 MiB lub 60 sekund.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatSpeechError' }
 *       415:
 *         description: Nieobsługiwany typ nagrania.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatSpeechError' }
 *       422:
 *         description: Puste lub niepoprawne audio, albo brak rozpoznanej mowy.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatSpeechError' }
 *       500: { $ref: '#/components/responses/AiChatSpeechFailure' }
 *       502:
 *         description: Błąd usługi STT lub niepoprawna odpowiedź.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatSpeechError' }
 *       503:
 *         description: Brak konfiguracji STT, niezgodny token, wyłączony komputer lub zajęta usługa.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatSpeechError' }
 *       504:
 *         description: Przekroczony czas transkrypcji.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatSpeechError' }
 */
