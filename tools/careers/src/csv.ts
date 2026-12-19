/**
 * The two file formats the dump arrives in, read without a dependency: a zip
 * of CSV tables. Both readers cover what the dump uses and no more.
 */

import { inflateRawSync } from "node:zlib";

/** One CSV table as rows of named fields, every value a string ("" if empty). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  if (header === undefined) {
    return [];
  }
  return body.map((values) => Object.fromEntries(header.map((key, j) => [key, values[j] ?? ""])));
}

/**
 * Every file in a zip archive, by name. Stored and deflated entries only,
 * which is all a zip written by a server-side library uses.
 */
export function unzip(archive: Buffer): Map<string, Buffer> {
  // The end-of-central-directory record sits in the last 64 KiB + 22 bytes.
  const EOCD = 0x06054b50;
  let end = -1;
  for (let i = archive.length - 22; i >= Math.max(0, archive.length - 65_557); i--) {
    if (archive.readUInt32LE(i) === EOCD) {
      end = i;
      break;
    }
  }
  if (end < 0) {
    throw new Error("Not a zip archive: no end-of-central-directory record");
  }
  const count = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  const files = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    if (archive.readUInt32LE(at) !== 0x02014b50) {
      throw new Error("Corrupt zip: bad central directory entry");
    }
    const method = archive.readUInt16LE(at + 10);
    const compressedSize = archive.readUInt32LE(at + 20);
    const nameLength = archive.readUInt16LE(at + 28);
    const extraLength = archive.readUInt16LE(at + 30);
    const commentLength = archive.readUInt16LE(at + 32);
    const localHeader = archive.readUInt32LE(at + 42);
    const name = archive.toString("utf8", at + 46, at + 46 + nameLength);
    const localName = archive.readUInt16LE(localHeader + 26);
    const localExtra = archive.readUInt16LE(localHeader + 28);
    const start = localHeader + 30 + localName + localExtra;
    const data = archive.subarray(start, start + compressedSize);
    if (method === 0) {
      files.set(name, Buffer.from(data));
    } else if (method === 8) {
      files.set(name, inflateRawSync(data));
    } else {
      throw new Error(`Zip entry ${name} uses compression method ${method}, which is not read`);
    }
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}
