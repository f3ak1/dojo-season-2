/**
 * Safe CSV Cell Formatter (Prevents CSV Injection)
 * Prefix value with single quote if it starts with =, +, -, @
 * Also escapes double quotes and wraps in quotes if necessary
 */
export const escapeCsvCell = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  let str = String(val);
  
  // CSV Injection prevention (FS-1)
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  
  // Escape double quotes and wrap in quotes if there is a comma, newline or double quote
  if (str.includes(',') || str.includes('\n') || str.includes('"')) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  
  return str;
};

/**
 * Generates and downloads a CSV file on the client side.
 * Automatically adds UTF-8 BOM to prevent Japanese character corruption in Excel.
 */
export const downloadBlobAsCsv = (blob: Blob, filename: string): void => {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
};

/**
 * Helper to build CSV text from raw 2D array and download it.
 */
export const downloadRawCsv = (headers: string[], rows: unknown[][], filename: string): void => {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const rowLines = rows.map(row => row.map(escapeCsvCell).join(',')).join('\n');
  const csvContent = '\ufeff' + headerLine + '\n' + rowLines; // Add BOM
  
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlobAsCsv(blob, filename);
};
