// CR-C11-01 (varianta C) — plánovač aktivní expirace čekajících žádostí (BR-06).
// Sám stav nemění ani neotevírá transakce: jen v intervalu volá Reservation Lifecycle
// (`ReservationService.expireOverdueApprovals`), který jediný rozhoduje a zapisuje (ADR-03).
// Běhy se nepřekrývají; selhaný běh nebo žádost se zkusí znovu v dalším intervalu (retry).
// Víc instancí aplikace je bezpečné: zámek Resource a stav čtený pod ním pustí jen jeden zápis.
import { describeError, logEvent } from "../logging.js";
import type { ExpirySweepResult } from "./reservationService.js";

export const DEFAULT_EXPIRY_INTERVAL_MS = 60_000;

// APPROVAL_EXPIRY_INTERVAL_MS: celé číslo ≥ 0 v ms; prázdné = výchozí 60 s, 0 = worker vypnutý
// (pak platí jen detekce při Approve jako před CR-C11-01).
export function parseExpiryInterval(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return DEFAULT_EXPIRY_INTERVAL_MS;
  if (!/^\d+$/.test(value.trim())) {
    throw new Error(`APPROVAL_EXPIRY_INTERVAL_MS must be a non-negative integer (ms), got "${value}"`);
  }
  return Number(value.trim());
}

export class ApprovalExpiryWorker {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly sweep: () => Promise<ExpirySweepResult>,
    private readonly intervalMs: number = DEFAULT_EXPIRY_INTERVAL_MS
  ) {}

  // První běh hned (dožene žádosti propadlé během výpadku nebo restartu), pak v intervalu.
  start(): void {
    this.stopped = false;
    this.tick();
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  // Zastaví plánování a počká na doběhnutí rozběhnutého běhu (čisté ukončení procesu).
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.running;
  }

  private tick(): void {
    if (this.stopped || this.running) return;
    this.running = this.runOnce().finally(() => {
      this.running = undefined;
    });
  }

  private async runOnce(): Promise<void> {
    try {
      const result = await this.sweep();
      if (result.expired.length > 0) {
        logEvent("info", "expiry", "approvals_expired", { count: result.expired.length, ids: result.expired });
      }
      for (const failure of result.failed) {
        logEvent("error", "expiry", "expiry_failed", { id: failure.id, ...describeError(failure.error) });
      }
    } catch (error) {
      logEvent("error", "expiry", "sweep_failed", describeError(error));
    }
  }
}
