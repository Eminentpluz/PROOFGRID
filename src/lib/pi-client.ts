export async function initializePiSDK() {
  if (typeof window === "undefined" || !window.Pi) {
    throw new Error("Pi SDK is unavailable. Open PROOFGRID using its Pi Sandbox URL inside Pi Browser.");
  }

  if (!window.__PROOFGRID_PI_INIT_PROMISE__) {
    window.__PROOFGRID_PI_INIT_PROMISE__ = window.Pi.init({
      version: "2.0",
      sandbox: process.env.NEXT_PUBLIC_PI_SANDBOX !== "false",
    });
  }

  await window.__PROOFGRID_PI_INIT_PROMISE__;
  return window.Pi;
}
