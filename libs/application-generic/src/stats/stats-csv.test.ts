import { describe, expect, it } from 'vitest';
import { toCsv } from './stats-csv.js';

describe('toCsv', () => {
  it('writes a header, CRLF lines and plain cells as they are', () => {
    expect(
      toCsv(
        ['a', 'b'],
        [
          ['x', 1],
          [true, null],
        ]
      )
    ).toBe('a,b\r\nx,1\r\ntrue,\r\n');
  });

  it('quotes a cell with a comma, a quote or a line break', () => {
    expect(toCsv(['n'], [['Smith, Anna'], ['say "hi"'], ['two\nlines']])).toBe(
      'n\r\n"Smith, Anna"\r\n"say ""hi"""\r\n"two\nlines"\r\n'
    );
  });

  it('stops a cell from running as a spreadsheet formula', () => {
    expect(toCsv(['n'], [['=SUM(A1)'], ['+1'], ['@cmd'], ['-2']])).toBe("n\r\n'=SUM(A1)\r\n'+1\r\n'@cmd\r\n'-2\r\n");
  });
});
