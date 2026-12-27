export const cursorFromPage = (page) => {
  const oldest = page.at(-1);
  return oldest?.created_at && oldest?.conversation_id
    ? { beforeCreatedAt: oldest.created_at, beforeConversationId: oldest.conversation_id }
    : null;
};

export const loadInitialChatData = async (loadChats, loadFiles) => {
  const [chatResult, fileResult] = await Promise.allSettled([loadChats(), loadFiles()]);
  return {
    chats: chatResult.status === "fulfilled" ? chatResult.value : null,
    files: fileResult.status === "fulfilled" ? fileResult.value : null,
    chatError: chatResult.status === "rejected" ? chatResult.reason : null,
    fileError: fileResult.status === "rejected" ? fileResult.reason : null,
  };
};
