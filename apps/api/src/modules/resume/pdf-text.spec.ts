import { BadRequestException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { deflateSync } from 'zlib';
import { extractPdfText } from './pdf-text';

function makePdf(text: string): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument();
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.text(text);
    doc.end();
  });
}

describe('extractPdfText', () => {
  it('reads a PDF that sits in the middle of a larger memory block', async () => {
    const pdf = await makePdf('Engineer at Acme');
    const block = Buffer.alloc(pdf.length + 2000, 'x');
    pdf.copy(block, 1000);
    const text = await extractPdfText(block.subarray(1000, 1000 + pdf.length));
    expect(text).toBe('Engineer at Acme');
  });

  it('rejects files that are not PDFs', async () => {
    await expect(extractPdfText(Buffer.from('nope'))).rejects.toThrow(BadRequestException);
  });

  it('survives a small file that unpacks to more memory than it may use', async () => {
    const stream = deflateSync(Buffer.alloc(700 * 1024 * 1024, ' '));
    const objects = [
      '<</Type/Catalog/Pages 2 0 R>>',
      '<</Type/Pages/Kids[3 0 R]/Count 1>>',
      '<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]/Contents 4 0 R>>',
      `<</Length ${stream.length}/Filter/FlateDecode>>stream\n${stream.toString('latin1')}\nendstream`,
    ];
    let body = '%PDF-1.4\n';
    const offsets = objects.map((object, i) => {
      const offset = body.length;
      body += `${i + 1} 0 obj${object}endobj\n`;
      return `${String(offset).padStart(10, '0')} 00000 n \n`;
    });
    const xref = body.length;
    body += `xref\n0 5\n0000000000 65535 f \n${offsets.join('')}trailer<</Size 5/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;

    let ticks = 0;
    const timer = setInterval(() => (ticks += 1), 20);
    await expect(extractPdfText(Buffer.from(body, 'latin1'))).rejects.toThrow(BadRequestException);
    clearInterval(timer);
    expect(ticks).toBeGreaterThan(5); // the main thread kept running
  }, 40_000);
});
