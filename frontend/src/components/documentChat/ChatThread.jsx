import { useLayoutEffect, useRef, useState } from "react";
import MarkdownMessage from "./MarkdownMessage";

export default function ChatThread({ messages, chatId }) {
  const scrollRef = useRef(null);
  const previousChatIdRef = useRef(chatId);
  const followingRef = useRef(true);
  const [showJump, setShowJump] = useState(false);

  useLayoutEffect(() => {
    const list = scrollRef.current;
    if (!list) return;
    if (previousChatIdRef.current !== chatId) {
      previousChatIdRef.current = chatId;
      followingRef.current = true;
    }
    if (messages.length === 0) {
      list.scrollTop = 0;
      followingRef.current = true;
      return;
    }
    if (followingRef.current) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages, chatId]);

  const handleScroll = (event) => {
    const list = event.currentTarget;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight <= 64;
    followingRef.current = nearBottom;
    setShowJump(!nearBottom);
  };

  const jumpToLatest = () => {
    followingRef.current = true;
    const list = scrollRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    setShowJump(false);
  };

  return (
    <div className="relative min-h-0 flex-1">
    <div ref={scrollRef} onScroll={handleScroll} className="h-full space-y-4 overflow-y-auto bg-zinc-50/70 px-4 py-5 text-left dark:bg-zinc-950 sm:px-6">
      {messages.length === 0 && (
        <div className="mx-auto flex min-h-full max-w-xl flex-col justify-center py-3 sm:py-8">
          <span aria-hidden="true" className="hidden h-10 w-10 items-center justify-center rounded-lg border border-orange-200 bg-orange-50 text-lg font-bold text-orange-700 dark:border-orange-700/40 dark:bg-orange-500/10 dark:text-orange-400 sm:flex">S</span>
          <p className="mt-6 hidden text-[11px] font-bold uppercase tracking-[0.16em] text-orange-700 dark:text-orange-400 sm:block">Document chat</p>
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-cream sm:mt-2 sm:text-3xl">Answers start with your documents.</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-zinc-600 dark:text-cream-muted/80 sm:mt-3">Choose a ready file, pick a model, and ask what you need to know. Each conversation keeps its own document selection.</p>
          <div className="mt-6 hidden border-t border-zinc-200 pt-4 text-xs text-zinc-500 dark:border-zinc-800 dark:text-cream-muted/70 sm:block">Use the files panel to set the context for this chat.</div>
        </div>
      )}

      {messages.map((message) => {
        const isUser = message.sender_is_agent === false;
        const isLoading = message.is_loading === true;

        return (
          <div
            key={message.id}
            className={`flex ${isUser ? "justify-end" : "justify-start"}`}
          >
            <article
              className={`max-w-[88%] rounded-xl px-4 py-3 sm:max-w-[80%] ${
                isUser
                  ? "bg-orange-700 text-white"
                  : "border border-zinc-200 bg-white text-zinc-800 dark:border-cream-line/30 dark:bg-cream-surface/50 dark:text-cream"
              }`}
              aria-live={isLoading ? "polite" : undefined}
            >
              {isLoading ? (
                <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-cream-muted">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-orange-500" />
                  <span className="h-2 w-2 animate-pulse rounded-full bg-orange-500 delay-100" />
                  <span className="h-2 w-2 animate-pulse rounded-full bg-orange-500 delay-200" />
                </div>
              ) : isUser ? (
                <p className="whitespace-pre-wrap text-sm leading-5">
                  {message.message_text}
                </p>
              ) : (
                <MarkdownMessage text={message.message_text} />
              )}
              {!isUser && !isLoading && message.sources?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {message.sources.map((source) => (
                    <span
                      key={source}
                      className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-cream-muted"
                    >
                      {source}
                    </span>
                  ))}
                </div>
              )}
            </article>
          </div>
        );
      })}
    </div>
    {messages.length > 0 && showJump && (
      <button type="button" onClick={jumpToLatest} className="absolute bottom-3 right-4 rounded-full bg-orange-700 px-3 py-1.5 text-xs font-semibold text-white shadow-lg hover:bg-orange-800">
        Jump to latest
      </button>
    )}
    </div>
  );
}
