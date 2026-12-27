const parseStreamEvent = (rawEvent) => {
  const lines = rawEvent.split(/\r?\n/);
  let event = "message";
  const dataLines = [];

  for (const line of lines) {
    if (line.startsWith("event:")) {
      event = line.slice(6).trimStart();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  try {
    return { event, data: JSON.parse(dataLines.join("\n")) };
  } catch {
    throw new Error("Malformed streaming event");
  }
};

export const readSseEvents = async (body, handlers = {}) => {
  const reader = body?.getReader();
  if (!reader) {
    throw new Error("Streaming responses are not supported in this browser.");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;

  const dispatch = (rawEvent) => {
    const parsedEvent = parseStreamEvent(rawEvent);
    if (!parsedEvent) return;

    if (parsedEvent.event === "error") {
      throw new Error(parsedEvent.data.detail ?? "Streaming response failed.");
    }

    handlers[parsedEvent.event]?.(parsedEvent.data);
    if (parsedEvent.event === "done") completed = true;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      for (const rawEvent of events) dispatch(rawEvent);
    }

    buffer += decoder.decode();
    if (buffer.trim()) dispatch(buffer);
    if (!completed) throw new Error("The response stream ended before completion. Please try again.");
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
};
