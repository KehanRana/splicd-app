/**
 * How friends pay the host: an Australian PayID and/or bank account. Values are normalised
 * before they are stored (digits only for numbers, lower case for emails), and formatted for
 * display, so "0412 345 678", "+61412345678" and "0412-345-678" are the same PayID.
 */

export interface BankAccount {
  /** Six digits. */
  bsb: string;
  /** Four to ten digits. */
  accountNumber: string;
  accountName: string;
}

export interface PaymentDetails {
  payId: string | null;
  bank: BankAccount | null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Accepts the PayID types people actually use: an email, an Australian mobile, or an ABN or
 * ACN. Returns the stored form, or null if it isn't one of those.
 */
export function normalizePayId(input: string): string | null {
  const value = input.trim();
  if (value.length > 100) return null;
  if (EMAIL.test(value)) return value.toLowerCase();

  const digits = value.replace(/[\s().-]/g, "");
  const mobile = /^(?:\+?61|0)(4\d{8})$/.exec(digits);
  if (mobile) return `0${mobile[1]}`;
  // ABNs never start with 0. Nine digits starting 04 is far more likely a mobile missing a
  // digit than an ACN, so reject it rather than store a PayID that sends money nowhere.
  if (/^[1-9]\d{10}$/.test(digits)) return digits; // ABN
  if (/^\d{9}$/.test(digits) && !digits.startsWith("04")) return digits; // ACN
  return null;
}

export function normalizeBsb(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

export function normalizeAccountNumber(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{4,10}$/.test(digits) ? digits : null;
}

/** "0412345678" -> "0412 345 678", "51824753556" -> "51 824 753 556"; emails as they are. */
export function formatPayId(payId: string): string {
  if (/^04\d{8}$/.test(payId)) return `${payId.slice(0, 4)} ${payId.slice(4, 7)} ${payId.slice(7)}`;
  if (/^\d{11}$/.test(payId)) return `${payId.slice(0, 2)} ${payId.slice(2, 5)} ${payId.slice(5, 8)} ${payId.slice(8)}`;
  if (/^\d{9}$/.test(payId)) return `${payId.slice(0, 3)} ${payId.slice(3, 6)} ${payId.slice(6)}`;
  return payId;
}

export function formatBsb(bsb: string): string {
  return `${bsb.slice(0, 3)}-${bsb.slice(3)}`;
}

export function hasPaymentDetails(payment: PaymentDetails | null | undefined): payment is PaymentDetails {
  return !!payment && (!!payment.payId || !!payment.bank);
}

/** Database columns -> PaymentDetails, or null when nothing is set. */
export function paymentFromColumns(row: {
  payid: string | null;
  bank_bsb: string | null;
  bank_account_number: string | null;
  bank_account_name: string | null;
}): PaymentDetails | null {
  const bank =
    row.bank_bsb && row.bank_account_number && row.bank_account_name
      ? { bsb: row.bank_bsb, accountNumber: row.bank_account_number, accountName: row.bank_account_name }
      : null;
  return row.payid || bank ? { payId: row.payid, bank } : null;
}

export function paymentToColumns(payment: PaymentDetails | null | undefined) {
  return {
    payid: payment?.payId ?? null,
    bank_bsb: payment?.bank?.bsb ?? null,
    bank_account_number: payment?.bank?.accountNumber ?? null,
    bank_account_name: payment?.bank?.accountName ?? null,
  };
}

/** Lines for the plain-text summary pasted into the group chat. */
export function paymentLines(payerName: string, payment: PaymentDetails | null): string[] {
  if (!hasPaymentDetails(payment)) return [];
  const lines = [`Pay ${payerName}:`];
  if (payment.payId) lines.push(`PayID ${formatPayId(payment.payId)}`);
  if (payment.bank) {
    lines.push(`BSB ${formatBsb(payment.bank.bsb)} · Acc ${payment.bank.accountNumber} · ${payment.bank.accountName}`);
  }
  return lines;
}
