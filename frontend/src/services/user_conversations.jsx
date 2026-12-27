import { api, notifySessionExpired } from "./api";
import { readSseEvents } from "./conversation_stream";

const readConversationStream = async (response, handlers = {}) => {
  if (response.status === 401) {
    notifySessionExpired();
    throw new Error("Your session has expired. Please log in again.");
  }

  if (!response.ok) {
    throw new Error(await response.text());
  }

  await readSseEvents(response.body, handlers);
};

const postConversationStream = async (path, body, handlers) => {
  const response = await fetch(`${api.defaults.baseURL ?? ""}${path}`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  await readConversationStream(response, handlers);
};

export const getUserConversations = async ({ limit = 50, offset = 0, beforeCreatedAt, beforeConversationId } = {}) => {
  try {
    const response = await api.get("/api/v1/conversations", {
      params: {
        limit,
        ...(beforeCreatedAt && beforeConversationId
          ? { before_created_at: beforeCreatedAt, before_conversation_id: beforeConversationId }
          : { offset }),
      },
    });
    return response.data;
  } catch (error) {
    console.error("Error fetching user conversations:", error);
    throw error;
  }
};

export const getUserConversation = async (conversationId) => {
  const response = await api.get(`/api/v1/conversations/${conversationId}`);
  return response.data;
};

export const createConversation = async (conversationData) => {
  try {
    const response = await api.post("/api/v1/conversations", conversationData);
    return response.data;
  } catch (error) {
    console.error("Error creating conversation:", error);
    throw error;
  };
}

export const sendMessage = async (conversationId, messageData) => {
  try {
    const response = await api.post(`/api/v1/conversations/${conversationId}/messages`, messageData);
    return response.data;
  } catch (error) {
    console.error("Error sending message:", error);
    throw error;
  }
}

export const deleteConversations = async (conversationIds) => {
  try {
    const deletePromises = conversationIds.map((id) =>
      api.delete(`/api/v1/conversations/${id}`)
    );
    await Promise.all(deletePromises);
  } catch (error) {
    console.error("Error deleting conversations:", error);
    throw error;
  }
}

export const getConversationMessages = async (conversationId) => {
  try {
    const response = await api.get(`/api/v1/conversations/${conversationId}/messages`);
    return response.data;
  } catch (error) {
    console.error("Error fetching conversation messages:", error);
    throw error;
  }
}

export const createConversationStream = async (conversationData, handlers) => {
  await postConversationStream("/api/v1/conversations/stream", conversationData, handlers);
};

export const sendMessageStream = async (conversationId, messageData, handlers) => {
  await postConversationStream(
    `/api/v1/conversations/${conversationId}/messages/stream`,
    messageData,
    handlers
  );
};

export const addFilesToConversation = async (conversationId, fileId) => {
  try {
    const response = await api.post(`/api/v1/conversations/${conversationId}/files/${fileId}`);
    return response.data;
  } catch (error) {
    console.error("Error adding files to conversation:", error);
    throw error;
  }
};
