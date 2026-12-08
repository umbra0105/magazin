import { createHash } from "node:crypto";
import type { CounterStore } from "../auth/counter-store";

/**
 * Limita de coduri de reducere greșite (Faza 17a), pe adresa IP și pe coș, pe contoarele de limitare ale autentificării.
 * `allowed` se întreabă ÎNAINTE de a căuta un cod; `recordFailure` după orice refuz. Pragurile vin din setările `discounts.*`.
 */
export interface DiscountAttemptSettings {
  attemptWindowMinutes: number;
  attemptsPerIp: number;
  attemptsPerSession: number;
}

export interface DiscountAttemptSource {
  ip: string | null;
  /** Identificatorul coșului (cont sau token); se păstrează doar amprenta lui. */
  session: string;
}

/** Fără adresă de încredere (fără proxy) toți împart o cheie: pragul ei e mai larg. */
const UNKNOWN_IP_FACTOR = 10;

export class DiscountAttemptGuard {
  constructor(
    private readonly store: CounterStore,
    private readonly settings: DiscountAttemptSettings,
  ) {}

  private keys(source: DiscountAttemptSource) {
    const session = createHash("sha256").update(source.session).digest("hex").slice(0, 32);
    return [
      {
        name: `discount-try:ip:${source.ip ?? "unknown"}`,
        limit: this.settings.attemptsPerIp * (source.ip ? 1 : UNKNOWN_IP_FACTOR),
      },
      { name: `discount-try:session:${session}`, limit: this.settings.attemptsPerSession },
    ];
  }

  async allowed(source: DiscountAttemptSource): Promise<boolean> {
    for (const { name } of this.keys(source)) {
      if ((await this.store.ttl(`${name}:blocked`)) > 0) return false;
    }
    return true;
  }

  async recordFailure(source: DiscountAttemptSource): Promise<void> {
    const window = this.settings.attemptWindowMinutes * 60;
    for (const { name, limit } of this.keys(source)) {
      const { count } = await this.store.increment(`${name}:count`, window);
      if (count >= limit) await this.store.set(`${name}:blocked`, window);
    }
  }
}
