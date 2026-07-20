import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { escapeCsvCell, downloadBlobAsCsv, downloadRawCsv } from './csv';

describe('CSV utilities', () => {
  describe('escapeCsvCell', () => {
    it('returns empty string for null and undefined', () => {
      expect(escapeCsvCell(null)).toBe('');
      expect(escapeCsvCell(undefined)).toBe('');
    });

    it('prevents CSV Injection by prefixing single quote if it starts with =, +, -, @', () => {
      expect(escapeCsvCell('=1+1')).toBe("'=1+1");
      expect(escapeCsvCell('+123')).toBe("'+123");
      expect(escapeCsvCell('-456')).toBe("'-456");
      expect(escapeCsvCell('@test')).toBe("'@test");
    });

    it('escapes double quotes and wraps in quotes if there is a comma, newline, or double quote', () => {
      expect(escapeCsvCell('hello,world')).toBe('"hello,world"');
      expect(escapeCsvCell('hello\nworld')).toBe('"hello\nworld"');
      expect(escapeCsvCell('hello"world')).toBe('"hello""world"');
    });

    it('combines CSV injection prevention and wrapping/escaping', () => {
      // Starts with = (prefixed with ') and contains comma (wrapped in double quotes)
      expect(escapeCsvCell('=hello,world')).toBe('"\'=hello,world"');
    });

    it('converts normal numbers and strings directly to string', () => {
      expect(escapeCsvCell(123)).toBe('123');
      expect(escapeCsvCell('normal')).toBe('normal');
    });
  });

  describe('downloadBlobAsCsv', () => {
    let createObjectURLMock: any;
    let revokeObjectURLMock: any;

    beforeEach(() => {
      createObjectURLMock = vi.fn().mockReturnValue('blob:http://localhost/test-uuid');
      revokeObjectURLMock = vi.fn();
      vi.stubGlobal('URL', {
        createObjectURL: createObjectURLMock,
        revokeObjectURL: revokeObjectURLMock,
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('creates a download link and triggers click', () => {
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      const appendChildSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((el) => el);
      const removeSpy = vi.spyOn(HTMLAnchorElement.prototype, 'remove').mockImplementation(() => {});

      const blob = new Blob(['test'], { type: 'text/csv' });
      downloadBlobAsCsv(blob, 'test.csv');

      expect(createObjectURLMock).toHaveBeenCalledWith(blob);
      expect(appendChildSpy).toHaveBeenCalled();
      expect(clickSpy).toHaveBeenCalled();
      expect(removeSpy).toHaveBeenCalled();
      expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:http://localhost/test-uuid');

      clickSpy.mockRestore();
      appendChildSpy.mockRestore();
      removeSpy.mockRestore();
    });
  });

  describe('downloadRawCsv', () => {
    it('builds CSV content and calls downloadBlobAsCsv', () => {
      const mockBlob = {} as Blob;
      const blobSpy = vi.spyOn(globalThis, 'Blob').mockImplementation(() => mockBlob as any);
      
      const createObjectURLMock = vi.fn().mockReturnValue('blob:url');
      const revokeObjectURLMock = vi.fn();
      vi.stubGlobal('URL', {
        createObjectURL: createObjectURLMock,
        revokeObjectURL: revokeObjectURLMock,
      });

      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      const appendChildSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((el) => el);
      const removeSpy = vi.spyOn(HTMLAnchorElement.prototype, 'remove').mockImplementation(() => {});

      const headers = ['Name', 'Price'];
      const rows = [
        ['Apple', 100],
        ['=Formula', 'Value,with,comma']
      ];

      downloadRawCsv(headers, rows, 'fruits.csv');

      const expectedCsvContent = '\ufeffName,Price\nApple,100\n\'=Formula,"Value,with,comma"';
      
      expect(blobSpy).toHaveBeenCalledWith(
        [expectedCsvContent],
        { type: 'text/csv;charset=utf-8;' }
      );

      vi.unstubAllGlobals();
      blobSpy.mockRestore();
      clickSpy.mockRestore();
      appendChildSpy.mockRestore();
      removeSpy.mockRestore();
    });
  });
});
