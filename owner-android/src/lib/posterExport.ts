import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { dataUrlToBlob, shareOrDownloadFile } from './platform';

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

export async function exportPosterPng(
  element: HTMLElement,
  baseFilename: string,
  title: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  await waitForPosterReady(element);
  const dataUrl = await toPng(element, {
    pixelRatio: 2.5,
    cacheBust: true,
    backgroundColor: '#FFFFFF',
  });
  const blob = dataUrlToBlob(dataUrl);
  return shareOrDownloadFile(blob, `${baseFilename}.png`, title);
}

export async function exportPosterPdf(
  element: HTMLElement,
  baseFilename: string,
  title: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  await waitForPosterReady(element);
  const dataUrl = await toPng(element, {
    pixelRatio: 2.5,
    cacheBust: true,
    backgroundColor: '#FFFFFF',
  });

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
  pdf.addImage(dataUrl, 'PNG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  const blob = pdf.output('blob');
  return shareOrDownloadFile(blob, `${baseFilename}.pdf`, title);
}
