export type EscrowStatus =
  | "pending"
  | "held"
  | "disbursing"
  | "released"
  | "refunded"
  | "failed";
export type PaymentStatus = "pending" | "success" | "failed";

/** Maps a Midtrans transaction/fraud status to our escrow + payment statuses. */
export function resolveMidtransStatuses(
  currentEscrowStatus: EscrowStatus,
  txStatus?: string,
  fraudStatus?: string,
): { escrowStatus: EscrowStatus; paymentStatus: PaymentStatus } {
  if (txStatus === "capture") {
    return fraudStatus === "accept"
      ? { escrowStatus: "held", paymentStatus: "success" }
      : { escrowStatus: "pending", paymentStatus: "pending" };
  }
  if (txStatus === "settlement") {
    return { escrowStatus: "held", paymentStatus: "success" };
  }
  if (txStatus === "cancel" || txStatus === "deny" || txStatus === "expire") {
    return { escrowStatus: "failed", paymentStatus: "failed" };
  }
  if (txStatus === "pending") {
    return { escrowStatus: "pending", paymentStatus: "pending" };
  }
  return { escrowStatus: currentEscrowStatus, paymentStatus: "pending" };
}
