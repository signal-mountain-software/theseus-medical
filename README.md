## Branch Promotion Guardrail

Expected promotion flow:

`local -> test -> develop -> master`

This repo includes a shared Git `pre-push` hook at `.githooks/pre-push` that warns when pushing to any branch other than `test`.

Enable it locally once per clone:

```bash
git config core.hooksPath .githooks
```

The hook is warning-only (it does not block the push).

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Menu Item Add Permissions

In the MainMenuV3 item editor, menu items (`menu_itemType: "menu"`) include
`Who can add items under "<short description>"?`. This edits the item's
`allow_add` array independently of its `available_to` visibility rules.
Both use the same user/group/special-value picker and allow/deny rules.
Non-menu items do not show this control or write `allow_add`.

## Adding Function Menu Items

Master accounts can select **Function** in MainMenuV3's add-item dialog and the
shared AddMenuItemDialog used by group menus. Supply the exact target name and
a JSON object for params (`{}` is valid); these are saved as `call.target` and
`call.params` on a `menu_itemType: "function"` record. Nested `options`,
`defaults`, `request`, and string tokens such as `<sessionRec>` are preserved.
The usual title, color, and visibility controls still apply.

**Copy function from** lists Function entries in the same client. Hover over an
entry to preview its target and params, or select it to populate the editable
fields. Copying does not change title, color, or access. Function creation is
master-only; the new card's `available_to` rules determine who can see it.
Master accounts can also edit an existing Function's target and params from
its menu-item editor. These fields are hidden for other account classes, items
with an `activity` value, and MessageForm functions with a nonempty recipients
array (which use the one-tap message editor instead).

Master accounts can add an **Activity** item or change an existing activity
item's code. The selector lists the client's `observation_form` and
`multi_observation*` activities; a changed selection is revalidated before
saving. Activity items remain function records with an `activity` code, and
continue to launch `MultiObservationFormD` regardless of the activity's type.
Existing unsupported codes remain unchanged unless replaced.
The add and edit dialogs keep their headers and actions fixed while their content scrolls.

## Account Types and Authorization Codes

Add a Function menu item with target `AccountAuthorizationManager` and params
`{}` to manage account types and authorization codes for the active client.
Set the menu item's visibility appropriately for administrators.

Account types are entries in the `new_account_form` customization. Each has a
description, person type, accessible default groups, and an active form; the
form selector can also create a new form. Authorization codes are individual
`PreAuthorization` records. Codes are case-insensitive; new and renamed codes
are stored lowercase. Renaming invalidates previously shared codes and links;
uses already in progress may not be recorded.
Select a code in the left-hand list to assign account types on the right, then
save the code. Account types can be created or edited in their own dialog
without losing an in-progress code draft.
Default groups are selected in the same expandable hierarchy used by People
Maintenance. Select leaf groups; their ancestors are included automatically and
removed when no selected descendants remain. Changes are saved with the
account type, not to a person.
New codes default to `one_time_use: false`; existing values are preserved when
editing or renaming and can be changed directly in the database if needed.

On save, a missing or empty `multiples` policy defaults to `prohibited`;
existing values are retained. Redemption of multiple account types is not yet
supported. Use a single account type for codes needed now.

## Administration Menu Items

Administrators, support staff, and master accounts can add an **Admin item**
from either add-item dialog. Choose an administration action and set the
card's title and visibility. The record stores `menu_itemType: "admin_item"`
and an `admin_action` identifier. Actions retain the same account, session,
and device availability checks as the administration menu; an unavailable
action displays a warning instead of running.

## Administrative Field Prompts

Administrative section prompts support plain text or HTML strings for text,
date, boolean, selection, and dropdown fields. For example,
`<strong>Important</strong><br/>Additional instructions` renders formatted text
instead of literal tags. HTML is sanitized with DOMPurify before rendering;
scripts, event handlers, and unsafe links are removed. Field values and save
behavior are unchanged.

## PowerPoint Daily Schedule Pagination

