import { useEffect, useState } from "react";
import api from "@/app/utils/apiClient";
import type { Catalyst } from "../portfolio/CatalystList";

export function useHoldingCatalysts(portfolioId: number, enabled: boolean) {
  const [rows, setRows] = useState<Catalyst[] | null>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setRows(undefined);
    api.get<{ data: Catalyst[] | null }>("/api/v1/portfolios/" + portfolioId + "/briefing-catalysts",
      { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setRows(data.data ?? []); })
      .catch(() => { if (!controller.signal.aborted) setRows(null); });
    return () => controller.abort();
  }, [portfolioId, enabled, retry]);

  return { rows, reload: () => setRetry(n => n + 1) };
}
