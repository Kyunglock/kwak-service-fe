import { Button } from "@/app/components/ui/form/button";
import { MessageSquare, LayoutDashboard, History, ClipboardCheck, LogOut, LogIn, Shield, X } from "lucide-react";
interface SideMenuProps {
  children: React.ReactNode;
  isOpen: boolean;
  onClose: () => void;
  isLoggedIn: boolean;
  isAdmin: boolean;
  activeTab: string;
  incompleteSurveyCount: number;
  surveyAnswers: Record<string, string> | null;
  onTabChange: (tab: string) => void;
  onLogout: () => void;
  onNavigateToLogin: () => void;
  onNavigateToAdmin: () => void;
}

export function SideMenu({
  children,
  isOpen,
  onClose,
  isLoggedIn,
  isAdmin,
  activeTab,

  onTabChange,
  onLogout,
  onNavigateToLogin,
  onNavigateToAdmin,
}: SideMenuProps) {
  const handleTabClick = (tab: string) => {
    onTabChange(tab);
    onClose();
  };

  const handleLogout = () => {
    onLogout();
    onClose();
  };

  const handleLogin = () => {
    onNavigateToLogin();
    onClose();
  };

  const handleAdminClick = () => {
    onNavigateToAdmin();
    onClose();
  };

  return (
    <>
      {/* 모바일 배경 오버레이 */}
      <div
        className={`fixed inset-0 bg-[#3B2F26]/30 z-[60] lg:hidden transition-opacity duration-300 ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
      />

      {/* 사이드바 패널 */}
      <div
        className={`
          fixed lg:sticky lg:top-0 lg:h-screen
          inset-y-0 left-0
          desk-menu w-64 lg:w-[200px] flex-shrink-0
          bg-card border-r border-border shadow-float
          flex flex-col
          z-[70] lg:z-auto
          transition-transform duration-300
          ${isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
        `}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 사이드바 헤더 */}
        <div className="p-5 flex-shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="flex gap-2 items-center text-lg font-bold">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="#80b2ff">
                  <path d="M2 21 10 3h4L8 21zM11 21l5-12 6 12h-5l-1-4-1 4z" />
                </svg>
                주식 나침반
              </h1>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="text-foreground hover:bg-accent h-8 w-8 p-0 lg:hidden"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
        </div>

        {/* 네비게이션 */}
        <nav className="min-h-0 flex-1 flex flex-col overflow-y-auto p-3 [&>button]:shrink-0">
          <div className="space-y-2 shrink-0">
            <h2 className="px-3 text-xs font-semibold menu-label">메뉴</h2>
            {(
              [
                ["portfolio", "포트폴리오", LayoutDashboard],
                ["assistant", "AI 어시스턴트", MessageSquare],
                ...(isAdmin ? [["activity", "활동 내역", History] as const, ["learning", "답변 검토", ClipboardCheck] as const] : []),
              ] as const
            ).map(([id, name, Icon]) => (
              <button
                key={id}
                aria-current={id === activeTab ? "page" : undefined}
                onClick={() => handleTabClick(id)}
                className="flex items-center gap-3 w-full p-3 text-sm font-semibold"
              >
                <Icon size={18} />
                {name}
              </button>
            ))}
          </div>
          {children}
          <div className="mt-auto" />
          {isLoggedIn ? (
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-destructive hover:bg-accent transition-colors"
            >
              <LogOut className="w-5 h-5 flex-shrink-0" />
              <span className="font-medium">로그아웃</span>
            </button>
          ) : (
            <button
              onClick={handleLogin}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-primary hover:bg-accent transition-colors"
            >
              <LogIn className="w-5 h-5 flex-shrink-0" />
              <span className="font-medium">로그인</span>
            </button>
          )}

          {/* 관리자 버튼은 관리자 전용 */}
          {isAdmin && (
            <button
              onClick={handleAdminClick}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-muted-foreground hover:bg-accent hover:text-primary transition-colors"
            >
              <Shield className="w-5 h-5 flex-shrink-0" />
              <span className="font-medium">관리자</span>
            </button>
          )}
        </nav>
      </div>
    </>
  );
}
