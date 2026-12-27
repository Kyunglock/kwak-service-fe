import { PanelsTopLeft, Plus } from "lucide-react";
import { CurrencyToggleButton } from "@/app/components/ui/CurrencyToggleButton";

type Props = {
  onAddClick: () => void;
  briefing?: React.ReactNode;
  onEdit?: () => void;
  editDisabled?: boolean;
};

export function PortfolioActions({ onAddClick, onEdit, briefing, editDisabled }: Props) {
  return (
    <div role="group" aria-label="포트폴리오 도구" className="flex flex-wrap items-center justify-between gap-1 whitespace-nowrap max-[389px]:[&>button>span]:px-1">
      <CurrencyToggleButton />
      <div className="flex flex-wrap items-center gap-1.5 max-[389px]:gap-1 max-[389px]:[&>button]:px-1.5 sm:gap-2">
        {briefing}
        <button onClick={onAddClick}
          className="flex h-9 items-center gap-1 rounded-lg bg-primary px-2 text-xs font-medium text-primary-foreground hover:bg-primary-strong sm:px-3 sm:text-sm">
          <Plus size={16} className="max-[389px]:hidden" />매수/매도
        </button>
        {onEdit && (
          <button onClick={onEdit} disabled={editDisabled}
            className="flex h-9 items-center gap-1 rounded-lg border border-border bg-card px-2 text-xs font-medium hover:border-primary disabled:opacity-50 sm:px-3 sm:text-sm">
            <PanelsTopLeft size={15} className="max-[389px]:hidden" />배치 편집
          </button>
        )}
      </div>
    </div>
  );
}
