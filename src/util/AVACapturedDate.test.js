import { capturedDateExpression, capturedDateKey, preserveCapturedDateRows, resolveCapturedDate } from './AVACapturedDate';
import { makeDate } from './AVADateTime';
import { resolveVariables } from './AVAUtilities';

jest.mock('./AVAUtilities', () => ({
  titleCase: value => value,
  resolveVariables: jest.fn()
}));

beforeEach(() => {
  resolveVariables.mockImplementation(async (source, session) => {
    const match = source.match(/^\[(.*):([^\]]+)\]$/);
    if (!match) { return source; }
    let input = match[1];
    const dateParts = input.split('~');
    if (dateParts.length === 3 && dateParts[1]) {
      const now = new Date();
      const currentTime = (now.getHours() * 100) + now.getMinutes();
      input = currentTime > Number(dateParts[1]) ? dateParts[2] : dateParts[0];
    }
    const date = makeDate(input, { working_hours: session.working_hours });
    return date.error ? source : date[match[2]];
  });
});

test('resolves selected dates and today/time-cutoff fallbacks through the shared variable resolver', async () => {
  const expression = capturedDateExpression('[Choose a day%%Which date?%%|today:ymd]');
  await expect(resolveCapturedDate(expression, {})).resolves.toBe(makeDate('today').ymd);
  await expect(resolveCapturedDate(expression, { [capturedDateKey(expression)]: 'tomorrow' })).resolves.toBe(makeDate('tomorrow').ymd);
  const timedFallback = capturedDateExpression('[Choose a day%%Which date?%%|today~1900~tomorrow:absolute_full]');
  const now = new Date();
  const expectedFallback = makeDate(((now.getHours() * 100) + now.getMinutes()) > 1900 ? 'tomorrow' : 'today').absolute_full;
  await expect(resolveCapturedDate(timedFallback, {})).resolves.toBe(expectedFallback);
  expect(resolveVariables).toHaveBeenLastCalledWith('[today~1900~tomorrow:absolute_full]', {});
  await expect(resolveCapturedDate(expression, { [capturedDateKey(expression)]: 'not a date' })).rejects.toThrow();
});

test('preserves entered responses without restoring stale defaults or removed qualifier options', () => {
  const oldRows = [
    { sourceId: 'fixed', text: 'Name', input: 'other', textValue: 'old default' },
    {
      sourceId: 'fixed', text: 'Options', isChecked: true, userEdited: true,
      qualSelections: { Pick: { Keep: true, Removed: true } }
    }
  ];
  const newRows = [
    { sourceId: 'fixed', text: 'Name', input: 'other', textValue: 'new default' },
    {
      sourceId: 'fixed', text: 'Options', isChecked: false,
      qualData: [{ title: 'Pick', option: [{ display: 'Keep' }, { display: 'New' }] }],
      qualSelections: { Pick: { Keep: false, New: false } }
    }
  ];
  preserveCapturedDateRows(oldRows, newRows);
  expect(newRows[0].textValue).toBe('new default');
  expect(newRows[1].isChecked).toBe(true);
  expect(newRows[1].qualSelections).toEqual({ Pick: { Keep: true, New: false } });
});
