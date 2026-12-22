/**
 * @openapi
 * components:
 *   parameters:
 *     AiChatConversationId:
 *       in: path
 *       name: id
 *       required: true
 *       schema: { type: string, maxLength: 64 }
 *       description: Identyfikator rozmowy.
 *   schemas:
 *     AiChatConversation:
 *       type: object
 *       required: [id, title, personaId, createdAt, updatedAt]
 *       properties:
 *         id: { type: string }
 *         title: { type: string, maxLength: 120 }
 *         personaId: { type: string, example: ziomek }
 *         createdAt: { type: string, format: date-time }
 *         updatedAt: { type: string, format: date-time }
 *     AiChatStoredMessage:
 *       type: object
 *       required: [id, conversationId, role, content, createdAt]
 *       properties:
 *         id: { type: integer, description: Kolejność wiadomości wyznacza rosnący identyfikator. }
 *         conversationId: { type: string }
 *         role: { type: string, enum: [user, assistant] }
 *         content: { type: string, description: Pełny tekst zapisany w bazie. }
 *         createdAt: { type: string, format: date-time }
 *     AiChatCreateConversation:
 *       type: object
 *       additionalProperties: false
 *       required: [personaId]
 *       properties:
 *         personaId: { type: string, minLength: 1, maxLength: 64, example: ziomek, pattern: '\S' }
 *         title: { type: string, minLength: 1, maxLength: 120, pattern: '\S', description: Opcjonalna nazwa; domyślnie nazwa persony. }
 *     AiChatConversationMessageInput:
 *       type: object
 *       additionalProperties: false
 *       required: [message]
 *       properties:
 *         message: { type: string, minLength: 1, maxLength: 4000, pattern: '\S', example: 'Siema, jak leci?' }
 *   responses:
 *     AiChatConversationInvalid:
 *       description: Niepoprawne dane. Historia i persona nie mogą być nadpisywane podczas wysyłania wiadomości.
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AiChatError' }
 *     AiChatConversationMissing:
 *       description: Nie znaleziono rozmowy lub persony.
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AiChatError' }
 *     AiChatConversationBusy:
 *       description: Rozmowa czeka na odpowiedź. Nie zapisano kolejnej wiadomości ani nie usunięto rozmowy.
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AiChatError' }
 *     AiChatConversationInternalError:
 *       description: Błąd obsługi rozmowy lub bazy. Przed ponowieniem pobierz aktualną historię.
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AiChatError' }
 * /api/ai-chat/conversations:
 *   get:
 *     tags: [AI Chat]
 *     security: [{ AiChatBasicAuth: [] }]
 *     summary: Rozmowy od ostatnio aktywnej
 *     description: Wspólna lista dla użytkowników istniejącego Basic Auth, bez podziału na konta.
 *     responses:
 *       200:
 *         description: Rozmowy z personą, nazwą i datami.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items: { $ref: '#/components/schemas/AiChatConversation' }
 *       401: { description: Wymagane Basic Auth. }
 *       500: { $ref: '#/components/responses/AiChatConversationInternalError' }
 *   post:
 *     tags: [AI Chat]
 *     security: [{ AiChatBasicAuth: [] }]
 *     summary: Utwórz rozmowę ze stałą personą
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AiChatCreateConversation' }
 *     responses:
 *       201:
 *         description: Utworzona pusta rozmowa. Nie wymaga dostępności Ollamy.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatConversation' }
 *       400: { $ref: '#/components/responses/AiChatConversationInvalid' }
 *       401: { description: Wymagane Basic Auth. }
 *       404: { $ref: '#/components/responses/AiChatConversationMissing' }
 *       500: { $ref: '#/components/responses/AiChatConversationInternalError' }
 * /api/ai-chat/conversations/{id}/messages:
 *   parameters:
 *     - $ref: '#/components/parameters/AiChatConversationId'
 *   get:
 *     tags: [AI Chat]
 *     security: [{ AiChatBasicAuth: [] }]
 *     summary: Pobierz pełną zapisaną historię rozmowy
 *     responses:
 *       200:
 *         description: Rozmowa i wszystkie wiadomości w kolejności wysłania.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [conversation, messages]
 *               properties:
 *                 conversation: { $ref: '#/components/schemas/AiChatConversation' }
 *                 messages:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/AiChatStoredMessage' }
 *       400: { $ref: '#/components/responses/AiChatConversationInvalid' }
 *       401: { description: Wymagane Basic Auth. }
 *       404: { $ref: '#/components/responses/AiChatConversationMissing' }
 *       500: { $ref: '#/components/responses/AiChatConversationInternalError' }
 *   post:
 *     tags: [AI Chat]
 *     security: [{ AiChatBasicAuth: [] }]
 *     summary: Zapisz wiadomość i uzyskaj odpowiedź persony
 *     description: Backend sam pobiera historię z PostgreSQL. Do Ollamy trafia do 20 ostatnich wpisów i 16000 znaków łącznie z nową wiadomością. Pojedynczy wpis kontekstu jest skracany do 4000 znaków; w bazie pozostaje pełny. Wiadomość użytkownika jest zapisywana przed HTTP do Ollamy, odpowiedź po sukcesie. Błędy po zapisie mają userMessageSaved=true. Brak automatycznych ponowień; po utracie połączenia pobierz historię przed ponownym wysłaniem. Limit czasu Ollamy to 60 sekund. Równoległy zapis lub usunięcie aktywnej rozmowy zwraca 409.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AiChatConversationMessageInput' }
 *     responses:
 *       201:
 *         description: Zapisane wiadomości użytkownika i asystenta.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [userMessage, assistantMessage]
 *               properties:
 *                 userMessage: { $ref: '#/components/schemas/AiChatStoredMessage' }
 *                 assistantMessage: { $ref: '#/components/schemas/AiChatStoredMessage' }
 *       400: { $ref: '#/components/responses/AiChatConversationInvalid' }
 *       401: { description: Wymagane Basic Auth. }
 *       404: { $ref: '#/components/responses/AiChatConversationMissing' }
 *       409: { $ref: '#/components/responses/AiChatConversationBusy' }
 *       413: { description: Przekroczono wspólny limit body Express (100 KB). }
 *       500: { $ref: '#/components/responses/AiChatConversationInternalError' }
 *       502:
 *         description: Błędna odpowiedź Ollamy lub brak modelu. Wiadomość użytkownika zachowana.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatError' }
 *       503:
 *         description: Brak konfiguracji lub niedostępna Ollama. Wiadomość użytkownika zachowana.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatError' }
 *       504:
 *         description: Timeout Ollamy. Wiadomość użytkownika zachowana.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/AiChatError' }
 * /api/ai-chat/conversations/{id}:
 *   parameters:
 *     - $ref: '#/components/parameters/AiChatConversationId'
 *   delete:
 *     tags: [AI Chat]
 *     security: [{ AiChatBasicAuth: [] }]
 *     summary: Usuń rozmowę i jej wiadomości
 *     responses:
 *       204: { description: Rozmowa i jej historia usunięte. }
 *       400: { $ref: '#/components/responses/AiChatConversationInvalid' }
 *       401: { description: Wymagane Basic Auth. }
 *       404: { $ref: '#/components/responses/AiChatConversationMissing' }
 *       409: { $ref: '#/components/responses/AiChatConversationBusy' }
 *       500: { $ref: '#/components/responses/AiChatConversationInternalError' }
 */
