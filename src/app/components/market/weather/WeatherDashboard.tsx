import { useEffect, useState, type FormEvent } from 'react';
import { CloudSun, Plus, RefreshCw, Trophy } from 'lucide-react';
import { isAxiosError } from 'axios';
import { weather, type Board, type Forecast, type Score } from '@/app/services/weatherService';

const field = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const primary =
  'rounded-lg bg-primary text-primary-foreground px-4 py-2 font-medium disabled:opacity-50';
const panel = 'rounded-2xl border border-border bg-card p-4 sm:p-6';
const label = 'grid gap-1.5 text-sm font-medium';
const percent = (n: number | null, unit = '%') =>
  n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(2) + unit;
const rate = (n: number, total: number) =>
  total ? Number(((100 * n) / total).toFixed(1)) + '%' : '—';
const benchmarks: Record<string, string> = {
  '^IXIC': '나스닥 종합',
  '^KS11': '코스피',
  '^KQ11': '코스닥',
};
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const message = (err: unknown) =>
  isAxiosError(err) && err.response?.data?.message
    ? String(err.response.data.message)
    : '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';

function Ranking({
  board,
  day,
  select,
}: {
  board: Board;
  day: string;
  select: (id: number) => void;
}) {
  const award = (title: string, s: Score | null) =>
    s && (
      <button className="text-left hover:underline" onClick={() => select(s.player)}>
        {title} · <strong>{s.name}</strong> {rate(s.hits, s.total)} ({s.hits}/{s.total})
      </button>
    );
  return (
    <>
      {board.scores.length ? (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
            <thead className="text-muted-foreground">
              <tr>
                {[
                  '플레이어',
                  '적중 / 판정',
                  '승률',
                  '반대 승률',
                  '평균 초과',
                  '현재',
                  '최장 연승 / 연패',
                ].map((t) => (
                  <th key={t} className="px-3 py-3 first:text-left">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {board.scores.map((s, i) => (
                <tr className="border-t border-border [&>td]:px-3 [&>td]:py-3" key={s.player}>
                  <td className="text-left">
                    <button
                      className="font-medium hover:underline"
                      onClick={() => select(s.player)}
                    >
                      {i + 1}. {s.name}
                      {s.proxy && ' · 대리'}
                    </button>
                  </td>
                  <td>
                    {s.hits} / {s.total}
                  </td>
                  <td className="font-semibold text-primary">{rate(s.hits, s.total)}</td>
                  <td>{rate(s.reverseHits, s.total)}</td>
                  <td>{percent(s.average, '%p')}</td>
                  <td>
                    {Math.abs(s.streak)}
                    {s.streak > 0 ? '연승' : '연패'}
                  </td>
                  <td>
                    {s.longestWin} / {s.longestLoss}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="py-7 text-center text-muted-foreground">
          이 기간에 확정된 예측이 없습니다. 승률 —
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        판정 완료일 기준 · 주간은 월~일 · 연속 기록은 전체 기간 기준
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-muted p-4 text-sm">
        <h3 className="flex items-center gap-2 font-semibold">
          <Trophy size={17} />
          {day.slice(0, 7)} 명예의 전당
        </h3>
        {board.best ? (
          <>
            {award('최고', board.best)}
            {award('최저', board.worst)}
          </>
        ) : (
          '월 5건 이상 판정된 플레이어가 없습니다.'
        )}
      </div>
    </>
  );
}

type Run = (action: () => Promise<unknown>, success: string) => Promise<boolean>;

function Entry({
  row,
  admin,
  busy,
  run,
}: {
  row: Forecast;
  admin: boolean;
  busy: boolean;
  run: Run;
}) {
  const [reason, setReason] = useState('');
  const [stopping, setStopping] = useState(false);
  const index = benchmarks[row.benchmark];
  const outcome = row.hit == null ? '진행 중' : row.hit ? '적중' : '실패';
  return (
    <details className="border-t border-border py-4">
      <summary className="cursor-pointer">
        <span className="inline-flex w-[92%] flex-wrap items-center justify-between gap-2 align-middle">
          <span>
            <strong>
              {row.ticker} · {row.direction === 'UP' ? '상승 ↗' : '하락 ↘'}
            </strong>
            <span className="block text-xs text-muted-foreground">
              {row.name}
              {row.proxy && ' · 대리 등록'} · {row.startDay} → {row.targetDay}
            </span>
          </span>
          <span className="text-right">
            <strong>{percent(row.excess, '%p')}</strong> · {row.reason && '조기 종료 · '}
            {outcome}
            <span className="block text-xs text-muted-foreground">
              종목 {percent(row.stockReturn)} / {index} {percent(row.indexReturn)}
            </span>
          </span>
        </span>
      </summary>
      <div className="mt-3 grid gap-3 rounded-xl bg-muted p-4 text-sm">
        <p>
          기준 {row.baseDay ?? '종가 대기'} · 종목 {row.basePrice ?? '—'} / {index}{' '}
          {row.baseIndex ?? '—'}
        </p>
        <p>
          {row.hit == null ? '최근 시세' : '판정 시세'} {row.quoteDay} · 종목 {row.price ?? '—'} /{' '}
          {index} {row.indexValue ?? '—'}
        </p>
        {row.finishedAt && (
          <p>판정 완료 {row.finishedAt.slice(0, 19).replace('T', ' ')} (한국 시간)</p>
        )}
        {row.evidence && (
          <p className="whitespace-pre-wrap break-all">
            예측 근거 ·{' '}
            {row.evidence.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
              /^https?:\/\//.test(part) ? (
                <a
                  key={i}
                  href={part}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {part}
                </a>
              ) : (
                part
              ),
            )}
          </p>
        )}
        {row.reason && <p className="break-all">종료 사유 · {row.reason}</p>}
        <div className="flex gap-4">
          {row.canStop && (
            <button className="underline" onClick={() => setStopping(!stopping)}>
              {stopping ? '취소' : '조기 종료'}
            </button>
          )}
          {admin && (
            <button
              className="text-destructive"
              disabled={busy}
              onClick={() => {
                if (confirm(row.name + '의 ' + row.ticker + ' 예측을 삭제할까요?'))
                  void run(() => weather.remove(row.id), '삭제했습니다.');
              }}
            >
              삭제
            </button>
          )}
        </div>
        {row.canStop && stopping && (
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim())
                void run(() => weather.stop(row.id, reason.trim()), '조기 종료했습니다.');
            }}
          >
            <label className={label}>
              종료 사유 (필수)
              <textarea
                className={field}
                maxLength={500}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <p>종료 시점의 시세로 승패가 확정되며 되돌릴 수 없습니다.</p>
            <button className={primary} disabled={!reason.trim() || busy || row.basePrice == null}>
              사유 저장 및 종료 확정
            </button>
          </form>
        )}
      </div>
    </details>
  );
}

export function WeatherDashboard({ admin }: { admin: boolean }) {
  const [day, setDay] = useState(today);
  const [week, setWeek] = useState(true);
  const [player, setPlayer] = useState('');
  const [board, setBoard] = useState<Board>();
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const data = await weather.board(day, week, controller.signal);
        if (!controller.signal.aborted) {
          setBoard(data);
          setFailure('');
        }
      } catch (error) {
        if (!controller.signal.aborted) setFailure(message(error));
      }
    };
    void refresh();
    const interval = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [day, week, version]);

  const run: Run = async (action, success) => {
    setBusy(true);
    setNotice('');
    try {
      await action();
      setNotice(success);
      setVersion((v) => v + 1);
      setPlayer('');
      return true;
    } catch (error) {
      setNotice(message(error));
      return false;
    } finally {
      setBusy(false);
    }
  };
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? '').trim();
    if (
      await run(
        () =>
          weather.create({
            ticker: read('ticker'),
            direction: read('direction'),
            targetDay: read('targetDay') || null,
            guest: read('guest'),
            evidence: read('evidence'),
          }),
        '예측을 등록했습니다. 기준 종가가 확정되면 수익률을 표시합니다.',
      )
    )
      setCreating(false);
  }

  const players = new Map(
    board?.forecasts.map((f) => [f.player, f.name + (f.proxy ? ' · 대리' : '')]),
  );
  const rows = board?.forecasts.filter(
    (f) => (!player || String(f.player) === player) && (!activeOnly || f.hit == null),
  );
  return (
    <div className="mx-auto grid max-w-5xl gap-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <CloudSun className="text-primary" />
            주식 일기예보
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            같은 기간의 지수보다 강할지, 약할지 예측해 보세요.
          </p>
        </div>
        <button
          className={primary + ' flex items-center gap-1'}
          onClick={() => {
            setCreating(!creating);
            setNotice('');
          }}
        >
          {!creating && <Plus size={18} />}
          {creating ? '닫기' : '예측 등록'}
        </button>
      </header>
      {failure && <p role="alert">{failure}</p>}
      {notice && (
        <p className="rounded-lg bg-accent p-3 text-sm" role="status">
          {notice}
        </p>
      )}
      {creating && (
        <form className={panel + ' grid gap-4'} onSubmit={create}>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={label}>
              종목명 또는 티커
              <input
                required
                className={field}
                name="ticker"
                maxLength={100}
                placeholder="AAPL, 삼성전자"
              />
            </label>
            <label className={label}>
              예측 방향
              <select className={field} name="direction">
                <option value="UP">상승 · 지수 이상</option>
                <option value="DOWN">하락 · 지수 이하</option>
              </select>
            </label>
            <label className={label}>
              목표일 (기본 한 달)
              <input type="date" name="targetDay" className={field} />
            </label>
          </div>
          {admin && (
            <label className={label}>
              대리 등록할 플레이어 (선택)
              <input
                className={field}
                name="guest"
                maxLength={60}
                placeholder="비워두면 내 이름으로 등록"
              />
            </label>
          )}
          <label className={label}>
            예측 근거 (선택)
            <textarea
              className={field}
              name="evidence"
              maxLength={2000}
              placeholder="발언, 링크 또는 메모를 입력하세요. 다른 회원에게도 표시됩니다."
            />
          </label>
          <p className="text-xs leading-5 text-muted-foreground">
            예측일은 거래소 현지 날짜입니다. 휴장일은 다음 거래일 종가를 사용합니다. 같은 수익률이면
            양쪽 모두 적중합니다. 등록 후 종목·방향·예측일은 변경할 수 없습니다.
          </p>
          <button className={primary + ' justify-self-end'} disabled={busy}>
            예측 저장
          </button>
        </form>
      )}
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">플레이어 성적</h3>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input
              aria-label="판정 기준일"
              type="date"
              value={day}
              className="rounded-lg border border-border bg-background p-2"
              onChange={(e) => {
                if (e.target.value) setDay(e.target.value);
              }}
            />
            {[false, true].map((w) => (
              <button
                key={String(w)}
                aria-pressed={week === w}
                className={week === w ? primary : 'px-3 py-2'}
                onClick={() => setWeek(w)}
              >
                {w ? '주별' : '일별'}
              </button>
            ))}
            <button aria-label="새로고침" onClick={() => setVersion((v) => v + 1)}>
              <RefreshCw size={16} />
            </button>
          </div>
        </div>
        {board ? (
          <Ranking
            board={board}
            day={day}
            select={(id) => {
              setPlayer(String(id));
              setActiveOnly(false);
            }}
          />
        ) : (
          !failure && <p>불러오는 중…</p>
        )}
      </section>
      <section className={panel}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">전체 예측 기록 · {rows?.length ?? 0}</h3>
          <div className="flex items-center gap-3 text-sm">
            <label className="flex shrink-0 items-center gap-1">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(e) => setActiveOnly(e.target.checked)}
              />
              진행 중만
            </label>
            <select
              aria-label="플레이어 선택"
              className={field + ' max-w-48'}
              value={player}
              onChange={(e) => setPlayer(e.target.value)}
            >
              <option value="">모든 플레이어</option>
              {[...players].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
        {rows?.map((row) => (
          <Entry key={row.id} row={row} admin={admin} busy={busy} run={run} />
        ))}
        {rows?.length === 0 && (
          <p className="py-5 text-center text-muted-foreground">표시할 예측이 없습니다.</p>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Yahoo Finance 제공 · 시세는 지연될 수 있습니다. 초과수익률은 종목 수익률에서 지수 수익률을
          뺀 값입니다.
        </p>
      </section>
    </div>
  );
}
