export interface AttachmentImage {
  base64: string;
  mimeType: string;
  label: string;
}

interface NativeMediaModule {
  pickImage?: (callback: (response: string) => void) => void;
  openUrl?: (url: string) => void;
  copyText?: (text: string) => void;
}

interface NativeImageResponse {
  ok: boolean;
  data?: { base64: string; mimeType?: string; label?: string } | null;
  error?: string;
}

declare const NativeModules: { MediaBridge?: NativeMediaModule } | undefined;

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const DATA_URL_PATTERN = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i;

function imageLabel(mimeType: string, base64: string): string {
  const bytes = Math.floor((base64.length * 3) / 4);
  return `${mimeType} · ${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function nativeMedia(): NativeMediaModule | undefined {
  return typeof NativeModules !== 'undefined' ? NativeModules?.MediaBridge : undefined;
}

export function isNativeMediaPickerAvailable(): boolean {
  return typeof nativeMedia()?.pickImage === 'function';
}

export function isBrowserFilePickerAvailable(): boolean {
  return typeof (globalThis as { document?: unknown }).document !== 'undefined';
}

export function parseDataUrlImage(raw: string): AttachmentImage | null {
  const trimmed = raw.trim();
  const match = DATA_URL_PATTERN.exec(trimmed);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  if (!base64) return null;
  const bytes = Math.floor((base64.length * 3) / 4);
  if (bytes > MAX_IMAGE_BYTES) return null;
  return { base64, mimeType, label: imageLabel(mimeType, base64) };
}

export async function pickImageFromDevice(): Promise<AttachmentImage | null> {
  const bridge = nativeMedia();
  if (bridge?.pickImage) {
    const response = await new Promise<string>((resolve, reject) => {
      try {
        bridge.pickImage?.(resolve);
      } catch (error) {
        reject(error);
      }
    });
    let result: NativeImageResponse;
    try {
      result = JSON.parse(response) as NativeImageResponse;
    } catch {
      throw new Error('Android photo picker returned an invalid response');
    }
    if (!result.ok) {
      throw new Error(result.error || 'Unable to select a photo');
    }
    const picked = result.data;
    if (!picked?.base64) return null;
    const mimeType = picked.mimeType || 'image/jpeg';
    const bytes = Math.floor((picked.base64.length * 3) / 4);
    if (bytes > MAX_IMAGE_BYTES) {
      throw new Error('The selected photo is larger than 4 MB and cannot be uploaded');
    }
    return {
      base64: picked.base64,
      mimeType,
      label: picked.label || imageLabel(mimeType, picked.base64),
    };
  }

  const doc = (globalThis as unknown as {
    document?: {
      createElement: (tag: string) => {
        type: string;
        accept: string;
        style: Record<string, string>;
        files?: { 0?: { type?: string; name?: string } } & { length: number };
        click: () => void;
        onchange: (() => void) | null;
      };
    };
    FileReader?: new () => {
      onload: (() => void) | null;
      onerror: (() => void) | null;
      result?: string;
      readAsDataURL: (file: unknown) => void;
    };
  }).document;
  const FileReaderCtor = (globalThis as unknown as { FileReader?: new () => {
    onload: (() => void) | null;
    onerror: (() => void) | null;
    result?: string;
    readAsDataURL: (file: unknown) => void;
  } }).FileReader;

  if (!doc?.createElement || !FileReaderCtor) {
    throw new Error('Photo selection is unavailable in this app runtime');
  }

  return new Promise<AttachmentImage | null>((resolve) => {
    try {
      const input = doc.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.style.display = 'none';
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        const reader = new FileReaderCtor();
        reader.onload = () => {
          const parsed = parseDataUrlImage(String(reader.result || ''));
          resolve(parsed);
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      };
      input.click();
    } catch {
      resolve(null);
    }
  });
}

export function openExternalUrl(url: string): boolean {
  const bridge = nativeMedia();
  if (bridge?.openUrl) {
    bridge.openUrl(url);
    return true;
  }
  const win = (globalThis as { window?: { open?: (url: string, target?: string) => unknown } })
    .window;
  if (win?.open) {
    win.open(url, '_blank');
    return true;
  }
  return false;
}

export function copyTextToClipboard(text: string): boolean {
  const bridge = nativeMedia();
  if (bridge?.copyText) {
    bridge.copyText(text);
    return true;
  }
  const nav = (globalThis as {
    navigator?: { clipboard?: { writeText: (value: string) => Promise<void> } };
  }).navigator;
  if (nav?.clipboard?.writeText) {
    void nav.clipboard.writeText(text);
    return true;
  }
  return false;
}
