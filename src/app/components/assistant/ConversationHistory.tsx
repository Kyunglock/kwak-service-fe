import { useRef, useState } from "react";
import { History, Plus, Trash2, X } from "lucide-react";
import api from "@/app/utils/apiClient";
import { conversationPath as path, type Summary, type Turn } from "@/app/services/conversationService";

type Props = {
  current: string;
  disabled: boolean;
  onOpen: (id: string, turns: Turn[]) => void;
};

export function ConversationHistory({ current, disabled, onOpen }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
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

  function show() {
    setQuery("");
    setRows([]);
    dialog.current?.showModal();
    void run(async () => {
      setRows((await api.get(path)).data.data ?? []);
    });
  }

  function open(id: string) {
    void run(async () => {
      const turns = (await api.get(path + "/" + id)).data.data;
      if (!turns?.length) throw new Error("Empty conversation");
      onOpen(id, turns);
      dialog.current?.close();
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

  return <>
    <div className="mb-2 flex shrink-0 items-center justify-between gap-2 text-sm">
      <button disabled={disabled} className="flex items-center gap-1.5 rounded-md px-2 py-2 hover:bg-accent" onClick={show}>
        <History size={16} />대화 기록
      </button>
      <button disabled={disabled} className="flex items-center gap-1 rounded-md px-2 py-2 text-primary hover:bg-accent"
        onClick={() => onOpen("", [])}><Plus size={16} />새 대화</button>
    </div>
    <dialog ref={dialog} aria-label="대화 기록" className="m-auto w-[min(92vw,480px)] rounded-2xl bg-card p-5 text-foreground shadow-xl backdrop:bg-black/30"
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">대화 기록</h2>
        <button disabled={busy} aria-label="대화 기록 닫기" onClick={() => dialog.current?.close()}><X size={20} /></button>
      </div>
      <input aria-label="질문 검색" type="search" placeholder="질문 검색" className="my-3 w-full rounded-lg border bg-background p-2 text-sm"
        value={query} onChange={e => setQuery(e.target.value)} />
      <div className="max-h-[52dvh] overflow-auto">
        {busy && <p role="status">불러오는 중…</p>}
        {error && <p role="alert">{error}</p>}
        {!busy && !error && !results.length && <p className="py-6 text-center text-sm text-muted-foreground">
          {query ? "일치하는 질문이 없습니다." : "저장된 대화가 없습니다."}
        </p>}
        {results.map(group => {
          const { id, timestamp } = group[0];
          const title = group[group.length - 1].question;
          const match = query.trim() && group.find(row => row.question.toLowerCase().includes(query.trim().toLowerCase()));
          return <div key={id} className="flex items-center gap-2 border-b py-1">
            <button disabled={busy} className="min-w-0 flex-1 rounded-lg p-2 text-left hover:bg-accent" onClick={() => open(id)}>
              <strong className="block truncate text-sm">{title}</strong>
              {match && match.question !== title && <span className="block truncate text-sm">{match.question}</span>}
              <small className="text-muted-foreground">{new Date(timestamp).toLocaleString("ko-KR")} · 질문 {group.length}개</small>
            </button>
            <button disabled={busy} aria-label={title + " 대화 삭제"} className="p-2 text-muted-foreground hover:text-destructive"
              onClick={() => remove(id)}><Trash2 size={16} /></button>
          </div>;
        })}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">질문과 답변은 계정에 저장됩니다. 매매 초안과 첨부 이미지는 제외됩니다.</p>
    </dialog>
  </>;
}
