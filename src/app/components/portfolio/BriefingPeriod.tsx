import { useRef, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { dateRange, shiftDate, type BriefRange } from './briefingDates';

export function BriefingPeriod({ today, range, session, apply }: {
  today: string;
  range: BriefRange;
  session: string | null;
  apply: (range: BriefRange | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [start, setStart] = useState(range.start);
  const [end, setEnd] = useState(range.end);
  const min = shiftDate(today, -89);
  const yesterday = session ?? shiftDate(today, -1);
  const label = range.days === 1 ? (range.start === shiftDate(today, -1) ? '어제' : range.start.slice(5))
    : range.end === today ? '최근 ' + range.days + '일' : range.start.slice(5) + ' ~ ' + range.end.slice(5);
  const valid = start >= min && start <= end && end <= today;
  function choose(from: string, to: string) {
    dialog.current?.close();
    apply(dateRange(from, to));
  }
  return <>
    <button aria-label="기간 설정" aria-haspopup="dialog" className="flex items-center gap-1 rounded-lg bg-accent px-2 py-2 text-xs font-semibold text-primary"
      onClick={() => { setStart(range.start); setEnd(range.end); dialog.current?.showModal(); }}>
      <CalendarDays size={14}/>{label}<ChevronDown size={14}/>
    </button>
    <dialog ref={dialog} aria-label="브리핑 기간 설정" onCancel={e => e.stopPropagation()}
      className="m-auto w-[min(94vw,360px)] rounded-2xl bg-card p-5 text-foreground shadow-xl backdrop:bg-black/50">
      <h3 className="text-lg font-bold">브리핑 기간 설정</h3>
      <p className="mt-1 text-xs text-muted-foreground">어제는 직전 거래일{session ? ' (' + session.slice(5).replace('-', '/') + ')' : ''} 기준입니다.</p>
      <div className="my-4 grid grid-cols-4 gap-1">{[1,7,30,90].map(n => {
        const from = n === 1 ? yesterday : shiftDate(today, 1-n);
        const to = n === 1 ? yesterday : today;
        return <button key={n} aria-pressed={start === from && end === to} onClick={() => {
          if (n === 1) { dialog.current?.close(); apply(null); }
          else choose(from, to);
        }}
          className="rounded-lg bg-muted py-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground">{n === 1 ? '어제' : n + '일'}</button>;
      })}</div>
      <form className="space-y-3 text-sm" onSubmit={e => { e.preventDefault(); if (valid) choose(start,end); }}>
        <label className="flex items-center justify-between">시작일
          <input type="date" required min={min} max={today} value={start} onChange={e => setStart(e.target.value)}
            className="rounded-lg border border-border bg-background p-2"/>
        </label>
        <label className="flex items-center justify-between">종료일
          <input type="date" required min={min} max={today} value={end} onChange={e => setEnd(e.target.value)}
            className="rounded-lg border border-border bg-background p-2"/>
        </label>
        <p aria-live="polite" className="text-xs text-muted-foreground">{valid ?
          (start === end ? '하루 선택 시 직전 거래일 종가와 비교합니다. 휴장일이면 그 전 마지막 거래일을 봅니다.' : '시작일과 종료일 포함 ' + dateRange(start,end).days + '일') :
          start && end && start > end ? '종료일을 시작일 이후로 선택하세요.' : min + ' ~ ' + today + ' 사이로 선택하세요.'}</p>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg px-4 py-2">취소</button>
          <button disabled={!valid} className="rounded-lg bg-primary px-5 py-2 font-semibold text-primary-foreground disabled:opacity-40">적용</button>
        </div>
      </form>
    </dialog>
  </>;
}
