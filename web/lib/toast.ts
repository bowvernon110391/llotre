"use client";

import { create } from "zustand";

type Toast = { id: number; message: string; kind: "error" | "info" };

export const useToasts = create<{ toasts: Toast[]; dismiss: (id: number) => void }>()((set) => ({
  toasts: [],
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

let next = 1;
export function toast(message: string, kind: Toast["kind"] = "info") {
  const id = next++;
  useToasts.setState((s) => ({ toasts: [...s.toasts, { id, message, kind }] }));
  setTimeout(() => useToasts.getState().dismiss(id), 5000);
}
