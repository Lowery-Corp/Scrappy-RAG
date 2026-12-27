export default function ChatPanelHeader({ chat, activeChatFileCount = 0 }) {
  const documentCount = chat?.relevant_file_ids?.length ?? activeChatFileCount;
  const conversationName = chat?.conversation_name ?? "New Conversation";

  return (
    <header className="border-b border-cream-line/40 px-5 py-5 text-left sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-300">Document chat</p>
          <h1 className="mt-2 truncate text-2xl font-semibold tracking-tight text-cream">
            {conversationName}
          </h1>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-600 dark:border-cream-line/60 dark:bg-cream-surface dark:text-cream">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-orange-500" />
          {documentCount} {documentCount === 1 ? "document" : "documents"} selected
        </span>
      </div>
    </header>
  );
}
