/// <reference types="@lynx-js/rspeedy/client" />

export {};

declare global {
  const __DHT_LAN_API_URLS__: string[] | undefined;
}

declare module '@lynx-js/types' {
  interface GlobalProps {
    apiUrl?: string;
  }
}
