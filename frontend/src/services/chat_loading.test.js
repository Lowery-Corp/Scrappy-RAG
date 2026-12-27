import assert from "node:assert/strict";
import test from "node:test";
import { cursorFromPage, loadInitialChatData } from "./chat_loading.js";

test("chat data survives a file request failure", async () => {
  const chats = [{ conversation_id: "one", created_at: "2026-01-01T00:00:00Z" }];
  const result = await loadInitialChatData(
    async () => chats,
    async () => { throw new Error("files unavailable"); },
  );
  assert.deepEqual(result.chats, chats);
  assert.equal(result.files, null);
  assert.equal(result.chatError, null);
  assert.match(result.fileError.message, /files unavailable/);
});

test("file data survives a chat request failure", async () => {
  const files = { files: [{ file_id: "file" }] };
  const result = await loadInitialChatData(
    async () => { throw new Error("chats unavailable"); },
    async () => files,
  );
  assert.deepEqual(result.files, files);
  assert.equal(result.chats, null);
  assert.match(result.chatError.message, /chats unavailable/);
});

test("pagination cursor uses the oldest row returned by the server", () => {
  assert.deepEqual(cursorFromPage([
    { conversation_id: "new", created_at: "2026-02-01T00:00:00Z" },
    { conversation_id: "old", created_at: "2026-01-01T00:00:00Z" },
  ]), { beforeCreatedAt: "2026-01-01T00:00:00Z", beforeConversationId: "old" });
  assert.equal(cursorFromPage([]), null);
});
