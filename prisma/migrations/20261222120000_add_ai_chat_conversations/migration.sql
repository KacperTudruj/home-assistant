CREATE TYPE "AiChatMessageRole" AS ENUM ('user', 'assistant');

CREATE TABLE "AiChatConversation" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "personaId" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "processingToken" TEXT,
    "processingUntil" TIMESTAMP(3),
    CONSTRAINT "AiChatConversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiChatMessage" (
    "id" SERIAL NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" "AiChatMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiChatMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiChatConversation_updatedAt_idx" ON "AiChatConversation"("updatedAt");
CREATE INDEX "AiChatMessage_conversationId_id_idx" ON "AiChatMessage"("conversationId", "id");
ALTER TABLE "AiChatMessage" ADD CONSTRAINT "AiChatMessage_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "AiChatConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Make the chat discoverable on existing home pages without running the seed.
INSERT INTO "App" ("id", "key", "name", "description", "icon", "route", "enabled", "order")
VALUES ('ai-chat-app', 'ai-chat', 'Czat AI', 'Rozmowy z wybraną personą', '💬', '/ai-chat', true, 6)
ON CONFLICT ("key") DO NOTHING;
