import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { dataUrlToBlob, shareOrDownloadFile } from './platform';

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

async function renderPng(element: HTMLElement): Promise<string> {
  await waitForPosterReady(element);
  return toPng(element, { pixelRatio: 2.5, cacheBust: true, backgroundColor: '#FFFFFF' });
}

export async function exportPosterPng(
  element: HTMLElement,
  baseFilename: string,
  title: string,
): Promise<PosterExportOutcome> {
  const dataUrl = await renderPng(element);
  const blob = dataUrlToBlob(dataUrl);
  const res = await shareOrDownloadFile(blob, `${baseFilename}.png`, title);
  return {
    ok: true,
    message: res === 'cancelled' ? 'Save cancelled.' : 'Downloaded PNG counter poster.',
  };
}

export async function exportPosterPdf(
  element: HTMLElement,
  baseFilename: string,
  title: string,
): Promise<PosterExportOutcome> {
  const dataUrl = await renderPng(element);
  const rect = element.getBoundingClientRect();
  const aspect = (rect.height || 580) / (rect.width || 410);
  const pageW = 148;
  const pageH = 210;
  const margin = 8;
  let drawW = pageW - margin * 2;
  let drawH = drawW * aspect;
  if (drawH > pageH - margin * 2) {
    drawH = pageH - margin * 2;
    drawW = drawH / aspect;
  }
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, pageW, pageH, 'F');
  pdf.addImage(dataUrl, 'PNG', (pageW - drawW) / 2, (pageH - drawH) / 2, drawW, drawH, undefined, 'FAST');
  const blob = pdf.output('blob');
  const res = await shareOrDownloadFile(blob, `${baseFilename}.pdf`, title);
  return {
    ok: true,
    message: res === 'cancelled' ? 'Save cancelled.' : 'Downloaded PDF counter poster.',
  };
}

export async function sharePosterPng(
  element: HTMLElement,
  baseFilename: string,
  title: string,
): Promise<PosterExportOutcome> {
  return exportPosterPng(element, baseFilename, title);
}
