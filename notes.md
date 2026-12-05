192.168.1.4
whatsapp

There are actually **two** layers of "static" server addresses:

## 1. The hardcoded fallback IP
[apps/mobile/src/services/apiClient.ts:30](apps/mobile/src/services/apiClient.ts#L30)

```ts
export const DEFAULT_LAN_API_URL = 'http://192.168.1.4:3000';
```

This is the literal `192.168.1.4` — used as the initial default and last-resort candidate. If your machine's LAN IP isn't `192.168.1.4`, this is the one to change.

## 2. Auto-detected LAN IPs (build-time)
[apps/mobile/lynx.config.ts:15-44](apps/mobile/lynx.config.ts#L15-L44) — at build time it scans your network interfaces and injects every local IPv4 as `__DHT_LAN_API_URLS__`, with `en0` (your Wi-Fi) first. So the bundle usually already contains your real IP.

## How the app picks one
On startup and on connection failure, [apiClient.ts:262-299](apps/mobile/src/services/apiClient.ts#L262-L299) probes `/health` on each candidate in order and uses the first that responds:

1. runtime `apiUrl` global prop → 2. current hostname → 3. bundle-injected IPs → 4. **`192.168.1.4:3000`** → 5. saved URL → 6. `10.0.2.2:3000` / `127.0.0.1:3000`

**Practical note:** if the app can't connect, make sure your computer's current LAN IP is in the injected list (rebuild the mobile app after changing Wi-Fi) and that `192.168.1.4` matches your machine — otherwise update the constant at line 30. You can also override at runtime via `setApiBaseUrl(...)` ([apiClient.ts:314](apps/mobile/src/services/apiClient.ts#L314)), which persists to storage.