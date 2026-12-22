/**
 * @openapi
 * components:
 *   securitySchemes:
 *     AiChatBasicAuth:
 *       type: http
 *       scheme: basic
 *   schemas:
 *     AiChatHistoryMessage:
 *       type: object
 *       additionalProperties: false
 *       required: [role, content]
 *       properties:
 *         role: { type: string, enum: [user, assistant] }
 *         content: { type: string, minLength: 1, maxLength: 4000, pattern: '\S' }
 *     AiChatInput:
 *       type: object
 *       additionalProperties: false
 *       required: [personaId, message]
 *       description: Maksymalnie 16000 znaków łącznie po usunięciu skrajnych białych znaków. Prompt systemowy i model ustala wyłącznie backend. Brak zapisu rozmów; klient przesyła historię przy każdym żądaniu.
 *       properties:
 *         personaId: { type: string, minLength: 1, maxLength: 64, example: ziomek, pattern: '\S' }
 *         message: { type: string, minLength: 1, maxLength: 4000, example: 'Siema, jak leci?', pattern: '\S' }
 *         history:
 *           type: array
 *           maxItems: 20
 *           items: { $ref: '#/components/schemas/AiChatHistoryMessage' }
 *     AiChatResponse:
 *       type: object
 *       required: [personaId, message]
 *       properties:
 *         personaId: { type: string, example: ziomek }
 *         message:
 *           type: object
 *           required: [role, content]
 *           properties:
 *             role: { type: string, enum: [assistant] }
 *             content: { type: string }
 *     AiChatError:
 *       type: object
 *       required: [error, code]
 *       properties:
 *         error: { type: string }
 *         code:
 *           type: string
 *           enum: [INVALID, PERSONA_NOT_FOUND, NOT_CONFIGURED, UNAVAILABLE, TIMEOUT, UPSTREAM_ERROR, CONVERSATION_NOT_FOUND, CONVERSATION_BUSY, INTERNAL_ERROR]
 *         userMessageSaved: { type: boolean, description: Wiadomość użytkownika została zapisana mimo błędu odpowiedzi. }
 * /api/ai-chat/personas:
 *   get:
 *     tags: [AI Chat]
 *     security: [{ AiChatBasicAuth: [] }]
 *     summary: Dostępne persony bez promptów systemowych
 *     responses:
 *       200:
 *         description: Katalog person zarządzany na backendzie.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 required: [id, name, description]
 *                 properties:
 *                   id: { type: string, example: ziomek }
 *                   name: { type: string, example: Ziomek }
 *                   description: { type: string }
 *       401: { description: Brak prawidłowych danych Basic Auth. }
 * /api/ai-chat:
 *   post:
 *     tags: [AI Chat]
 *     security: [{ AiChatBasicAuth: [] }]
 *     summary: Bezstanowa rozmowa z personą (zgodność z dotychczasowym API)
 *     description: Wyłącznie rozmowa tekstowa, bez narzędzi i wykonywania akcji. Backend wysyła żądanie HTTP do Ollamy w LAN, bez streamingu. Limit czasu to 60 sekund; brak automatycznych ponowień i pobierania modeli.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AiChatInput' }
 *     responses:
 *       200:
 *         description: Odpowiedź tekstowa persony.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatResponse' }
 *       400:
 *         description: Niepoprawne dane (INVALID); błędny JSON obsługuje wspólny parser Express.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatError' }
 *       401: { description: Brak prawidłowych danych Basic Auth. }
 *       404:
 *         description: Nieznana persona (PERSONA_NOT_FOUND).
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatError' }
 *       413: { description: Przekroczono wspólny limit body Express (100 KB). }
 *       502:
 *         description: Błąd Ollamy, brak modelu lub niepoprawna odpowiedź (UPSTREAM_ERROR).
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatError' }
 *       503:
 *         description: Brak konfiguracji (NOT_CONFIGURED) lub niedostępny komputer z Ollamą (UNAVAILABLE).
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatError' }
 *       504:
 *         description: Przekroczony limit czasu (TIMEOUT).
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatError' }
 */