`lambda/pptxTransformer.mjs` limits `{{event_schedule_today}}` to four events per
slide by default. Larger lists are balanced across the minimum number of slides
without changing event order: five events become 3 + 2, six become 3 + 3, and
nine become 3 + 3 + 3. Blank paragraphs between events are added after pagination.
The daily schedule's text box retains its template autofit settings and dimensions
instead of being forced to grow. This is a count limit, not measured overflow
detection; unusually long descriptions can still need a lower limit.

Override the limit per transformation request to suit a client's template:

```json
{
  "placeholder_page_sizes": {
    "event_schedule_today": 4
  }
}
```

Limits must be positive integers. The same option supports `birthdays_this_month`
(default seven); unknown keys or invalid limits fail explicitly. Weekly schedule
grouping is unchanged. If a grouped placeholder shares a slide with a paginated
flat list, the flat list is paginated within each group slide.

No dedicated request builder for this Lambda exists in this application source;
callers can include the option directly in their request body. Deploy the changed
Lambda separately: the local `lambda` directory is ignored by this application's
Git repository. Run the isolated transformer regressions with
`node --test lambda\pptxTransformer.test.mjs`.

## Calendar Attendee Selection

The calendar event's **Add someone** picker passes the selected `person_id`
directly to slot allocation. Picker display/search metadata is not appended to
the identity used for the slot owner or Calendar key. Existing slot-instance
suffixes and legacy allocation formats are unchanged. This prevents new
malformed IDs; it does not repair previously written Calendar records.

## Client Message Batching

Client PostOffice writers use `src/util/AVAPostOffice.js`. Before posting, group
references (`GRP:group`, `GRP//group`, or group-addressed records) are expanded
into person IDs. People and group hierarchy reads are fully paginated, following
Mailman's existing `People.groups` membership and ancestor semantics. Explicit
person IDs and expanded memberships are deduplicated together before splitting.
Membership is a snapshot taken when the client prepares the message.

The maximum is **400 unique person IDs per PostOffice record**. Larger lists
are balanced across the minimum number of batches: 410 becomes 205 + 205, and
2,500 becomes 358 + six batches of 357. Cross-client audiences remain in separate
client records. Small messages keep their original message and thread IDs.
Split records have independent message/thread IDs plus `broadcast_id`,
`broadcast_thread_id`, one-based `batch_index`, and `batch_count` metadata.
These broadcast fields remain on PostOffice; the unchanged Mailman does not
propagate them into delivery/thread records.

The shared messaging utility, MessageForm (including ShowGroup/GroupControl's
send icon), FormFillB's direct sender, and both held-message release paths use
this helper. MessageForm keeps a failed draft and its prepared batches while
the composer stays mounted. Retrying unchanged skips confirmed writes and
reuses the remaining IDs and membership snapshot. After a partial write, finish
the original draft before changing its contents. This retry state is not
persisted across closing/reloading the composer. Held-message release actions
also retain batch progress while their component stays mounted and are removed
only after all batches are queued.

This is client-side queuing, not a delivery guarantee. Lambda/provider retries,
recipient-handling rules, and destination deduplication are unchanged. Different
people sharing a destination can still receive duplicate deliveries across
batches, and Mailman rules can add recipients after client batching. Backend
PostOffice writers are unchanged. To isolate one PostOffice record per Lambda
invocation, configure the DynamoDB trigger's **Batch size = 1** separately; this
change does not modify trigger settings or enable concurrency.

## Responsive Form Prompts

An explicit top-level `required` value in a form field overrides inherited
legacy `value.required` settings, including `required: false`. When omitted,
the inherited setting remains in effect. Selection minimums are independent
constraints and can still require an answer.

FormFillB treats configured prompt widths as preferred sizes, capped by the
available container width (including field margins). Selection labels wrap
within their prompt boxes on narrow screens; wider screens retain the requested
size when space permits.

## Form Stage Locking

