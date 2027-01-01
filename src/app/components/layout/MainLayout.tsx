import { InvestmentSurvey } from "@/app/components/survey/InvestmentSurvey";
import { lazy, Suspense, useState, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/app/contexts/AuthContext";
import { CurrencyProvider } from "@/app/contexts/CurrencyProvider";
import { logout as logoutApi } from "@/app/services/authService";
import { logMenuMove } from "@/app/services/menuLogService";
import { getSurveys, getMyResponses } from "@/app/services/surveyService";
import { checkAdminAccess } from "@/app/services/activityLogService";
import { getMe } from "@/app/services/userService";
import { NicknameModal } from "@/app/components/user/NicknameModal";
import type {
  SurveyResponse,
  UserSurveyResponseDto,
  ApiResponse,
} from "@/app/types";
import "../../../styles/desk.css";
import { AiAssistant } from "@/app/components/assistant/AiAssistant";
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- 아래 숨긴 "응답 내역" 블록 복원용
import { SurveyStatistics } from "@/app/components/survey/SurveyStatistics";
import { Tabs, TabsContent } from "@/app/components/ui/layout/tabs";
import { Star, X, Menu, Search } from "lucide-react";
import { Button } from "@/app/components/ui/form/button";
import { useStockPrice } from "@/app/hooks/useStockPrice";
import { MobileAlert } from "@/app/components/ui/feedback/mobile-alert";
import { ConversationHistory } from "../assistant/ConversationHistory";
import type { Turn } from "@/app/services/conversationService";
import { SideMenu } from "./SideMenu";

const Portfolio = lazy(() => import("@/app/components/portfolio/Portfolio").then(m => ({ default: m.Portfolio })));
const GuruPortfolio = lazy(() => import("@/app/components/guru/GuruPortfolio").then(m => ({ default: m.GuruPortfolio })));
const WeatherDashboard = lazy(() => import("@/app/components/market/weather/WeatherDashboard").then(m => ({ default: m.WeatherDashboard })));
const InvestorTypeDashboard = lazy(() => import("@/app/components/market/InvestorTypeDashboard").then(m => ({ default: m.InvestorTypeDashboard })));
const StockRecommendations = lazy(() => import("@/app/components/market/StockRecommendations").then(m => ({ default: m.StockRecommendations })));
const AnswerReviews = lazy(() => import("../activity/AnswerReviews"));
const ActivityLog = lazy(() => import("@/app/components/activity/ActivityLog").then(m => ({ default: m.ActivityLog })));

/** URL 에 tab 이 없을 때 보여줄 화면. 서비스의 첫 인상을 AI 어시스턴트로 잡는다. */
const DEFAULT_TAB = "assistant";

export function MainLayout() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isLoggedIn, logout } = useAuth();
  const [surveyAnswers, setSurveyAnswers] = useState<Record<
    string,
    string
  > | null>(null);
  const requested = searchParams.get("tab");
  const activeTab = requested === "insights" ? "assistant" : requested ?? DEFAULT_TAB;
  const setActiveTab = useCallback(
    (tab: string) => {
      if (tab !== activeTab) logMenuMove(tab, activeTab);
      setSearchParams({ tab }, { replace: true });
    },
    [setSearchParams, activeTab],
  );

  // 최초 진입 시 현재 탭 1건 기록
  useEffect(() => {
    logMenuMove(activeTab, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- completedSurveyId 는 숨긴 "응답 내역" 블록에서만 읽는다
  const [completedSurveyId, setCompletedSurveyId] = useState<number | null>(null);
  const [incompleteSurveyCount, setIncompleteSurveyCount] = useState(0);
  // 관리자 여부 (null = 확인 중). 활동 내역 탭은 관리자 전용
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [selection, setSelection] = useState<{ id: string; turns: Turn[] }>();
  const [chat, setChat] = useState({ current: "", disabled: false });
  const [historyVersion, setHistoryVersion] = useState(0);
  const refreshHistory = useCallback(() => setHistoryVersion(v => v + 1), []);
  useEffect(() => {
    window.addEventListener("assistant-history-updated", refreshHistory);
    return () => window.removeEventListener("assistant-history-updated", refreshHistory);
  }, [refreshHistory]);
  useEffect(() => {
    if (activeTab !== "assistant") {
      setSelection(undefined);
      setChat({ current: "", disabled: false });
    }
  }, [activeTab]);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [surveyInputKeyword, setSurveyInputKeyword] = useState("");
  const [surveyKeyword, setSurveyKeyword] = useState("");
  const [autoOpenSurveyType, setAutoOpenSurveyType] = useState<string | null>(null);

  // 투자 MBTI "시작하기" → 설문 탭 이동 + RISK_PROFILE 설문 자동 오픈
  const goToRiskProfileSurvey = useCallback(() => {
    setSurveyInputKeyword("");
    setSurveyKeyword("");
    setAutoOpenSurveyType("RISK_PROFILE");
    setActiveTab("survey");
  }, [setActiveTab]);

  useEffect(() => {
    const timer = setTimeout(() => setSurveyKeyword(surveyInputKeyword), 500);
    return () => clearTimeout(timer);
  }, [surveyInputKeyword]);

  useEffect(() => {
    if (!isLoggedIn) {
      setIsAdmin(false);
      return;
    }
    let cancelled = false;
    checkAdminAccess()
      .then((res) => {
        if (!cancelled)
          setIsAdmin(
            !!(res.data as ApiResponse<{ isAdmin: boolean }>).data?.isAdmin,
          );
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn]);

  // 닉네임 미설정 유저에게 입력 모달 (게스트는 자동 닉네임이라 안 뜸)
  const [needsNickname, setNeedsNickname] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) {
      setNeedsNickname(false);
      return;
    }
    let cancelled = false;
    getMe()
      .then((res) => {
        if (!cancelled) setNeedsNickname(res.data.data ? res.data.data.nickname == null : false);
      })
      .catch(() => {
        // 조회 실패 시 앱 사용을 막지 않는다 — 다음 진입에서 재시도
      });
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn]);

  // 관리자가 아닌데 URL로 활동 내역 탭 진입 시 기본 탭으로 이동
  useEffect(() => {
    if ((activeTab === "activity" || activeTab === "learning") && isAdmin === false) {
      setActiveTab(DEFAULT_TAB);
    }
  }, [activeTab, isAdmin, setActiveTab]);

  const { prices: stockPrices } = useStockPrice(isLoggedIn);

  const fetchSurveyCounts = useCallback(async () => {
    try {
      const [surveysRes, responsesRes] = await Promise.all([
        getSurveys(),
        getMyResponses(),
      ]);
      const activeSurveys = (surveysRes.data.data ?? []).filter(
        (s: SurveyResponse) => s.useYn !== false,
      );
      const completedIds = new Set(
        (responsesRes.data.data ?? [])
          .filter((r: UserSurveyResponseDto) => r.statusCode === "COMPLETED")
          .map((r: UserSurveyResponseDto) => r.surveyId),
      );
      setIncompleteSurveyCount(
        Math.max(0, activeSurveys.length - completedIds.size),
      );
    } catch {
      // API 실패 시 0 유지
    }
  }, []);

  useEffect(() => {
    // fetchSurveyCounts();
  }, [activeTab, fetchSurveyCounts]);

  const handleLogout = async () => {
    try {
      await logoutApi();
    } catch {
      // 서버 로그아웃 실패해도 로컬은 정리
    }
    logout();
    setSurveyAnswers(null);
    navigate("/login");
  };

  return (
    <CurrencyProvider>
      <MobileAlert />
      {needsNickname && <NicknameModal onComplete={() => setNeedsNickname(false)} />}
      <div className={`${activeTab === "assistant" ? "assistant-page" : "min-h-screen min-h-dvh"} bg-background text-foreground lg:flex`}>
        {/* 사이드바 (PC: 항상 표시, 모바일: 햄버거 토글) */}
        <SideMenu
          isOpen={isMenuOpen}
          onClose={() => setIsMenuOpen(false)}
          isLoggedIn={isLoggedIn}
          isAdmin={isAdmin === true}
          activeTab={activeTab}
          incompleteSurveyCount={incompleteSurveyCount}
          surveyAnswers={surveyAnswers}
          onTabChange={setActiveTab}
          onLogout={handleLogout}
          onNavigateToLogin={() => navigate("/login")}
          onNavigateToAdmin={() => navigate("/admin/login")}
        >
          {isLoggedIn && <ConversationHistory {...chat} version={historyVersion}
            onOpen={(id, turns) => {
              setSelection({ id, turns });
              if (activeTab !== "assistant") setActiveTab("assistant");
              setIsMenuOpen(false);
            }} />}
        </SideMenu>

        {/* 메인 콘텐츠 영역 */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* 모바일 전용 헤더 */}
          <header data-assistant={activeTab === "assistant"} className="lg:hidden bg-card border-b border-border text-foreground p-4 shadow-paper sticky top-0 z-50">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-bold">주식 나침반</h1>
                <p className="text-xs text-muted-foreground mt-1">
                  S&amp;P 500 종목 기반 포트폴리오 관리
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label="메뉴 열기"
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className="text-foreground hover:bg-accent h-14 w-14 p-0"
              >
                {isMenuOpen ? (
                  <X className="size-7" />
                ) : (
                  <Menu className="size-7" />
                )}
              </Button>
            </div>
          </header>

          {/* 콘텐츠 */}
          <main className="flex-1 p-4 lg:p-6">
            <Tabs
              value={activeTab}
              onValueChange={setActiveTab}
              className="w-full"
            >
              <Suspense fallback={<p role="status" className="py-4 text-sm">화면을 불러오는 중…</p>}>
                <TabsContent value="portfolio" className="mt-0">
                  <Portfolio stockPrices={stockPrices} />
                </TabsContent>

                <TabsContent value="assistant" className="mt-0">
                  <AiAssistant stockPrices={stockPrices} selection={selection} onStatus={setChat} onSaved={refreshHistory} />
                </TabsContent>

                <TabsContent value="survey" className="mt-0">
                  <div className="space-y-4 w-full max-w-4xl mx-auto">
                    {/* 공유 검색창 */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint-foreground" />
                      <input
                        type="text"
                        value={surveyInputKeyword}
                        onChange={(e) => setSurveyInputKeyword(e.target.value)}
                        placeholder="설문 제목 또는 설명 검색"
                        className="w-full pl-9 pr-3 py-2 bg-input-background border border-border rounded-lg text-sm text-foreground placeholder-faint-foreground focus:outline-none focus:border-primary transition-colors"
                      />
                    </div>

                    <InvestmentSurvey
                      keyword={surveyKeyword}
                      onComplete={(surveyId) => setCompletedSurveyId(surveyId)}
                      autoOpenType={autoOpenSurveyType}
                      onAutoOpenHandled={() => setAutoOpenSurveyType(null)}
                    />

                    {/* 응답 내역(설문 통계) — 일단 숨김. 필요 시 아래 블록 복원
                    <div className="flex flex-col lg:flex-row lg:gap-5 lg:items-start">
                      <div className="lg:w-3/5">
                        <InvestmentSurvey
                          keyword={surveyKeyword}
                          onComplete={(surveyId) => setCompletedSurveyId(surveyId)}
                          autoOpenType={autoOpenSurveyType}
                          onAutoOpenHandled={() => setAutoOpenSurveyType(null)}
                        />
                      </div>
                      <div className="hidden lg:block w-px bg-border self-stretch" />
                      <hr className="lg:hidden border-border my-6" />
                      <div className="lg:w-2/5 lg:sticky lg:top-6">
                        <SurveyStatistics
                          keyword={surveyKeyword}
                          defaultExpandedSurveyId={completedSurveyId}
                          onExpandHandled={() => setCompletedSurveyId(null)}
                        />
                      </div>
                    </div>
                    */}
                  </div>
                </TabsContent>

                <TabsContent value="recommendations" className="mt-0">
                  {surveyAnswers ? (
                    <StockRecommendations />
                  ) : (
                    <div className="p-4 text-center py-12">
                      <Star className="w-16 h-16 text-faint-foreground mx-auto mb-4" />
                      <p className="text-sm text-muted-foreground">
                        설문을 완료하시면 맞춤형 종목 추천을 받을 수 있습니다.
                      </p>
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="competition" className="mt-0">
                  <div className="w-full max-w-4xl mx-auto">
                    <GuruPortfolio />
                  </div>
                </TabsContent>

                <TabsContent value="weather" className="mt-0">
                  <WeatherDashboard admin={isAdmin === true} />
                </TabsContent>

                <TabsContent value="investor-type" className="mt-0">
                  <InvestorTypeDashboard
                    onRetakeSurvey={goToRiskProfileSurvey}
                  />
                </TabsContent>

                <TabsContent value="learning" className="mt-0">
                  {isAdmin === true && <AnswerReviews />}
                </TabsContent>
                <TabsContent value="activity" className="mt-0">
                  {isAdmin === true && (
                    <div className="w-full max-w-4xl mx-auto">
                      <ActivityLog isAdmin />
                    </div>
                  )}
                </TabsContent>
              </Suspense>
            </Tabs>
          </main>
        </div>
      </div>
    </CurrencyProvider>
  );
}
