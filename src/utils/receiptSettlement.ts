import type { LancamentoPaymentStatus } from '../types/construction';

type ReceiptSnapshot = { amount: number; receivedAmount: number | undefined; status: LancamentoPaymentStatus };
type SettlementInput = {
  measured: number;
  requestedReceived?: number;
  requestedStatus?: LancamentoPaymentStatus;
  previous?: ReceiptSnapshot;
};

type SettlementResult =
  | { ok: true; receivedAmount: number; status: LancamentoPaymentStatus }
  | { ok: false; error: string };

/** A quitada/paid measurement may have withholdings. Status never overwrites an explicit received amount. */
export function resolveReceiptSettlement(input: SettlementInput): SettlementResult {
  const { measured, requestedReceived, requestedStatus, previous } = input;
  // Historical records without an explicit value retain their prior interpretation only.
  const priorReceipt = previous?.receivedAmount ??
    (previous?.status === 'Pago' ? previous.amount : undefined);
  const receivedAmount = requestedReceived ?? priorReceipt ?? 0;
  const status = requestedStatus ?? previous?.status ??
    (receivedAmount >= measured ? 'Pago' : 'Pendente');

  // A status-only action cannot invent a cash receipt. The edit form can explicitly record zero.
  if (status === 'Pago' && requestedStatus === 'Pago' && requestedReceived === undefined &&
      receivedAmount === 0 && previous?.status !== 'Pago') {
    return { ok: false, error: 'Informe o valor efetivamente recebido em Editar antes de marcar a medição como paga.' };
  }
  return { ok: true, receivedAmount, status };
}
