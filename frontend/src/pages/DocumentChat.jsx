import { useMemo, useRef, useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import {
  getUserConversations,
  getUserConversation,
  getConversationMessages,
  createConversationStream,
  deleteConversations,
  sendMessageStream,
} from "../services/user_conversations";
import { getUserFiles } from "../services/user_files";
import { cursorFromPage, loadInitialChatData } from "../services/chat_loading";
import ChatComposer from "../components/documentChat/ChatComposer";
import ChatPanelHeader from "../components/documentChat/ChatPanelHeader";
import ChatSidebar from "../components/documentChat/ChatSidebar";
import ChatThread from "../components/documentChat/ChatThread";
import ChatFileSelector from "../components/documentChat/ChatFileSelector";
import useChatFileSelection from "../components/documentChat/useChatFileSelection";
import createOptimisticMessage from "../components/documentChat/OptimisticMessage";
import PopupBanner from "../components/helpers/PopupBanner";
import ModelSelector from "../components/ModelSelector";

const getMessagePreview = (conversationMessages = []) => {
  if (!Array.isArray(conversationMessages)) {
    return "";
  }

  const latestMessage = [...conversationMessages]
    .reverse()
    .find((message) => message?.message_text?.trim());

  return latestMessage?.message_text.trim() ?? "";
};

const withConversationPreview = (conversation, fallbackPreview = "") => ({
  ...conversation,
  preview:
    conversation?.preview ||
    getMessagePreview(conversation?.conversation_messages) ||
    fallbackPreview,
});

const mergeConversationPreviews = (conversations, previousChats) =>
  conversations.map((conversation) => {
    const previousChat = previousChats.find(
      (chat) => chat.conversation_id === conversation.conversation_id,
    );

    return withConversationPreview(
      {
        ...conversation,
        conversation_messages:
          conversation.conversation_messages ??
          previousChat?.conversation_messages,
      },
      previousChat?.preview,
    );
  });

const CHAT_PAGE_SIZE = 50;
const CHAT_SIDEBAR_STORAGE_KEY = "scrappy-chat-sidebar-collapsed";

export default function DocumentChat() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { conversationId } = useParams();

  const [userFiles, setUserFiles] = useState([]);
  const [userChats, setUserChats] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [chatModel, setChatModel] = useState("");
  const [messages, setMessages] = useState([]);
  const [messagesChatId, setMessagesChatId] = useState(null);
  const [sendingIds, setSendingIds] = useState([]);
  const [mobileFilesOpen, setMobileFilesOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(CHAT_SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [hasMoreChats, setHasMoreChats] = useState(false);
  const [loadingMoreChats, setLoadingMoreChats] = useState(false);
  const [initialChatsLoaded, setInitialChatsLoaded] = useState(false);
  const [chatPageError, setChatPageError] = useState("");
  const [retryChatPage, setRetryChatPage] = useState(0);
  const [multipleSelectedChatIds, setMultipleSelectedChatIds] = useState([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);

  const activeChatId =
    conversationId && conversationId !== "new" ? conversationId : null;
  const activeChatIdRef = useRef(activeChatId);
  activeChatIdRef.current = activeChatId;

  const streamingConversationId = useRef(null);
  const olderCursorRef = useRef(null);
  const loadingMoreChatsRef = useRef(false);
  const messagesRequestVersionRef = useRef(0);
  const sendingIdsRef = useRef(new Set());

  const draftKey = activeChatId ?? "new";
  const draftMessage = drafts[draftKey] ?? "";
  const setDraftMessage = (value) => {
    setDrafts((previousDrafts) => ({ ...previousDrafts, [draftKey]: value }));
  };
  const isSending = sendingIds.includes(draftKey);

  const activeChat = useMemo(() => {
    if (!activeChatId || userChats.length === 0) {
      return null;
    }

    return (
      userChats.find((chat) => chat.conversation_id === activeChatId) ?? null
    );
  }, [userChats, activeChatId]);

  const {
    selectedFileIds,
    busyChatIds: fileSelectionBusyIds,
    handleFileSelect,
    clearSelection,
  } = useChatFileSelection({ activeChatId, activeChat, activeChatIdRef, setUserChats });

  const activeChatFileCount = selectedFileIds.length;
  const selectedFileNames = userFiles
    .filter((file) => selectedFileIds.includes(file.file_id))
    .map((file) => file.name || file.storage_key?.split("/").at(-1) || "Untitled file");

  useEffect(() => { setMobileFilesOpen(false); }, [activeChatId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHAT_SIDEBAR_STORAGE_KEY, String(sidebarCollapsed));
    } catch {
      // A blocked storage API should not prevent the sidebar from toggling.
    }
  }, [sidebarCollapsed]);

  const updateConversationPreview = (
    targetConversationId,
    conversationMessages,
  ) => {
    const preview = getMessagePreview(conversationMessages);

    if (!preview) {
      return;
    }

    setUserChats((previousChats) =>
      previousChats.map((chat) =>
        chat.conversation_id === targetConversationId
          ? {
              ...chat,
              preview,
              conversation_messages: conversationMessages,
            }
          : chat,
      ),
    );
  };

  const handleChatReset = () => {
    setMessages([]);
    setMessagesChatId(null);
    clearSelection();
    setDrafts((previousDrafts) => ({ ...previousDrafts, new: "" }));
    navigate("/chat/new");
  };

  const loadUserConversations = async () => {
    try {
      const conversations = await getUserConversations({ limit: CHAT_PAGE_SIZE });

      const safeConversations = Array.isArray(conversations)
        ? conversations
        : [];

      setUserChats((previousChats) =>
        [
          ...mergeConversationPreviews(safeConversations, previousChats),
          ...previousChats.filter((chat) =>
            !safeConversations.some((current) => current.conversation_id === chat.conversation_id),
          ),
        ],
      );
    } catch (error) {
      console.error("Failed to load user conversations:", error);
    }
  };

  const loadMoreChats = async () => {
    if (loadingMoreChatsRef.current || !hasMoreChats || !olderCursorRef.current) return;
    loadingMoreChatsRef.current = true;
    setLoadingMoreChats(true);
    try {
      const conversations = await getUserConversations({
        limit: CHAT_PAGE_SIZE,
        ...olderCursorRef.current,
      });
      const page = Array.isArray(conversations) ? conversations : [];
      if (page.length) olderCursorRef.current = cursorFromPage(page);
      setHasMoreChats(page.length === CHAT_PAGE_SIZE);
      setUserChats((previousChats) => {
        const knownIds = new Set(previousChats.map((chat) => chat.conversation_id));
        return [...previousChats, ...page.filter((chat) => !knownIds.has(chat.conversation_id))];
      });
    } catch (error) {
      console.error("Failed to load older chats:", error);
    } finally {
      loadingMoreChatsRef.current = false;
      setLoadingMoreChats(false);
    }
  };

  useEffect(() => {
    let shouldIgnore = false;

    const loadChatPageData = async () => {
      try {
        const { chats: conversations, files: user_file_data, chatError, fileError } =
          await loadInitialChatData(
            () => getUserConversations({ limit: CHAT_PAGE_SIZE }),
            getUserFiles,
          );

        if (shouldIgnore) {
          return;
        }

        if (!chatError) {
          const safeConversations = Array.isArray(conversations) ? conversations : [];
          olderCursorRef.current = cursorFromPage(safeConversations);
          setHasMoreChats(safeConversations.length === CHAT_PAGE_SIZE);
          setUserChats((previousChats) => [
            ...mergeConversationPreviews(safeConversations, previousChats),
            ...previousChats.filter((chat) =>
              !safeConversations.some((current) => current.conversation_id === chat.conversation_id),
            ),
          ]);
        }
        setInitialChatsLoaded(true);
        if (!fileError) {
          const userFiles = user_file_data?.files;
          setUserFiles(Array.isArray(userFiles) ? userFiles : []);
        }
        setChatPageError([
          chatError && "Could not load chats.",
          fileError && "Could not load files.",
        ].filter(Boolean).join(" "));
      } catch (error) {
        if (shouldIgnore) {
          return;
        }

        console.error("Failed to load chat page data:", error);
        setInitialChatsLoaded(true);
      }
    };

    loadChatPageData();

    return () => {
      shouldIgnore = true;
    };
  }, [retryChatPage]);

  useEffect(() => {
    if (!initialChatsLoaded || !activeChatId || activeChat) return;
    let shouldIgnore = false;
    getUserConversation(activeChatId)
      .then((conversation) => {
        if (shouldIgnore) return;
        setUserChats((previousChats) => [
          ...previousChats,
          conversation,
        ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
      })
      .catch((error) => {
        if (!shouldIgnore) console.error("Failed to load conversation:", error);
      });
    return () => { shouldIgnore = true; };
  }, [initialChatsLoaded, activeChatId, activeChat]);

  useEffect(() => {
    let shouldIgnore = false;
    if (activeChatId && streamingConversationId.current === activeChatId) return;
    const requestVersion = ++messagesRequestVersionRef.current;
    if (!activeChatId) {
      setMessages([]);
      setMessagesChatId(null);
      return;
    }

    setMessages([]);
    setMessagesChatId(activeChatId);
    getConversationMessages(activeChatId)
      .then((conversationMessages) => {
        if (shouldIgnore || requestVersion !== messagesRequestVersionRef.current) return;
        setMessages(conversationMessages);
        updateConversationPreview(activeChatId, conversationMessages);
      })
      .catch((error) => {
        if (!shouldIgnore && requestVersion === messagesRequestVersionRef.current) {
          console.error("Failed to load conversation messages:", error);
        }
      });
    return () => { shouldIgnore = true; };
  }, [activeChatId]);

  const handleConversionSync = async () => {
    await loadUserConversations();
  };

  const handleNewMessage = async (message) => {
    const trimmedMessage = message.trim();

    // if (selectedFileIds.length < 1){
    //   popupMessage("Please select at least one file before sending a message.", "warning");
    //   return;
    // }

    let sendingKey = activeChatId ?? "new";
    if (!trimmedMessage || !chatModel || sendingIdsRef.current.has(sendingKey)) {
      return;
    }
    sendingIdsRef.current.add(sendingKey);
    setSendingIds([...sendingIdsRef.current]);

    const optimisticUserMessage = createOptimisticMessage({
      messageText: trimmedMessage,
      senderIsAgent: false,
    });

    const optimisticAgentMessage = createOptimisticMessage({
      messageText: "",
      senderIsAgent: true,
      isLoading: true,
    });
    let targetChatId = activeChatId;
    const requestVersion = ++messagesRequestVersionRef.current;
    const isCurrentChat = () =>
      targetChatId === activeChatIdRef.current && requestVersion === messagesRequestVersionRef.current;

    const appendAgentDelta = ({ text }) => {
      if (!isCurrentChat()) return;
      setMessages((previousMessages) =>
        previousMessages.map((message) =>
          message.id === optimisticAgentMessage.id
            ? {
                ...message,
                message_text: `${message.message_text}${text}`,
                is_loading: false,
              }
            : message,
        ),
      );
    };

    const replaceAgentMessage = (agentMessage) => {
      if (isCurrentChat()) {
        setMessages((previousMessages) =>
          previousMessages.map((message) =>
            message.id === optimisticAgentMessage.id ? agentMessage : message,
          ),
        );
      }

      const targetConversationId = targetChatId;
      const preview = agentMessage?.message_text?.trim();

      if (targetConversationId && preview) {
        setUserChats((previousChats) =>
          previousChats.map((chat) =>
            chat.conversation_id === targetConversationId
              ? { ...chat, preview }
              : chat,
          ),
        );
      }
    };

    const showAgentError = (error) => {
      if (!isCurrentChat()) return;
      setMessages((previousMessages) =>
        previousMessages.map((message) =>
          message.id === optimisticAgentMessage.id
            ? {
                ...message,
                message_text: error?.message || "Failed to get a response.",
                is_loading: false,
              }
            : message,
        ),
      );
    };

    setDraftMessage("");
    setMessagesChatId(activeChatId);
    setMessages((previousMessages) => [
      ...(messagesChatId === activeChatId ? previousMessages : []),
      optimisticUserMessage,
      optimisticAgentMessage,
    ]);

    if (activeChatId) {
      setUserChats((previousChats) =>
        previousChats.map((chat) =>
          chat.conversation_id === activeChatId
            ? { ...chat, preview: trimmedMessage }
            : chat,
        ),
      );
    }

    if (!activeChatId) {
      try {
        await createConversationStream(
          {
            user_message: {
              message_text: trimmedMessage,
              sender_is_agent: false,
            },
            relevant_file_ids: selectedFileIds,
            chat_model: chatModel || undefined,
          },
          {
            conversation: (conversation) => {
              const stillOnNewChat = isCurrentChat();
              targetChatId = conversation.conversation_id;

              setUserChats((previousChats) => [
                withConversationPreview(conversation, trimmedMessage),
                ...previousChats.filter(
                  (chat) =>
                    chat.conversation_id !== conversation.conversation_id,
                ),
              ]);

              if (stillOnNewChat) {
                sendingIdsRef.current.delete(sendingKey);
                sendingKey = conversation.conversation_id;
                sendingIdsRef.current.add(sendingKey);
                setSendingIds([...sendingIdsRef.current]);
                streamingConversationId.current = conversation.conversation_id;
                setMessagesChatId(conversation.conversation_id);
                setMessages([
                  ...(conversation.conversation_messages ?? []),
                  optimisticAgentMessage,
                ]);
                navigate(`/chat/${conversation.conversation_id}`, { replace: true });
              }
            },
            delta: appendAgentDelta,
            message: replaceAgentMessage,
            done: () => {
              if (streamingConversationId.current === targetChatId) {
                streamingConversationId.current = null;
              }
            },
          },
        );
      } catch (error) {
        if (streamingConversationId.current === targetChatId) {
          streamingConversationId.current = null;
        }
        console.error("Failed to send message:", error);
        showAgentError(error);
      }
    } else {
      try {
        await sendMessageStream(
          activeChatId,
          {
            message_text: trimmedMessage,
            sender_is_agent: false,
            chat_model: chatModel || undefined,
          },
          {
            user_message: (createdUserMessage) => {
              if (isCurrentChat()) {
                setMessages((previousMessages) =>
                  previousMessages.map((message) =>
                    message.id === optimisticUserMessage.id
                      ? createdUserMessage
                      : message,
                  ),
                );
              }

              const preview = createdUserMessage?.message_text?.trim();

              if (preview) {
                setUserChats((previousChats) =>
                  previousChats.map((chat) =>
                    chat.conversation_id === activeChatId
                      ? { ...chat, preview }
                      : chat,
                  ),
                );
              }
            },
            delta: appendAgentDelta,
            message: replaceAgentMessage,
          },
        );

        await handleConversionSync();
      } catch (error) {
        console.error("Failed to send message:", error);
        showAgentError(error);
      }
    }
    sendingIdsRef.current.delete(sendingKey);
    setSendingIds([...sendingIdsRef.current]);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    handleNewMessage(draftMessage);
  };

  const newChat = () => {
    if (!user) {
      console.warn("No user found, cannot create new chat");
      navigate("/login");
      return false;
    }

    handleChatReset();

    return true;
  };

  const deleteChat = async (conversationIds) => {
    try {
      await deleteConversations(conversationIds);
        if (activeChatIdRef.current && conversationIds.includes(activeChatIdRef.current)) {
          handleChatReset();
        }
        setUserChats((previousChats) =>
          previousChats.filter((chat) => !conversationIds.includes(chat.conversation_id)),
        );
        setMultipleSelectedChatIds((selectedIds) =>
          selectedIds.filter((id) => !conversationIds.includes(id)),
        );
        return true;
    } catch (error) {
      console.error("Failed to delete conversations:", error);
      return false;
    }
  };

  const handleSelectChat = (conversationId) => {
    navigate(`/chat/${conversationId}`);
  };

  return (
    <div className="min-h-[calc(100vh-4.25rem)] bg-slate-50 dark:bg-slate-950">
      <PopupBanner />
      {chatPageError && (
        <div role="alert" className="mx-3 mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {chatPageError} <button type="button" className="underline" onClick={() => setRetryChatPage((value) => value + 1)}>Retry</button>
        </div>
      )}
      <div className="mx-auto flex min-h-[calc(100vh-4.25rem)] w-full max-w-[1800px] flex-col gap-3 px-3 py-3 lg:flex-row lg:gap-0 lg:p-0">
        <ChatSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((previous) => !previous)}
          chats={userChats}
          activeChatId={activeChat?.conversation_id ?? null}
          onSelectChat={handleSelectChat}
          newChat={newChat}
          deleteChat={deleteChat}
          setMultipleSelectedChatIds={setMultipleSelectedChatIds}
          multipleSelectedChatIds={multipleSelectedChatIds}
          multiSelectMode={multiSelectMode}
          setMultiSelectMode={setMultiSelectMode}
          hasMoreChats={hasMoreChats}
          loadingMoreChats={loadingMoreChats}
          onLoadMoreChats={loadMoreChats}
        />

        <section className="flex h-[calc(100vh-25rem)] min-h-[360px] flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:h-[calc(100vh-4.25rem)] lg:min-w-0 lg:rounded-none lg:border-y-0 lg:shadow-none">
          <ChatPanelHeader
            chat={activeChat}
            activeChatFileCount={activeChatFileCount}
          />

          <ChatThread
            messages={messagesChatId === activeChatId ? messages : []}
            username={user?.username ?? "your account"}
            chatId={activeChatId ?? "new"}
          />

          <div className="flex flex-wrap gap-3 border-t border-slate-200 px-3 py-2 dark:border-slate-800">
            <ModelSelector kind="chat" value={chatModel} onChange={setChatModel} />
          </div>

          <button
            type="button"
            onClick={() => setMobileFilesOpen(true)}
            className="mx-3 mb-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-left text-sm font-medium text-indigo-800 lg:hidden dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200"
          >
            {selectedFileNames.length
              ? `Documents (${selectedFileNames.length}): ${selectedFileNames.slice(0, 2).join(", ")}${selectedFileNames.length > 2 ? "…" : ""}`
              : "Choose documents"}
          </button>

          <ChatComposer
            value={draftMessage}
            onChange={setDraftMessage}
            onSubmit={handleSubmit}
            disabled={isSending || !chatModel}
          />
        </section>

        <div className="hidden lg:block lg:w-72 lg:shrink-0 xl:w-80">
          <ChatFileSelector
            selectedChatId={activeChat?.conversation_id ?? "new"}
            userFiles={userFiles}
            selectedFileIds={selectedFileIds}
            onFileSelect={handleFileSelect}
            busy={fileSelectionBusyIds.includes(draftKey)}
          />
        </div>
      </div>
      {mobileFilesOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-950/50 p-2 lg:hidden" onMouseDown={(event) => event.target === event.currentTarget && setMobileFilesOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Choose documents" onKeyDown={(event) => event.key === "Escape" && setMobileFilesOpen(false)} className="flex h-[85vh] w-full flex-col overflow-hidden rounded-2xl bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2 dark:border-slate-700">
              <span className="font-semibold">Choose documents</span>
              <button type="button" autoFocus onClick={() => setMobileFilesOpen(false)} className="rounded-lg px-3 py-2 text-sm font-medium">Close</button>
            </div>
            <ChatFileSelector
              selectedChatId={activeChat?.conversation_id ?? "new"}
              userFiles={userFiles}
              selectedFileIds={selectedFileIds}
              onFileSelect={handleFileSelect}
              busy={fileSelectionBusyIds.includes(draftKey)}
              className="min-h-0 flex-1"
            />
          </div>
        </div>
      )}
    </div>
  );
}
