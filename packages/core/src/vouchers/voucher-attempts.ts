import { createHash } from "node:crypto";
import type { CounterStore } from "../auth/counter-store";

/**
 * Limita de încercări de coduri de voucher (Faza 15c, D9), peste același depozit de contoare ca limitarea autentificării. Se
 * numără DOAR codurile greșite: un cod bun, reverificat la fiecare schimbare din checkout, nu consumă nimic. La atingerea
 * limitei (pe adresă IP sau pe sesiune) codurile nu se mai verifică deloc cât ține fereastra. În chei nu intră niciodată
 * codul, iar sesiunea intră doar ca amprentă (poate fi un jeton secret).
 */
export interface VoucherAttemptSettings {
  attemptWindowMinutes: number;
  attemptsPerIp: number;
  attemptsPerSession: number;
}

export interface VoucherAttemptSource {
  /** Adresa clientului, dacă se cunoaște. */
  ip: string | null;
  /** Identificatorul sesiunii de cumpărături (cont sau coș). */
  session: string;
}

/** Fără adresă cunoscută toți clienții împart aceeași cheie: limita ei e mai largă. */
const UNKNOWN_IP_FACTOR = 10;

export class VoucherAttemptGuard {
  constructor(
    private readonly store: CounterStore,
    private readonly settings: VoucherAttemptSettings,
  ) {}

  private keys(source: VoucherAttemptSource) {
    const session = createHash("sha256").update(source.session).digest("hex").slice(0, 32);
    return [
      {
        name: `voucher-try:ip:${source.ip ?? "unknown"}`,
        limit: this.settings.attemptsPerIp * (source.ip ? 1 : UNKNOWN_IP_FACTOR),
      },
      { name: `voucher-try:session:${session}`, limit: this.settings.attemptsPerSession },
    ];
  }

  async allowed(source: VoucherAttemptSource): Promise<boolean> {
    for (const { name } of this.keys(source)) {
      if ((await this.store.ttl(`${name}:blocked`)) > 0) return false;
    }
    return true;
  }

  async recordFailure(source: VoucherAttemptSource): Promise<void> {
    const window = this.settings.attemptWindowMinutes * 60;
    for (const { name, limit } of this.keys(source)) {
      const { count } = await this.store.increment(`${name}:count`, window);
      if (count >= limit) await this.store.set(`${name}:blocked`, window);
    }
  }
}
