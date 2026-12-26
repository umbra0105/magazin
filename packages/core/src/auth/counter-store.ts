import type { Redis } from "ioredis";

/** Contoare cu expirare, pentru limite de cereri și blocări. Cheile sunt opace pentru depozit. */
export interface CounterStore {
  /** +1 pe fereastră fixă: TTL-ul se pune la prima creștere și nu se prelungește. */
  increment(key: string, ttlSeconds: number): Promise<{ count: number; ttlSeconds: number }>;
  /** Pune un marcaj cu expirare (ex. cont blocat). */
  set(key: string, ttlSeconds: number): Promise<void>;
  /**
   * Secundele rămase până la expirare; 0 dacă cheia nu există. `revocableBy` spune sub ce domeniu poate fi ridicat marcajul
   * din alt proces (`revoke`); îl folosește doar depozitul cu copie în memorie.
   */
  ttl(key: string, revocableBy?: string): Promise<number>;
  delete(...keys: string[]): Promise<void>;
  /** Șterge toate cheile care încep cu `prefix` (rar: deblocarea unui cont, fără a cunoaște adresele IP). */
  deleteByPrefix(prefix: string): Promise<void>;
  /**
   * «Marcajele de sub `scope` puse până acum sunt ridicate»: semnul pe care deblocarea din alt proces (`admin:unlock`) îl lasă
   * pentru aplicația pornită, care are și o copie în memorie. `ttlSeconds` acoperă cel mai lung marcaj posibil.
   */
  revoke(scope: string, ttlSeconds: number): Promise<void>;
  /** Acum câte milisecunde s-a cerut ultimul `revoke(scope)` încă valabil; `null` dacă nu s-a cerut. */
  revokedAgoMs(scope: string): Promise<number | null>;
}

const REVOKED = "revoked:";

export class MemoryCounterStore implements CounterStore {
  private readonly entries = new Map<string, { count: number; expiresAt: number; setAt: number }>();
  private static readonly MAX_ENTRIES = 50_000;

  constructor(private readonly now: () => number = Date.now) {}

  private live(key: string) {
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  private prune(): void {
    if (this.entries.size < MemoryCounterStore.MAX_ENTRIES) return;
    for (const key of [...this.entries.keys()]) this.live(key);
    // Încă plin (atac cu chei unice): scoatem cele mai vechi, ca memoria să rămână mărginită.
    for (const key of this.entries.keys()) {
      if (this.entries.size < MemoryCounterStore.MAX_ENTRIES) break;
      this.entries.delete(key);
    }
  }

  private remaining(expiresAt: number): number {
    return Math.max(1, Math.ceil((expiresAt - this.now()) / 1000));
  }

  async increment(key: string, ttlSeconds: number) {
    const entry = this.live(key);
    if (entry) {
      entry.count += 1;
      return { count: entry.count, ttlSeconds: this.remaining(entry.expiresAt) };
    }
    this.prune();
    const expiresAt = this.now() + ttlSeconds * 1000;
    this.entries.set(key, { count: 1, expiresAt, setAt: this.now() });
    return { count: 1, ttlSeconds };
  }

  async set(key: string, ttlSeconds: number): Promise<void> {
    const now = this.now();
    this.entries.set(key, { count: 1, expiresAt: now + ttlSeconds * 1000, setAt: now });
  }

  /** Când a fost pus marcajul (sau deschisă fereastra contorului); `null` dacă nu există. */
  markedAt(key: string): number | null {
    return this.live(key)?.setAt ?? null;
  }

  async revoke(scope: string, ttlSeconds: number): Promise<void> {
    await this.set(REVOKED + scope, ttlSeconds);
  }

  async revokedAgoMs(scope: string): Promise<number | null> {
    const at = this.markedAt(REVOKED + scope);
    return at === null ? null : this.now() - at;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.live(key);
    return entry ? this.remaining(entry.expiresAt) : 0;
  }

  async delete(...keys: string[]): Promise<void> {
    for (const key of keys) this.entries.delete(key);
  }

  async deleteByPrefix(prefix: string): Promise<void> {
    for (const key of [...this.entries.keys()])
      if (key.startsWith(prefix)) this.entries.delete(key);
  }
}

const PREFIX = "ecom:rl:";

const INCREMENT_SCRIPT = `
local v = redis.call('INCR', KEYS[1])
if v == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {v, redis.call('TTL', KEYS[1])}`;

// valoarea marcajului = durata lui totală; «trecut» = durata minus ce a mai rămas, deci doar după ceasul lui Redis
const REVOKED_AGO_SCRIPT = `
local total = redis.call('GET', KEYS[1])
if not total then return -1 end
local left = redis.call('PTTL', KEYS[1])
if left < 0 then return -1 end
return tonumber(total) - left`;

export class RedisCounterStore implements CounterStore {
  constructor(private readonly redis: Redis) {}

  async increment(key: string, ttlSeconds: number) {
    const [count, ttl] = (await this.redis.eval(INCREMENT_SCRIPT, 1, PREFIX + key, ttlSeconds)) as [
      number,
      number,
    ];
    return { count, ttlSeconds: Math.max(1, ttl) };
  }

  async set(key: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(PREFIX + key, "1", "EX", ttlSeconds);
  }

  async ttl(key: string): Promise<number> {
    return Math.max(0, await this.redis.ttl(PREFIX + key));
  }

