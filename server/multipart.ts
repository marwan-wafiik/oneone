import express from 'express';

export interface ParsedFile {
  fieldName: string;
  fileName: string;
  contentType: string;
  buffer: Buffer;
}

export interface ParsedMultipart {
  fields: Record<string, string>;
  files: Record<string, ParsedFile>;
}

export function readRequestBody(req: express.Request, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!aborted) resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

export function parseMultipart(body: Buffer, contentTypeHeader: string): ParsedMultipart {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentTypeHeader || '');
  if (!match) {
    throw new Error('INVALID_MULTIPART');
  }
  const boundary = match[1] || match[2];
  const delimiter = Buffer.from(`--${boundary}`);
  const fields: Record<string, string> = {};
  const files: Record<string, ParsedFile> = {};

  let pos = body.indexOf(delimiter);
  while (pos !== -1) {
    const start = pos + delimiter.length;
    if (body.slice(start, start + 2).equals(Buffer.from('--'))) break;
    const headerStart = body.indexOf(Buffer.from('\r\n'), start);
    if (headerStart === -1) break;
    const headersEnd = body.indexOf(Buffer.from('\r\n\r\n'), headerStart + 2);
    if (headersEnd === -1) break;

    const headerStr = body.slice(headerStart + 2, headersEnd).toString('utf8');
    const nextPos = body.indexOf(delimiter, headersEnd + 4);
    if (nextPos === -1) break;

    // Strip trailing \r\n before next boundary
    const partBody = body.slice(headersEnd + 4, Math.max(headersEnd + 4, nextPos - 2));

    const nameMatch = /name="([^"]+)"/i.exec(headerStr);
    const filenameMatch = /filename="([^"]*)"/i.exec(headerStr);
    const ctMatch = /Content-Type:\s*([^\r\n;]+)/i.exec(headerStr);

    if (nameMatch) {
      const fieldName = nameMatch[1];
      if (filenameMatch) {
        if (filenameMatch[1] && partBody.length > 0) {
          files[fieldName] = {
            fieldName,
            fileName: filenameMatch[1],
            contentType: (ctMatch?.[1] || '').trim().toLowerCase(),
            buffer: partBody,
          };
        }
      } else {
        fields[fieldName] = partBody.toString('utf8');
      }
    }

    pos = nextPos;
  }

  return { fields, files };
}

export function validateAndInspectImage(buf: Buffer): {
  ext: 'jpg' | 'png' | 'webp';
  width: number;
  height: number;
} | null {
  if (buf.length < 16) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offset 16..24
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width > 0 && height > 0 && width < 20000 && height < 20000) {
      return { ext: 'png', width, height };
    }
    return null;
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 30 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    let width = 800;
    let height = 600;
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    }
    return { ext: 'webp', width, height };
  }

  // JPEG: FF D8 FF ... SOF0/SOF2
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (offset + 9 < buf.length) {
          const height = buf.readUInt16BE(offset + 5);
          const width = buf.readUInt16BE(offset + 7);
          if (width > 0 && height > 0) {
            return { ext: 'jpg', width, height };
          }
        }
        break;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker >= 0xd0 && marker <= 0xd8) {
        offset += 2;
      } else {
        const segLen = buf.readUInt16BE(offset + 2);
        if (segLen < 2) break;
        offset += 2 + segLen;
      }
    }
    return { ext: 'jpg', width: 1024, height: 768 };
  }

  return null;
}
