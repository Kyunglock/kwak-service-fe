import { useEffect, useRef, useState } from "react";
import { Search, SquarePen, Trash2, X } from "lucide-react";
import api from "@/app/utils/apiClient";
import { conversationPath as path, type Summary, type Turn } from "@/app/services/conversationService";

type Props = {
  version: number;
  current: string;
  disabled: boolean;
  onOpen: (id: string, turns: Turn[]) => void;
};

export function ConversationHistory({ version, current, disabled, onOpen }: Props) {
  const [retry, setRetry] = useState(0);
  const [rows, setRows] = useState<Summary[]>([]);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const groups = new Map<string, Summary[]>();
  for (const row of rows) {
    const group = groups.get(row.id) ?? [];
    group.push(row);
    groups.set(row.id, group);
  }
  const results = [...groups.values()].filter(group =>
    group.some(row => row.question.toLowerCase().includes(query.trim().toLowerCase())));

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch {
      setError("대화 기록을 처리하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    setError("");
    api.get(path).then(response => {
      if (active) setRows(response.data.data ?? []);
    }).catch(() => {
      if (active) setError("기록을 불러오지 못했습니다.");
    });
    return () => { active = false; };
  }, [version, retry]);

  function closeSearch() {
    setQuery("");
    setSearching(false);
  }

  function open(id: string) {
    void run(async () => {
      const turns = (await api.get(path + "/" + id)).data.data;
      if (!turns?.length) throw new Error("Empty conversation");
      onOpen(id, turns);
      closeSearch();
    });
  }

  function remove(id: string) {
    if (!window.confirm("이 대화의 질문과 답변을 모두 삭제할까요? 삭제 후에는 복구할 수 없습니다.")) return;
    void run(async () => {
      await api.delete(path + "/" + id);
      setRows(previous => previous.filter(row => row.id !== id));
      if (id === current) onOpen("", []);
    });
  }

  return (
    <section aria-label="대화 기록" className="mt-4 flex min-h-32 flex-1 flex-col border-t border-white/15 pt-2 text-xs text-blue-200">
      <div className="mb-1 flex shrink-0 items-center pl-3">
        <h2 className="mr-auto font-semibold">대화 기록</h2>
        <button ref={searchButton} aria-label="질문 검색" title={searching ? "검색 닫기" : "질문 검색"}
          aria-expanded={searching} className="grid size-9 place-items-center lg:size-8"
          onClick={() => searching ? closeSearch() : setSearching(true)}>
          {searching ? <X size={17} /> : <Search size={16} />}
        </button>
        <button disabled={disabled || busy} aria-label="새 대화" title="새 대화"
          className="grid size-9 place-items-center disabled:opacity-50 lg:size-8"
          onClick={() => { closeSearch(); onOpen("", []); }}>
          <SquarePen size={16} />
        </button>
      </div>
      {searching && (
        <input autoFocus aria-label="질문 검색" type="search" placeholder="질문 검색"
          className="mb-2 w-full shrink-0 rounded-md border border-white/20 bg-white/5 px-3 py-2 text-base text-white outline-none placeholder:text-blue-200/70 focus:border-blue-300 lg:text-sm"
          value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Escape" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              closeSearch();
              searchButton.current?.focus();
            }
          }} />
      )}
      <div className="history-list min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {busy && <p role="status">불러오는 중…</p>}
        {error && <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>다시 불러오기</button></p>}
        {!busy && !error && !results.length && <p className="py-6 text-center text-xs">
          {query ? "일치하는 질문이 없습니다." : "저장된 대화가 없습니다."}
        </p>}
        {results.map(group => {
          const { id } = group[0];
          const title = group[group.length - 1].question;
          const match = query.trim() && group.find(row => row.question.toLowerCase().includes(query.trim().toLowerCase()));
          return (
            <div key={id} className="history-row">
              <button disabled={disabled || busy} aria-current={current === id ? "true" : undefined}
                title={title} className="min-w-0 flex-1 py-2.5 pl-3 text-left text-sm"
                onClick={() => open(id)}>
                <span className="block truncate">{title}</span>
                {match && match.question !== title && (
                  <span className="block truncate text-xs opacity-75">{match.question}</span>
                )}
              </button>
              <button disabled={disabled || busy} aria-label={title + " 대화 삭제"} title="대화 삭제"
                className="history-delete grid size-9 shrink-0 place-items-center lg:size-8"
                onClick={() => remove(id)}>
                <Trash2 size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
