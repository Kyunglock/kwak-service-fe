import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, X } from 'lucide-react';
import api from '@/app/utils/apiClient';

export type Article = { ticker: string; title: string; source: string; url: string; date: string };
type Section = { label: string; text: string; note?: string | null };
type Snapshot = { start: string; end: string; sections: Section[]; news: Article[] | null };
type Entry = { id: number; savedAt: string; snapshot: Snapshot };
const endpoint = (id: number) => '/api/v1/portfolios/' + id + '/briefings';

export function BriefingBody({ sections, news, retry, newsOnly }: {
  newsOnly?: boolean;
  sections: Section[]; news?: Article[] | null; retry?: () => void;
}) {
  return <div className="space-y-4 p-5 text-sm leading-relaxed" aria-live="polite">
    {!newsOnly && !sections.length && <p>표시된 카드가 없습니다.</p>}
    {sections.map((c,i) => <section key={i} className={i === 0 ? 'rounded-xl bg-accent p-4' : ''}>
      <h3 className="mb-1 text-xs font-semibold text-primary">{c.label}</h3>{c.text}
      {c.note && <p className="text-xs text-muted-foreground">{c.note}</p>}
    </section>)}
    <section className="border-t border-border pt-4">
      {!newsOnly && <h3 className="font-bold">보유 종목 관련 뉴스</h3>}
      {news === null ? (retry ? <button onClick={retry}>뉴스 조회 실패 · 다시 시도</button> : '저장 당시 뉴스를 불러오지 못했습니다.') :
        !news ? '뉴스 조회 중…' : !news.length ? '이 기간에 연결된 기사가 없습니다.' :
        news.map((a,i) => <div key={i} className="mt-3">
          <p className="text-xs text-muted-foreground">{a.ticker} · {a.date} · {a.source}</p>
          {/^https?:\/\//i.test(a.url) ? <a href={a.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{a.title} ↗</a> : a.title}
        </div>)}
    </section>
  </div>;
}

export function SaveBriefing({ portfolioId, snapshot }: { portfolioId: number; snapshot: Snapshot }) {
  const payload = JSON.stringify(snapshot);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState('저장 중…');
  useEffect(() => {
    let active = true;
    setState('저장 중…');
    api.post(endpoint(portfolioId), JSON.parse(payload))
      .then(() => { if (active) setState('내역에 저장됨'); })
      .catch(() => { if (active) setState('저장 실패'); });
    return () => { active = false; };
  }, [portfolioId, payload, retry]);
  return <span role="status">{state} {state === '저장 실패' &&
    <button className="underline" onClick={() => setRetry(n => n+1)}>다시 저장</button>}</span>;
}

export function BriefingHistory({ portfolioId }: { portfolioId: number }) {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => setOpen(true)} className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-primary hover:bg-accent">
      <History size={14}/>지난 브리핑
    </button>
    {open && createPortal(<Archive portfolioId={portfolioId} close={() => setOpen(false)} />, document.body)}
  </>;
}

function Archive({ portfolioId, close }: { portfolioId: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [before, setBefore] = useState<number>();
  const [selected, setSelected] = useState<Entry>();
  const [status, setStatus] = useState<'loading'|'more'|'done'|'error'>('loading');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let active = true;
    setStatus('loading');
    api.get<{data: Entry[]}>(endpoint(portfolioId), { params: { before } })
      .then(({data}) => {
        if (!active) return;
        setEntries(old => before ? [...old, ...data.data] : data.data);
        setStatus(data.data.length === 10 ? 'more' : 'done');
      }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [portfolioId, before, retry]);
  function select(entry?: Entry) {
    setSelected(entry);
    dialog.current?.scrollTo(0, 0);
  }
  return <dialog ref={dialog} onCancel={close} aria-label="지난 브리핑"
    className="m-auto w-[min(94vw,34rem)] max-h-[88dvh] rounded-2xl bg-card text-foreground shadow-xl backdrop:bg-black/50">
    <header className="sticky top-0 flex items-center justify-between border-b border-border bg-card p-5">
      {selected ? <button onClick={() => select()} className="text-sm text-primary">← 목록으로</button> :
        <h2 className="text-lg font-bold">지난 브리핑</h2>}
      <button aria-label="닫기" onClick={close} className="p-2"><X size={18}/></button>
    </header>
    {selected ? <>
      <p className="px-5 pt-4 text-sm font-semibold">{selected.snapshot.start} ~ {selected.snapshot.end}</p>
      <p className="px-5 text-xs text-muted-foreground">{selected.savedAt.slice(0,16)} 저장 · 한국 시간</p>
      <BriefingBody {...selected.snapshot}/>
    </> : <div className="space-y-2 p-5 text-sm">
      {entries.map(e => <button key={e.id} onClick={() => select(e)}
        className="block w-full rounded-xl border border-border p-3 text-left hover:bg-accent">
        <strong>{e.snapshot.start} ~ {e.snapshot.end}</strong>
        <p className="truncate">{e.snapshot.sections[0]?.text}</p>
        <span className="text-xs text-muted-foreground">{e.savedAt.slice(0,16)} 저장 · {e.snapshot.news ? '뉴스 ' + e.snapshot.news.length + '건' : '뉴스 조회 실패'}</span>
      </button>)}
      {status === 'loading' && '불러오는 중…'}
      {status === 'done' && !entries.length && '저장된 브리핑이 없습니다.'}
      {status === 'more' && <button onClick={() => setBefore(entries[entries.length-1].id)}>더 보기</button>}
      {status === 'error' && <button onClick={() => setRetry(n => n+1)}>조회 실패 · 다시 시도</button>}
    </div>}
  </dialog>;
}
