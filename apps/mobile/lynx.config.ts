import { networkInterfaces } from 'node:os';
import { defineConfig } from '@lynx-js/rspeedy';
import { pluginReactLynx } from '@lynx-js/react-rsbuild-plugin';

function isPrivateLanIpv4(address: string): boolean {
  if (address.startsWith('192.168.') || address.startsWith('10.')) {
    return true;
  }
  const match = /^172\.(\d+)\./.exec(address);
  if (!match) return false;
  const second = Number(match[1]);
  return second >= 16 && second <= 31;
}

function detectLanApiUrls(apiPort = 3000): string[] {
  const nets = networkInterfaces();
  const preferred: string[] = [];
  const secondary: string[] = [];

  for (const [ifaceName, entries] of Object.entries(nets)) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      const url = `http://${entry.address}:${apiPort}`;
      if (ifaceName === 'en0' || isPrivateLanIpv4(entry.address)) {
        if (ifaceName === 'en0') {
          preferred.unshift(url);
        } else {
          preferred.push(url);
        }
      } else {
        secondary.push(url);
      }
    }
  }

  return Array.from(new Set([...preferred, ...secondary]));
}

export default defineConfig({
  source: {
    entry: './src/index.tsx',
    define: {
      __DHT_LAN_API_URLS__: JSON.stringify(detectLanApiUrls(3000)),
    },
  },
  server: {
    port: 3002,
  },
  plugins: [pluginReactLynx()],
});
