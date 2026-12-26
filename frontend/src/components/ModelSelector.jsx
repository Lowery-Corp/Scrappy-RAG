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
      setModelError(kind === "chat" ? errors.join("; ") : errors.find((error) => error.startsWith("Local")) ?? "");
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
    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
      {label}
      <select
        aria-label={label}
        value={value || ""}
        onChange={(event) => {
          localStorage.setItem(storageKey, event.target.value);
          onChange(event.target.value);
        }}
        disabled={models.length === 0}
        className="max-w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
      >
        {models.length === 0 && <option value="">{isLoading ? "Loading models…" : "No models available"}</option>}
        {kind === "chat" ? (
          <>
            {localModels.length > 0 && <optgroup label="Local models">
              {localModels.map((model) => <option key={model} value={model}>{model}</option>)}
            </optgroup>}
            {openAIModels.length > 0 && <optgroup label="OpenAI models">
              {openAIModels.map((model) => <option key={model} value={model}>{model.slice(7)}</option>)}
            </optgroup>}
          </>
        ) : models.map((model) => <option key={model} value={model}>{model}</option>)}
      </select>
      {statusMessage && <span role="status" className="text-xs text-amber-700 dark:text-amber-300">{statusMessage}</span>}
    </label>
  );
}
