import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

async function waitForCardReady(element: HTMLElement): Promise<void> {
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

function triggerDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function renderCardDataUrl(element: HTMLElement): Promise<string> {
  await waitForCardReady(element);
  return toPng(element, {
    pixelRatio: 3,
    cacheBust: true,
    backgroundColor: '#0B5CAD',
  });
}

export async function downloadCardPng(element: HTMLElement, baseFilename: string): Promise<void> {
  const dataUrl = await renderCardDataUrl(element);
  triggerDownload(dataUrl, `${baseFilename}.png`);
}

export async function downloadCardPdf(element: HTMLElement, baseFilename: string): Promise<void> {
  const dataUrl = await renderCardDataUrl(element);
  const rect = element.getBoundingClientRect();
  const widthPx = rect.width || 420;
  const heightPx = rect.height || 300;
  const aspect = heightPx / widthPx;

  // A6 landscape (148mm x 105mm) with subtle clean margin
  const pageWidth = 148;
  const pageHeight = 105;
  const margin = 8;
  const maxW = pageWidth - margin * 2;
  const maxH = pageHeight - margin * 2;

  let drawW = maxW;
  let drawH = drawW * aspect;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH / aspect;
  }

  const offsetX = (pageWidth - drawW) / 2;
  const offsetY = (pageHeight - drawH) / 2;

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageWidth, pageHeight],
  });

  pdf.setFillColor(247, 244, 238);
  pdf.rect(0, 0, pageWidth, pageHeight, 'F');
  pdf.addImage(dataUrl, 'PNG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  pdf.save(`${baseFilename}.pdf`);
}
