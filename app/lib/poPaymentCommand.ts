import { paymentRemaining, paymentAmountError } from './paymentGuard';

interface Actor { id: string; name: string; admin: boolean; active: boolean; mayPay: boolean }
interface Command { id: string; noPO: string; amount: number; expectedRemaining: number }
export interface PoPaymentEvent extends Command { actorId: string; dibayarOleh: string; sisaSesudah: number }
interface Snapshot { total: number; allocated: number; recorded: number; events: readonly PoPaymentEvent[] }

/** Pure decision function. The caller must read the snapshot and persist the
 * accepted event + allocations + journal under the SAME transaction lock. */
export function decidePoPayment(actor: Actor, command: Command, snapshot: Snapshot) {
  if (!actor.active || (!actor.admin && !actor.mayPay)) return { kind: 'forbidden' } as const;
  if (!command.id.trim() || !command.noPO.trim() || !Number.isSafeInteger(command.amount) || command.amount <= 0) {
    return { kind: 'invalid' } as const;
  }
  const previous = snapshot.events.find(event => event.id === command.id);
  if (previous) {
    return previous.actorId === actor.id && previous.noPO === command.noPO && previous.amount === command.amount && previous.expectedRemaining === command.expectedRemaining
      ? { kind: 'replay', event: previous } as const
      : { kind: 'conflict' } as const;
  }
  if (![snapshot.total, snapshot.allocated, snapshot.recorded].every(value => Number.isSafeInteger(value) && value >= 0)) {
    return { kind: 'invalid-snapshot' } as const;
  }
  const remaining = paymentRemaining(snapshot.total, snapshot.allocated, snapshot.recorded);
  if (command.expectedRemaining !== remaining) return { kind: 'stale', remaining } as const;
  const error = paymentAmountError(command.amount, remaining);
  if (error) return { kind: 'rejected', error } as const;
  return {
    kind: 'accepted',
    event: { ...command, actorId: actor.id, dibayarOleh: actor.name, sisaSesudah: remaining - command.amount },
  } as const;
}
