const globalForPairing = globalThis as unknown as {
  __signaflowPendingDeviceTokens?: Map<
    string,
    { rawToken: string; expiresAtMs: number }
  >;
};

export const pendingDeviceTokens: Map<
  string,
  { rawToken: string; expiresAtMs: number }
> = globalForPairing.__signaflowPendingDeviceTokens ?? new Map();

if (!globalForPairing.__signaflowPendingDeviceTokens) {
  globalForPairing.__signaflowPendingDeviceTokens = pendingDeviceTokens;
}
