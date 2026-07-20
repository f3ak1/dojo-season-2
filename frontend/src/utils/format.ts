export const formatJPY = (val: number | null | undefined): string => {
  if (val === null || val === undefined) return '¥0';
  return new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' }).format(val);
};

export const formatLocalCurrency = (val: number | null | undefined, currency: string): string => {
  if (val === null || val === undefined) return '0.00';
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  }
  return new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' }).format(val);
};

export const formatNumber = (val: number | null | undefined, decimals = 0): string => {
  if (val === null || val === undefined) return '0';
  return val.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};
