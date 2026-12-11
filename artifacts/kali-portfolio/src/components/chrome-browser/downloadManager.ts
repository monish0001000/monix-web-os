import { Download } from './types';
import { checkApiServerAvailable, formatBytes } from './browserUtils';

export interface ExecuteDownloadOptions {
  url: string;
  filename?: string;
  signal: AbortSignal;
  useSavePicker?: boolean;
  onProgress: (patch: Partial<Download>) => void;
}

export interface ExecuteDownloadResult {
  status: 'completed' | 'failed' | 'cancelled';
  filename: string;
  blobUrl?: string;
  sizeBytes?: number;
  sizeLabel?: string;
  mimeType?: string;
  method?: 'stream-blob' | 'fs-access' | 'browser-direct';
  note?: string;
  error?: string;
}

/**
 * Parse filename from a Content-Disposition header if present.
 */
export function parseContentDispositionFilename(header: string | null): string | undefined {
  if (!header) return undefined;
  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].replace(/["']/g, '').trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const basicMatch = header.match(/filename\s*=\s*"?([^";\r\n]+)"?/i);
  if (basicMatch?.[1]) {
    return basicMatch[1].trim();
  }
  return undefined;
}

/**
 * Derive a clean local filename from explicit name, Content-Disposition, or URL.
 */
export function deriveDownloadFilename(
  url: string,
  customFilename?: string,
  contentDisposition?: string | null
): string {
  const fromHeader = parseContentDispositionFilename(contentDisposition ?? null);
  if (fromHeader) return fromHeader;
  if (customFilename && customFilename.trim()) return customFilename.trim();
  try {
    const parsed = new URL(url);
    const segment = parsed.pathname.split('/').filter(Boolean).pop();
    if (segment) return decodeURIComponent(segment);
  } catch {
    // ignore
  }
  return `download_${Date.now()}`;
}

/**
 * Trigger a browser-native file download via an anchor element.
 */
export function triggerAnchorDownload(href: string, filename: string, newTab = false): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  if (newTab) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Read a Fetch Response via ReadableStream while reporting real byte progress and transfer speed.
 */
async function readResponseWithProgress(
  res: Response,
  signal: AbortSignal,
  onChunk: (receivedBytes: number, totalBytes: number, speedBps: number) => void
): Promise<Blob> {
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const totalBytes = parseInt(res.headers.get('content-length') || '0', 10) || 0;

  if (!res.body) {
    const blob = await res.blob();
    onChunk(blob.size, blob.size, 0);
    return blob;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let receivedBytes = 0;
  const startedAt = performance.now();
  let lastEmitAt = 0;

  const onAbort = () => {
    try {
      reader.cancel();
    } catch {
      // ignore
    }
  };
  signal.addEventListener('abort', onAbort, { once: true });

  try {
    while (true) {
      if (signal.aborted) {
        throw new DOMException('Download cancelled', 'AbortError');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        receivedBytes += value.byteLength;
        const now = performance.now();
        if (now - lastEmitAt >= 80) {
          const elapsedSec = Math.max(0.05, (now - startedAt) / 1000);
          const speedBps = receivedBytes / elapsedSec;
          onChunk(receivedBytes, totalBytes, speedBps);
          lastEmitAt = now;
        }
      }
    }
  } finally {
    signal.removeEventListener('abort', onAbort);
  }

  const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
  onChunk(receivedBytes, totalBytes || receivedBytes, receivedBytes / elapsedSec);
  return new Blob(chunks as BlobPart[], { type: contentType });
}

/**
 * Execute a real local file download to the user's host Downloads folder (outside MONIX WEBOS).
 */
export async function executeRealDownload({
  url,
  filename: customFilename,
  signal,
  useSavePicker = false,
  onProgress,
}: ExecuteDownloadOptions): Promise<ExecuteDownloadResult> {
  const initialFilename = deriveDownloadFilename(url, customFilename);

  if (signal.aborted) {
    return { status: 'cancelled', filename: initialFilename };
  }

  let response: Response | null = null;
  let fetchError: any = null;

  // 1. Blob or Data URL (already local in browser memory) -> direct fetch
  if (url.startsWith('blob:') || url.startsWith('data:')) {
    try {
      response = await fetch(url, { signal });
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal.aborted) {
        return { status: 'cancelled', filename: initialFilename };
      }
      return {
        status: 'failed',
        filename: initialFilename,
        error: err?.message || 'Failed to read local blob URL',
      };
    }
  } else if (/^https?:\/\//i.test(url) || url.startsWith('/')) {
    // 2. HTTP(S) or same-origin URL -> try direct CORS fetch first for real stream progress
    try {
      const directRes = await fetch(url, { signal, mode: 'cors' });
      if (directRes.ok) {
        response = directRes;
      } else {
        fetchError = new Error(`HTTP ${directRes.status} ${directRes.statusText}`);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal.aborted) {
        return { status: 'cancelled', filename: initialFilename };
      }
      fetchError = err;
    }

    // 3. If direct CORS fetch failed, try local api-server /api/proxy ONLY if api-server is running
    if (!response && !url.includes('/api/proxy') && /^https?:\/\//i.test(url)) {
      const hasApi = await checkApiServerAvailable();
      if (hasApi) {
        try {
          const proxyUrl = `/api/proxy?url=${encodeURIComponent(url)}`;
          const proxyRes = await fetch(proxyUrl, { signal });
          if (proxyRes.ok) {
            response = proxyRes;
            fetchError = null;
          } else {
            fetchError = new Error(`Proxy HTTP ${proxyRes.status}`);
          }
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal.aborted) {
            return { status: 'cancelled', filename: initialFilename };
          }
          fetchError = err;
        }
      }
    }
  } else {
    return {
      status: 'failed',
      filename: initialFilename,
      error: 'Unsupported download URL scheme',
    };
  }

  // 4. If JS fetch succeeded, stream bytes with real progress and write to local machine
  if (response) {
    try {
      const resolvedFilename = deriveDownloadFilename(
        url,
        customFilename,
        response.headers.get('content-disposition')
      );

      const blob = await readResponseWithProgress(
        response,
        signal,
        (receivedBytes, totalBytes, speedBps) => {
          const progress =
            totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : -1;
          onProgress({
            filename: resolvedFilename,
            progress,
            receivedBytes,
            totalBytes: totalBytes || undefined,
            speedBps,
            size:
              totalBytes > 0
                ? `${formatBytes(receivedBytes)} / ${formatBytes(totalBytes)}`
                : formatBytes(receivedBytes),
          });
        }
      );

      if (signal.aborted) {
        return { status: 'cancelled', filename: resolvedFilename };
      }

      const blobUrl = URL.createObjectURL(blob);
      let method: 'stream-blob' | 'fs-access' = 'stream-blob';
      let note = 'Saved to your local Downloads folder via browser Blob download.';

      if (useSavePicker && typeof (window as any).showSaveFilePicker === 'function') {
        try {
          const handle = await (window as any).showSaveFilePicker({
            suggestedName: resolvedFilename,
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          method = 'fs-access';
          note = 'Saved to your chosen local folder via File System Access API.';
        } catch (pickerErr: any) {
          if (pickerErr?.name === 'AbortError') {
            URL.revokeObjectURL(blobUrl);
            return { status: 'cancelled', filename: resolvedFilename };
          }
          // Fall back to standard browser Downloads folder anchor download
          triggerAnchorDownload(blobUrl, resolvedFilename);
        }
      } else {
        triggerAnchorDownload(blobUrl, resolvedFilename);
      }

      return {
        status: 'completed',
        filename: resolvedFilename,
        blobUrl,
        sizeBytes: blob.size,
        sizeLabel: formatBytes(blob.size),
        mimeType: blob.type || 'application/octet-stream',
        method,
        note,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal.aborted) {
        return { status: 'cancelled', filename: initialFilename };
      }
      return {
        status: 'failed',
        filename: initialFilename,
        error: err?.message || 'Stream interrupted while downloading file',
      };
    }
  }

  // 5. If HTTP returned an explicit error (404/403/500), report failure honestly
  if (fetchError instanceof Error && /^HTTP \d+/.test(fetchError.message)) {
    return {
      status: 'failed',
      filename: initialFilename,
      error: fetchError.message,
    };
  }

  // 6. Cross-origin CORS fallback: let the host browser itself execute the real download directly
  if (/^https?:\/\//i.test(url)) {
    triggerAnchorDownload(url, initialFilename, true);
    return {
      status: 'completed',
      filename: initialFilename,
      sizeLabel: 'Browser-handled',
      method: 'browser-direct',
      note: 'Cross-origin CORS blocked JS byte-stream tracking; handed off directly to your host browser Downloads manager.',
    };
  }

  return {
    status: 'failed',
    filename: initialFilename,
    error: fetchError?.message || 'Download failed',
  };
}

/**
 * Create a valid minimal PDF binary for real sample PDF testing.
 */
function buildMinimalPdfBlob(title: string, bodyLines: string[]): Blob {
  const escapePdfText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const textCommands = [
    'BT',
    '/F1 18 Tf',
    '50 760 Td',
    `(${escapePdfText(title)}) Tj`,
    '/F1 11 Tf',
    '0 -28 Td',
    ...bodyLines.flatMap((line) => [`(${escapePdfText(line)}) Tj`, '0 -18 Td']),
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${textCommands.length} >>\nstream\n${textCommands}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new Blob([pdf], { type: 'application/pdf' });
}

/**
 * Generate a real sample file Blob & filename for testing real local downloads.
 */
export function buildSampleDownloadAsset(
  type: 'pdf' | 'report' | 'image' | 'script' = 'report'
): { blob: Blob; filename: string } {
  if (type === 'pdf') {
    const blob = buildMinimalPdfBlob('MONIX Web-OS Browser — Download Verification', [
      `Generated: ${new Date().toISOString()}`,
      'This is a genuine PDF 1.4 document saved directly to your host machine.',
      'MONIX Browser uses Fetch ReadableStream + Blob URL + native browser download APIs.',
    ]);
    return { blob, filename: 'monix_browser_verification.pdf' };
  }

  if (type === 'image') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" rx="28" fill="#0f172a"/><polygon points="120,24 204,72 204,168 120,216 36,168 36,72" fill="none" stroke="#38bdf8" stroke-width="8"/><circle cx="120" cy="120" r="42" fill="#2563eb" opacity="0.85"/><text x="120" y="127" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="22" font-weight="bold">MONIX</text></svg>`;
    return {
      blob: new Blob([svg], { type: 'image/svg+xml' }),
      filename: 'monix_browser_badge.svg',
    };
  }

  if (type === 'script') {
    const sh = `#!/usr/bin/env bash\n# Monix Web-OS Diagnostic Script\necho "Monix Browser download check: OK"\ndate -u\n`;
    return {
      blob: new Blob([sh], { type: 'text/x-shellscript' }),
      filename: 'monix_diagnostics.sh',
    };
  }

  const json = JSON.stringify(
    {
      product: 'Monix Web-OS Browser',
      generatedAt: new Date().toISOString(),
      downloadEngine: 'ReadableStream + Blob + Native Host Download',
      status: 'verified',
    },
    null,
    2
  );
  return {
    blob: new Blob([json], { type: 'application/json' }),
    filename: 'monix_browser_report.json',
  };
}
