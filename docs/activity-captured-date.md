# Captured dates in V3 observation forms

An activity's root `default_value` can derive date values from a selected
observation qualifier:

```json
{
  "default_value": {
    "$date": "[Choose another day%%Which date?%%|today:obs]",
    "$absDate": "[Choose another day%%Which date?%%|today:absolute_full]",
    "foreignKey": "[Choose another day%%Which date?%%|today:ymd]"
  },
  "validation": {
    "values": [
      "~~You are ordering for [%$absDate%]",
      "~includeObservations.date_selection",
      "~includeObservations.entree_[%$date%]"
    ]
  }
}
```

The expression identifies the checkbox row and qualifier by their displayed
text, followed by a fallback date and a `makeDate` output field. Configure the
qualifier for a single selection; its option text must be accepted by
`makeDate`. When the row is unchecked or has no selection, the fallback is used.
The date selection is shared across people in the form.

Changing the effective date reloads the activity. Entered responses from
unchanged observation includes are retained; responses from an include whose
resolved observation key changed are discarded. If reloading fails, the
previous date and responses are restored. To make headings, defaults, and
includes follow the selected date, reference the captured-date defaults rather
than independent `[today:...]` expressions.

Qualifier option titles, option display values, optional default values, detail
display values, and doc lines can also reference activity defaults with the
standard `[%variableName%]` syntax. These values are resolved for each form
load after retrieving the cached database data, so a selected date can update
both the visible option labels and the default selection without modifying the
stored `Observation_Items` records.
