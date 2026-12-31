import { createContext, useContext } from "react";

export interface AuthUser {
  userId: string;
  nickname: string;
}

interface AuthContextType {
  user: AuthUser | null;
  isLoggedIn: boolean;
  isLoading: boolean;
  /** 쿠키의 토큰으로 로그인 상태를 만든다. 토큰을 읽을 수 없거나 만료됐으면 false */
  login: () => boolean;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
