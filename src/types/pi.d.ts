export {};
declare global {
  interface PiPaymentDTO {
    identifier?: string;
    id?: string;
    user_uid?: string;
    amount?: number;
    memo?: string;
    metadata?: Record<string, unknown>;
    network?: "Pi Network" | "Pi Testnet";
    status?: { developer_approved?: boolean; developer_completed?: boolean; transaction_verified?: boolean; cancelled?: boolean; user_cancelled?: boolean };
    transaction?: { txid?: string; verified?: boolean } | null;
  }
  interface Window {
    Pi?: {
      init: (config: { version: string; sandbox?: boolean }) => Promise<void>;
      authenticate: (scopes: string[], onIncompletePaymentFound?: (payment: PiPaymentDTO) => void) => Promise<{
        accessToken: string;
        user: { uid: string; username: string };
      }>;
      createPayment: (paymentData: { amount: number; memo: string; metadata: Record<string, unknown> }, callbacks: {
        onReadyForServerApproval: (paymentId: string) => void | Promise<void>;
        onReadyForServerCompletion: (paymentId: string, txid: string) => void | Promise<void>;
        onCancel: (paymentId: string) => void;
        onError: (error: Error, payment?: PiPaymentDTO) => void;
      }) => void;
    };
    __PROOFGRID_PI_INIT_PROMISE__?: Promise<void>;
  }
}
