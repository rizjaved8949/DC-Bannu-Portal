import { createContext, useContext } from "react";
import type { LivePageState } from "@/lib/auth/contracts";

export const LiveAuthContext = createContext<LivePageState | null>(null);

export function useLiveAuth() {
  const state = useContext(LiveAuthContext);
  if (!state) throw new Error("Live authentication context is missing");
  return state;
}
