import { useEffect, useState } from "react";
import { api } from "../services/api";

export default function ModelSelector({ kind, value, onChange }) {
  const [models, setModels] = useState([]);
  const label = kind === "chat" ? "Chat model" : "Embedding model";
  const storageKey = `scrappy:${kind}-model`;

  useEffect(() => {
    let active = true;
    api.get("/api/v1/models").then(({ data }) => {
      if (!active) return;
      const choices = data[`${kind}_models`] ?? [];
      setModels(choices);
      const saved = localStorage.getItem(storageKey);
      onChange(choices.includes(saved) ? saved : data[`default_${kind}_model`]);
    }).catch((error) => console.error("Failed to load models:", error));
    return () => { active = false; };
  }, [kind]);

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
        {!value && <option value="">Loading models…</option>}
        {models.map((model) => <option key={model} value={model}>{model}</option>)}
      </select>
    </label>
  );
}
