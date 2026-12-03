import { DurableObject } from 'cloudflare:workers';

const DAILY_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'quota';

interface Quota {
  resetsAt: number;
  count: number;
}

type Reservation = { allowed: true } | { allowed: false; retryAfter: number };

export class DailySubscriptionLimit extends DurableObject {
  async reserve(): Promise<Reservation> {
    const { storage } = this.ctx;
    const now = Date.now();
    const resetsAt = (Math.floor(now / DAY_MS) + 1) * DAY_MS;
    const quota = storage.kv.get<Quota>(STORAGE_KEY);
    const count = quota?.resetsAt === resetsAt ? quota.count : 0;

    if (count >= DAILY_LIMIT) {
      return { allowed: false, retryAfter: Math.ceil((resetsAt - now) / 1000) };
    }

    storage.kv.put(STORAGE_KEY, { resetsAt, count: count + 1 });
    if (count === 0) {
      await storage.setAlarm(resetsAt);
    }
    return { allowed: true };
  }

  async alarm(): Promise<void> {
    const { storage } = this.ctx;
    const quota = storage.kv.get<Quota>(STORAGE_KEY);
    if (quota && quota.resetsAt <= Date.now()) {
      await storage.deleteAll();
    }
  }
}
