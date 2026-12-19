import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseCsv, unzip } from "./csv.js";

describe("parseCsv", () => {
  it("reads a header and rows into named fields", () => {
    expect(parseCsv("a,b\n1,2\n3,4\n")).toEqual([
      { a: "1", b: "2" },
      { a: "3", b: "4" },
    ]);
  });

  it("keeps commas, doubled quotes and newlines inside quoted fields", () => {
    const rows = parseCsv('a,b\n"x,y","say ""hi"""\n"line1\nline2",z\n');
    expect(rows).toEqual([
      { a: "x,y", b: 'say "hi"' },
      { a: "line1\nline2", b: "z" },
    ]);
  });

  it("treats CRLF like LF and needs no trailing newline", () => {
    expect(parseCsv("a,b\r\n1,2\r\n3,4")).toEqual(parseCsv("a,b\n1,2\n3,4\n"));
  });

  it("gives empty and missing fields as empty strings", () => {
    expect(parseCsv("a,b,c\n1,,\n2")).toEqual([
      { a: "1", b: "", c: "" },
      { a: "2", b: "", c: "" },
    ]);
  });

  it("returns no rows for empty input or a header alone", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a,b\n")).toEqual([]);
  });
});

interface Entry {
  name: string;
  data: Buffer;
  method: 0 | 8;
}

/** A zip written by hand: local headers, central directory, end record. */
function buildZip(entries: readonly Entry[], extra = Buffer.alloc(0)): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data, method } of entries) {
    const stored = method === 8 ? deflateRawSync(data) : data;
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(extra.length, 28);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(method, 10);
    head.writeUInt32LE(stored.length, 20);
    head.writeUInt32LE(data.length, 24);
    head.writeUInt16LE(nameBuf.length, 28);
    head.writeUInt32LE(offset, 42);
    central.push(head, nameBuf);
    const chunk = Buffer.concat([local, nameBuf, extra, stored]);
    parts.push(chunk);
    offset += chunk.length;
  }
  const dir = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(dir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, eocd]);
}

describe("unzip", () => {
  const text = "hello,world\n".repeat(40);
  const entries: Entry[] = [
    { name: "plain.csv", data: Buffer.from("a,b\n1,2\n"), method: 0 },
    { name: "packed.csv", data: Buffer.from(text), method: 8 },
  ];

  it("reads stored and deflated entries by name", () => {
    const files = unzip(buildZip(entries));
    expect([...files.keys()].sort()).toEqual(entries.map((e) => e.name).sort());
    for (const entry of entries) {
      expect(files.get(entry.name)?.equals(entry.data)).toBe(true);
    }
  });

  it("skips a local header's extra field", () => {
    const files = unzip(buildZip(entries, Buffer.from([1, 2, 3, 4, 5])));
    for (const entry of entries) {
      expect(files.get(entry.name)?.equals(entry.data)).toBe(true);
    }
  });

  it("rejects a buffer with no end record", () => {
    expect(() => unzip(Buffer.alloc(64))).toThrow(/Not a zip/);
  });

  it("rejects an entry with an unsupported compression method", () => {
    const zip = buildZip([entries[0] as Entry]);
    const at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    zip.writeUInt16LE(99, at + 10);
    expect(() => unzip(zip)).toThrow(/method 99/);
  });
});
