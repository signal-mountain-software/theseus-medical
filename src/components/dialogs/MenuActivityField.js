import React from 'react';
import { Button, TextField } from '@material-ui/core';
import { Alert, Autocomplete } from '@material-ui/lab';
import { cl, dbClient } from '../../util/AVAUtilities';

const isEligible = activity => typeof activity?.type === 'string'
  && (activity.type === 'observation_form' || activity.type.startsWith('multi_observation'));

export async function validateMenuActivity(clientId, activityCode) {
  if (!activityCode) { throw new Error('Please select an Activity.'); }
  const result = await dbClient.get({
    TableName: 'Activities',
    Key: { client_id: clientId, activity_code: activityCode },
    ConsistentRead: true,
  }).promise();
  if (!isEligible(result.Item)) {
    throw new Error('The selected Activity no longer exists or is not an eligible observation activity.');
  }
}

export default function MenuActivityField({ clientId, value, onChange, disabled }) {
  const [activities, setActivities] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [retry, setRetry] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    setActivities([]);
    setLoading(true);
    setError('');
    (async () => {
      try {
        if (!clientId) { throw new Error('Missing client'); }
        let lastKey;
        const found = [];
        do {
          const result = await dbClient.query({
            TableName: 'Activities',
            KeyConditionExpression: 'client_id = :client',
            ExpressionAttributeValues: { ':client': clientId },
            ...(lastKey ? { ExclusiveStartKey: lastKey } : {}),
          }).promise();
          found.push(...(result.Items || []).filter(item =>
            item.client_id === clientId && item.activity_code && isEligible(item)));
          lastKey = result.LastEvaluatedKey;
        } while (lastKey);
        found.sort((a, b) => (a.name || a.activity_code).localeCompare(b.name || b.activity_code));
        if (active) { setActivities(found); }
      } catch (loadError) {
        cl({ 'Error loading menu Activities': loadError });
        if (active) { setError('Unable to load Activities. Please retry.'); }
      } finally {
        if (active) { setLoading(false); }
      }
    })();
    return () => { active = false; };
  }, [clientId, retry]);

  const selected = activities.find(item => item.activity_code === value)
    || (value ? { activity_code: value, unavailable: true } : null);
  return (
    <>
      <Autocomplete
        options={activities}
        value={selected}
        loading={loading}
        disabled={disabled}
        getOptionSelected={(a, b) => a.activity_code === b.activity_code}
        getOptionLabel={item => item.unavailable
          ? `${item.activity_code} (not in eligible list)`
          : `${item.name || item.activity_code} (${item.activity_code})`}
        onChange={(event, item) => onChange(item?.activity_code || '')}
        noOptionsText={loading ? 'Loading Activities...' : 'No eligible Activities found'}
        renderInput={params => <TextField {...params} label='Activity' margin='dense'
          helperText='Select an observation activity. All activities open in MultiObservationFormD.' />}
      />
      {error && <Alert severity='error' action={<Button disabled={disabled} onClick={() => setRetry(n => n + 1)}>Retry</Button>}>{error}</Alert>}
    </>
  );
}
