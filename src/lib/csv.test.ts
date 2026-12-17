import { describe, expect, it } from 'vitest';
import { escapeCsvCell, toCsv } from './csv';

describe('csv escaping', () => {
  it('neutralises spreadsheet formula injection prefixes', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(escapeCsvCell('+919876543210')).toBe('"\'+919876543210"');
    expect(escapeCsvCell('-10')).toBe('"\'-10"');
    expect(escapeCsvCell('@cmd')).toBe('"\'@cmd"');
    expect(escapeCsvCell('\tstart')).toBe('"\'\tstart"');
    expect(escapeCsvCell('\rstart')).toBe('"\'\rstart"');
  });

  it('quotes values and doubles embedded quotes', () => {
    expect(escapeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvCell(42)).toBe('"42"');
    expect(escapeCsvCell(false)).toBe('"false"');
  });

  it('renders empty cells for null and undefined', () => {
    expect(escapeCsvCell(null)).toBe('""');
    expect(escapeCsvCell(undefined)).toBe('""');
    expect(escapeCsvCell('')).toBe('""');
  });

  it('removes null bytes', () => {
    expect(escapeCsvCell('abc\u0000def')).toBe('"abcdef"');
  });

  it('builds a UTF-8 BOM CSV with CRLF line endings', () => {
    const csv = toCsv(['Name', 'Phone'], [['Asha', '9876543210'], ['=evil', '+91']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toBe('\uFEFF"Name","Phone"\r\n"Asha","9876543210"\r\n"\'=evil","\'+91"\r\n');
  });
});