FormBuilder's section padlock toggles `on_entry_lock` on the following stage,
using FormFillB's stage order (`complete` is always last). The last section's
stage therefore targets `complete`. Blue means enabled; gray means disabled.
Save the form to persist the toggle. Sections sharing a stage share this setting.
This retains the existing runtime behavior: locking happens during a save when
the target stage is current. A stage skipped because its answers are already
valid does not trigger its entry lock.

## Cloning Forms

Clone copies the last saved form, including attributes not modeled by the editor.
After a successful clone, the form list refreshes and selects, focuses, and scrolls
to the new copy. Cloning from the editor returns to the list; unsaved changes
require confirmation before they are discarded. Failed clones leave the editor
open and display an error.

## QuickAdd Person Classification

Every entry in the client's `new_account_form` customization must explicitly
configure `person_type` as one of `staff`, `family`, `core`, or `guest`.
For example, an entry with `"account_type": "camper"` can use
`"person_type": "core"`. This classification is separate from account
types, group membership, and access permissions.

`core` identifies the primary population served by the client, such as residents,
campers, or students. Its generic display label is "Core Member"; it does not
describe access privileges, activity status, or who operates the app.

An additional internal value, `admin` (displayed as "Internal Administrator"),
identifies technical-support accounts. It is managed only by database
administrators, not assigned by `new_account_form`. QuickAdd preserves existing
`admin` classifications without offering reclassification and rejects `admin`
in account-creation configuration. This value does not grant permissions;
authorization continues to use the existing access controls.

QuickAdd blocks saving when the selected entry has a missing or invalid
`person_type`. New People records use the configured value. Existing records
with an absent or null value receive it automatically; matching values are
preserved. Different non-null values (except database-managed `admin`, and
including invalid legacy values) require
an explicit choice to keep the current classification or change it. Other form
fields and preauthorization data cannot override that classification decision.

## Supplying a QuickAdd Configuration

