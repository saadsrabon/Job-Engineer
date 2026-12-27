import { BadRequestException } from '@nestjs/common';
import { existsSync } from 'fs';
import { Worker } from 'worker_threads';

type PdfParse = (data: Uint8Array, options?: { max?: number }) => Promise<{ text: string }>;

const MAX_PAGES = 30;
const MAX_CHARACTERS = 200_000;
const PARSE_TIMEOUT_MS = 20_000;
const PARSE_MEMORY_MB = 512;

// The package's index.js tries to open a sample file when bundled, so use the parser itself.
const PARSER_PATH: unknown = require.resolve('pdf-parse/lib/pdf-parse.js');

const PARSE_SCRIPT = `
const { parentPort, workerData } = require('worker_threads');
console.log = console.warn = () => {};
require(workerData.parser)(workerData.data, { max: workerData.max })
  .then(({ text }) => parentPort.postMessage(text));
`;

/**
 * Parses in a separate thread with a time and memory limit, so a file built to loop forever or
 * unpack to gigabytes fails on its own instead of taking the API down for everyone.
 */
function parseIsolated(data: Uint8Array, parser: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const thread = new Worker(PARSE_SCRIPT, {
      eval: true,
      workerData: { parser, data, max: MAX_PAGES },
      resourceLimits: { maxOldGenerationSizeMb: PARSE_MEMORY_MB },
      env: {},
    });
    const timer = setTimeout(() => {
      reject(new Error('Timed out'));
      void thread.terminate();
    }, PARSE_TIMEOUT_MS);

    thread.once('message', resolve);
    thread.once('error', reject);
    thread.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Parser stopped without a result'));
    });
  });
}

async function parse(data: Uint8Array): Promise<string> {
  if (typeof PARSER_PATH === 'string' && existsSync(PARSER_PATH)) {
    return parseIsolated(data, PARSER_PATH);
  }
  // Bundled builds have no separate parser file to load in a thread.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require('pdf-parse/lib/pdf-parse.js') as PdfParse;
  return (await pdfParse(data, { max: MAX_PAGES })).text;
}

export async function extractPdfText(buffer: Buffer): Promise<string> {
  let text: string;
  try {
    // Copied because pdf-parse ignores byteOffset: small buffers share a pool with other data, so
    // valid files failed at random.
    text = await parse(new Uint8Array(buffer));
  } catch {
    throw new BadRequestException(
      'This PDF could not be read. It may be damaged, encrypted or too complex.',
    );
  }

  const cleaned = text
    // eslint-disable-next-line no-control-regex -- Postgres rejects NUL characters
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, MAX_CHARACTERS);
  if (!cleaned) {
    throw new BadRequestException(
      'No readable text found. Upload a text-based PDF, not a scan or image.',
    );
  }
  return cleaned;
}
