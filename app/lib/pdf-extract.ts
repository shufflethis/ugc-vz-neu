import zlib from 'node:zlib';

export const MAX_PORTFOLIO_PDF_BYTES = 6 * 1024 * 1024; // 6 MB

export interface ExtractedPdfSignals {
  text: string;
  urls: string[];
  pageCountEstimate: number;
  byteLength: number;
}

export function isPdfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 8) return false;
  // Standard PDF header starts with %PDF- (allow small leading whitespace/BOM)
  const head = buffer.subarray(0, 16).toString('latin1');
  return head.includes('%PDF-');
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\n')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => {
      const code = Number.parseInt(oct, 8);
      return Number.isFinite(code) && code >= 32 && code <= 255 ? String.fromCharCode(code) : ' ';
    });
}

function decodeHexPdfString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2 || clean.length > 2000) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const buf = Buffer.from(padded, 'hex');
  // UTF-16BE BOM check
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString('latin1');
}

function extractTextFromPdfContentStream(content: string): string {
  const parts: string[] = [];

  // 1. Literal strings inside Tj / TJ / ' operators
  const literalRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|')/g;
  for (const match of content.matchAll(literalRe)) {
    const val = unescapePdfLiteral(match[1]).trim();
    if (val) parts.push(val);
  }

  // 2. Arrays inside TJ operators: [(Hello) -20 (World)] TJ
  const tjArrayRe = /\[([^\]]{1,4000})\]\s*TJ/g;
  for (const match of content.matchAll(tjArrayRe)) {
    const inner = match[1];
    const rowParts: string[] = [];
    for (const token of inner.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9A-Fa-f\s]+)>/g)) {
      if (token[1] !== undefined) {
        rowParts.push(unescapePdfLiteral(token[1]));
      } else if (token[2] !== undefined) {
        rowParts.push(decodeHexPdfString(token[2]));
      }
    }
    const joined = rowParts.join('').trim();
    if (joined) parts.push(joined);
  }

  // 3. Standalone hex strings with Tj
  const hexTjRe = /<([0-9A-Fa-f\s]{4,1000})>\s*Tj/g;
  for (const match of content.matchAll(hexTjRe)) {
    const val = decodeHexPdfString(match[1]).trim();
    if (val) parts.push(val);
  }

  return parts.join(' ');
}

function extractSafeUrls(source: string): string[] {
  const found = new Set<string>();
  const urlRe = /https?:\/\/[^\s"'<>()\\\]\}]{4,300}/gi;
  for (const match of source.matchAll(urlRe)) {
    const raw = match[0].replace(/[.,;:!?]+$/, '');
    try {
      const parsed = new URL(raw);
      if (!['http:', 'https:'].includes(parsed.protocol)) continue;
      if (parsed.username || parsed.password) continue;
      const host = parsed.hostname.toLowerCase();
      // Skip PDF namespace/schema metadata URLs (Adobe, W3C, etc.)
      if (
        host === 'ns.adobe.com' ||
        host === 'www.w3.org' ||
        host === 'purl.org' ||
        host === 'schemas.openxmlformats.org'
      ) {
        continue;
      }
      found.add(parsed.toString());
      if (found.size >= 25) break;
    } catch {
      // ignore invalid URL
    }
  }
  return Array.from(found);
}

/**
 * Extrahiert Text und klickbare /URI-Links aus einem Creator-PDF-Portfolio (inkl. Canva/Media-Kits)
 * rein in Node ohne native Abhaengigkeiten.
 */
export function extractPdfSignals(buffer: Buffer): ExtractedPdfSignals {
  if (!isPdfBuffer(buffer)) {
    throw new Error('Ungültige PDF-Datei.');
  }
  if (buffer.length > MAX_PORTFOLIO_PDF_BYTES) {
    throw new Error('Die PDF-Datei ist zu groß (maximal 6 MB).');
  }

  const latin1 = buffer.toString('latin1');
  const pageMatches = latin1.match(/\/Type\s*\/Page\b/g);
  const pageCountEstimate = pageMatches ? pageMatches.length : 1;

  const uriLinks: string[] = [];
  for (const match of latin1.matchAll(/\/URI\s*\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)) {
    const candidate = unescapePdfLiteral(match[1]).trim();
    if (/^https?:\/\//i.test(candidate)) {
      uriLinks.push(candidate);
    }
  }

  const textChunks: string[] = [];
  let cursor = 0;
  let streamsProcessed = 0;
  const maxStreams = 160;

  while (streamsProcessed < maxStreams) {
    const streamIdx = latin1.indexOf('stream', cursor);
    if (streamIdx === -1) break;
    let dataStart = streamIdx + 6;
    if (latin1[dataStart] === '\r' && latin1[dataStart + 1] === '\n') dataStart += 2;
    else if (latin1[dataStart] === '\n' || latin1[dataStart] === '\r') dataStart += 1;
    else {
      cursor = streamIdx + 6;
      continue;
    }

    const endStreamIdx = latin1.indexOf('endstream', dataStart);
    if (endStreamIdx === -1) break;
    cursor = endStreamIdx + 9;
    streamsProcessed += 1;

    const rawSlice = buffer.subarray(dataStart, endStreamIdx);
    if (rawSlice.length === 0 || rawSlice.length > 2 * 1024 * 1024) continue;

    // Inspect preceding object dictionary to skip embedded binary images
    const dictPreview = latin1.slice(Math.max(0, streamIdx - 300), streamIdx);
    if (/\/Subtype\s*\/Image\b/.test(dictPreview)) continue;

    let decoded: string | null = null;
    if (/\/FlateDecode\b/.test(dictPreview)) {
      try {
        decoded = zlib.inflateSync(rawSlice).toString('latin1');
      } catch {
        try {
          decoded = zlib.inflateRawSync(rawSlice).toString('latin1');
        } catch {
          decoded = null;
        }
      }
    } else if (!/\/DCTDecode|\/JPXDecode|\/CCITTFaxDecode/.test(dictPreview)) {
      decoded = rawSlice.toString('latin1');
    }

    if (!decoded) continue;
    const extracted = extractTextFromPdfContentStream(decoded);
    if (extracted.trim()) {
      textChunks.push(extracted.trim());
    }
  }

  // Fallback for uncompressed simple PDFs where text sits outside Flate streams
  if (textChunks.length === 0) {
    const direct = extractTextFromPdfContentStream(latin1);
    if (direct.trim()) textChunks.push(direct.trim());
  }

  const rawText = textChunks
    .join('\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Strip obvious private email addresses or phone numbers from extracted snippet
  const sanitizedText = rawText
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[E-Mail entfernt]')
    .slice(0, 12_000);

  const allUrls = extractSafeUrls([...uriLinks, sanitizedText, latin1].join('\n'));

  return {
    text: sanitizedText,
    urls: allUrls,
    pageCountEstimate,
    byteLength: buffer.length,
  };
}
