export async function initializePiSDK() {
  if (typeof window === "undefined" || !window.Pi) {
    throw new Error("Pi SDK is unavailable. Open PROOFGRID using its Pi Browser URL inside Pi Browser.");
  }

  if (!window.__PROOFGRID_PI_INIT_PROMISE__) {
    // Pi's sandbox flag is for the sandbox.minepi.com development environment.
    // A deployed Vercel/App URL must initialize the production SDK, even when
    // the registered app is currently configured to transact on Pi Testnet.
    const sandbox = process.env.NODE_ENV !== "production"
      && process.env.NEXT_PUBLIC_PI_SANDBOX !== "false";

    window.__PROOFGRID_PI_INIT_PROMISE__ = window.Pi.init({
      version: "2.0",
      sandbox,
    });
  }

  await window.__PROOFGRID_PI_INIT_PROMISE__;
  return window.Pi;
}
