import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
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

  function open(id: string) {
    void run(async () => {
      const turns = (await api.get(path + "/" + id)).data.data;
      if (!turns?.length) throw new Error("Empty conversation");
      onOpen(id, turns);
      setQuery("");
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
    <section aria-label="대화 기록" className="mt-5 min-h-44 flex-1 flex flex-col border-t border-white/15 pt-3 text-xs text-blue-200">
      <div className="flex items-center justify-between pl-3">
        <h2 className="font-semibold">대화 기록</h2>
        <button disabled={disabled || busy} className="flex items-center gap-1 p-2"
          onClick={() => { setQuery(""); onOpen("", []); }}><Plus size={14} />새 대화</button>
      </div>
      <input aria-label="질문 검색" type="search" placeholder="질문 검색"
        className="my-2 w-full rounded-md border border-white/15 bg-white/5 p-2 text-white placeholder:text-blue-200/70"
        value={query} onChange={e => setQuery(e.target.value)} />
      <div className="min-h-0 overflow-y-auto">
        {busy && <p role="status">불러오는 중…</p>}
        {error && <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>다시 불러오기</button></p>}
        {!busy && !error && !results.length && <p className="py-6 text-center text-xs">
          {query ? "일치하는 질문이 없습니다." : "저장된 대화가 없습니다."}
        </p>}
        {results.map(group => {
          const { id, timestamp } = group[0];
          const title = group[group.length - 1].question;
          const match = query.trim() && group.find(row => row.question.toLowerCase().includes(query.trim().toLowerCase()));
          return <div key={id} className="flex items-center py-1">
            <button disabled={disabled || busy} aria-current={current === id ? "true" : undefined} title={title} className="min-w-0 flex-1 rounded-lg p-2 text-left hover:bg-accent" onClick={() => open(id)}>
              <strong className="block truncate text-sm">{title}</strong>
              {match && match.question !== title && <span className="block truncate text-sm">{match.question}</span>}
              <small className="block truncate text-xs opacity-75">{new Date(timestamp).toLocaleDateString("ko-KR")} · 질문 {group.length}개</small>
            </button>
            <button disabled={disabled || busy} aria-label={title + " 대화 삭제"} className="p-2"
              onClick={() => remove(id)}><Trash2 size={16} /></button>
          </div>;
        })}
      </div>
    </section>
  );
}
