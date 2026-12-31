import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { kakaoLogin, guestLogin } from "@/app/services/authService";
import { useAuth } from "@/app/contexts/AuthContext";

// 서버 로그인은 성공했지만 브라우저가 쿠키를 읽지 못한 경우
// (쿠키 차단, www 등 다른 호스트로 접속, 기기 시계 오차로 토큰이 만료로 판정)
export const LOGIN_COOKIE_ERROR =
  "로그인 정보를 확인할 수 없습니다. 쿠키 설정과 기기 시간을 확인한 뒤 kwaklabs.com으로 다시 접속해주세요.";

export interface LoginActions {
  isKakaoLoading: boolean;
  isGuestLoading: boolean;
  errorMessage: string | null;
  clearError: () => void;
  handleKakaoLogin: () => Promise<void>;
  handleGuestLogin: () => Promise<void>;
}

// 카카오/손님 로그인 + URL error 파라미터 토스트 + 로그인 시 "/" 리다이렉트.
// LoginPage에서 한 번만 호출하고 HeroSection/FinalCTA에 내려보내
// 양쪽 버튼이 로딩·에러 상태를 공유한다.
export function useLoginActions(): LoginActions {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isLoggedIn, login } = useAuth();
  const [isKakaoLoading, setIsKakaoLoading] = useState(false);
  const [isGuestLoading, setIsGuestLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const error = searchParams.get("error");

    if (error) {
      const decodedError = decodeURIComponent(error);
      setErrorMessage(decodedError);

      const timer = setTimeout(() => {
        setErrorMessage(null);
      }, 5000);

      window.history.replaceState({}, "", window.location.pathname);

      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  useEffect(() => {
    if (isLoggedIn) {
      navigate("/", { replace: true });
    }
  }, [isLoggedIn, navigate]);

  const handleKakaoLogin = async () => {
    setIsKakaoLoading(true);
    setErrorMessage(null);

    try {
      const response = await kakaoLogin();
      window.location.href = response.data.data;
    } catch {
      setIsKakaoLoading(false);
      setErrorMessage("로그인 요청에 실패했습니다. 다시 시도해주세요.");
    }
  };

  const handleGuestLogin = async () => {
    setIsGuestLoading(true);
    setErrorMessage(null);

    try {
      await guestLogin();
      if (!login()) {
        setIsGuestLoading(false);
        setErrorMessage(LOGIN_COOKIE_ERROR);
      }
    } catch {
      setIsGuestLoading(false);
      setErrorMessage("손님 로그인에 실패했습니다. 다시 시도해주세요.");
    }
  };

  return {
    isKakaoLoading,
    isGuestLoading,
    errorMessage,
    clearError: () => setErrorMessage(null),
    handleKakaoLogin,
    handleGuestLogin,
  };
}
