import { useState, useEffect } from "react";

export interface PromptHistoryItem {
  id: string;
  originalPrompt: string;
  enhancedPrompt: string;
  type: "photo" | "video";
  promptLength?: "short" | "balanced" | "detailed";
  timestamp: number;
}

export function usePromptHistory(userId?: string | null) {
  const storageKey = userId ? `promptly_history_${userId}` : null;

  const [history, setHistory] = useState<PromptHistoryItem[]>([]);

  useEffect(() => {
    if (!storageKey) {
      setHistory([]);
      return;
    }
    try {
      const stored = localStorage.getItem(storageKey);
      setHistory(stored ? JSON.parse(stored) : []);
    } catch {
      setHistory([]);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    localStorage.setItem(storageKey, JSON.stringify(history));
  }, [history, storageKey]);

  const addHistoryItem = (item: Omit<PromptHistoryItem, "id" | "timestamp">) => {
    if (!storageKey) return;
    const newItem: PromptHistoryItem = {
      ...item,
      id: Math.random().toString(36).substring(7),
      timestamp: Date.now(),
    };
    setHistory((prev) => [newItem, ...prev].slice(0, 50));
  };

  const deleteHistoryItem = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const clearHistory = () => setHistory([]);

  return { history, addHistoryItem, deleteHistoryItem, clearHistory };
}
