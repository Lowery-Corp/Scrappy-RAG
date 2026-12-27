export default function ChatComposer({ value, onChange, onSubmit, disabled = false }) {
  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      className="border-t border-cream-line/40 bg-zinc-900/70 p-3"
    >
      <div className="flex items-end gap-2 rounded-lg border border-cream-line/50 bg-zinc-950 p-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message</span>
          <textarea
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question about your documents..."
            rows="2"
            className="min-h-14 w-full resize-none border-0 bg-transparent px-2 py-1 text-sm leading-6 text-cream outline-none placeholder:text-cream-muted/60"
          />
        </label>
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="shrink-0 rounded-lg bg-orange-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-800 disabled:cursor-not-allowed disabled:bg-zinc-700"
        >
          Send
        </button>
      </div>
    </form>
  );
}
