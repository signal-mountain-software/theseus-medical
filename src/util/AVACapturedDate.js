import { makeDate } from './AVADateTime';
import { resolveVariables } from './AVAUtilities';

const expressionPattern = /^\[(.+?)%%(.+?)%%\|([^:\]]+):([^\]]+)\]$/;

export function capturedDateExpression(value) {
  if (typeof value !== 'string') { return null; }
  const match = value.match(expressionPattern);
  if (!match) { return null; }
  return { row: match[1], qualifier: match[2], fallback: match[3], format: match[4] };
}

export function capturedDateExpressions(value, found = []) {
  const expression = capturedDateExpression(value);
  if (expression) {
    found.push(expression);
  }
  else if (value && typeof value === 'object') {
    Object.values(value).forEach(item => capturedDateExpressions(item, found));
  }
  return found;
}

export function capturedDateKey(expression) {
  return `${expression.row}%%${expression.qualifier}%%`;
}

export async function resolveCapturedDate(expression, selections, session = {}) {
  const input = selections[capturedDateKey(expression)] || expression.fallback;
  const date = makeDate('today', { working_hours: session.working_hours });
  if (!Object.prototype.hasOwnProperty.call(date, expression.format)) {
    throw new Error(`Invalid captured date or date format: ${input}, ${expression.format}`);
  }
  const source = `[${input}:${expression.format}]`;
  const resolved = await resolveVariables(source, session);
  if (!resolved || resolved === source) {
    throw new Error(`Invalid captured date or date format: ${input}, ${expression.format}`);
  }
  return resolved;
}

export function selectedCapturedDate(row, qualifier) {
  if (!row || !row.isChecked || !row.qualSelections || !row.qualSelections[qualifier]) {
    return '';
  }
  const selected = Object.entries(row.qualSelections[qualifier]).filter(([, value]) => value);
  if (selected.length > 1) {
    throw new Error(`Choose only one date for "${qualifier}".`);
  }
  return selected.length ? selected[0][0] : '';
}

export function preserveCapturedDateRows(oldRows, newRows) {
  const bySource = new Map();
  oldRows.forEach(row => {
    if (!row.sourceId) { return; }
    const key = JSON.stringify([row.sourceId, row.text, row.input, row.observationKey]);
    if (!bySource.has(key)) { bySource.set(key, []); }
    bySource.get(key).push(row);
  });
  newRows.forEach(row => {
    if (!row.sourceId) { return; }
    const key = JSON.stringify([row.sourceId, row.text, row.input, row.observationKey]);
    const matches = bySource.get(key);
    if (!matches || !matches.length) { return; }
    const old = matches.shift();
    if (!old.userEdited) { return; }
    ['isChecked', 'isExpanded', 'textValue', 'userEdited'].forEach(field => {
      if (Object.prototype.hasOwnProperty.call(old, field)) { row[field] = old[field]; }
    });
    if (old.qualSelections && Array.isArray(row.qualData)) {
      row.qualSelections = row.qualSelections || {};
      row.qualData.forEach(qualifier => {
        const previous = old.qualSelections[qualifier.title];
        if (!previous || !Array.isArray(qualifier.option)) { return; }
        row.qualSelections[qualifier.title] = row.qualSelections[qualifier.title] || {};
        qualifier.option.forEach(option => {
          if (Object.prototype.hasOwnProperty.call(previous, option.display)) {
            row.qualSelections[qualifier.title][option.display] = previous[option.display];
          }
        });
      });
    }
  });
}
