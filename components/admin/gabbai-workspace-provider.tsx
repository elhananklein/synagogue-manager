"use client";

import type { ReactNode } from "react";
import { GabbaiWorkspaceContext, useGabbaiWorkspaceState } from "@/lib/gabbai-workspace";

/** שומר את ה־workspace בין ניווטים בתוך ממשק הגבאי — בלי לטעון מחדש בכל לחיצה. */
export function GabbaiWorkspaceProvider({
  synagogueId,
  children
}: {
  synagogueId: string;
  children: ReactNode;
}) {
  const value = useGabbaiWorkspaceState(synagogueId);
  return <GabbaiWorkspaceContext.Provider value={value}>{children}</GabbaiWorkspaceContext.Provider>;
}
