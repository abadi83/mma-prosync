import { describe, expect, it } from 'vitest';
import { decidePoPayment } from './poPaymentCommand';

const actor = { id: 'employee-1', name: 'Finance', admin: false, active: true, mayPay: true };
const command = { id: 'request-1', noPO: 'PO-1', amount: 40_000, expectedRemaining: 100_000 };
const snapshot = { total: 100_000, allocated: 0, recorded: 0, events: [] };

describe('decidePoPayment', () => {
  it('memisahkan izin pegawai, admin, dan akun nonaktif', () => {
    expect(decidePoPayment({ ...actor, mayPay: false }, command, snapshot).kind).toBe('forbidden');
    expect(decidePoPayment({ ...actor, admin: true, mayPay: false }, command, snapshot).kind).toBe('accepted');
    expect(decidePoPayment({ ...actor, active: false }, command, snapshot).kind).toBe('forbidden');
  });

  it('mengikat retry ke pembayaran asli dan menolak saldo dari modal lama', () => {
    const first = decidePoPayment(actor, command, snapshot);
    expect(first.kind).toBe('accepted');
    if (first.kind !== 'accepted') throw new Error('Pembayaran pertama harus diterima');
    expect(first.event).toMatchObject({ dibayarOleh: actor.name, sisaSesudah: 60_000 });
    const next = { ...snapshot, recorded: 40_000, events: [first.event] };
    expect(decidePoPayment(actor, command, next)).toEqual({ kind: 'replay', event: first.event });
    expect(decidePoPayment(actor, { ...command, amount: 30_000 }, next).kind).toBe('conflict');
    expect(decidePoPayment(actor, { ...command, id: 'request-2' }, next)).toEqual({ kind: 'stale', remaining: 60_000 });
    expect(decidePoPayment(actor, { ...command, id: 'request-2', amount: 60_000, expectedRemaining: 60_000 }, next)).toMatchObject({ kind: 'accepted', event: { sisaSesudah: 0 } });
  });
});
