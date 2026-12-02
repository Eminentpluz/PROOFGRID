export {};
declare global {
  interface Window {
    Pi?: {
      init: (config: { version: string; sandbox?: boolean }) => void;
      authenticate: (scopes: string[], onIncompletePaymentFound?: (payment: unknown) => void) => Promise<{
        accessToken: string;
        user: { uid: string; username: string };
      }>;
    };
    __PROOFGRID_PI_INITIALIZED__?: boolean;
  }
}