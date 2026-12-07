export interface BudgetDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** Shared atomic budget. Production counters use the database clock, not pod clocks. */
export abstract class RequestBudget {
  abstract consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<BudgetDecision>;
  abstract reset(key: string): Promise<void>;
}
