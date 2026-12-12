export function formatExportValue(value, options = {}) {
  const arraySeparator = (typeof options?.arraySeparator === 'string') ? options.arraySeparator : '; ';
  if ((value === null) || (value === undefined)) {
    return '';
  }
  if (typeof value === 'boolean') {
    return value ? 'yes' : 'no';
  }
  if (typeof value === 'string') {
    const normalizedValue = value.trim().toLowerCase();
    if (normalizedValue === 'true') {
      return 'yes';
    }
    if (normalizedValue === 'false') {
      return 'no';
    }
  }
  if (Array.isArray(value)) {
    return value.join(arraySeparator);
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    }
    catch {
      return '';
    }
  }
  return value;
}