QuickAdd accepts an optional `new_account_form` prop containing a **single entry**
(not the client's full configuration array):

```jsx
<QuickAdd
  onClose={handleClose}
  new_account_form={{
    account_type: 'visitor',
    person_type: 'guest',
    field_list: ['first_name', 'last_name'],
    default_groups: ['guests'],
    family_role: 'none'
  }}
/>
```

The supplied entry replaces initial account-type selection, including when
adding to an existing family. It takes precedence over a database entry with the
same `account_type`; other database entries remain available for configured
follow-on accounts. The caller's object is copied, not mutated.

The same field loading, required-field validation, group assignment, completion,
person classification, and admin/group eligibility rules apply. Invalid or
ineligible supplied entries show an error rather than falling back to another
type. URL and login-preauthorization entry points retain their existing
verification requirements, and authorization must name the supplied
`account_type`. An absent or null prop preserves the existing selection flow.

An account type may specify `form_id` to use FormFillB. For a manually selected
new account, including one created through preauthorization, QuickAdd creates
People and SessionsV2 placeholders before opening the form. Matching
preauthorization field names are used as initial form answers. Form-mapped
session fields are retained when account setup finishes. New placeholders remain
marked incomplete until setup succeeds; an abandoned placeholder reserves its
user ID and requires support to resolve if encountered in a later lookup.
A form-backed configuration does not need a `field_list`.
New form-backed accounts first show **Choose a User ID**; leaving it blank
generates an ID. Existing accounts retain their ID and do not show that prompt.
Legacy `field_list` account types only offer a User ID choice when the list
includes `*user_id`; without it, the ID is generated automatically.

## Form Group Removals

FormFillB's stage `on_complete_groups` / `on_entry_groups` rules and final-save
`options.group_assignments` remove membership from each named group **and all
currently joined descendants**. Removals finish before the paired additions run.
For example, `{ "remove": ["Parent"], "add": ["Child1"] }` clears memberships
throughout Parent's subtree, then joins Child1 and restores its ancestors.
Use actual group IDs in these lists.

On every save, FormFillB reevaluates `on_complete_groups` independently for each
stage with a visible, active section and no section validation errors. An earlier
hidden or incomplete stage does not block group rules in a later eligible stage.
Hidden-only and sectionless stages are excluded; the synthetic `complete` stage
still requires overall completion. Passing rules run on first stage completion,
including preset/default answers. Subsequently, a field-gated rule runs only
when one of its referenced `showIf` / `ignoreIf` field values differs from the
last-saved answer and its current gate passes. Resulting group lists are not
used to suppress these changes. Unconditional completion rules run only on first
completion; unchanged answers do not repair external membership changes.
`group_completed_stages` is persisted on the document to track independent
completion across saves and reopening. Older documents infer prior completion
from their saved stage order until this history is written. Entry group rules
run on stage entry or a relevant field change, not unchanged repeat saves.
Later stages
retain exact-group-ID last-mention precedence; current-stage entry rules apply
after completion rules. Stage ordering, form status, locking, and non-group
completion eligibility are unchanged.
Messages, notifications, and tasks retain their existing change/transition
triggers. Group mutations also run existing `onAdd` / `onRemove` group rules.

Shared utility callers opt in with
`removeMember(personId, clientId, groupIds, { includeDescendants: true })`.
Omitting the option preserves the existing named-group removal behavior.
The opt-in reads a fresh hierarchy and all active membership pages, retains
unrelated memberships, cleans up orphaned ancestors, and awaits existing
`onRemove` rules. Those rules retain their existing side effects and error handling.
Direct removal read/write failures stop FormFillB's paired additions and report
a save error. These multi-record updates are sequential, not transactional;
a failure can leave partially applied removals.

## Login Account-Creation Authorization

The opening screen offers **Sign In** and **Create Account**.
A recognized User ID follows normal sign-in, or tells a create-account user
to sign in instead. Email and phone entries are checked against PeopleAccounts.
Email/phone sign-in shows the same conditional-send confirmation and code-entry
screens for known and unknown contacts. Unknown contacts receive no code and
cannot pass verification. Lookup/delivery errors are logged, but do not disclose
contact existence on these screens. Known contacts still require successful TFA
before account selection, including clients with `no_tfa`. Returning from code
entry invalidates pending requests so late delivery cannot affect another attempt.
Recognized User IDs retain their existing password/login path.

Create Account with a known contact requires successful TFA before additional-account
creation. The code is sent through the normal
`sendMessages`/Mailman path using a matching People record and delivery method.
An account is chosen only if its delivery contact matches the entered contact.

Manual login begins with only **Sign In** and **Create Account** buttons.
After selecting a path, users enter a User ID, email address, or phone number
for sign-in. The Create Account screen collects an email address or phone
number, a second **Confirm e-Mail Address or Phone Number** field, and an
authorization code together. Confirmation must match before account lookup or
security-code delivery, with email case/whitespace and phone formatting normalized.
**Back** returns to path selection; submitting the identifier (including with
Enter) continues the selected path through the existing flow.

Before a font preference is loaded, AVATextStyle uses a 1rem base.
Loading a SessionsV2 record applies `customizations.font_size` (minimum 1rem,
or 1rem if absent). This can happen before password/code verification.
Dialog-specific size multipliers still apply.

After verification, sign-in users choose their matching account. Create-account
users with matching accounts can return, sign in, or create an additional
account. Unknown contacts proceed directly to new-account authorization after
the inline confirmation. Confirmation checks typing, not contact ownership.
The Create Account screens still differ for known/unknown contacts and disclose
contact existence; this trade-off is accepted for that workflow.

After creating accounts, the user returns to the sign-in prompt without an
automatic `?user=` login. New accounts created without prior TFA have
`SessionsV2.require_contact_verification` set to true. Their first sign-in
requires TFA even when entering a User ID or using a client with `no_tfa`;
URL/cookie automatic login is blocked until verification. The flag is cleared
only after successful TFA and a successful session update. Other existing
URL/cookie sign-in behavior is unchanged.

Create Account collects the authorization code on the initial contact form,
but validates it only when proceeding with account creation, after the existing
contact/account checks. It does not open a separate authorization-code step.
When `client_style.preAuth.require_pre_auth` is truthy, a code must be entered
manually, and the instructions name the client to contact for help.
When that setting is missing or falsy, the code field is optional; leaving it
blank uses `client_style.preAuth.default_code`. Entered or default codes are
validated against PreAuthorization and passed to QuickAdd through the existing
`login_preauth` flow. It does not create an account without a valid code.
Missing or unrecognized defaults show a warning on the same form. Correcting a
code retains completed contact checks; changing the contact requires new checks.
Creating an account from the sign-in account-selection screen retains the
separate authorization-code step, including **Skip** for optional codes.

`PreAuthorization.preauth_data.account_type` accepts a string or an array of
strings. One type is applied directly; multiple types use QuickAdd's existing
account-type selector, limited to those authorized types. Seeded answers,
group assignments, and code-use tracking are retained after selection.

Form-backed account creation pre-creates People and SessionsV2 records before
opening FormFillB. The primary new account's People record includes the login
email in `contact_info.email.address` or the normalized phone number in
`contact_info.cell.number`, whether or not pre-creation TFA was required.
FormFillB can load this contact, and changes made in the form are retained.
The login contact is not copied to subsequent family-member accounts.
If the session has no user or no `account_class`, FormFillB
uses a local user view with `account_class: "local"` without changing the shared
session or granting administrative access. If the session itself is missing,
FormFillB uses the request's client and person IDs for its local session view.

No direct-contact Mailman route or temporary People record for code delivery is needed.

## Photo directory card fields

Set `state.session.directory_format.field_list` to an ordered array of
`{ value, label }` objects, where `value` is a DataDictionaryV3 `field_key`.
For example:

```json
[
  { "value": "cell_phone", "label": "Cell" },
  { "value": "email", "label": "Email" }
]
```

The photo, name and available `role_or_title` always appear. The configured
fields replace the other default card lines; an empty array shows no additional
lines. Without `field_list`, the existing card layout is used, and `addressStyle`
can be `*none`, `apartment_suite`, or `short` for both on-screen and printed
cards. Values are
resolved using the client's dictionary, and empty values are omitted. Cell and
home phone and email have icons and links; work phone has a link but no icon.
The `cell_phone`, `home_phone`, `work_phone`, and `email` keys are hidden when
contact information is suppressed. Other configured keys remain visible, so
avoid using other keys for contact data in a no-contact directory. The photo
directory's Print action passes this configuration and its contact visibility
setting to the print Lambda. The PDF also continues to honor each person's
private messaging flags.

The frontend and print directory resolvers support these computed field types:

- `primary_caregiver`: the family record's `primary_contact.name`, or the
  corresponding person's name if only `primary_contact.id` is present.
- `family_members`: an ordered array of names from `other_members`, excluding
  the person being resolved. An ID is looked up when a member has no name.

Add client-specific DataDictionaryV3 records with the desired `field_key` and
one of these `type` values before adding them to `field_list`. These types do
not require a source or path. The resolver uses the person's `family_id`, or
the first `family_groups` entry when `family_id` is absent, and looks up the
family using `client-family-index`. If no family exists, the caregiver is
empty and family members is an empty array. The single-file print Lambda embeds
its resolver; other independently deployed Lambda resolver copies are unchanged.

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.<br />
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.<br />
You will also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.<br />
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.<br />
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.<br />
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can’t go back!**

If you aren’t satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you’re on your own.

You don’t have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn’t feel obligated to use this feature. However we understand that this tool wouldn’t be useful if you couldn’t customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: https://facebook.github.io/create-react-app/docs/code-splitting

### Analyzing the Bundle Size

This section has moved here: https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size

### Making a Progressive Web App

This section has moved here: https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app

### Advanced Configuration

This section has moved here: https://facebook.github.io/create-react-app/docs/advanced-configuration

### Deployment

This section has moved here: https://facebook.github.io/create-react-app/docs/deployment

### `npm run build` fails to minify

This section has moved here: https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify
