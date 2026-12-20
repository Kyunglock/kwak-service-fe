import { useRef, useEffect, useState, type FormEvent } from 'react';
import { Medal, CloudSun, Plus, RefreshCw, Trophy } from 'lucide-react';
import { isAxiosError } from 'axios';
import { weather, type Board, type Forecast, type Score } from '@/app/services/weatherService';

const field = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const primary =
  'rounded-lg bg-primary text-primary-foreground px-4 py-2 font-medium disabled:opacity-50';
const panel = 'rounded-2xl border border-border bg-card p-4 sm:p-6';
const label = 'grid gap-1.5 text-sm font-medium';
const percent = (n: number | null, unit = '%') =>
  n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(2) + unit;
const rate = (n: number, total: number) => (total ? Number(((100 * n) / total).toFixed(1)) + '%' : '—');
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

function playerStats(rows: Forecast[]) {
  const done = rows
    .filter((r) => r.hit != null)
    .sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '') || b.id - a.id);
  const firstLoss = done.findIndex((r) => !r.hit);
  const wins = firstLoss < 0 ? done.length : firstLoss;
  const title =
    wins >= 10
      ? '전설의 예보관'
      : wins >= 5
        ? '태풍의 눈'
        : wins >= 3
          ? '상승기류 포착자'
          : wins === 2
            ? '반등 탐지기'
            : !done.length
              ? '새싹 예보관'
              : done.filter((r) => r.direction === 'DOWN').length > done.length / 2
                ? '역풍 서퍼'
                : '구름 탐험가';
  return { done, wins, title };
}
function Player({ rows, select }: { rows: Forecast[]; select?: (n: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { done, wins, title } = playerStats(rows);
  if (!rows.length) return null;
  const { name, player, proxy } = rows[0];
  return (
    <>
      <button className="wx-person" onClick={() => dialog.current?.showModal()}>
        <span>{name.slice(0, 1)}</span>
        <b>
          {name}
          {proxy ? ' · 대리' : ''}
          <small>{title}</small>
        </b>
        {wins >= 3 && <Medal size={20} color="#eb8515" />}
      </button>
      <dialog ref={dialog} className="wx-dialog">
        <button className="float-right" aria-label="닫기" onClick={() => dialog.current?.close()}>
          ✕
        </button>
        <h3>
          {name} · {title}
        </h3>
        <p className="my-4">
          판정 {done.length}건 · 현재 {wins}연승
        </p>
        <div className="flex gap-2">
          {[3, 5, 10].map((n, i) => (
            <div
              key={n}
              className={
                'flex-1 p-3 text-center rounded-lg ' +
                (wins >= n ? 'bg-amber-50 text-amber-800' : 'bg-muted text-muted-foreground')
              }
            >
              <Medal className="mx-auto mb-2" />
              {['상승기류', '태풍의 눈', '전설의 예보관'][i]}
              <small className="block">
                {n}연승 · {wins >= n ? '달성' : '도전 중'}
              </small>
            </div>
          ))}
        </div>
        {select && (
          <button
            className="text-primary mt-5"
            onClick={() => {
              select(player);
              dialog.current?.close();
            }}
          >
            예측 기록 보기 →
          </button>
        )}
      </dialog>
    </>
  );
}
function Daily({ rows, busy, run }: { rows: Forecast[]; busy: boolean; run: Run }) {
  const marketDay = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
  const candidates = [
    ['NVDA', '엔비디아'],
    ['AAPL', '애플'],
    ['MSFT', '마이크로소프트'],
    ['TSLA', '테슬라'],
    ['GOOGL', '알파벳'],
  ];
  const [ticker, name] = candidates[Math.floor(Date.parse(marketDay) / 86400000) % candidates.length];
  const day = new Date(marketDay);
  const next = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 2, 0));
  next.setUTCDate(Math.min(next.getUTCDate(), day.getUTCDate()));
  const target = next.toISOString().slice(0, 10);
  const votes = rows.filter(
    (r) => r.ticker === ticker && r.startDay === marketDay && r.targetDay === target,
  );
  const mine = rows.find((r) => r.mine && r.ticker === ticker && r.hit == null);
  const up = votes.length
    ? Math.round((votes.filter((r) => r.direction === 'UP').length * 100) / votes.length)
    : 0;
  const [saved, setSaved] = useState('');
  async function vote(direction: string) {
    if (
      await run(
        () =>
          weather.create({ ticker, direction, targetDay: target, evidence: '오늘의 예측', guest: '' }),
        '오늘의 예측을 등록했습니다.',
      )
    )
      setSaved(ticker);
  }
  return (
    <section className="wx-sky">
      <small>● 오늘의 예측 · {marketDay} 미국 기준</small>
      <h2>
        {name}, 한 달 뒤<br />
        나스닥보다 강할까요?
      </h2>
      <p>
        {ticker} / 나스닥 종합 · {target} 판정 예정
      </p>
      <div className="wx-votes">
        {mine || saved === ticker ? (
          <p>
            ✓{' '}
            {mine
              ? mine.targetDay + '까지 ' + (mine.direction === 'UP' ? '상승' : '하락') + ' 예측 중'
              : '등록 완료'}
          </p>
        ) : (
          <div className="flex gap-2">
            {['UP', 'DOWN'].map((d) => (
              <button key={d} disabled={busy} onClick={() => vote(d)}>
                {d === 'UP' ? '↗ 지수 이상' : '↘ 지수 이하'}
              </button>
            ))}
          </div>
        )}
        <div className="h-2 my-3 rounded-full overflow-hidden bg-accent/30">
          <div className="h-full bg-amber-300" style={{ width: up + '%' }} />
        </div>
        {votes.length ? (
          <div className="flex justify-between">
            <b>상승 {up}%</b>
            {votes.length}명 참여<b>하락 {100 - up}%</b>
          </div>
        ) : (
          <p>첫 예측을 남겨 보세요.</p>
        )}
      </div>
    </section>
  );
}
function Misses({ rows }: { rows: Forecast[] }) {
  const [index, setIndex] = useState(0);
  const misses = rows
    .filter((r) => r.hit === false && r.excess != null)
    .sort((a, b) => Math.abs(b.excess!) - Math.abs(a.excess!))
    .slice(0, 3);
  const i = index % misses.length,
    r = misses[i];
  return (
    <section className="desk-panel wx-miss">
      <div className="flex items-center justify-between">
        <h3>ϟ 역대급 빗나간 예측</h3>
        {r && (
          <div className="desk-tabs">
            <small>
              전체 기간 · {i + 1} / {misses.length}
            </small>
            <button
              aria-label="이전 예측"
              onClick={() => setIndex((i + misses.length - 1) % misses.length)}
            >
              ‹
            </button>
            <button aria-label="다음 예측" onClick={() => setIndex(i + 1)}>
              ›
            </button>
          </div>
        )}
      </div>
      {r ? (
        <div className="flex flex-wrap justify-between items-center gap-3 mt-3">
          <Player rows={rows.filter((x) => x.player === r.player)} />
          <div>
            <small>{r.finishedAt?.slice(0, 10)} 판정</small>
            <b>
              {r.ticker} · {r.direction === 'UP' ? '↗ 상승' : '↘ 하락'}
            </b>
          </div>
          <div>
            <small>종목 수익률</small>
            <b>{percent(r.stockReturn)}</b>
          </div>
          <div>
            <small>{benchmarks[r.benchmark]}</small>
            <b>{percent(r.indexReturn)}</b>
          </div>
          <div>
            <small>지수 대비 실제 성과</small>
            <strong>{percent(r.excess, '%p')}</strong>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-sm">아직 빗나간 예측이 없어요.</p>
      )}
    </section>
  );
}
function MyRecord({ board }: { board: Board }) {
  const rows = board.forecasts.filter((r) => r.mine);
  const { wins, done } = playerStats(rows);
  const rank = board.scores.findIndex((s) => s.player === rows[0]?.player);
  const score = board.scores[rank];
  const next = [3, 5, 10].find((n) => n > wins);
  return (
    <section className="desk-panel">
      <div className="flex justify-between">
        <h3>나의 예측 성적</h3>
        <b className="text-primary text-sm">{score ? '선택 기간 ' + (rank + 1) + '위' : '순위 대기'}</b>
      </div>
      <div className="wx-stats">
        <div>
          <small>기간 승률</small>
          <b>{score ? rate(score.hits, score.total) : '—'}</b>
        </div>
        <div>
          <small>연속 적중</small>
          <b className="text-amber-700">{wins}연승</b>
        </div>
        <div>
          <small>판정 대기</small>
          <b>{rows.length - done.length}건</b>
        </div>
      </div>
      <div className="flex gap-1 mb-2">
        {done
          .slice(0, 8)
          .reverse()
          .map((r) => (
            <span
              key={r.id}
              title={r.ticker}
              className={
                'flex-1 text-center rounded py-1 ' +
                (r.hit ? 'bg-success/10 text-success' : 'bg-slate-100 text-slate-600')
              }
            >
              {r.hit ? '✓' : '×'}
            </span>
          ))}
      </div>
      <small>
        최근 판정순 →{' '}
        {next ? next + '연승 배지까지 ' + (next - wins) + '회 남았어요.' : '최고 배지 달성!'}
      </small>
      <div className="bg-amber-50 rounded-lg p-3 mt-3">
        {rows.length ? (
          <Player rows={rows} />
        ) : (
          <p className="text-sm">첫 예측을 등록하고 나만의 칭호를 받아보세요.</p>
        )}
      </div>
    </section>
  );
}

function Ranking({ board, day, select }: { board: Board; day: string; select: (id: number) => void }) {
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
                {['플레이어', '적중 / 판정', '승률', '현재'].map((t) => (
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
                    <div className="flex gap-2 items-center">
                      {i + 1}.{' '}
                      <Player
                        rows={board.forecasts.filter((r) => r.player === s.player)}
                        select={select}
                      />
                    </div>
                  </td>
                  <td>
                    {s.hits} / {s.total}
                  </td>
                  <td className="font-semibold text-primary">{rate(s.hits, s.total)}</td>
                  <td
                    title={
                      '반대 승률 ' +
                      rate(s.reverseHits, s.total) +
                      ' · 평균 초과 ' +
                      percent(s.average, '%p') +
                      ' · 최장 연승/연패 ' +
                      s.longestWin +
                      '/' +
                      s.longestLoss
                    }
                  >
                    {Math.abs(s.streak)}
                    {s.streak > 0 ? '연승' : '연패'}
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

function Entry({ row, admin, busy, run }: { row: Forecast; admin: boolean; busy: boolean; run: Run }) {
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
        {row.finishedAt && <p>판정 완료 {row.finishedAt.slice(0, 19).replace('T', ' ')} (한국 시간)</p>}
        {row.evidence && (
          <p className="whitespace-pre-wrap break-all">
            예측 근거 ·{' '}
            {row.evidence.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
              /^https?:\/\//.test(part) ? (
                <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline">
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
  const [filter, setFilter] = useState('전체');
  const [limit, setLimit] = useState(4);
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
      setFilter('전체');
      setLimit(4);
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

  const players = new Map(board?.forecasts.map((f) => [f.player, f.name + (f.proxy ? ' · 대리' : '')]));
  const rows = board?.forecasts.filter(
    (f) =>
      (!player || String(f.player) === player) &&
      (filter === '전체' ||
        (filter === '내 예측' ? f.mine : filter === '진행 중' ? f.hit == null : f.hit != null)),
  );
  return (
    <div className="weather-layout grid gap-4">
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
            예측일은 거래소 현지 날짜입니다. 휴장일은 다음 거래일 종가를 사용합니다. 같은 수익률이면 양쪽
            모두 적중합니다. 등록 후 종목·방향·예측일은 변경할 수 없습니다.
          </p>
          <button className={primary + ' justify-self-end'} disabled={busy}>
            예측 저장
          </button>
        </form>
      )}
      <div className="weather-grid">
        <div className="grid content-start gap-4 min-w-0">
          {board && (
            <>
              <Daily rows={board.forecasts} run={run} busy={busy} />
              <Misses rows={board.forecasts} />
            </>
          )}
          <section className={panel}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">예측 게시판 · {rows?.length ?? 0}</h3>
              <div className="flex items-center flex-wrap gap-3 text-sm">
                <div className="desk-tabs">
                  {['전체', '내 예측', '진행 중', '판정 완료'].map((x) => (
                    <button
                      key={x}
                      aria-pressed={filter === x}
                      onClick={() => {
                        setPlayer('');
                        setFilter(x);
                        setLimit(4);
                      }}
                    >
                      {x}
                    </button>
                  ))}
                </div>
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
            <div className="wx-feed">
              {rows?.slice(0, limit).map((row) => (
                <div key={row.id} className="wx-card">
                  <div className="flex justify-between items-center">
                    <Player rows={board!.forecasts.filter((f) => f.player === row.player)} />
                    <small>{row.hit == null ? '진행 중' : row.hit ? '적중' : '실패'}</small>
                  </div>
                  <Entry row={row} admin={admin} busy={busy} run={run} />
                </div>
              ))}
            </div>
            {rows && rows.length > 4 && (
              <button
                className="w-full text-primary text-sm py-3"
                onClick={() => setLimit(limit >= rows.length ? 4 : limit + 8)}
              >
                {limit >= rows.length ? '접기 ↑' : '예측 더 보기 ↓'}
              </button>
            )}
            {rows?.length === 0 && (
              <p className="py-5 text-center text-muted-foreground">표시할 예측이 없습니다.</p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Yahoo Finance 제공 · 시세는 지연될 수 있습니다. 초과수익률은 종목 수익률에서 지수 수익률을
              뺀 값입니다.
            </p>
          </section>
        </div>
        <div className="grid gap-4 content-start min-w-0">
          {board && <MyRecord board={board} />}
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
                  setFilter('전체');
                  setLimit(4);
                }}
              />
            ) : (
              !failure && <p>불러오는 중…</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
