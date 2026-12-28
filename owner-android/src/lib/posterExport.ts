import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { dataUrlToBlob, shareOrDownloadFile } from './platform';
import {
  isNativeBridgeAvailable,
  requestNativePermission,
  saveNativeFile,
  shareNativeFile,
} from './nativeBridge';

export interface PosterExportOutcome {
  ok: boolean;
  message: string;
}

async function waitForPosterReady(element: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(
    images.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });
    }),
  );
}

async function renderPosterPngDataUrl(element: HTMLElement): Promise<string> {
  await waitForPosterReady(element);
  return toPng(element, {
    pixelRatio: 2.5,
    cacheBust: true,
    backgroundColor: '#FFFFFF',
  });
}

async function renderPosterPdfDataUrl(element: HTMLElement): Promise<{ dataUrl: string; blob: Blob }> {
  const pngDataUrl = await renderPosterPngDataUrl(element);
  const rect = element.getBoundingClientRect();
  const aspect = (rect.height || 580) / (rect.width || 410);

  // A5 portrait (148mm x 210mm) — great countertop display size
  const pageW = 148;
  const pageH = 210;
  const margin = 8;
  const maxW = pageW - margin * 2;
  const maxH = pageH - margin * 2;

  let drawW = maxW;
  let drawH = drawW * aspect;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH / aspect;
  }

  const offsetX = (pageW - drawW) / 2;
  const offsetY = (pageH - drawH) / 2;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a5',
  });
  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, pageW, pageH, 'F');
  pdf.addImage(pngDataUrl, 'PNG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');

  return {
    dataUrl: pdf.output('datauristring'),
    blob: pdf.output('blob'),
  };
}

export async function exportPosterPng(
  element: HTMLElement,
  baseFilename: string,
  title: string,
): Promise<PosterExportOutcome> {
  const filename = `${baseFilename}.png`;
  const dataUrl = await renderPosterPngDataUrl(element);

  if (isNativeBridgeAvailable()) {
    let res = await saveNativeFile({
      base64: dataUrl,
      filename,
      mimeType: 'image/png',
      folder: 'ChabzLoyalty',
    });

    if (!res.ok && res.needsPermission) {
      const updated = await requestNativePermission('storage');
      if (updated?.storage) {
        res = await saveNativeFile({
          base64: dataUrl,
          filename,
          mimeType: 'image/png',
          folder: 'ChabzLoyalty',
        });
      }
    }

    if (!res.ok) {
      return { ok: false, message: res.error || 'Could not save PNG to your phone Gallery.' };
    }
    return {
      ok: true,
      message: `Saved to ${res.displayPath || `Gallery / Pictures/ChabzLoyalty/${filename}`}`,
    };
  }

  const blob = dataUrlToBlob(dataUrl);
  const webRes = await shareOrDownloadFile(blob, filename, title);
  return {
    ok: true,
    message:
      webRes === 'shared'
        ? 'Shared PNG counter poster.'
        : webRes === 'cancelled'
          ? 'Save cancelled.'
          : 'Saved PNG counter poster.',
  };
}

export async function exportPosterPdf(
  element: HTMLElement,
  baseFilename: string,
  title: string,
): Promise<PosterExportOutcome> {
  const filename = `${baseFilename}.pdf`;
  const { dataUrl, blob } = await renderPosterPdfDataUrl(element);

  if (isNativeBridgeAvailable()) {
    let res = await saveNativeFile({
      base64: dataUrl,
      filename,
      mimeType: 'application/pdf',
      folder: 'ChabzLoyalty',
    });

    if (!res.ok && res.needsPermission) {
      const updated = await requestNativePermission('storage');
      if (updated?.storage) {
        res = await saveNativeFile({
          base64: dataUrl,
          filename,
          mimeType: 'application/pdf',
          folder: 'ChabzLoyalty',
        });
      }
    }

    if (!res.ok) {
      return { ok: false, message: res.error || 'Could not save PDF to Downloads.' };
    }
    return {
      ok: true,
      message: `Saved to ${res.displayPath || `Files / Download/ChabzLoyalty/${filename}`}`,
    };
  }

  const webRes = await shareOrDownloadFile(blob, filename, title);
  return {
    ok: true,
    message:
      webRes === 'shared'
        ? 'Shared PDF counter poster.'
        : webRes === 'cancelled'
          ? 'Save cancelled.'
          : 'Saved PDF counter poster.',
  };
}

export async function sharePosterPng(
  element: HTMLElement,
  baseFilename: string,
  title: string,
): Promise<PosterExportOutcome> {
  const filename = `${baseFilename}.png`;
  const dataUrl = await renderPosterPngDataUrl(element);

  if (isNativeBridgeAvailable()) {
    const res = await shareNativeFile({
      base64: dataUrl,
      filename,
      mimeType: 'image/png',
      title,
    });
    if (!res.ok) {
      return { ok: false, message: res.error || 'Could not open Android Share menu.' };
    }
    return { ok: true, message: 'Opened Share menu.' };
  }

  const blob = dataUrlToBlob(dataUrl);
  const webRes = await shareOrDownloadFile(blob, filename, title);
  return {
    ok: true,
    message: webRes === 'cancelled' ? 'Share cancelled.' : 'Ready to share.',
  };
}
