import { useLayoutEffect, useMemo, useRef, useState } from "react";

const getChatPreview = (chat) => {
  const directPreview =
    chat?.preview ||
    chat?.last_message?.message_text ||
    chat?.latest_message?.message_text ||
    chat?.last_message_text ||
    chat?.latest_message_text;

  if (directPreview?.trim()) {
    return directPreview.trim();
  }

  if (!Array.isArray(chat?.conversation_messages)) {
    return "";
  }

  const latestMessage = [...chat.conversation_messages]
    .reverse()
    .find((message) => message?.message_text?.trim());

  return latestMessage?.message_text.trim() ?? "";
};

export default function ChatSidebar({
  collapsed,
  onToggleCollapsed,
  chats,
  activeChatId,
  onSelectChat,
  newChat,
  deleteChat,
  multiSelectMode,
  setMultiSelectMode,
  multipleSelectedChatIds,
  setMultipleSelectedChatIds,
  hasMoreChats,
  loadingMoreChats,
  onLoadMoreChats,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const listRef = useRef(null);
  const previousCountRef = useRef(0);
  const pendingScrollHeightRef = useRef(null);
  const pendingOldestChatIdRef = useRef(null);
  const savedScrollTopRef = useRef(0);
  const restoreScrollRef = useRef(false);
  const userChats = useMemo(() => (Array.isArray(chats) ? chats : []), [chats]);
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const filteredChats = useMemo(() => {
    if (!normalizedSearchQuery) {
      return userChats;
    }

    return userChats.filter((chat) => {
      const chatName = chat.conversation_name || "New Chat";
      const chatPreview = getChatPreview(chat);

      return `${chatName} ${chatPreview}`
        .toLowerCase()
        .includes(normalizedSearchQuery);
    });
  }, [userChats, normalizedSearchQuery]);

  const filteredChatIds = filteredChats.map((chat) => chat.conversation_id);
  const allFilteredChatsSelected =
    filteredChatIds.length > 0 &&
    filteredChatIds.every((chatId) => multipleSelectedChatIds.includes(chatId));

  const toggleChatSelection = (chatId) => {
    setMultipleSelectedChatIds((previousChatIds) =>
      previousChatIds.includes(chatId)
        ? previousChatIds.filter((selectedChatId) => selectedChatId !== chatId)
        : [...previousChatIds, chatId],
    );
  };

  const toggleSelectAll = () => {
    setMultipleSelectedChatIds((previousChatIds) => {
      if (allFilteredChatsSelected) {
        return previousChatIds.filter(
          (selectedChatId) => !filteredChatIds.includes(selectedChatId),
        );
      }

      return Array.from(new Set([...previousChatIds, ...filteredChatIds]));
    });
  };

  const confirmDelete = async (chatIds) => {
    if (chatIds.length === 0) return;
    const names = chatIds.map((chatId) =>
      userChats.find((chat) => chat.conversation_id === chatId)?.conversation_name || "New Chat",
    );
    const description = names.length === 1
      ? `Delete chat "${names[0]}"? This cannot be undone.`
      : `Delete ${names.length} selected chats? This cannot be undone.`;
    if (!window.confirm(description)) return;
    setDeleteError("");
    const deleted = await deleteChat(chatIds);
    if (!deleted) {
      setDeleteError("Could not delete selected chats. Please try again.");
      return;
    }
    setMultipleSelectedChatIds((previousIds) => previousIds.filter((id) => !chatIds.includes(id)));
  };

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;

    if (restoreScrollRef.current) {
      list.scrollTop = savedScrollTopRef.current;
      restoreScrollRef.current = false;
    }

    if (pendingScrollHeightRef.current !== null &&
        userChats.at(-1)?.conversation_id !== pendingOldestChatIdRef.current) {
      list.scrollTop += list.scrollHeight - pendingScrollHeightRef.current;
      pendingScrollHeightRef.current = null;
      pendingOldestChatIdRef.current = null;
    } else if (pendingScrollHeightRef.current !== null && !loadingMoreChats) {
      pendingScrollHeightRef.current = null;
      pendingOldestChatIdRef.current = null;
    } else if (previousCountRef.current === 0 && userChats.length > 0) {
      list.scrollTop = list.scrollHeight;
    }

    previousCountRef.current = userChats.length;
  }, [userChats, loadingMoreChats, collapsed]);

  const collapseSidebar = () => {
    savedScrollTopRef.current = listRef.current?.scrollTop ?? 0;
    restoreScrollRef.current = true;
    onToggleCollapsed();
  };

  const loadOlderChats = () => {
    if (!hasMoreChats || loadingMoreChats) return;
    pendingScrollHeightRef.current = listRef.current?.scrollHeight ?? null;
    pendingOldestChatIdRef.current = userChats.at(-1)?.conversation_id ?? null;
    onLoadMoreChats();
  };

  const handleListScroll = (event) => {
    const list = event.currentTarget;
    if (list.scrollHeight > list.clientHeight && list.scrollTop <= 24) {
      loadOlderChats();
    }
  };

  return (
    <aside aria-label="Chats sidebar" className={`flex w-full flex-col rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900 lg:h-[calc(100vh-4.25rem)] lg:shrink-0 lg:rounded-none lg:border-y-0 lg:border-l-0 lg:shadow-none ${collapsed ? "lg:w-14" : "lg:w-80"}`}>
      {collapsed ? (
        <div className="flex items-center gap-2 p-2 lg:flex-col">
          <button type="button" onClick={onToggleCollapsed} aria-label="Expand chats sidebar" aria-expanded="false" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-lg font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-cream-muted dark:hover:bg-zinc-800">
            →
          </button>
          <span className="text-xs font-semibold text-zinc-500 dark:text-cream-muted/80 lg:py-2 lg:[writing-mode:vertical-rl]">Chats</span>
          <button type="button" onClick={() => newChat()} aria-label="New chat" className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-700 text-lg font-semibold text-white hover:bg-orange-800 lg:ml-0">
            +
          </button>
        </div>
      ) : (
      <>
      <div className="border-b border-zinc-200 p-4 text-left dark:border-zinc-800">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-orange-600 dark:text-orange-300">
              Document Chat
            </p>
            <h2 className="m-0 text-xl font-bold tracking-tight text-zinc-950 dark:text-cream">
              Chats
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="rounded-lg bg-orange-700 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-orange-800"
              onClick={() => newChat()}
            >
              New
            </button>
            <button type="button" onClick={collapseSidebar} aria-label="Collapse chats sidebar" aria-expanded="true" className="rounded-lg border border-zinc-200 px-2.5 py-1 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-cream-muted dark:hover:bg-zinc-800">
              ←
            </button>
          </div>
        </div>

        <label className="mt-2 block">
          <span className="sr-only">Search loaded chats</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search loaded chats"
            className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-orange-500 focus:bg-white focus:ring-4 focus:ring-orange-500/10 dark:border-zinc-700 dark:bg-zinc-950 dark:text-cream dark:focus:bg-zinc-950"
          />
        </label>

        {/* Multi-select actions */}
        <div className="mt-2 flex items-center justify-between gap-1.5">
          <button
            type="button"
            className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-cream-muted dark:hover:bg-zinc-800"
            onClick={() => {
              // toggle multi-select mode
              setMultiSelectMode(!multiSelectMode);
              if (multiSelectMode) {
                setMultipleSelectedChatIds([]);
              }
            }}
          >
            {multiSelectMode ? "Cancel" : "Select"}
          </button>

          {multiSelectMode && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-cream-muted dark:hover:bg-zinc-800"
                onClick={toggleSelectAll}
                disabled={filteredChatIds.length === 0}
              >
                {allFilteredChatsSelected ? "Clear loaded" : "Select loaded"}
              </button>

              <button
                type="button"
                disabled={multipleSelectedChatIds.length === 0}
                className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-rose-300 dark:disabled:bg-rose-900"
                onClick={() => {
                  if (multipleSelectedChatIds.length === 0) return;
                  confirmDelete(multipleSelectedChatIds);
                }}
              >
                Delete
                {multipleSelectedChatIds.length > 0
                  ? ` (${multipleSelectedChatIds.length})`
                  : ""}
              </button>
            </div>
          )}
        </div>
        {deleteError && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{deleteError}</p>}
      </div>

      <div ref={listRef} onScroll={handleListScroll} className="flex max-h-28 flex-col gap-1.5 overflow-y-auto p-1.5 lg:max-h-none lg:min-h-0 lg:flex-1">
        {hasMoreChats && (
          <button type="button" onClick={loadOlderChats} disabled={loadingMoreChats} className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-orange-600 hover:bg-orange-50 disabled:opacity-50 dark:text-orange-300 dark:hover:bg-zinc-800">
            {loadingMoreChats ? "Loading..." : "Load older chats"}
          </button>
        )}
        {[...filteredChats].reverse().map((chat) => {
          const isActive = chat.conversation_id === activeChatId;
          const chatName = chat.conversation_name || "New Chat";
          const chatPreview = getChatPreview(chat) || "No messages yet.";
          const updatedAt = new Date(chat.updated_at).toLocaleString();
          const relevantFilesCount = chat.relevant_file_ids?.length ?? 0;
          const chatId = chat.conversation_id;

          const isSelected = multipleSelectedChatIds.includes(chatId);

          return (
            <div
              key={chatId}
              className={`group min-w-56 rounded-md border px-2 py-1.5 text-left transition-colors lg:min-w-0 ${
                isActive
                  ? "border-orange-300 border-l-2 border-l-orange-600 bg-orange-50 dark:border-orange-700/60 dark:border-l-orange-500 dark:bg-orange-500/10"
                  : "border-transparent bg-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
              } ${
                isSelected
                  ? "ring-2 ring-red-400 dark:ring-red-500"
                  : ""
              }`}
            >
              <div className="flex items-start gap-1.5">
                {multiSelectMode && (
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleChatSelection(chatId)}
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-zinc-300 text-orange-600 focus:ring-orange-500 dark:border-zinc-600 dark:bg-zinc-900"
                    aria-label={`Select ${chatName}`}
                  />
                )}

                <button
                  type="button"
                  onClick={() => onSelectChat(chatId)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-zinc-900 dark:text-cream">
                      {chatName}
                    </span>

                    <span className="shrink-0 text-[10px] leading-4 text-zinc-500 dark:text-cream-muted/80">
                      {updatedAt}
                    </span>
                  </div>

                  <p className="mt-0.5 overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-zinc-600 dark:text-cream-muted">
                    {chatPreview}
                  </p>
                </button>
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-1.5">
                <div className="inline-flex rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-700 dark:text-cream-muted">
                  {relevantFilesCount} documents
                </div>

                {!multiSelectMode && (
                  <button
                    type="button"
                    className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-red-600 opacity-100 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 lg:opacity-0 lg:group-hover:opacity-100"
                    onClick={() => confirmDelete([chatId])}
                    aria-label={`Delete ${chatName}`}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {filteredChats.length === 0 && (
          <p className="px-2 py-3 text-sm text-zinc-500 dark:text-cream-muted/80">
            {searchQuery ? "No loaded chats match your search. Load older chats to search them." : "No chats yet."}
          </p>
        )}
      </div>
      </>
      )}
    </aside>
  );
}
