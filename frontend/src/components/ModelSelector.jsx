import { useEffect, useState } from "react";
import { api } from "../services/api";

export default function ModelSelector({ kind, value, onChange }) {
  const [models, setModels] = useState([]);
  const [modelError, setModelError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const label = kind === "chat" ? "Chat model" : "Embedding model";
  const storageKey = `scrappy:${kind}-model`;

  useEffect(() => {
    let active = true;
    api.get("/api/v1/models").then(({ data }) => {
      if (!active) return;
      const choices = data[`${kind}_models`] ?? [];
      setModels(choices);
      setIsLoading(false);
      const errors = data.model_list_errors ?? [];
      setModelError(errors.join("; "));
      const saved = localStorage.getItem(storageKey);
      onChange(choices.includes(saved) ? saved : data[`default_${kind}_model`] ?? "");
    }).catch((error) => {
      if (!active) return;
      console.error("Failed to load models:", error);
      setModels([]);
      setIsLoading(false);
      setModelError("Model list unavailable");
      onChange("");
    });
    return () => { active = false; };
  }, [kind, onChange, storageKey]);

  const localModels = models.filter((model) => !model.startsWith("openai:"));
  const openAIModels = models.filter((model) => model.startsWith("openai:"));
  const statusMessage = modelError || (
    kind === "chat" && localModels.includes(value)
      ? "Local models may take a little time to load before responding."
      : ""
  );

  return (
    <label className="flex flex-col gap-1.5 text-xs font-medium text-cream-muted">
      {label}
      <select
        aria-label={label}
        value={value || ""}
        onChange={(event) => {
          localStorage.setItem(storageKey, event.target.value);
          onChange(event.target.value);
        }}
        disabled={models.length === 0}
        className="min-h-10 max-w-full rounded-lg border border-cream-line/60 bg-zinc-950 px-3 py-1.5 text-sm text-cream outline-none focus:border-orange-500"
      >
        {models.length === 0 && <option value="">{isLoading ? "Loading models…" : "No models available"}</option>}
        {localModels.length > 0 && <optgroup label="Local models">
          {localModels.map((model) => <option key={model} value={model}>{model}</option>)}
        </optgroup>}
        {openAIModels.length > 0 && <optgroup label="OpenAI models">
          {openAIModels.map((model) => <option key={model} value={model}>{model.slice(7)}</option>)}
        </optgroup>}
      </select>
      {statusMessage && <span role="status" className="text-xs text-amber-700 dark:text-amber-300">{statusMessage}</span>}
    </label>
  );
}
