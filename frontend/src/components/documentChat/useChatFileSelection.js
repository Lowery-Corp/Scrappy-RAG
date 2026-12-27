import { useEffect, useRef, useState } from "react";
import { addFilesToConversation } from "../../services/user_conversations";

export default function useChatFileSelection({ activeChatId, activeChat, activeChatIdRef, setUserChats }) {
  const [selectedFileIds, setSelectedFileIds] = useState([]);
  const [busyChatIds, setBusyChatIds] = useState([]);
  const busyRef = useRef(new Set());

  useEffect(() => {
    setSelectedFileIds(activeChat?.relevant_file_ids ?? []);
  }, [activeChatId, activeChat]);

  const handleFileSelect = async (fileId) => {
    if (!activeChatId) {
      setSelectedFileIds((previous) =>
        previous.includes(fileId) ? previous.filter((id) => id !== fileId) : [...previous, fileId],
      );
      return;
    }

    if (busyRef.current.has(activeChatId)) return;
    busyRef.current.add(activeChatId);
    setBusyChatIds([...busyRef.current]);

    const previousFileIds = selectedFileIds;
    const nextFileIds = previousFileIds.includes(fileId)
      ? previousFileIds.filter((id) => id !== fileId)
      : [...previousFileIds, fileId];
    setSelectedFileIds(nextFileIds);
    setUserChats((previousChats) => previousChats.map((chat) =>
      chat.conversation_id === activeChatId
        ? { ...chat, relevant_file_ids: nextFileIds }
        : chat,
    ));

    try {
      const updated = await addFilesToConversation(activeChatId, fileId);
      if (updated?.relevant_file_ids) {
        setUserChats((previousChats) => previousChats.map((chat) =>
          chat.conversation_id === activeChatId
            ? { ...chat, relevant_file_ids: updated.relevant_file_ids }
            : chat,
        ));
        if (activeChatIdRef.current === activeChatId) {
          setSelectedFileIds(updated.relevant_file_ids);
        }
      }
    } catch (error) {
      console.error("Failed to update files on conversation:", error);
      setUserChats((previousChats) => previousChats.map((chat) =>
        chat.conversation_id === activeChatId
          ? { ...chat, relevant_file_ids: previousFileIds }
          : chat,
      ));
      if (activeChatIdRef.current === activeChatId) {
        setSelectedFileIds(previousFileIds);
      }
    } finally {
      busyRef.current.delete(activeChatId);
      setBusyChatIds([...busyRef.current]);
    }
  };

  return {
    selectedFileIds,
    busyChatIds,
    handleFileSelect,
    clearSelection: () => setSelectedFileIds([]),
  };
}
