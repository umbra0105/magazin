import { allocateMinor } from "@ecom/shared";

/**
 * Cât din comandă acoperă voucherul și cum se împarte (Faza 15c). Voucherul e o PLATĂ, nu o reducere: nu schimbă prețuri,
 * totaluri sau TVA-ul comenzii. Acoperă liniile care NU sunt vouchere cadou și transportul lor (un voucher nu plătește alt
 * voucher), cel mult soldul. Împărțirea pe linii și pe transport e proporțională, exactă la ban (metoda restului cel mai mare,
 * `allocateMinor`, ca la reducerile din puncte), și se păstrează pe comandă: de aici pornesc linia negativă de pe factură,
 * restituirea la retur și baza punctelor. Funcții PURE, în bani întregi.
 */
export interface VoucherSplitLine {
  /** Totalul liniei, cu TVA (cu voucher nu există reducere din puncte pe comandă). */
  totalMinor: number;
  isGiftVoucher: boolean;
}

export interface VoucherSplit {
  amountMinor: number;
  /** Partea de voucher a fiecărei linii, în ordinea liniilor. */
  lineShares: number[];
  shippingShare: number;
}

const coverableOf = (line: VoucherSplitLine): number => (line.isGiftVoucher ? 0 : line.totalMinor);

/** Suma maximă pe care o poate acoperi un voucher. Transportul se acoperă doar când există linii care nu sunt vouchere. */
export function voucherCoverableMinor(
  lines: readonly VoucherSplitLine[],
  shippingMinor: number,
): number {
  const products = lines.reduce((sum, line) => sum + coverableOf(line), 0);
  return lines.some((line) => !line.isGiftVoucher) ? products + shippingMinor : 0;
}

export function splitVoucher(input: {
  balanceMinor: number;
  lines: readonly VoucherSplitLine[];
  shippingMinor: number;
}): VoucherSplit {
  const coverable = voucherCoverableMinor(input.lines, input.shippingMinor);
  const amountMinor = Math.max(0, Math.min(input.balanceMinor, coverable));
  if (amountMinor === 0) {
    return { amountMinor: 0, lineShares: input.lines.map(() => 0), shippingShare: 0 };
  }
  const weights = [...input.lines.map(coverableOf), input.shippingMinor].map(BigInt);
  const parts = allocateMinor(BigInt(amountMinor), weights).map(Number);
  return {
    amountMinor,
    lineShares: parts.slice(0, input.lines.length),
    shippingShare: parts[input.lines.length] as number,
  };
}
