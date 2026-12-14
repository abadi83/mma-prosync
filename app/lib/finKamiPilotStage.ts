export function advancePilot(stage: number, action: 'scan' | 'complete', order: { orderId: string; tracking: string }, barcode = '', second = '') {
  if (action === 'complete') return { stage: stage >= 1 && stage < 4 ? stage + 1 : stage };
  if (stage !== 0) return { stage, error: 'Pesanan sudah discan dalam simulasi ini.' };
  const code = barcode.trim();
  const resi = second.trim();
  const valid = code && (resi ? code === order.orderId && resi === order.tracking : code === order.orderId || code === order.tracking);
  return valid ? { stage: 1 } : { stage, error: 'Nomor pesanan atau resi tidak cocok.' };
}
