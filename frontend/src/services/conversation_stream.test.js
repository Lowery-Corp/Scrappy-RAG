import assert from "node:assert/strict";
import test from "node:test";
import { readSseEvents } from "./conversation_stream.js";

const streamFromChunks = (chunks) => new ReadableStream({
  start(controller) {
    for (const chunk of chunks) controller.enqueue(chunk);
    controller.close();
  },
});

test("reads split UTF-8 events and the terminal done event", async () => {
  const bytes = new TextEncoder().encode('event: delta\ndata: {"text":"café"}\n\nevent: done\ndata: {"ok":true}');
  const seen = [];
  await readSseEvents(streamFromChunks([...bytes].map((byte) => new Uint8Array([byte]))), {
    delta: ({ text }) => seen.push(text),
    done: ({ ok }) => seen.push(ok),
  });
  assert.deepEqual(seen, ["café", true]);
});

test("rejects a stream interrupted before done", async () => {
  const body = streamFromChunks([new TextEncoder().encode('event: delta\ndata: {"text":"partial"}\n\n')]);
  await assert.rejects(readSseEvents(body), /ended before completion/);
});

test("reports malformed terminal event", async () => {
  const body = streamFromChunks([new TextEncoder().encode("event: done\ndata: {broken")]);
  await assert.rejects(readSseEvents(body), /Malformed streaming event/);
});

test("surfaces a server error event", async () => {
  const body = streamFromChunks([new TextEncoder().encode('event: error\ndata: {"detail":"Provider unavailable"}\n\n')]);
  await assert.rejects(readSseEvents(body), /Provider unavailable/);
});