  async delete(...keys: string[]): Promise<void> {
    if (keys.length > 0) await this.redis.del(...keys.map((k) => PREFIX + k));
  }

  async revoke(scope: string, ttlSeconds: number): Promise<void> {
    const ms = ttlSeconds * 1000;
    await this.redis.set(PREFIX + REVOKED + scope, String(ms), "PX", ms);
  }

  async revokedAgoMs(scope: string): Promise<number | null> {
    const ago = (await this.redis.eval(REVOKED_AGO_SCRIPT, 1, PREFIX + REVOKED + scope)) as number;
    return ago < 0 ? null : ago;
  }

  async deleteByPrefix(prefix: string): Promise<void> {
    // SCAN (nu KEYS): nu blochează Redis; prefixul nu conține caractere speciale de glob (chei generate de aplicație)
    let cursor = "0";
    do {
      const [next, found] = await this.redis.scan(
        cursor,
        "MATCH",
        `${PREFIX}${prefix}*`,
        "COUNT",
        500,
      );
      cursor = next;
      if (found.length > 0) await this.redis.del(...found);
    } while (cursor !== "0");
  }
}

export interface ResilientLogger {
  warn(obj: object, msg: string): void;
}

/**
 * Redis ca sursă principală; dacă nu răspunde (eroare sau depășirea timpului) se folosește un depozit
 * în memoria procesului, cu aceleași limite (fail-closed: limitarea nu dispare când pică Redis).
 * Marcajele de blocare se scriu în ambele locuri și se citesc din ambele, deci o blocare pusă cât
 * Redis era căzut (sau înainte) nu se pierde în același proces. Copia din memorie cedează într-un
 * singur caz: Redis răspunde, nu mai are marcajul și spune că s-a cerut o deblocare (`revoke`) DUPĂ
 * ce copia a fost pusă (`admin:unlock`, care rulează în alt proces). Un Redis căzut sau golit nu
 * ridică nimic. Avertismentul în log e limitat la unul pe minut.
 */
export class ResilientCounterStore implements CounterStore {
  private lastWarnAt = 0;

  constructor(
    private readonly primary: CounterStore,
    private readonly fallback: CounterStore & { markedAt(key: string): number | null },
    private readonly logger: ResilientLogger,
    private readonly timeoutMs = 300,
    private readonly now: () => number = Date.now,
  ) {}

  private async tryPrimary<T>(
    op: () => Promise<T>,
  ): Promise<{ ok: true; value: T } | { ok: false }> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const value = await Promise.race([
        op(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout Redis")), this.timeoutMs);
        }),
      ]);
      return { ok: true, value };
    } catch (error) {
      if (this.now() - this.lastWarnAt >= 60_000) {
        this.lastWarnAt = this.now();
        this.logger.warn(
          { err: error instanceof Error ? error.message : String(error) },
          "Redis indisponibil: rate limiting și blocările folosesc memoria procesului (limite per proces)",
        );
      }
      return { ok: false };
    } finally {
      clearTimeout(timer);
    }
  }

  async increment(key: string, ttlSeconds: number) {
    const r = await this.tryPrimary(() => this.primary.increment(key, ttlSeconds));
    return r.ok ? r.value : this.fallback.increment(key, ttlSeconds);
  }

  async set(key: string, ttlSeconds: number): Promise<void> {
    await this.fallback.set(key, ttlSeconds);
    await this.tryPrimary(() => this.primary.set(key, ttlSeconds));
  }

  async ttl(key: string, revocableBy?: string): Promise<number> {
    const [local, remote] = await Promise.all([
      this.fallback.ttl(key),
      this.tryPrimary(() => this.primary.ttl(key)),
    ]);
    if (revocableBy && local > 0 && remote.ok && remote.value === 0) {
      if (await this.revokedAfterLocal(key, revocableBy)) {
        await this.fallback.delete(key);
        return 0;
      }
    }
    return Math.max(local, remote.ok ? remote.value : 0);
  }

  /** La îndoială, «nu»: momentul deblocării se ia cel mai devreme cu putință (dinaintea întrebării). */
  private async revokedAfterLocal(key: string, scope: string): Promise<boolean> {
    const markedAt = this.fallback.markedAt(key);
    if (markedAt === null) return false;
    const asked = this.now();
    const ago = await this.tryPrimary(() => this.primary.revokedAgoMs(scope));
    return ago.ok && ago.value !== null && markedAt < asked - ago.value;
  }

  async revoke(scope: string, ttlSeconds: number): Promise<void> {
    await this.fallback.revoke(scope, ttlSeconds);
    await this.tryPrimary(() => this.primary.revoke(scope, ttlSeconds));
  }

  async revokedAgoMs(scope: string): Promise<number | null> {
    const r = await this.tryPrimary(() => this.primary.revokedAgoMs(scope));
    return r.ok ? r.value : this.fallback.revokedAgoMs(scope);
  }

  async delete(...keys: string[]): Promise<void> {
    await this.fallback.delete(...keys);
    await this.tryPrimary(() => this.primary.delete(...keys));
  }

  async deleteByPrefix(prefix: string): Promise<void> {
    await this.fallback.deleteByPrefix(prefix);
    await this.tryPrimary(() => this.primary.deleteByPrefix(prefix));
  }
}
