import api from "@/app/utils/apiClient";
import type { MarketQuestionFollowUp, MarketQuestionSource } from "@/app/types";

export type OverviewContext = { days: number; focus?: string; purpose: "overview" | "best" | "worst" | "why" | "gainers" | "losers" | "topGain" | "topLoss" | "stock" | "returns" };
export type Vote = "UP" | "DOWN" | "NONE";
export type NewsRequest = { query: string; holdings: boolean; ticker?: string; detailed?: boolean };
export type Turn = {
  news?: NewsRequest;
  replyId?: string;
  vote?: Vote;
  context?: OverviewContext;
  failed?: boolean;
  intent?: string;
  question: string;
  answer: string;
  portfolioId?: number;
  scope?: string;
  analysis?: string;
  sources?: MarketQuestionSource[];
  followUp?: MarketQuestionFollowUp | null;
};

export type Summary = { id: string; question: string; timestamp: number };
export const conversationPath = "/api/v1/qa/conversations";
export const appendTurn = (id: string, turn: Turn) => api.post(conversationPath + "/" + id, turn);
