import React from 'react';

import useSession from '../../hooks/useSession';

import { createNewGroup, getGroupMembers, getMemberList, addMember, removeMember, getRole, getPersonGroups } from '../../util/AVAGroups';
import { dbClient, isObject, listFromArray, cl, recordExists } from '../../util/AVAUtilities';
import { occurrenceData, writeSlot } from '../../util/AVACalendars';
import { makeDate } from '../../util/AVADateTime';
import PeopleMaintenance from '../dialogs/PeopleMaintenance';
import GroupMaintenance from '../dialogs/GroupMaintenance';
import AVAConfirm from './AVAConfirm';
import { getPerson } from '../../util/AVAPeople';
import { readSpreadsheetFile, parseCreatePeopleRows, matchExistingPerson, loadClientIdStyle, createPersonAccount } from '../../util/AVAPeopleImport';

import { Snackbar, Paper, TextField, Box, Dialog, DialogActions, Button, Typography, Checkbox, FormControlLabel, LinearProgress, Tooltip, Avatar, Menu, MenuList, MenuItem, CircularProgress } from '@material-ui/core';
import { Alert, AlertTitle } from '@material-ui/lab/';
import {
  getExportFieldPickerData,
  saveExportFieldSelections,
  resolveSelectedFieldValuesForPeople,
  downloadRowsAsCsv,
  downloadRowsAsXlsx,
  downloadRowsAsPdf,
  sanitizeExportBaseName,
  listSavedReports,
  saveReport,
  collectPromptSpecs,
} from '../../util/AVAPeopleListExport';

import ExportFilterPrompt from '../dialogs/ExportFilterPrompt';

import makeStyles from '@material-ui/core/styles/makeStyles';
import useMediaQuery from '@material-ui/core/useMediaQuery';

import CloseIcon from '@material-ui/icons/ExitToApp';
import DeleteIcon from '@material-ui/icons/Delete';
import SendIcon from '@material-ui/icons/Send';
import ExpandMoreIcon from '@material-ui/icons/Visibility';
import ExpandLessIcon from '@material-ui/icons/VisibilityOff';
import ArrowBackIcon from '@material-ui/icons/ArrowBack';
import HighlightOffIcon from '@material-ui/icons/HighlightOff';
import GetAppIcon from '@material-ui/icons/GetApp';
import PhotoLibraryIcon from '@material-ui/icons/PhotoLibrary';
import HomeIcon from '@material-ui/icons/Home';
import AutorenewIcon from '@material-ui/icons/Autorenew';
import PeopleIcon from '@material-ui/icons/People';
import SupervisorAccountIcon from '@material-ui/icons/SupervisorAccount';
import AddCircleOutlineIcon from '@material-ui/icons/AddCircleOutline';
import SaveIcon from '@material-ui/icons/Save';
import BuildIcon from '@material-ui/icons/Build';
import OpenWithIcon from '@material-ui/icons/OpenWith';
import EventIcon from '@material-ui/icons/Event';
import EditIcon from '@material-ui/icons/Edit';
import CloudUploadIcon from '@material-ui/icons/CloudUpload';

import { SET_GROUPS, SET_ACCESSLIST } from '../../contexts/Session/actions';

import { AVAclasses, AVATextStyle, AVADefaults } from '../../util/AVAStyles';
import MessageForm from './MessageForm';
import GroupPhotoDirectory from './GroupPhotoDirectory';

const useStyles = makeStyles(theme => ({
  buttonArea: {
    justifyContent: 'center',
    marginTop: theme.spacing(1),
    marginBottom: theme.spacing(1)
  },
  myImageArea: {
    minWidth: '50px',
    maxWidth: '50px',
    minHeight: '50px',
    maxHeight: '50px',
    marginTop: '16px',
    marginRight: theme.spacing(1),
    borderRadius: '25px'
  },
  peopleBox: {
    paddingTop: 0,
    paddingBottom: theme.spacing(2),
    overflowX: 'auto',
    scrollbarWidth: 'thin',
    marginLeft: theme.spacing(2),
    marginRight: theme.spacing(2),
    display: 'flex',
    width: '100%',
    flexDirection: 'column'
  },
  peopleBoxWithSpace: {
    paddingTop: theme.spacing(2),
    paddingBottom: theme.spacing(2),
    overflowX: 'auto',
    scrollbarWidth: 'thin',
    marginLeft: theme.spacing(2),
    marginRight: theme.spacing(2),
    display: 'flex',
    width: '100%',
    flexDirection: 'row'
  },
  paperPallette: {
    borderRadius: '30px 30px 30px 30px',
    width: '95%',
    height: '100%',
    overflow: 'hidden'
  },
  dragNamesFirst: {
    fontSize: theme.typography.fontSize * 0.8,
    marginTop: '3px',
    marginBottom: '-10px'
  },
  dragNamesLast: {
    fontSize: theme.typography.fontSize * 0.8,
    marginTop: '3px',
    fontWeight: 'bold',
    marginBottom: '-10px'
  },
  assignment_avatar: {
    marginTop: 0,
    marginBottom: 0,
    height: 40,
    width: 40,
    paddingTop: 0,
    fontSize: '1.2rem',
  },
  title: {
    marginTop: theme.spacing(3),
    marginLeft: theme.spacing(2),
    marginRight: theme.spacing(2),
    marginBottom: 0,
    fontSize: '1.3rem',
  },
  listItemAVA: {
    fontSize: theme.typography.fontSize * 1.5,
  },
  noDisplay: {
    display: 'none',
    visibility: 'hidden'
  },
  popUpMenu: {
    marginRight: theme.spacing(3),
    paddingRight: 2,
  },
  popUpMenuRow: {
    marginLeft: theme.spacing(1),
    fontSize: theme.typography.fontSize * 1.0,
  },
  popUpFooter: {
    fontSize: theme.typography.fontSize * 0.8,
  },
  clientPopUp: {
    borderRadius: '30px 30px 30px 30px',
  },
}));

// Persists expand/collapse state across GroupControl mounts within the same session
let _savedLevelHidden = null;

// Picks the slot a person dropped onto an event occurrence should occupy: participant-style
// sign-ups use the person_id as the slot name; time/seats sign-ups take the first open slot
// (same rule as CalendarForm's handleAllocateSlot). occ is AVACalendars.occurrenceData output.
export const chooseEventSlot = (occ, person_id) => {
  const slots = occ?.slots || {};
  const isParticipantSignup = !['time', 'seats'].includes(occ?.signup_type);
  if (isParticipantSignup) {
    if (slots[person_id]?.owner) { return { alreadyAttending: true }; }
    return { slot: person_id };
  }
  const alreadyIn = Object.keys(slots).find((s) => (s === person_id && slots[s]?.owner) || (slots[s]?.owner === person_id));
  if (alreadyIn) { return { alreadyAttending: true }; }
  const openSlot = Object.keys(slots).sort().find((s) => !slots[s]?.owner);
  if (!openSlot) { return { full: true }; }
  return { slot: openSlot };
};

export const getGroupDisplayDepths = (groups) => {
  const depths = {};
  const ancestors = [];
  let headerType = null;
  for (const [id, group] of Object.entries(groups)) {
    if (group.group_type === 'header') {
      depths[id] = 0;
      ancestors.length = 0;
      headerType = id === '__PUBLIC_GROUPS__' ? 'public' : id === '__PRIVATE_GROUPS__' ? 'private' : null;
    }
    else if (group.group_type === 'admin') {
      headerType = null;
      while (ancestors.length && ancestors[ancestors.length - 1] >= group.level) {
        ancestors.pop();
      }
      depths[id] = ancestors.length;
      ancestors.push(group.level);
    }
    else {
      ancestors.length = 0;
      depths[id] = group.group_type === headerType ? 1 : 0;
    }
  }
  return depths;
};

export default ({ defaults, pSession, groupsManagedObject, focusAt, preSelectedGroup = null, preSelectedFunction = null, directoryGroupIds = null, onCancel = () => { }, onRefresh = () => { }, renderAsDialog = true }) => {

  const isMounted = React.useRef(false);
  const isExiting = React.useRef(false);
  const filterTimeoutRef = React.useRef(null);
  const personRowDragActiveRef = React.useRef(false);
  const personRowDragResetRef = React.useRef(null);
  const personRowShiftAnchorRef = React.useRef(null); // last ctrl/shift-clicked row index, for shift-range selection
  const familyDataCacheRef = React.useRef({});
  const skipExtrasRecomputeRef = React.useRef(false); // set by a ctrl-click intersection that already narrowed extraPeople itself
  const uploadInputRef = React.useRef(null);
  const [selectedFieldDropTargetIndex, setSelectedFieldDropTargetIndex] = React.useState(null);
  const [selectedFieldDragIndex, setSelectedFieldDragIndex] = React.useState(null);
  // Admin Mode "Add group" inline input - which row it's open for, its uncommitted text,
  // and a remount-key bumped after each save so the (uncontrolled) TextField clears for the next add.
  const [addGroupTarget, setAddGroupTarget] = React.useState(null);
  const [addGroupName, setAddGroupName] = React.useState("");
  const [addGroupRowSeed, setAddGroupRowSeed] = React.useState(0);
  // Admin Mode "Move group" - modal picker (deliberately separate from the main tree, unlike the
  // drag-and-drop / tap-tap approaches tried previously) - moveGroupSource is the group being
  // moved (dialog open when non-null), moveGroupCandidate the currently highlighted destination.
  const [moveGroupSource, setMoveGroupSource] = React.useState(null);
  const [moveGroupCandidate, setMoveGroupCandidate] = React.useState(null);
  const [moveGroupFilter, setMoveGroupFilter] = React.useState("");
  // Picker rows deeper than the top 2 levels start collapsed - set holds parent group_ids whose
  // immediate children have been expanded via the eyeball icon (mirrors the main tree's scheme).
  const [moveGroupExpanded, setMoveGroupExpanded] = React.useState(() => new Set());
  // Admin Mode inline trash icon (leaf rows only) - holds the group_id awaiting AVAConfirm, once
  // requestDeleteGroup's live children/members checks have already passed.
  const [deleteGroupConfirmTarget, setDeleteGroupConfirmTarget] = React.useState(null);
  // Removing a person from a group whose descendant(s) they're still actively in (see
  // findActiveDescendantMemberships) - holds { draggedFrom, conflictGroupIds } awaiting AVAConfirm.
  const [removeConflict, setRemoveConflict] = React.useState(null);

  // Events section (left list) - deliberately independent of groupsManagedObject/reactData's group
  // fields per product decision: visual continuity only, no shared data model or admin actions.
  // eventsExpanded holds node keys: event_id, `${event_id}::upcoming`, `${event_id}::past`, or the
  // '__EVENTS_ROOT__' sentinel for the top-level "Events" header itself.
  const [eventsExpanded, setEventsExpanded] = React.useState(() => new Set());
  // Person-onto-event-occurrence drag/drop: pending confirmation and the row currently hovered.
  const [eventDropConfirm, setEventDropConfirm] = React.useState(null);
  const [eventDropHoverKey, setEventDropHoverKey] = React.useState(null);
  const [eventRemoveConfirm, setEventRemoveConfirm] = React.useState(null);
  // Upload: matched/unmatched rows awaiting the "create new accounts?" decision.
  const [uploadCreateConfirm, setUploadCreateConfirm] = React.useState(null);

  const { dispatch, state } = useSession();

  const [reactData, setReactData] = React.useState({
    alert: false,
    window_width: window.window.innerWidth,
    administrative_account: (['admin', 'support', 'master'].includes(state.user.account_class)),
    adminMode: false, // always opens in View Mode
    groupListRefreshKey: 0, // bumped after any local groupsManagedObject mutation to force a full remount of the group list

    // from defaults
    agendaView: defaults.agendaView,
    allowAssign: defaults.allowAssign,
    assignmentList: defaults.assignmentList,
    assignmentView: defaults.assignmentView,
    viewOnly: defaults.viewOnly,
    defaultCollapsed: !(defaults.expand_parents || false),
    no_contact_directory: defaults.hideContactInfo,


    anchorEl: null,
    building: 'not started',
    defaults,
    denseView: false,
    display_name: state.patient?.name?.first || 'My',
    event_being_edited: false,
    filterTextLower: null,
    groupID: '',
    groupName: '',
    groupRec: {},
    groupRole: '',
    groupsManagedObject: Object.keys(groupsManagedObject),
    groupMemberList: [],
    isDarkMode: useMediaQuery('(prefers-color-scheme: dark)'),
    levelHidden: _savedLevelHidden || [],
    loading: false,
    needRef: false,
    newGroups: {},
    people_filter: null,
    lower_people_filter: null,
    minimumGroupLevel: calcMinimumGroupLevel() - 1,
    people_filter_reset: 0,
    popUpOpen: false,
    progressMessage: 'Building Group List',
    pWidth: 60,
    rowLimit: 50,
    selectDate: null,
    selectedPerson_id: null,
    selectedPersonRec: false,
    selectedPersonFirstName: '',
    selectedPersonLastName: '',
    showGroupSelect: false,
    showQuickSearch: false,
    showFamilyMembers: false,
    showPrimaryCaregivers: false,
    extraPeople: [],
    loadingExtraPeople: false,
    selectedGroup_id: null,
    selectedGroupIds: [],
    selectedGroupMembersPerGroup: {},
    intersectionMode: false,
    intersectingEventKey: false, // set when a ctrl-clicked group's intersection was narrowed against an event's attendees, so that event row can be highlighted
    selectedGroupRec: false,
    selectedGroupMembers: false,
    sortedGroupMembers: [],
    selectedPersonRowIds: [], // ctrl/shift-selected subset of the right-side people list; when non-empty, Send/Directory/Export target only these
    showFieldPicker: false,
    showPhotoDirectory: false,
    photoDirectoryPeople: [],
    loadingExportFields: false,
    exportInProgress: false,
    exportProgressCurrent: 0,
    exportProgressTotal: 0,
    exportProgressLabel: '',
    exportFieldOptions: [],
    selectedExportFieldNames: [],
    savedReports: [],
    selectedReportId: null,
    reportNameInput: '',
    hasUnsavedSelections: false,
    showDownloadConfirm: null,
    showExportFilterPrompt: false,
    exportFilterPromptSpecs: [],
    updatesMade: false,
    viewPeopleMaintenance: false,
    viewGroupMaintenance: false,

    // Events section (left list) - see eventsExpanded above for the rest of this feature's state.
    // Intentionally not merged with any selectedGroup* field.
    eventOccurrences: null, // null = not yet loaded; loaded lazily on first expand of the Events header
    eventsLoading: false,
    selectedEventOccurrence: false,
    selectedEventAttendees: [],
    loadingEventAttendees: false,

    // Upload section (left list) - spreadsheet-sourced people list, session-only.
    uploadedList: false, // { fileName, members, issues, summary: { rows, matched, created, skipped } }
    uploadBusy: false // progress text while reading/matching/creating
  });
  const [refreshTrigger, setRefreshTrigger] = React.useState(false);
  const updateReactData = (newData, force = false) => {
    if (isMounted.current) {
      setReactData((prevValues) => (Object.assign(
        prevValues,
        newData
      )));
      if (force) { setRefreshTrigger(refreshTrigger => !refreshTrigger); }
    }
  };

  function exitGroupControl({ mode = 'cancel', reason = 'done', payload = {} } = {}) {
    if (isExiting.current) {
      return;
    }
    isExiting.current = true;
    clearTimeout(filterTimeoutRef.current);

    const responseObj = {
      reason,
      ...payload
    };

    if (mode === 'refresh') {
      onRefresh(responseObj);
    }
    else {
      onCancel(responseObj);
    }
  }

  const isSmallScreen = () => {
    return (reactData.window_width < 800);
  };

  async function handleChangePersonFilter(vCheck) {
    clearTimeout(filterTimeoutRef.current);
    cl(`set timeout with ${vCheck} at ${new Date().getTime()}`);
    filterTimeoutRef.current = setTimeout(async () => {
      cl(`timeout ended ${vCheck} at ${new Date().getTime()}`);
      let reactUpdObj = {
        people_filter: vCheck,
        lower_people_filter: vCheck.toLowerCase(),
        selectedPerson_id: false,
        selectedPersonRec: false,
        selectedPersonFirstName: false,
        selectedPersonLastName: false
      };
      if (!reactData.selectedGroupRec && !reactData.selectedEventOccurrence) {
        // if no group AND no event occurrence is selected, then assume selection of the highest group in the list
        let listEntry = Object.keys(groupsManagedObject)[0];
        let memberList = await selectMembers(listEntry, { live: true });
        reactUpdObj.selectedGroup_id = listEntry;
        reactUpdObj.selectedGroupRec = groupsManagedObject[listEntry];
        reactUpdObj.selectedGroupMembers = memberList;
        reactUpdObj.sortedGroupMembers = sortGroupMembers(memberList);
        reactUpdObj.showFamilyMembers = false;
        reactUpdObj.showPrimaryCaregivers = false;
      };
      if (!vCheck || vCheck === '') {
        reactUpdObj.people_filter_reset = reactData.people_filter_reset + 1;
      }
      updateReactData(reactUpdObj, true);
    }, 500);
  };

  function handleResize() {
    updateReactData({
      window_width: window.window.innerWidth,
    }, true);
  }

  function handleToggleShowFamilyMembers() {
    updateReactData({
      showFamilyMembers: !reactData.showFamilyMembers,
      popUpOpen: false
    }, true);
  }

  function handleToggleShowPrimaryCaregivers() {
    updateReactData({
      showPrimaryCaregivers: !reactData.showPrimaryCaregivers,
      popUpOpen: false
    }, true);
  }

  // resolves display name from the client's accessList when available, else falls back to the FamilyGroups record's stored name
  function resolveDisplayName(person_id, fallbackName) {
    const found = state.accessList?.[pSession.client_id]?.list?.find(p => p.person_id === person_id);
    return found ? `${(found.name.first || '').trim()} ${(found.name.last || '').trim()}` : (fallbackName || person_id);
  }

  // same FamilyGroups lookup used by PeopleMaintenance's Snapshot section, cached per person_id;
  // only gathers the categories currently requested so family members aren't fetched unless asked for.
  // "Family Members" implies both primary_contact AND other_members; "Primary Caregivers" is primary_contact only
  async function loadFamilyRecordsForPerson(person_id, { wantCaregivers, wantFamilyMembers }) {
    const needPrimary = wantCaregivers || wantFamilyMembers;
    const needOther = wantFamilyMembers;
    const cached = familyDataCacheRef.current[person_id];
    if (cached && (!needPrimary || cached.primaryContacts) && (!needOther || cached.otherMembers)) {
      return cached;
    }
    const personRec = await getPerson(person_id);
    cl({ 'GroupControl: family_groups lookup': { person_id, family_groups: personRec?.family_groups || [] } });
    const primaryContacts = needPrimary ? [] : (cached?.primaryContacts || null);
    const otherMembers = needOther ? [] : (cached?.otherMembers || null);
    for (const family_id of (personRec?.family_groups || [])) {
      const familyRec = await dbClient
        .query({
          KeyConditionExpression: 'family_id = :f',
          TableName: 'FamilyGroups',
          IndexName: 'family_id-index',
          ExpressionAttributeValues: { ':f': family_id }
        })
        .promise()
        .catch(error => { cl({ 'GroupControl: Error reading FamilyGroups': error }); });
      if (recordExists(familyRec)) {
        const rec = familyRec.Items[0];
        if (needPrimary && rec.primary_contact?.id) { primaryContacts.push(rec.primary_contact); }
        if (needOther) { (rec.other_members || []).forEach(m => { if (m.id) { otherMembers.push(m); } }); }
      }
    }
    const result = { primaryContacts, otherMembers };
    familyDataCacheRef.current[person_id] = result;
    return result;
  }

  // builds the deduplicated list of family members / primary caregivers to layer onto the right-hand people list
  React.useEffect(() => {
    if (!reactData.showFamilyMembers && !reactData.showPrimaryCaregivers) {
      // Toggling off always wins, even if a ctrl-click narrowing was still pending consumption below -
      // otherwise a quick toggle-off right after an intersection could skip clearing extraPeople entirely.
      skipExtrasRecomputeRef.current = false;
      if ((reactData.extraPeople || []).length > 0) {
        updateReactData({ extraPeople: [] }, true);
      }
      return;
    }
    if (skipExtrasRecomputeRef.current) {
      // A ctrl-click intersection already filtered extraPeople directly (independent of whether each
      // extra's linked base person survived) - a full recompute here would wrongly re-derive them from
      // (and limit them to) the narrowed base instead.
      skipExtrasRecomputeRef.current = false;
      return;
    }
    let cancelled = false;
    updateReactData({ loadingExtraPeople: true }, true);
    (async () => {
      const basePeopleIds = Object.keys(reactData.selectedGroupMembers || {});
      const seen = new Set(basePeopleIds);
      // keyed by extra person_id so the same family member/caregiver linked to multiple
      // primary accounts keeps every association — needed so the text filter can match on any of them
      const extrasById = new Map();
      const addExtra = (candidate, kind, linkedTo) => {
        if (extrasById.has(candidate.id)) {
          extrasById.get(candidate.id).linkedPersonIds.add(linkedTo);
          return;
        }
        if (seen.has(candidate.id)) { return; }
        seen.add(candidate.id);
        extrasById.set(candidate.id, {
          person_id: candidate.id,
          display_name: resolveDisplayName(candidate.id, candidate.name),
          kind,
          linkedPersonIds: new Set([linkedTo])
        });
      };
      for (const person_id of basePeopleIds) {
        const { primaryContacts, otherMembers } = await loadFamilyRecordsForPerson(person_id, {
          wantCaregivers: reactData.showPrimaryCaregivers,
          wantFamilyMembers: reactData.showFamilyMembers
        });
        // Family Members (when on) covers primary_contact + other_members;
        // Primary Caregivers (when family members is off) covers primary_contact only
        if (reactData.showFamilyMembers) {
          for (const contact of primaryContacts) { addExtra(contact, 'family', person_id); }
          for (const member of otherMembers) { addExtra(member, 'family', person_id); }
        }
        else if (reactData.showPrimaryCaregivers) {
          for (const contact of primaryContacts) { addExtra(contact, 'caregiver', person_id); }
        }
      }
      if (!cancelled) {
        const extraPeople = [...extrasById.values()]
          .map(extra => ({ ...extra, linkedPersonIds: [...extra.linkedPersonIds] }))
          .sort((a, b) => (a.display_name > b.display_name ? 1 : -1));
        cl({ 'GroupControl: family/caregiver lookup complete': { basePeopleCount: basePeopleIds.length, extraPeopleFound: extraPeople.length } });
        updateReactData({ extraPeople, loadingExtraPeople: false }, true);
      }
    })();
    return () => { cancelled = true; };
  }, [reactData.showFamilyMembers, reactData.showPrimaryCaregivers, reactData.selectedGroupMembers]); // eslint-disable-line react-hooks/exhaustive-deps

  function calcMinimumGroupLevel() {
    let response = 99;
    Object.keys(groupsManagedObject).forEach((listEntry) => {
      if (groupsManagedObject[listEntry].level && (groupsManagedObject[listEntry].level < response)) {
        response = groupsManagedObject[listEntry].level;
      }
    });
    return response;
  }

  function hasChildren(this_index) {
    try {
      // Reads keys live from groupsManagedObject rather than the frozen key snapshot taken at
      // mount time, so this stays correct after any local insert/move/delete into the hierarchy.
      const keys = Object.keys(groupsManagedObject);
      return (groupsManagedObject[keys[this_index + 1]].level > groupsManagedObject[keys[this_index]].level);
    }
    catch {
      return false;
    }
  }

  const handleDragStart = (ev, id) => {
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('id', JSON.stringify(id));
    if ((id?.bulk?.length > 1) && ev.dataTransfer.setDragImage) {
      setBulkDragImage(ev, id.bulk);
    }
  };

  // The browser's default drag ghost is just the row the drag started on; for a multi-name drag,
  // build a temporary stacked "card" listing the names and use that as the ghost instead.
  const setBulkDragImage = (ev, people) => {
    const names = people.map((p) => (p.display_name || `${(p.name?.first || '').trim()} ${(p.name?.last || '').trim()}`.trim() || p.person_id));
    const maxShown = 6;
    const ghost = document.createElement('div');
    Object.assign(ghost.style, {
      position: 'absolute', top: '-1000px', left: '-1000px',
      padding: '8px 12px', borderRadius: '10px',
      background: '#ffffff', border: '1px solid #90caf9',
      boxShadow: '4px 4px 0 #bbdefb, 8px 8px 0 #e3f2fd',
      fontFamily: getComputedStyle(ev.currentTarget || document.body).fontFamily,
      fontSize: '14px', color: '#0d47a1', lineHeight: '1.4', whiteSpace: 'nowrap', zIndex: 9999
    });
    const header = document.createElement('div');
    header.style.fontWeight = 'bold';
    header.textContent = `${names.length} people`;
    ghost.appendChild(header);
    for (const name of names.slice(0, maxShown)) {
      const line = document.createElement('div');
      line.textContent = name;
      ghost.appendChild(line);
    }
    if (names.length > maxShown) {
      const more = document.createElement('div');
      more.style.fontStyle = 'italic';
      more.textContent = `+ ${names.length - maxShown} more`;
      ghost.appendChild(more);
    }
    document.body.appendChild(ghost);
    ev.dataTransfer.setDragImage(ghost, 12, 12);
    // The browser snapshots the ghost synchronously, so it can be removed right away.
    setTimeout(() => { ghost.remove(); }, 0);
  };

  const handleDragOver = (ev) => {
    ev.preventDefault();
  };

  const handleDrop = async (ev, { droppedOn }) => {
    ev.preventDefault();
    let draggedFrom = JSON.parse(ev.dataTransfer.getData('id'));
    console.log(draggedFrom);
    console.log(droppedOn);
    if (draggedFrom.group_id === droppedOn.group_id) {
      return;
    }
    if (draggedFrom.hasOwnProperty('groupObj')) {
      // Group-to-group drag for re-parenting has been removed. Use the Parent & Children
      // section in Group Maintenance to change parent/child relationships.
      return;
    }
    else if (draggedFrom.hasOwnProperty('personObj')) {
      if (draggedFrom.hasOwnProperty('personGroup') && (draggedFrom.intent === 'group')) {
        // this was a drag of a group name from the right column;
        // it should only be used drag to the trash can, removing this person from this group
        // handleDrop_removeGroup should have been triggered.
        // Dropping here is an error
        updateReactData({
          alert: {
            severity: 'error',
            title: `You can't drop that there!`,
            message: `You dragged ${groupsManagedObject[draggedFrom.personGroup].group_name} from the right side onto ${groupsManagedObject[droppedOn.group_id].group_name} on left side.  We don't know what to do with that!`
          }
        }, true);
        return;
      }
      // Ask the user whether to Move or Copy
      // Move is not allowed when the source group is the top-level ("ALL") group —
      // removing it would leave the person with no group assignment at all.
      const topLevelGroup = state.groups.adminHierarchy.find(h => h.level === 0);
      // No single source group (multi-group selection or uploaded spreadsheet list) - there's
      // nothing to move them out of, so only Copy is offered.
      const sourceIsTopLevel = !draggedFrom.personGroup || (topLevelGroup && (draggedFrom.personGroup === topLevelGroup.id));
      const bulkPeople = draggedBulk(draggedFrom);
      if (bulkPeople) {
        updateReactData({
          alert: {
            severity: 'info',
            title: 'Move or Copy?',
            message: `${bulkPeople.length} people → ${groupsManagedObject[droppedOn.group_id].group_name}`,
            action: [
              {
                text: 'Copy',
                function: async () => { await startBulkGroupOp('copy', draggedFrom, droppedOn); }
              },
              ...(sourceIsTopLevel ? [] : [{
                text: 'Move',
                function: async () => { await startBulkGroupOp('move', draggedFrom, droppedOn); }
              }])
            ]
          }
        }, true);
        return;
      }
      updateReactData({
        alert: {
          severity: 'info',
          title: 'Move or Copy?',
          message: `${(draggedFrom.personObj.name.first || '').trim()} ${(draggedFrom.personObj.name.last || '').trim()} → ${groupsManagedObject[droppedOn.group_id].group_name}`,
          action: [
            {
              text: 'Copy',
              function: async () => { await executeDrop_copyPerson(draggedFrom, droppedOn); }
            },
            ...(sourceIsTopLevel ? [] : [{
              text: 'Move',
              function: async () => {
                const conflictGroupIds = await findActiveDescendantMemberships(draggedFrom.personObj.person_id, draggedFrom.personGroup);
                if (conflictGroupIds.length > 0) {
                  setRemoveConflict({ draggedFrom, droppedOn, conflictGroupIds, action: 'move' });
                  return;
                }
                await executeMovePerson(draggedFrom, droppedOn);
              }
            }])
          ]
        }
      }, true);
    };
  };

  // Shared accessList cache patch. Takes a {person_id: groups} map so a bulk operation can apply
  // every person's change in ONE dispatch (separate dispatches would each start from the same
  // stale state.accessList and overwrite one another).
  const applyAccessListGroupUpdates = (groupsByPerson) => {
    const cid = pSession.client_id;
    if (!state.accessList?.[cid]?.list || (Object.keys(groupsByPerson).length === 0)) { return; }
    dispatch({
      type: SET_ACCESSLIST,
      payload: {
        ...state.accessList,
        [cid]: {
          ...state.accessList[cid],
          list: state.accessList[cid].list.map(p =>
            groupsByPerson[p.person_id] ? { ...p, groups: groupsByPerson[p.person_id] } : p
          )
        }
      }
    });
  };

  // quiet: used by the checkbox bulk path - the caller has already run the authorization/inactive
  // checks once for the whole batch, and will do the accessList patch, roster refresh and alert itself.
  const executeDrop_copyPerson = async (draggedFrom, droppedOn, { quiet = false } = {}) => {
    const person_id = draggedFrom.personObj.person_id;
    const firstName = (draggedFrom.personObj.name?.first || '').trim() || 'This person';

    if (!quiet && !(await guardGroupAuthorization(droppedOn.group_id))) { return; }

    // guard against dropping on an inactive group
    if (!quiet && state.session.group_assignments?.inactive?.includes(droppedOn.group_id)) {
      updateReactData({
        alert: {
          severity: 'error',
          title: 'Dropped on Inactive Group',
          message: `You dragged ${firstName} to a group of Inactive accounts.  
            For safety, we don't allow that here.
            If you mean to make this account inactive, please tap on ${firstName + "'s"} name.  
            You can make the account inactive in that screen.`
        }
      }, true);
      return;
    }

    // compute the group chain being added (dropped group + all its ancestors) — for alert only
    let addGroupList = [droppedOn.group_id];
    let pg = myParent(droppedOn.group_id);
    for (; !!pg; pg = myParent(pg)) { addGroupList.push(pg); }

    // get current groups from the in-memory accessList cache
    const accessEntry = state.accessList?.[pSession.client_id]?.list?.find(p => p.person_id === person_id);
    const currentGroups = [...(accessEntry?.groups || [])];
    const addedGroups = addGroupList.filter(g => !currentGroups.includes(g));

    if (addedGroups.length === 0) {
      if (quiet) { return { status: 'already', person_id, firstName }; }
      updateReactData({
        alert: {
          severity: 'info',
          title: 'Already a member',
          message: `${firstName} was already a member of ${groupsManagedObject[droppedOn.group_id]?.group_name || droppedOn.group_id}`
        }
      }, true);
      return;
    }

    // delegate all DB writes to addMember (People.groups + PeopleGroups chain)
    const newGroupList = await addMember(person_id, pSession.client_id, droppedOn.group_id, { allowParent: true });

    // update in-memory accessList cache (immutable)
    const updatedGroupList = [...currentGroups, ...addedGroups];
    // if this change affects the current patient, update memberGroupIds
    if (person_id === state.session.patient_id && newGroupList) {
      dispatch({ type: SET_GROUPS, payload: Object.assign({}, state.groups, { memberGroupIds: newGroupList }) });
    }
    if (quiet) { return { status: 'added', person_id, firstName, groups: updatedGroupList }; }
    applyAccessListGroupUpdates({ [person_id]: updatedGroupList });

    // Refresh the current group's member list live (catches rule-triggered side effects)
    let reactUpdObj = {
      updatesMade: true,
      alert: {
        severity: 'success',
        title: 'Success!',
        message: `${firstName} was added to ${listFromArray(addedGroups.map(g => groupsManagedObject[g]?.group_name || g))}`
      }
    };
    if (reactData.selectedGroup_id) {
      const freshMembers = await selectMembers(reactData.selectedGroup_id, { live: true });
      reactUpdObj.selectedGroupMembers = freshMembers;
      reactUpdObj.sortedGroupMembers = sortGroupMembers(freshMembers);
      reactUpdObj.showFamilyMembers = false;
      reactUpdObj.showPrimaryCaregivers = false;
    }
    updateReactData(reactUpdObj, true);
  };

  const executeMovePerson = async (draggedFrom, droppedOn, extraGroupIds = [], { quiet = false } = {}) => {
    const person_id = draggedFrom.personObj.person_id;
    const firstName = (draggedFrom.personObj.name?.first || '').trim() || 'This person';

    if (!quiet && !(await guardGroupAuthorization(draggedFrom.personGroup))) { return; }
    if (!quiet && !(await guardGroupAuthorization(droppedOn.group_id))) { return; }

    if (!quiet && state.session.group_assignments?.inactive?.includes(droppedOn.group_id)) {
      updateReactData({
        alert: {
          severity: 'error',
          title: 'Dropped on Inactive Group',
          message: `You dragged ${firstName} to a group of Inactive accounts.  For safety, we don't allow that here.`
        }
      }, true);
      return;
    }

    // compute destination chain for the alert
    let addGroupList = [droppedOn.group_id];
    let pg = myParent(droppedOn.group_id);
    for (; !!pg; pg = myParent(pg)) { addGroupList.push(pg); }

    // get current groups from accessList for alert diff
    const accessEntry = state.accessList?.[pSession.client_id]?.list?.find(p => p.person_id === person_id);
    const currentGroups = [...(accessEntry?.groups || [])];
    const addedGroupNames = addGroupList
      .filter(g => !currentGroups.includes(g))
      .map(g => groupsManagedObject[g]?.group_name || g);

    // delegate DB writes: add destination then remove source (removeMember handles orphan cleanup);
    // extraGroupIds carries descendant groups the caller already confirmed removing alongside the source
    await addMember(person_id, pSession.client_id, droppedOn.group_id, { allowParent: true });
    const newGroupList = await removeMember(person_id, pSession.client_id, [draggedFrom.personGroup, ...extraGroupIds]);

    // get fresh groups from DB — removeMember may have pruned orphaned ancestors
    const freshPerson = await getPerson(person_id);
    const freshGroupList = freshPerson?.groups || [];
    const removedGroupNames = currentGroups
      .filter(g => !freshGroupList.includes(g))
      .map(g => groupsManagedObject[g]?.group_name || g);

    // if this change affects the current patient, update memberGroupIds
    if (person_id === state.session.patient_id && newGroupList) {
      dispatch({ type: SET_GROUPS, payload: Object.assign({}, state.groups, { memberGroupIds: newGroupList }) });
    }
    if (quiet) { return { status: 'moved', person_id, firstName, groups: freshGroupList }; }
    applyAccessListGroupUpdates({ [person_id]: freshGroupList });

    // Refresh the current group's member list live (catches rule-triggered side effects)
    const freshMembersAfterMove = reactData.selectedGroup_id
      ? await selectMembers(reactData.selectedGroup_id, { live: true })
      : reactData.selectedGroupMembers;
    updateReactData({
      updatesMade: true,
      alert: {
        severity: 'success',
        title: 'Success!',
        message: `${firstName} was ${addedGroupNames.length ? `added to ${listFromArray(addedGroupNames)} and ` : ''}removed from ${listFromArray(removedGroupNames)}`
      },
      selectedGroupMembers: reactData.selectedGroup_id ? freshMembersAfterMove : reactData.selectedGroupMembers,
      sortedGroupMembers: sortGroupMembers(reactData.selectedGroup_id ? freshMembersAfterMove : reactData.selectedGroupMembers),
      showFamilyMembers: false,
      showPrimaryCaregivers: false,
    }, true);
  };

  const executeRemovePersonFromGroup = async (draggedFrom, extraGroupIds = [], { quiet = false } = {}) => {
    const person_id = draggedFrom.personObj.person_id;
    const firstName = (draggedFrom.personObj.name?.first || '').trim() || 'This person';

    if (!quiet && !(await guardGroupAuthorization(draggedFrom.personGroup))) { return; }

    // get current groups from accessList for alert diff
    const accessEntry = state.accessList?.[pSession.client_id]?.list?.find(p => p.person_id === person_id);
    const currentGroups = [...(accessEntry?.groups || [])];

    // delegate DB write to removeMember (handles orphan cleanup + PeopleGroups soft-delete);
    // extraGroupIds carries descendant groups the caller already confirmed removing alongside this one
    const newGroupList = await removeMember(person_id, pSession.client_id, [draggedFrom.personGroup, ...extraGroupIds]);

    // get fresh groups from DB — removeMember may have pruned orphaned ancestors
    const freshPerson = await getPerson(person_id);
    const freshGroupList = freshPerson?.groups || [];
    const removedGroupNames = currentGroups
      .filter(g => !freshGroupList.includes(g))
      .map(g => groupsManagedObject[g]?.group_name || g);

    // if this change affects the current patient, update memberGroupIds
    if (person_id === state.session.patient_id && newGroupList) {
      dispatch({ type: SET_GROUPS, payload: Object.assign({}, state.groups, { memberGroupIds: newGroupList }) });
    }
    if (quiet) { return { status: 'removed', person_id, firstName, groups: freshGroupList }; }
    applyAccessListGroupUpdates({ [person_id]: freshGroupList });

    // Refresh the current group's member list live (catches rule-triggered side effects)
    const freshMembersAfterRemove = reactData.selectedGroup_id
      ? await selectMembers(reactData.selectedGroup_id, { live: true })
      : reactData.selectedGroupMembers;
    updateReactData({
      updatesMade: true,
      alert: removedGroupNames.length > 0 ? {
        severity: 'success',
        title: 'Success!',
        message: `${firstName} was removed from ${listFromArray(removedGroupNames)}`
      } : false,
      selectedGroupMembers: reactData.selectedGroup_id ? freshMembersAfterRemove : reactData.selectedGroupMembers,
      sortedGroupMembers: sortGroupMembers(reactData.selectedGroup_id ? freshMembersAfterRemove : reactData.selectedGroupMembers),
      showFamilyMembers: false,
      showPrimaryCaregivers: false,
    }, true);
  };

  // ---- Checkbox bulk path (Admin Mode): a drag started on a checked name carries every checked
  // name as draggedFrom.bulk, and each drop target runs the single-person action per person. ----
  const draggedBulk = (draggedFrom) => ((draggedFrom?.bulk?.length > 1) ? draggedFrom.bulk : null);
  const personDisplayName = (personObj) => `${(personObj?.name?.first || '').trim()} ${(personObj?.name?.last || '').trim()}`.trim() || personObj?.person_id;

  // Batch-level checks (authorization, inactive target, sub-group conflicts) run once up front,
  // then either run the batch or hand off to the removeConflict confirm.
  const startBulkGroupOp = async (action, draggedFrom, droppedOn) => {
    const people = draggedBulk(draggedFrom);
    if ((action !== 'copy') && !(await guardGroupAuthorization(draggedFrom.personGroup))) { return; }
    if (action !== 'remove') {
      if (!(await guardGroupAuthorization(droppedOn.group_id))) { return; }
      if (state.session.group_assignments?.inactive?.includes(droppedOn.group_id)) {
        updateReactData({
          alert: {
            severity: 'error',
            title: 'Dropped on Inactive Group',
            message: `You dragged ${people.length} people to a group of Inactive accounts.  For safety, we don't allow that here.`
          }
        }, true);
        return;
      }
    }
    if (action !== 'copy') {
      const conflictsByPerson = {};
      const conflictLists = await Promise.all(people.map((p) => findActiveDescendantMemberships(p.person_id, draggedFrom.personGroup)));
      people.forEach((p, i) => { if (conflictLists[i].length > 0) { conflictsByPerson[p.person_id] = conflictLists[i]; } });
      if (Object.keys(conflictsByPerson).length > 0) {
        setRemoveConflict({ bulk: true, draggedFrom, droppedOn, conflictsByPerson, action });
        return;
      }
    }
    await runBulkGroupOp(action, draggedFrom, droppedOn);
  };

  const runBulkGroupOp = async (action, draggedFrom, droppedOn, conflictsByPerson = {}) => {
    const people = draggedBulk(draggedFrom);
    const verb = { copy: 'Adding', move: 'Moving', remove: 'Removing' }[action];
    updateReactData({ alert: { severity: 'info', title: 'Working...', message: `${verb} ${people.length} people...` } }, true);
    const results = [];
    for (const personObj of people) {
      const single = { personGroup: draggedFrom.personGroup, personObj, intent: 'person' };
      const extra = conflictsByPerson[personObj.person_id] || [];
      let result;
      try {
        if (action === 'copy') { result = await executeDrop_copyPerson(single, droppedOn, { quiet: true }); }
        else if (action === 'move') { result = await executeMovePerson(single, droppedOn, extra, { quiet: true }); }
        else { result = await executeRemovePersonFromGroup(single, extra, { quiet: true }); }
      }
      catch (error) {
        cl(`Bulk ${action} failed for ${personObj.person_id}: ${error}`);
      }
      results.push(result || { status: 'failed', person_id: personObj.person_id, firstName: personDisplayName(personObj) });
    }
    const groupsByPerson = {};
    results.forEach((r) => { if (r.groups) { groupsByPerson[r.person_id] = r.groups; } });
    applyAccessListGroupUpdates(groupsByPerson);

    const names = (status) => results.filter((r) => (r.status === status)).map((r) => r.firstName);
    const sourceName = groupsManagedObject[draggedFrom.personGroup]?.group_name || 'this group';
    const targetName = droppedOn ? (groupsManagedObject[droppedOn.group_id]?.group_name || droppedOn.group_id) : '';
    const doneCount = names({ copy: 'added', move: 'moved', remove: 'removed' }[action]).length;
    const lines = [`${doneCount} of ${people.length} ${action === 'copy' ? `added to ${targetName}` : action === 'move' ? `moved from ${sourceName} to ${targetName}` : `removed from ${sourceName}`}.`];
    if (names('already').length > 0) { lines.push(`Already members: ${listFromArray(names('already'))}.`); }
    if (names('failed').length > 0) { lines.push(`Failed: ${listFromArray(names('failed'))}.`); }

    const freshMembers = reactData.selectedGroup_id
      ? await selectMembers(reactData.selectedGroup_id, { live: true })
      : reactData.selectedGroupMembers;
    updateReactData({
      updatesMade: true,
      alert: {
        severity: (names('failed').length > 0) ? 'warning' : 'success',
        title: (names('failed').length > 0) ? 'Partially complete' : 'Success!',
        message: lines.join('  ')
      },
      selectedGroupMembers: freshMembers,
      sortedGroupMembers: sortGroupMembers(freshMembers),
      selectedPersonRowIds: [],
      showFamilyMembers: false,
      showPrimaryCaregivers: false,
    }, true);
  };

  function sortGroupMembers(unsortedObj) {
    if (!unsortedObj) { return []; }
    if (state.session.client_style.sort_order === 'last_first') {
      return Object.keys(unsortedObj).sort((a, b) => {
        if (unsortedObj[a].name.last === unsortedObj[b].name.last) {
          return (unsortedObj[a].name.first > unsortedObj[b].name.first) ? 1 : -1;
        }
        else
          return (unsortedObj[a].name.last > unsortedObj[b].name.last) ? 1 : -1;
      });
    }
    else {
      return Object.keys(unsortedObj).sort((a, b) => {
        if (unsortedObj[a].name.first === unsortedObj[b].name.first) {
          return (unsortedObj[a].name.last > unsortedObj[b].name.last) ? 1 : -1;
        }
        else
          return (unsortedObj[a].name.first > unsortedObj[b].name.first) ? 1 : -1;
      });
    }
  }

  // Raw list of whoever is currently showing on the right side, after filter + ctrl/shift-selection
  // is applied - source is the selected group's members, OR (when an event occurrence is selected
  // instead) that occurrence's attendees. Directory/export/report actions should work off this
  // regardless of which right-side panel is active.
  // overrideIds: used by drag-to-Directory/Export, where the dropped ids must apply immediately
  // (the matching selectedPersonRowIds update won't be visible in reactData until the next render).
  function getVisibleRawPeopleList(overrideIds = null) {
    const rowSelection = overrideIds || reactData.selectedPersonRowIds || [];

    if (reactData.selectedEventOccurrence) {
      const filtered = eventAttendeeDisplayRows.filter((a) => ((rowSelection.length === 0) || rowSelection.includes(a.person_id)));
      return {
        ids: filtered.map((a) => a.person_id),
        lookup: Object.fromEntries(filtered.map((a) => [a.person_id, a])),
        baseName: reactData.selectedEventOccurrence.description || 'event'
      };
    }

    // Mirror exactly what's rendered on the right side - base rows plus their indented (tier 2)
    // extras - however that list was derived (plain selection, filtered, or ctrl-click narrowed).
    // Tier-3 placeholder owner rows are excluded - they exist only as context for a surviving
    // extra beneath them and were never really part of the current selection.
    const visibleRows = personListDisplayRows.filter((row) => !row.isPhantomOwner
      && ((rowSelection.length === 0) || rowSelection.includes(row.person_id)));

    const visibleMemberIds = [...new Set(visibleRows.map((row) => row.person_id))];
    const lookup = {};
    for (const row of visibleRows) {
      if (lookup[row.person_id]) { continue; }
      lookup[row.person_id] = row.isExtra
        ? { person_id: row.person_id, name: { first: row.first, last: row.last }, display_name: row.display_name }
        : reactData.selectedGroupMembers?.[row.person_id];
    }
    return {
      ids: visibleMemberIds,
      lookup,
      baseName: reactData.selectedGroupRec?.group_name || reactData.selectedGroup_id || 'group'
    };
  }

  async function openFieldPicker(overrideIds = null) {
    const { ids: visibleMemberIds } = getVisibleRawPeopleList(overrideIds);

    if (visibleMemberIds.length === 0) {
      updateReactData({
        alert: {
          severity: 'info',
          title: 'No people to export',
          message: 'There are no people in the current list to export.'
        }
      }, true);
      return;
    }

    updateReactData({
      showFieldPicker: true,
      loadingExportFields: true,
    }, true);

    const [
      { exportFieldOptions, },
      savedReports
    ] = await Promise.all([
      getExportFieldPickerData({
        sessionId: state?.session?.user_id,
        clientId: pSession?.client_id,
        exportScope: 'group_management',
        excludeFieldKeys: ['person_id', 'id', 'user_id', 'name', 'first_name', 'last_name', 'full_name', 'display_name', 'person_name'],
        logLabel: 'group csv export'
      }),
      listSavedReports({
        clientId: pSession?.client_id,
        exportScope: 'people_list_shared'
      })
    ]);

    updateReactData({
      loadingExportFields: false,
      exportFieldOptions,
      selectedExportFieldNames: [],
      savedReports,
      selectedReportId: null,
      reportNameInput: '',
      hasUnsavedSelections: false,
      showDownloadConfirm: null
    }, true);
  }

  function getVisiblePeopleForDirectory(overrideIds = null) {
    const { ids: visibleMemberIds } = getVisibleRawPeopleList(overrideIds);

    // When explicit group IDs were requested (directoryGroupIds), bypass the accessList.list
    // filter — return raw person_id strings so GroupPhotoDirectory fetches any missing records
    // from the DB directly, showing the full group regardless of the viewer's authorization.
    if (directoryGroupIds && directoryGroupIds.length > 0) {
      return visibleMemberIds;
    }

    // Event attendees aren't guaranteed to be in the viewer's own accessList (e.g. cross-group
    // signups) — pass raw person_id strings and let GroupPhotoDirectory fetch missing records.
    // Same for an uploaded spreadsheet list (which may include accounts created moments ago).
    if (reactData.selectedEventOccurrence || reactData.selectedGroupRec?.upload) {
      return visibleMemberIds;
    }

    return state.accessList[state.session.client_id].list
      .filter((personKey) => visibleMemberIds.includes(personKey.person_id));
  }

  function openPhotoDirectory(overrideIds = null) {
    const visiblePeople = getVisiblePeopleForDirectory(overrideIds);
    if (visiblePeople.length === 0) {
      updateReactData({
        alert: {
          severity: 'info',
          title: 'No people to display',
          message: 'There are no people in the current list for the photo directory.'
        }
      }, true);
      return;
    }

    updateReactData({
      showPhotoDirectory: true,
      photoDirectoryPeople: visiblePeople
    }, true);
  }

  function toggleExportFieldSelection(field_name) {
    const selectedExportFieldNames = reactData.selectedExportFieldNames.includes(field_name)
      ? reactData.selectedExportFieldNames.filter((this_field) => this_field !== field_name)
      : [...reactData.selectedExportFieldNames, field_name];
    updateReactData({
      selectedExportFieldNames,
      hasUnsavedSelections: true
    }, true);
  }

  function moveSelectedExportField(fromIndex, toIndex) {
    if (fromIndex === toIndex) {
      return;
    }

    const selectedFields = [...reactData.selectedExportFieldNames];
    if (
      fromIndex < 0
      || toIndex < 0
      || fromIndex >= selectedFields.length
      || toIndex >= selectedFields.length
    ) {
      return;
    }

    const [movedField] = selectedFields.splice(fromIndex, 1);
    selectedFields.splice(toIndex, 0, movedField);
    updateReactData({
      selectedExportFieldNames: selectedFields,
      hasUnsavedSelections: true
    }, true);
  }

  function handleSelectedFieldDrop(event, toIndex) {
    event.preventDefault();
    const fromIndexRaw = event.dataTransfer.getData('selectedExportFieldIndex');
    const fromIndex = Number(fromIndexRaw);
    setSelectedFieldDropTargetIndex(null);
    setSelectedFieldDragIndex(null);
    if (!Number.isInteger(fromIndex)) {
      return;
    }
    moveSelectedExportField(fromIndex, toIndex);
  }

  async function downloadCurrentPeopleListCsv() {
    try {
      const exportData = await buildCurrentPeopleListExportData();
      if (!exportData) {
        return false;
      }

      const {
        header,
        rows,
        safeGroupName
      } = exportData;

      const fileName = `${safeGroupName || 'group'}_people_list.csv`;

      downloadRowsAsCsv({ header, rows, fileName });
      await saveExportFieldSelections({
        sessionId: state?.session?.user_id,
        clientId: pSession?.client_id,
        exportScope: 'group_management',
        selectedFieldNames: reactData.selectedExportFieldNames || [],
        logLabel: 'group export selections'
      });
      return true;
    }
    finally {
      updateReactData({
        exportInProgress: false,
        exportProgressCurrent: 0,
        exportProgressTotal: 0,
        exportProgressLabel: ''
      }, true);
    }
  }

  async function downloadCurrentPeopleListXlsx() {
    try {
      const exportData = await buildCurrentPeopleListExportData({ arraySeparator: '\n' });
      if (!exportData) {
        return false;
      }

      const {
        header,
        rows,
        safeGroupName
      } = exportData;

      const fileName = `${safeGroupName || 'group'}_people_list.xlsx`;
      downloadRowsAsXlsx({
        header,
        rows,
        fileName,
        hiddenHeaderLabels: ['ID', 'First Name', 'Last Name']
      });
      await saveExportFieldSelections({
        sessionId: state?.session?.user_id,
        clientId: pSession?.client_id,
        exportScope: 'group_management',
        selectedFieldNames: reactData.selectedExportFieldNames || [],
        logLabel: 'group export selections'
      });
      return true;
    }
    finally {
      updateReactData({
        exportInProgress: false,
        exportProgressCurrent: 0,
        exportProgressTotal: 0,
        exportProgressLabel: ''
      }, true);
    }
  }

  async function downloadCurrentPeopleListPdf(resolvedPromptValues = {}) {
    const selectedFieldObjects = reactData.exportFieldOptions.filter(
      f => reactData.selectedExportFieldNames.includes(f.field_key));
    const promptSpecs = collectPromptSpecs(selectedFieldObjects);
    if (promptSpecs.length > 0 && Object.keys(resolvedPromptValues).length === 0) {
      updateReactData({ showExportFilterPrompt: true, exportFilterPromptSpecs: promptSpecs }, true);
      return null;
    }
    try {
      const exportData = await buildCurrentPeopleListExportData({ arraySeparator: '\n', preserveGroupedRaw: true });
      if (!exportData) {
        return false;
      }

      const {
        header,
        rows,
        safeGroupName,
        selectedFieldOptions
      } = exportData;

      const fieldMeta = selectedFieldOptions.map(opt => ({
        value_type: opt.value_type,
        filters: opt.filters,
        category: opt.category,
        pdf_data_group: opt.pdf_data_group,
        table_info: opt.table_info,
        ignore_section: opt.ignore_section,
      }));
      const fileName = `${safeGroupName || 'group'}_people_list.pdf`;
      await downloadRowsAsPdf({
        header,
        rows,
        fileName,
        personIdColIndex: 0,
        personNameColIndex: 3,
        identityColCount: 4,
        fieldMeta,
        resolvedPromptValues,
      });
      await saveExportFieldSelections({
        sessionId: state?.session?.user_id,
        clientId: pSession?.client_id,
        exportScope: 'group_management',
        selectedFieldNames: reactData.selectedExportFieldNames || [],
        logLabel: 'group export selections'
      });
      return true;
    }
    finally {
      updateReactData({
        exportInProgress: false,
        exportProgressCurrent: 0,
        exportProgressTotal: 0,
        exportProgressLabel: ''
      }, true);
    }
  }

  async function buildCurrentPeopleListExportData(options = {}) {
    const arraySeparator = (typeof options?.arraySeparator === 'string') ? options.arraySeparator : '; ';
    const preserveGroupedRaw = !!options?.preserveGroupedRaw;
    const { ids: visibleMemberIds, lookup: peopleLookup, baseName } = getVisibleRawPeopleList();

    if (visibleMemberIds.length === 0) {
      updateReactData({
        alert: {
          severity: 'info',
          title: 'No people to export',
          message: 'There are no people in the current list to export.'
        }
      }, true);
      return false;
    }

    const selectedFieldOptions = reactData.selectedExportFieldNames
      .map(key => reactData.exportFieldOptions.find(opt => opt.field_key === key))
      .filter(Boolean);

    const selectedFieldKeys = selectedFieldOptions.map((fieldRec) => fieldRec.field_key);

    const header = [
      'ID',
      'First Name',
      'Last Name',
      'Full Name',
      ...selectedFieldOptions.map((fieldRec) => fieldRec.description)
    ];

    const rows = visibleMemberIds.map((this_person) => {
      const personRec = peopleLookup?.[this_person] || {};
      const person_id = personRec.person_id || this_person || '';
      const firstName = (personRec.name?.first || '').trim();
      const lastName = (personRec.name?.last || '').trim();
      const fullName = `${firstName} ${lastName}`.trim();
      return [person_id, firstName, lastName, fullName];
    });

    if (selectedFieldKeys.length > 0) {
      const progressTotal = rows.length;
      updateReactData({
        exportInProgress: true,
        exportProgressCurrent: 0,
        exportProgressTotal: progressTotal,
        exportProgressLabel: 'Preparing your report data...'
      }, true);

      const personIds = rows.map((rowObj) => rowObj[0]);
      const resolvedByPersonId = await resolveSelectedFieldValuesForPeople({
        clientId: pSession.client_id,
        personIds,
        selectedFieldKeys,
        selectedFieldOptions,
        arraySeparator,
        preserveGroupedRaw,
        onProgress: ({ completedCount, totalCount }) => {
          updateReactData({
            exportProgressCurrent: completedCount,
            exportProgressTotal: totalCount,
            exportProgressLabel: 'Preparing your report data...'
          }, true);
        }
      });

      rows.forEach((rowObj, rowIndex) => {
        const personId = rowObj[0];
        const selectedFieldValues = resolvedByPersonId[personId] || selectedFieldKeys.map(() => '');
        rows[rowIndex] = [rowObj[0], rowObj[1], rowObj[2], rowObj[3], ...selectedFieldValues];
      });
    } else {
      rows.forEach((rowObj, rowIndex) => {
        rows[rowIndex] = [rowObj[0], rowObj[1], rowObj[2], rowObj[3]];
      });
    }

    const safeGroupName = sanitizeExportBaseName(baseName, 'group');

    return {
      header,
      rows,
      safeGroupName,
      selectedFieldOptions
    };
  }

  const OKtoShow = (this_person) => {
    if (!reactData.lower_people_filter) { return true; }

    const person = reactData.selectedGroupMembers[this_person];
    if (!person) { return false; }
    const allValues = Object.values(person).flatMap(value =>
      (typeof value === 'object' && value !== null) ? Object.values(value) : value
    );
    const searchString = allValues.filter(v => v != null).join(' ').toLowerCase();

    return searchString.includes(reactData.lower_people_filter);
  };

  // groups real group members with their linked family/caregiver entries indented immediately beneath
  // them (each alphabetized within its own tier), instead of merging everyone into one flat A-Z list
  function buildDisplayRows() {
    const baseIds = (reactData.lower_people_filter
      ? reactData.sortedGroupMembers?.filter(p => OKtoShow(p))
      : reactData.sortedGroupMembers
    )?.filter(p => !!reactData.selectedGroupMembers[p]) || [];

    const baseRows = baseIds.map(person_id => ({
      person_id,
      first: (reactData.selectedGroupMembers[person_id].name.first || '').trim(),
      last: (reactData.selectedGroupMembers[person_id].name.last || '').trim(),
      isExtra: false
    }));

    // "present" = still actually part of the current selection (survived any ctrl-click intersection),
    // as opposed to merely passing (or failing) the text filter
    const presentBaseIdSet = new Set(Object.keys(reactData.selectedGroupMembers || {}));
    const visibleBaseIdSet = new Set(baseIds);

    const sortRowsAlpha = (rows) => rows.sort((a, b) => {
      if (state.session.client_style.sort_order === 'last_first') {
        if (a.last === b.last) { return (a.first > b.first) ? 1 : -1; }
        return (a.last > b.last) ? 1 : -1;
      }
      if (a.first === b.first) { return (a.last > b.last) ? 1 : -1; }
      return (a.first > b.first) ? 1 : -1;
    });

    // group extras by each linked owner - an extra linked to multiple selected people is
    // intentionally duplicated once under each owner (see repo notes), not shown just once
    const extrasByOwner = new Map();
    for (const this_extra of (reactData.extraPeople || [])) {
      const linkedIds = this_extra.linkedPersonIds || [];
      // orphaned: every owner this extra is linked to has been narrowed out of the current
      // selection entirely (e.g. by a ctrl-click intersection) - text filtering shouldn't hide
      // it in that case, since it's not the text filter that excluded it
      const isOrphaned = linkedIds.length > 0 && linkedIds.every(pid => !presentBaseIdSet.has(pid));
      const passesFilter = !reactData.lower_people_filter || isOrphaned || linkedIds.some(pid => visibleBaseIdSet.has(pid));
      if (!passesFilter) { continue; }
      const [first, ...rest] = (this_extra.display_name || '').split(' ');
      for (const owner_id of linkedIds) {
        if (!extrasByOwner.has(owner_id)) { extrasByOwner.set(owner_id, []); }
        extrasByOwner.get(owner_id).push({
          person_id: this_extra.person_id,
          first: first || this_extra.display_name,
          last: rest.join(' '),
          display_name: this_extra.display_name,
          isExtra: true,
          kind: this_extra.kind
        });
      }
    }
    for (const rows of extrasByOwner.values()) { sortRowsAlpha(rows); }

    sortRowsAlpha(baseRows);
    const combinedRows = [];
    const seenOwners = new Set();
    for (const row of baseRows) {
      combinedRows.push(row);
      seenOwners.add(row.person_id);
      combinedRows.push(...(extrasByOwner.get(row.person_id) || []));
    }

    // owners narrowed out of the selection but still referenced by a surviving extra get a
    // translucent, display-only placeholder row so the indented extra beneath still has an anchor
    const phantomRows = [...extrasByOwner.keys()]
      .filter(owner_id => !seenOwners.has(owner_id))
      .map(owner_id => {
        const display_name = resolveDisplayName(owner_id);
        const [first, ...rest] = (display_name || '').split(' ');
        return {
          person_id: owner_id,
          first: first || display_name,
          last: rest.join(' '),
          display_name,
          isExtra: false,
          isPhantomOwner: true
        };
      });
    sortRowsAlpha(phantomRows);
    for (const row of phantomRows) {
      combinedRows.push(row);
      combinedRows.push(...(extrasByOwner.get(row.person_id) || []));
    }

    return combinedRows;
  }

  // Ctrl/Cmd-click toggles one row; Shift-click selects the range since the last ctrl/shift click.
  // Returns true when the click was consumed as a selection action (caller should skip its normal
  // click behavior, e.g. opening the person's maintenance dialog).
  function handlePersonRowSelectClick(e, this_row, rowIndex, displayRows) {
    if (e.shiftKey) {
      const anchor = personRowShiftAnchorRef.current ?? rowIndex;
      const [from, to] = (anchor <= rowIndex) ? [anchor, rowIndex] : [rowIndex, anchor];
      const rangeIds = displayRows.slice(from, to + 1).map((r) => r.person_id);
      updateReactData({ selectedPersonRowIds: Array.from(new Set(rangeIds)) }, true);
      return true;
    }
    if (e.ctrlKey || e.metaKey) {
      personRowShiftAnchorRef.current = rowIndex;
      const current = reactData.selectedPersonRowIds || [];
      const next = current.includes(this_row.person_id)
        ? current.filter((id) => (id !== this_row.person_id))
        : [...current, this_row.person_id];
      updateReactData({ selectedPersonRowIds: next }, true);
      return true;
    }
    return false;
  }

  // Shared delete-execution (DB delete + local/session state cleanup) - used by both the
  // drag-to-trash drop handler and the inline leaf-row trash icon. Callers are responsible for
  // running whatever checks (authorization, children, members) are appropriate first.
  const executeDeleteGroup = async (group_id, group_name) => {
    delete groupsManagedObject[group_id];
    await dbClient
      .delete({
        Key: {
          client_id: pSession.client_id,
          group_id
        },
        TableName: "Groups",
      })
      .promise()
      .catch(error => {
        console.log(`caught error deleting Group; error is: `, error);
      });
    let reactUpdObj = {
      alert: {
        severity: 'success',
        title: `${group_name} removed`,
        message: `${group_name} was successfully removed.`
      }
    };
    delete state.groups.publicGroups[group_id];
    delete state.groups.privateGroups[group_id];
    dispatch({ type: SET_GROUPS, payload: Object.assign({}, state.groups) });
    if ((reactData.selectedGroupIds || []).includes(group_id)) {
      const newIds = (reactData.selectedGroupIds || []).filter(id => id !== group_id);
      const newMembersPerGroup = { ...(reactData.selectedGroupMembersPerGroup || {}) };
      delete newMembersPerGroup[group_id];
      // Also prune ancestors that no longer have all their descendants selected
      const toPrune = newIds.filter(id =>
        getDescendants(id).some(d => groupsManagedObject[d] && !newIds.includes(d))
      );
      for (const id of toPrune) { delete newMembersPerGroup[id]; }
      const prunedIds = newIds.filter(id => !toPrune.includes(id));
      const newGroupMembers = {};
      for (const id of prunedIds) { Object.assign(newGroupMembers, newMembersPerGroup[id] || {}); }
      const titledIds = prunedIds.filter(id => Object.keys(newMembersPerGroup[id] || {}).length > 0);
      const titleSource = titledIds.length > 0 ? titledIds : prunedIds;
      const singleGroup = titleSource.length === 1;
      reactUpdObj.selectedGroupIds = prunedIds;
      reactUpdObj.selectedGroupMembersPerGroup = newMembersPerGroup;
      reactUpdObj.selectedGroup_id = singleGroup ? titleSource[0] : null;
      reactUpdObj.selectedGroupRec = prunedIds.length === 0
        ? false
        : singleGroup
          ? groupsManagedObject[titleSource[0]]
          : { group_id: null, group_name: 'Multiple Groups', multi: true };
      reactUpdObj.selectedGroupMembers = Object.keys(newGroupMembers).length > 0 ? newGroupMembers : false;
      reactUpdObj.sortedGroupMembers = sortGroupMembers(newGroupMembers);
      reactUpdObj.showFamilyMembers = false;
      reactUpdObj.showPrimaryCaregivers = false;
    }
    updateReactData(reactUpdObj, true);
  };

  // removeMember() only cleans up orphaned ANCESTOR memberships, not descendants - a person removed
  // from a parent group stays actively enrolled in any descendant group they were separately added
  // to, silently defeating the removal. Returns the subset of group_id's descendants they're still
  // actively (live, not cached) a member of, so the caller can warn/offer to remove those too.
  const findActiveDescendantMemberships = async (person_id, group_id) => {
    const descendants = getDescendants(group_id);
    if (descendants.length === 0) { return []; }
    const activeGroups = await getPersonGroups(person_id, pSession.client_id);
    return descendants.filter(d => activeGroups.includes(d));
  };

  const handleDrop_removePerson = async (ev) => {
    ev.preventDefault();
    let draggedFrom = JSON.parse(ev.dataTransfer.getData('id'));
    console.log(draggedFrom);
    if (draggedFrom.hasOwnProperty('personGroup')) {
      if (!draggedFrom.personGroup) {
        updateReactData({
          alert: {
            severity: 'info',
            title: 'Nothing to remove from',
            message: (reactData.selectedGroupRec?.upload
              ? 'These names came from an uploaded spreadsheet, not a single group.'
              : 'These names come from more than one group.') + '  Select a single group to remove people from it.'
          }
        }, true);
        return;
      }
      if (draggedBulk(draggedFrom)) {
        await startBulkGroupOp('remove', draggedFrom, null);
        return;
      }
      const conflictGroupIds = await findActiveDescendantMemberships(draggedFrom.personObj.person_id, draggedFrom.personGroup);
      if (conflictGroupIds.length > 0) {
        setRemoveConflict({ draggedFrom, conflictGroupIds, action: 'remove' });
        return;
      }
      await executeRemovePersonFromGroup(draggedFrom);
    }
    else if (draggedFrom.hasOwnProperty('groupObj')) {
      if (!(await guardGroupAuthorization(draggedFrom.groupObj.group_id))) { return; }
      const childCount = getDescendants(draggedFrom.groupObj.group_id).length;
      if (Object.keys(reactData.selectedGroupMembers).length > 0) {
        updateReactData({
          alert: {
            severity: 'error',
            title: `${draggedFrom.groupObj.group_name} has members`,
            message: `${draggedFrom.groupObj.group_name} has ${Object.keys(reactData.selectedGroupMembers).length} member${(Object.keys(reactData.selectedGroupMembers).length > 1) ? 's' : ''}.  You can't remove this group unless it is empty.`
          }
        }, true);
      }
      else if (childCount > 0) {
        updateReactData({
          alert: {
            severity: 'error',
            title: `${draggedFrom.groupObj.group_name} has sub-groups`,
            message: `${draggedFrom.groupObj.group_name} has ${childCount} sub-group${(childCount > 1) ? 's' : ''}.  Move or delete them first, then delete this group.`
          }
        }, true);
      }
      else {
        await executeDeleteGroup(draggedFrom.groupObj.group_id, draggedFrom.groupObj.group_name);
      }
    };
  };

  // Live existence check against PeopleGroups (status-index) - only need to know whether ANY
  // active member row exists, not who they are, so Limit:1 keeps this cheap (same pattern as
  // GroupHierarchySection.js's checkGroupHasMembers).
  const checkGroupHasMembers = async (group_id) => {
    const cgid = `${pSession.client_id}~${group_id}`;
    const result = await dbClient
      .query({
        TableName: 'PeopleGroups',
        IndexName: 'status-index',
        KeyConditionExpression: 'client_group_id = :cgid AND membership_status = :active',
        ExpressionAttributeValues: { ':cgid': cgid, ':active': 'active' },
        Limit: 1
      })
      .promise()
      .catch((error) => { cl({ 'GroupControl: membership check failed': error }); return null; });
    return ((result?.Items?.length || 0) > 0);
  };

  // Inline leaf-row trash icon entry point. The icon itself is only rendered for childless rows
  // (cheap, local hasChildren check), but "empty" is verified live here at click-time rather than
  // precomputed for every row - avoids a membership query per row on every render.
  const requestDeleteGroup = async (group_id) => {
    if (!(await guardGroupAuthorization(group_id))) { return; }
    const groupName = groupsManagedObject[group_id]?.group_name;
    const childCount = getDescendants(group_id).length;
    if (childCount > 0) {
      updateReactData({
        alert: {
          severity: 'error',
          title: `${groupName} has sub-groups`,
          message: `${groupName} has ${childCount} sub-group${(childCount > 1) ? 's' : ''}.  Move or delete them first, then delete this group.`
        }
      }, true);
      return;
    }
    const hasMembers = await checkGroupHasMembers(group_id);
    if (hasMembers) {
      updateReactData({
        alert: {
          severity: 'error',
          title: `${groupName} has members`,
          message: `You can't remove this group unless it is empty.  Reassign or remove its members first.`
        }
      }, true);
      return;
    }
    setDeleteGroupConfirmTarget(group_id);
  };

  const myParent = (this_group) => {
    let groupInfo = state.groups.adminHierarchy.find(g => { return g.id === this_group; });
    if (groupInfo && groupInfo.belongs_to && (!groupInfo.belongs_to.toLowerCase().includes('_top_'))) {
      return groupInfo.belongs_to;
    }
    else {
      return false;
    }
  };

  // Returns all descendant group IDs (children, grandchildren, etc.) that are in groupsManagedObject.
  const getDescendants = (groupId) => {
    const result = [];
    const queue = [...(state.groups.parent_of?.[groupId] || [])];
    while (queue.length > 0) {
      const id = queue.shift();
      if (groupsManagedObject[id]) {
        result.push(id);
        queue.push(...(state.groups.parent_of?.[id] || []));
      }
    }
    return result;
  };

  // True for global admin-class accounts, or if the current person is (or climbs up to) a
  // 'responsible' role for this group — getRole() already walks the belongs_to chain upward.
  const isAuthorizedForGroup = async (group_id) => {
    if (pSession?.adminAccount || reactData.administrative_account) { return true; }
    const role = await getRole(group_id, state.session.person_id || state.session.patient_id);
    return role === 'responsible';
  };

  // Pops the standard "not authorized" alert and returns false when the check fails.
  const guardGroupAuthorization = async (group_id) => {
    if (await isAuthorizedForGroup(group_id)) { return true; }
    updateReactData({
      alert: {
        severity: 'error',
        title: 'Not Authorized',
        message: `You are not authorized to edit ${groupsManagedObject[group_id]?.group_name || group_id}`
      }
    }, true);
    return false;
  };

  // Admin Mode "Add group" - writes immediately (no staged/deferred save step here, unlike
  // GroupHierarchySection's groupsToAdd pattern). Inserts the new group right after its parent
  // in groupsManagedObject (a prop, mutated in place) so the contiguous level ordering the rest
  // of this component relies on (hasChildren, expand/collapse, indentation) stays correct.
  // parentGroupId === '__PUBLIC_GROUPS__' is the special-case: tapping the add icon on that
  // placeholder header creates a new top-level PUBLIC group instead of a child of a real group.
  async function saveNewChildGroup(parentGroupId, parentListIndex) {
    const trimmedName = (addGroupName || '').trim();
    if (!trimmedName) { return; }

    const isPublicGroupAdd = (parentGroupId === '__PUBLIC_GROUPS__');
    let newGroupID;
    let newGroupEntry;
    let newLevel;

    if (isPublicGroupAdd) {
      newGroupID = await createNewGroup({
        client_id: pSession.client_id,
        group_name: trimmedName,
        adminList: pSession.patient_id,
        memberList: []
      });
      newGroupEntry = {
        group_name: trimmedName,
        group_type: 'public',
        group_id: newGroupID,
        role: 'responsible',
        level: 2
      };
    }
    else {
      const parentRec = await dbClient.get({ TableName: 'Groups', Key: { client_id: pSession.client_id, group_id: parentGroupId } }).promise().catch(() => null);
      newGroupID = await createNewGroup({
        client_id: pSession.client_id,
        group_name: trimmedName,
        madeFromGroup: parentRec?.Item || { group_id: parentGroupId },
        adminList: pSession.patient_id,
        memberList: []
      });

      newLevel = groupsManagedObject[parentGroupId].level + 1;
      newGroupEntry = {
        group_name: trimmedName,
        group_type: 'admin',
        group_id: newGroupID,
        role: 'responsible',
        level: newLevel
      };
    }

    const orderedKeys = Object.keys(groupsManagedObject);
    const insertAt = parentListIndex + 1;
    const rebuilt = {};
    orderedKeys.slice(0, insertAt).forEach((k) => { rebuilt[k] = groupsManagedObject[k]; });
    rebuilt[newGroupID] = newGroupEntry;
    orderedKeys.slice(insertAt).forEach((k) => { rebuilt[k] = groupsManagedObject[k]; });
    orderedKeys.forEach((k) => { delete groupsManagedObject[k]; });
    Object.assign(groupsManagedObject, rebuilt);

    // levelHidden is positionally indexed to match groupsManagedObject's key order - splice in
    // a visible (false) slot for the new row so every later row's collapse state stays aligned.
    // levelHidden is normally sparse (shorter than insertAt), and .splice() silently clamps its
    // start index to the array's current length rather than extending it - pad first so the
    // insert lands at the exact intended index instead of being misplaced at the array's end.
    const newLevelHidden = [...reactData.levelHidden];
    while (newLevelHidden.length < insertAt) { newLevelHidden.push(undefined); }
    newLevelHidden.splice(insertAt, 0, false);
    _savedLevelHidden = newLevelHidden;

    // Keep state.groups in sync so getDescendants/myParent see the new group immediately.
    // Public groups live in state.groups.publicGroups, not the adminHierarchy/parent_of tree.
    dispatch({
      type: SET_GROUPS,
      payload: isPublicGroupAdd
        ? {
          ...state.groups,
          publicGroups: {
            ...(state.groups.publicGroups || {}),
            [newGroupID]: { group_name: trimmedName, group_id: newGroupID, role: 'responsible' }
          }
        }
        : {
          ...state.groups,
          adminHierarchy: [...(state.groups.adminHierarchy || []), { id: newGroupID, belongs_to: parentGroupId, level: newLevel, name: trimmedName }],
          parent_of: {
            ...(state.groups.parent_of || {}),
            [parentGroupId]: [...(state.groups.parent_of?.[parentGroupId] || []), newGroupID],
            [newGroupID]: []
          }
        }
    });

    // Leave addGroupTarget set to this same parent so the row stays open for adding another
    // sibling - only the X icon closes it.
    setAddGroupName("");
    setAddGroupRowSeed((seed) => seed + 1);
    // Bumping groupListRefreshKey forces the group list to fully remount so the newly inserted
    // group is guaranteed to show immediately, rather than relying on in-place diffing.
    updateReactData({ levelHidden: newLevelHidden, groupListRefreshKey: reactData.groupListRefreshKey + 1, updatesMade: true }, true);
  }

  // Move destination picker is scoped to groups the user is authorized to manage. Every admin-type
  // groupsManagedObject entry already carries a role computed via getRole() (see ShowGroup.js's
  // prepareGroupObject), so this is a synchronous check - no extra DB round trip needed per row.
  const isMoveDestinationAuthorized = (group_id) => {
    return !!(pSession?.adminAccount || reactData.administrative_account || groupsManagedObject[group_id]?.role === 'responsible');
  };

  // Re-parents sourceId under newParentId - admin hierarchy only (no public/private groups).
  // Writes immediately, matching this file's Add-group behavior (unlike GroupHierarchySection's
  // staged groupsToReparent pattern).
  async function performMoveGroup(sourceId, newParentId) {
    if ((newParentId === sourceId) || getDescendants(sourceId).includes(newParentId)) {
      updateReactData({
        alert: {
          severity: 'warning',
          title: 'Circular Reference',
          message: `A group can't be moved to become its own descendant.`
        }
      }, true);
      return;
    }

    const orderedKeys = Object.keys(groupsManagedObject);
    const sourceIdx = orderedKeys.indexOf(sourceId);
    const sourceLevel = groupsManagedObject[sourceId].level;
    const subtreeIds = [sourceId];
    for (let i = sourceIdx + 1; i < orderedKeys.length; i++) {
      if (groupsManagedObject[orderedKeys[i]].level <= sourceLevel) { break; }
      subtreeIds.push(orderedKeys[i]);
    }

    const newParentLevel = groupsManagedObject[newParentId].level;
    const levelDiff = (newParentLevel + 1) - sourceLevel;

    // admin_list is checked per-group only and never inherited from an ancestor (see AVAGroups.js),
    // so the new parent's admins need to be unioned onto the moved group and every descendant, or
    // they'd lose access to what they now structurally own. Additive only - never removes an admin.
    const [, newParentRec] = await Promise.all([
      dbClient.update({
        TableName: 'Groups',
        Key: { client_id: pSession.client_id, group_id: sourceId },
        UpdateExpression: 'set #b = :b',
        ExpressionAttributeNames: { '#b': 'belongs_to' },
        ExpressionAttributeValues: { ':b': newParentId }
      }).promise().catch((error) => { cl({ 'Error updating Group belongs_to for move': error }); }),
      dbClient.get({ TableName: 'Groups', Key: { client_id: pSession.client_id, group_id: newParentId } }).promise().catch(() => null)
    ]);
    const newParentAdminList = newParentRec?.Item?.admin_list || [];
    if (newParentAdminList.length > 0) {
      await Promise.all(subtreeIds.map(async (id) => {
        const rec = await dbClient.get({ TableName: 'Groups', Key: { client_id: pSession.client_id, group_id: id } }).promise().catch(() => null);
        const existingAdminList = rec?.Item?.admin_list || [];
        const unionedAdminList = Array.from(new Set([...existingAdminList, ...newParentAdminList]));
        if (unionedAdminList.length === existingAdminList.length) { return; }
        await dbClient.update({
          TableName: 'Groups',
          Key: { client_id: pSession.client_id, group_id: id },
          UpdateExpression: 'set admin_list = :a',
          ExpressionAttributeValues: { ':a': unionedAdminList }
        }).promise().catch((error) => { cl({ 'Error unioning admin_list during move': error }); });
      }));
    }

    subtreeIds.forEach((id) => { groupsManagedObject[id].level += levelDiff; });

    // Remove the contiguous subtree block from its old position, then reinsert it right after
    // newParentId's own last existing descendant.
    const beforeIds = orderedKeys.slice(0, sourceIdx);
    const afterIds = orderedKeys.slice(sourceIdx + subtreeIds.length);
    const remainingIds = [...beforeIds, ...afterIds];

    const newParentIdx = remainingIds.indexOf(newParentId);
    let insertAfterIdx = newParentIdx;
    for (let i = newParentIdx + 1; i < remainingIds.length; i++) {
      if (groupsManagedObject[remainingIds[i]].level <= newParentLevel) { break; }
      insertAfterIdx = i;
    }
    const insertAt = insertAfterIdx + 1;

    const newOrderedKeys = [...remainingIds.slice(0, insertAt), ...subtreeIds, ...remainingIds.slice(insertAt)];
    const rebuilt = {};
    newOrderedKeys.forEach((k) => { rebuilt[k] = groupsManagedObject[k]; });
    orderedKeys.forEach((k) => { delete groupsManagedObject[k]; });
    Object.assign(groupsManagedObject, rebuilt);

    // levelHidden padding-before-splice (see saveNewChildGroup) applies to BOTH the removal and
    // the reinsertion here, since it's positionally indexed to groupsManagedObject's key order.
    const newLevelHidden = [...reactData.levelHidden];
    while (newLevelHidden.length < sourceIdx + subtreeIds.length) { newLevelHidden.push(undefined); }
    const movedLevelHiddenSlice = newLevelHidden.splice(sourceIdx, subtreeIds.length);
    while (newLevelHidden.length < insertAt) { newLevelHidden.push(undefined); }
    newLevelHidden.splice(insertAt, 0, ...movedLevelHiddenSlice);
    _savedLevelHidden = newLevelHidden;

    const oldParentId = myParent(sourceId);
    const newAdminHierarchy = state.groups.adminHierarchy.map((h) => ((h.id === sourceId) ? { ...h, belongs_to: newParentId } : h));
    const newParentOf = { ...state.groups.parent_of };
    if (oldParentId) {
      newParentOf[oldParentId] = (newParentOf[oldParentId] || []).filter((id) => (id !== sourceId));
    }
    newParentOf[newParentId] = [...(newParentOf[newParentId] || []), sourceId];

    dispatch({
      type: SET_GROUPS,
      payload: { ...state.groups, adminHierarchy: newAdminHierarchy, parent_of: newParentOf }
    });

    const movedGroupName = groupsManagedObject[sourceId]?.group_name;
    const newParentName = groupsManagedObject[newParentId]?.group_name;
    setMoveGroupSource(null);
    setMoveGroupCandidate(null);
    setMoveGroupFilter("");
    setMoveGroupExpanded(new Set());
    updateReactData({
      levelHidden: newLevelHidden,
      groupListRefreshKey: reactData.groupListRefreshKey + 1,
      updatesMade: true,
      alert: {
        severity: 'success',
        title: 'Group moved',
        message: `"${movedGroupName}" was moved under "${newParentName}".`
      }
    }, true);
  }

  // Duplicates sourceId and its entire subtree as brand-new groups (new group_ids, structure only
  // - no members carried over) under newParentId. Unlike Move, there's no circular-reference risk
  // (the copies are an independent tree), so every authorized candidate row is a valid destination.
  async function performCopyGroup(sourceId, newParentId) {
    const orderedKeys = Object.keys(groupsManagedObject);
    const sourceIdx = orderedKeys.indexOf(sourceId);
    const sourceLevel = groupsManagedObject[sourceId].level;
    const subtreeIds = [sourceId];
    for (let i = sourceIdx + 1; i < orderedKeys.length; i++) {
      if (groupsManagedObject[orderedKeys[i]].level <= sourceLevel) { break; }
      subtreeIds.push(orderedKeys[i]);
    }

    const newParentLevel = groupsManagedObject[newParentId].level;
    const levelDiff = (newParentLevel + 1) - sourceLevel;

    const newParentRec = await dbClient.get({ TableName: 'Groups', Key: { client_id: pSession.client_id, group_id: newParentId } }).promise().catch(() => null);
    const newParentAdminList = newParentRec?.Item?.admin_list || [];

    // Every duplicate's new id is generated up front so descendants can resolve their new
    // parent's id (via idMap) when belongs_to is rewritten in the DB-write pass below.
    const idMap = {};
    subtreeIds.forEach((origId, i) => {
      const origName = groupsManagedObject[origId].group_name || '';
      idMap[origId] = 'group_' + origName.replace(/\s/g, '').substr(0, 5) + '_' + Date.now() + '_' + i;
    });

    const newGroupsEntries = {};
    subtreeIds.forEach((origId) => {
      newGroupsEntries[idMap[origId]] = {
        group_name: groupsManagedObject[origId].group_name,
        group_type: 'admin',
        group_id: idMap[origId],
        role: 'responsible',
        level: groupsManagedObject[origId].level + levelDiff
      };
    });

    await Promise.all(subtreeIds.map(async (origId) => {
      const origRec = await dbClient.get({ TableName: 'Groups', Key: { client_id: pSession.client_id, group_id: origId } }).promise().catch(() => null);
      const origItem = origRec?.Item || {};
      const origParentId = myParent(origId);
      const newBelongsTo = (origId === sourceId) ? newParentId : idMap[origParentId];
      const unionedAdminList = Array.from(new Set([...(origItem.admin_list || []), ...newParentAdminList]));
      await dbClient.put({
        TableName: 'Groups',
        Item: { ...origItem, client_id: pSession.client_id, group_id: idMap[origId], belongs_to: newBelongsTo, admin_list: unionedAdminList }
      }).promise().catch((error) => { cl({ 'Error copying group': error }); });
    }));

    // Insert the new block right after newParentId's own last existing descendant - same
    // placement rule as Move and Add-group.
    const newParentIdx = orderedKeys.indexOf(newParentId);
    let insertAfterIdx = newParentIdx;
    for (let i = newParentIdx + 1; i < orderedKeys.length; i++) {
      if (groupsManagedObject[orderedKeys[i]].level <= newParentLevel) { break; }
      insertAfterIdx = i;
    }
    const insertAt = insertAfterIdx + 1;
    const newOrderedIds = subtreeIds.map((origId) => idMap[origId]);

    const rebuilt = {};
    orderedKeys.slice(0, insertAt).forEach((k) => { rebuilt[k] = groupsManagedObject[k]; });
    newOrderedIds.forEach((k) => { rebuilt[k] = newGroupsEntries[k]; });
    orderedKeys.slice(insertAt).forEach((k) => { rebuilt[k] = groupsManagedObject[k]; });
    orderedKeys.forEach((k) => { delete groupsManagedObject[k]; });
    Object.assign(groupsManagedObject, rebuilt);

    // levelHidden padding-before-splice (see saveNewChildGroup) - insert a visible (false) slot
    // for every newly-added row so later rows' collapse state stays aligned.
    const newLevelHidden = [...reactData.levelHidden];
    while (newLevelHidden.length < insertAt) { newLevelHidden.push(undefined); }
    newLevelHidden.splice(insertAt, 0, ...newOrderedIds.map(() => false));
    _savedLevelHidden = newLevelHidden;

    // Keep state.groups in sync so getDescendants/myParent see the copies immediately.
    const newAdminHierarchyEntries = subtreeIds.map((origId) => ({
      id: idMap[origId],
      belongs_to: (origId === sourceId) ? newParentId : idMap[myParent(origId)],
      level: newGroupsEntries[idMap[origId]].level,
      name: newGroupsEntries[idMap[origId]].group_name
    }));
    const newParentOf = { ...state.groups.parent_of };
    newParentOf[newParentId] = [...(newParentOf[newParentId] || []), idMap[sourceId]];
    subtreeIds.forEach((origId) => {
      newParentOf[idMap[origId]] = (state.groups.parent_of?.[origId] || []).map((childOrigId) => idMap[childOrigId]);
    });

    dispatch({
      type: SET_GROUPS,
      payload: { ...state.groups, adminHierarchy: [...(state.groups.adminHierarchy || []), ...newAdminHierarchyEntries], parent_of: newParentOf }
    });

    const copiedGroupName = groupsManagedObject[idMap[sourceId]]?.group_name;
    const newParentName = groupsManagedObject[newParentId]?.group_name;
    setMoveGroupSource(null);
    setMoveGroupCandidate(null);
    setMoveGroupFilter("");
    setMoveGroupExpanded(new Set());
    updateReactData({
      levelHidden: newLevelHidden,
      groupListRefreshKey: reactData.groupListRefreshKey + 1,
      updatesMade: true,
      alert: {
        severity: 'success',
        title: 'Group copied',
        message: `"${copiedGroupName}" was copied under "${newParentName}".`
      }
    }, true);
  }

  var rowsDisplayed;
  const suppressGroupSelectionUI = !!(preSelectedGroup && preSelectedFunction === 'directory');

  const canDragManage = !!(pSession?.adminAccount || reactData.administrative_account);
  const personListDisplayRows = buildDisplayRows();
  // Directory/export should be enabled whenever anything real (base row or tier-2 extra) is
  // visible - tier-3 placeholder owner rows are context-only and don't count.
  const hasExportablePeople = personListDisplayRows.some((row) => !row.isPhantomOwner);
  // Bold-only, matching how selected groups are shown on the left.
  const personRowSelectedStyle = (person_id) => (reactData.selectedPersonRowIds || []).includes(person_id) ? {
    fontWeight: 'bold',
  } : {};

  // Admin Mode checkboxes drive the same selectedPersonRowIds as ctrl/shift-click; shift-clicking a
  // checkbox selects the range, same as shift-clicking a name.
  const showPersonCheckboxes = !!(reactData.adminMode && canDragManage);
  const renderPersonRowCheckbox = (person_id, rowIndex, displayRows) => (
    <Checkbox
      size='small'
      color='primary'
      checked={(reactData.selectedPersonRowIds || []).includes(person_id)}
      style={{ padding: 0, marginRight: '8px', verticalAlign: 'middle' }}
      inputProps={{ 'aria-label': `select_${person_id}` }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.shiftKey) {
          handlePersonRowSelectClick(e, { person_id }, rowIndex, displayRows);
          return;
        }
        personRowShiftAnchorRef.current = rowIndex;
        const current = reactData.selectedPersonRowIds || [];
        updateReactData({
          selectedPersonRowIds: current.includes(person_id)
            ? current.filter((id) => (id !== person_id))
            : [...current, person_id]
        }, true);
      }}
      onChange={() => { }}
    />
  );
  // A drag that starts on a checked row carries every checked row; an unchecked row drags alone.
  const checkedBulkFor = (person_id, sourceById) => {
    const checked = reactData.selectedPersonRowIds || [];
    if (!checked.includes(person_id)) { return []; }
    return checked.map((id) => sourceById(id)).filter(Boolean);
  };

  // Drop onto the Directory / Export icons: the dropped name(s) become the row selection (so the
  // export's later download step, which re-reads the selection, uses the same people) and the
  // action opens immediately against those ids.
  const handleDrop_peopleOnListAction = (ev, openAction) => {
    ev.preventDefault();
    let draggedFrom;
    try { draggedFrom = JSON.parse(ev.dataTransfer.getData('id')); }
    catch { return; }
    const single = draggedFrom?.personObj || draggedFrom?.attendeeObj;
    const isPersonDrag = ['person', 'eventAttendee'].includes(draggedFrom?.intent) && single?.person_id;
    if (!isPersonDrag) {
      updateReactData({
        alert: { severity: 'error', title: `You can't drop that there!`, message: 'Only names from the list on the right can be dropped here.' }
      }, true);
      return;
    }
    const ids = [...new Set((draggedBulk(draggedFrom) || [single]).map((p) => p.person_id))];
    // No force here: updateReactData's force flips a refresh boolean, and openAction forces again in
    // this same event batch - two flips cancel out and React skips the re-render entirely.
    updateReactData({ selectedPersonRowIds: ids });
    openAction(ids);
  };

  // Events section (left list) - split the flat, already-sorted (ascending) occurrence list into
  // Past (most-recent-first) and Upcoming (soonest-first) once per render.
  const todayNumeric$ = makeDate('today').numeric$;
  const upcomingEventOccurrences = (reactData.eventOccurrences || []).filter((o) => o.occurrence_date >= todayNumeric$);
  const pastEventOccurrences = (reactData.eventOccurrences || []).filter((o) => o.occurrence_date < todayNumeric$).reverse();

  // Same lower_people_filter used by the group roster applies to event attendees, and the same
  // selectedPersonRowIds/handlePersonRowSelectClick machinery drives ctrl/shift row selection here.
  const eventAttendeeDisplayRows = (reactData.selectedEventAttendees || []).filter((attendee) => {
    if (!reactData.lower_people_filter) { return true; }
    const allValues = Object.values(attendee).flatMap((value) =>
      (typeof value === 'object' && value !== null) ? Object.values(value) : value
    );
    return allValues.filter((v) => v != null).join(' ').toLowerCase().includes(reactData.lower_people_filter);
  });

  const classes = useStyles();
  const AVAClass = AVAclasses();

  let user_fontSize = AVADefaults({ fontSize: 'get' });

  async function selectMembers(this_group, { live = true } = {}) {
    let response = {};
    if (!live) {
      // Fast path: filter in-memory from accessList cache
      const memberList = await getMemberList(this_group, state.session.client_id, {
        name_and_search: true,
        state,
      });
      for (const this_member of memberList.peopleList) {
        response[this_member.person_id] = this_member;
      }
      return response;
    }
    // Live path: query PeopleGroups status-index (PK: client_group_id, SK: membership_status)
    // Returns only active members for this group — excludes deleted/inactive accounts at DB level
    const cgid = `${state.session.client_id}~${this_group}`;
    let items = [];
    let lastKey;
    do {
      const params = {
        TableName: 'PeopleGroups',
        IndexName: 'status-index',
        KeyConditionExpression: 'client_group_id = :cgid AND membership_status = :active',
        ExpressionAttributeValues: { ':cgid': cgid, ':active': 'active' },
      };
      if (lastKey) { params.ExclusiveStartKey = lastKey; }
      const result = await dbClient.query(params).promise()
        .catch(err => { cl({ 'selectMembers: PeopleGroups query error': err }); return null; });
      if (result?.Items) {
        items.push(...result.Items);
      }
      lastKey = result?.LastEvaluatedKey;
    } while (lastKey);
    // Resolve person details from accessList cache (avoids a second DB scan)
    const cacheById = {};
    for (const p of (state.accessList?.[state.session.client_id]?.list || [])) {
      cacheById[p.person_id] = p;
    }
    for (const item of items) {
      const pid = item.person_id;
      const cached = cacheById[pid];
      if (cached) {
        response[pid] = {
          person_id: pid,
          name: cached.name ?? { last: `Unknown ${pid}` },
          display_name: cached.display_name ?? item.display_name ?? pid,
          search_data: cached.search_data ?? `${cached.name?.first || ''} ${cached.name?.last || ''}`.trim(),
        };
      } else {
        // Not in cache — parse the "Last, First" display_name stored in PeopleGroups
        const parts = (item.display_name || pid).split(',');
        response[pid] = {
          person_id: pid,
          name: { last: parts[0]?.trim() || pid, first: parts[1]?.trim() || '' },
          display_name: item.display_name || pid,
          search_data: item.display_name || pid,
        };
      }
    }

    // Backfill top-level members from cached People records when legacy or partial
    // data has People.groups set but is missing PeopleGroups rows for __TOP__/ALL.
    const normalizedGroup = (this_group || '').toString().toUpperCase();
    if (normalizedGroup === '__TOP__' || normalizedGroup === 'ALL') {
      // A person may have been deliberately removed (membership_status: 'inactive') without their
      // legacy People.groups array being cleaned up - exclude those explicitly so the backfill below
      // doesn't resurrect them.
      const inactiveIds = new Set();
      let inactiveLastKey;
      do {
        const inactiveParams = {
          TableName: 'PeopleGroups',
          IndexName: 'status-index',
          KeyConditionExpression: 'client_group_id = :cgid AND membership_status = :inactive',
          ExpressionAttributeValues: { ':cgid': cgid, ':inactive': 'inactive' },
        };
        if (inactiveLastKey) { inactiveParams.ExclusiveStartKey = inactiveLastKey; }
        const inactiveResult = await dbClient.query(inactiveParams).promise()
          .catch(err => { cl({ 'selectMembers: PeopleGroups inactive query error': err }); return null; });
        (inactiveResult?.Items || []).forEach(item => inactiveIds.add(item.person_id));
        inactiveLastKey = inactiveResult?.LastEvaluatedKey;
      } while (inactiveLastKey);

      const acceptableTopGroups = ['__TOP__', 'ALL'];
      for (const cached of Object.values(cacheById)) {
        const pid = cached?.person_id;
        const personGroups = Array.isArray(cached?.groups) ? cached.groups.map(g => `${g}`.toUpperCase()) : [];
        if (!pid || response[pid] || inactiveIds.has(pid)) { continue; }
        if (!personGroups.some(g => acceptableTopGroups.includes(g))) { continue; }
        response[pid] = {
          person_id: pid,
          name: cached.name ?? { last: `Unknown ${pid}` },
          display_name: cached.display_name ?? pid,
          search_data: cached.search_data ?? `${cached.name?.first || ''} ${cached.name?.last || ''}`.trim(),
        };
      }
    }

    return response;
  }

  // ---- Events section (left list) -------------------------------------------------------
  // Fully independent of groupsManagedObject/selectedGroup* state and actions - see repo memory
  // notes/events-in-groupcontrol-notes.md for the design discussion behind this split.
  // Date-oriented, not event-oriented: every event record's occExists array (materialized
  // occurrence dates, "yyyymmdd" strings) is flattened into one list across all events, then
  // organized as Past/Upcoming -> adaptive Year/Month date groups -> individual occurrences.

  const toggleEventsExpanded = (key) => {
    setEventsExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      return next;
    });
  };

  // Single query for every event record's occExists - no per-event round trips needed, unlike
  // the old occurrenceDateBuilder-based approach this replaced.
  async function loadEventOccurrences() {
    updateReactData({ eventsLoading: true }, true);
    let qQ = {
      TableName: 'Calendar',
      IndexName: 'record_type-index',
      KeyConditionExpression: 'client = :c and record_type = :e',
      ExpressionAttributeValues: { ':c': state.session.client_id, ':e': 'event' }
    };
    const flatOccurrences = [];
    let qR;
    do {
      qR = await dbClient.query(qQ).promise().catch((error) => { cl(`Error reading Calendar event list: ${error}`); });
      if (recordExists(qR)) {
        for (const rec of qR.Items) {
          const description = rec.eventData?.event_data?.description || rec.event_id;
          const uniqueDates = [...new Set(rec.occExists || [])]; // de-dupe, per user's note that occExists can contain repeats
          for (const occurrence_date of uniqueDates) {
            flatOccurrences.push({ event_id: rec.event_id, description, occurrence_date });
          }
        }
      }
      qQ.ExclusiveStartKey = qR?.LastEvaluatedKey;
    } while (qR?.LastEvaluatedKey);
    flatOccurrences.sort((a, b) => (a.occurrence_date > b.occurrence_date ? 1 : -1));
    updateReactData({ eventOccurrences: flatOccurrences, eventsLoading: false }, true);
  }

  // Depth 0 groups by year, depth 1 by month; below GROUP_THRESHOLD entries (or once we're two
  // levels deep) occurrences are listed directly rather than subdivided further.
  const EVENTS_GROUP_THRESHOLD = 12;
  const EVENTS_MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function formatEventsGroupLabel(groupKey, depth) {
    if (depth === 0) { return groupKey; }
    const monthIndex = parseInt(groupKey.slice(4, 6), 10) - 1;
    return `${EVENTS_MONTH_NAMES[monthIndex] || groupKey.slice(4, 6)} ${groupKey.slice(0, 4)}`;
  }

  function renderEventDateNode(entries, depth, keyPrefix) {
    if ((depth >= 2) || (entries.length <= EVENTS_GROUP_THRESHOLD)) {
      return entries.map((entry) => {
        const isSelected = (reactData.selectedEventOccurrence?.event_id === entry.event_id && reactData.selectedEventOccurrence?.occurrence_date === entry.occurrence_date)
          || (reactData.intersectingEventKey === `${entry.event_id}_${entry.occurrence_date}`);
        const isDropHover = canDragManage && (eventDropHoverKey === eventEntryKey(entry));
        return (
          <Typography
            key={`event_occ_${keyPrefix}_${entry.event_id}_${entry.occurrence_date}`}
            onClick={() => { selectEventOccurrence(entry.event_id, entry.occurrence_date, entry.description); }}
            {...(canDragManage ? {
              onDragOver: (e) => {
                handleDragOver(e);
                if (eventDropHoverKey !== eventEntryKey(entry)) { setEventDropHoverKey(eventEntryKey(entry)); }
              },
              onDragLeave: () => {
                setEventDropHoverKey((prev) => ((prev === eventEntryKey(entry)) ? null : prev));
              },
              onDrop: (e) => { handleDrop_personOnEvent(e, entry); }
            } : {})}
            style={{
              ...AVATextStyle({
                size: 1.0,
                overflow: 'visible',
                userSelect: 'none',
                cursor: 'pointer',
                color: isSelected ? '#c62828' : null,
                weight: isSelected ? 'bold' : null,
                margin: { left: (depth + 2) * 1.5, top: 0.25, bottom: 0.25 },
              }),
              ...(isDropHover ? { backgroundColor: 'rgba(25, 118, 210, 0.12)', outline: '1px dashed #1976d2', borderRadius: 6 } : {})
            }}
          >
            {`${makeDate(entry.occurrence_date).absolute} \u2013 ${entry.description}`}
          </Typography>
        );
      });
    }
    const keyLen = (depth === 0) ? 4 : 6;
    const groupsMap = new Map();
    for (const entry of entries) {
      const groupKey = entry.occurrence_date.slice(0, keyLen);
      if (!groupsMap.has(groupKey)) { groupsMap.set(groupKey, []); }
      groupsMap.get(groupKey).push(entry);
    }
    return Array.from(groupsMap.entries()).map(([groupKey, groupEntries]) => {
      const nodeKey = `${keyPrefix}::${groupKey}`;
      const isExpanded = eventsExpanded.has(nodeKey);
      return (
        <React.Fragment key={`event_group_${nodeKey}`}>
          <Box
            display='flex' flexDirection='row'
            justifyContent='flex-start' alignItems='center'
            style={{ marginLeft: `${(depth + 2) * 1.5}rem`, cursor: 'pointer' }}
            onClick={() => { toggleEventsExpanded(nodeKey); }}
          >
            <Typography style={AVATextStyle({ size: 1.05, overflow: 'visible', userSelect: 'none', margin: { top: 0.3, bottom: 0.3, right: 0.8 } })}>
              {`${formatEventsGroupLabel(groupKey, depth)} (${groupEntries.length})`}
            </Typography>
            {isExpanded ? <ExpandLessIcon style={{ fontSize: '0.9rem' }} /> : <ExpandMoreIcon style={{ fontSize: '0.9rem' }} />}
          </Box>
          {isExpanded && renderEventDateNode(groupEntries, depth + 1, nodeKey)}
        </React.Fragment>
      );
    });
  }

  // Resolves one occurrence's attendee list and reshapes slotData (owner/display_name) into the
  // {person_id, name:{first,last}, display_name} shape the right-side rendering expects - kept as
  // a local wrapper here rather than a change to AVACalendars.occurrenceData itself.
  async function selectEventOccurrence(event_id, occurrence_date, fallbackDescription) {
    updateReactData({
      selectedEventOccurrence: { event_id, occurrence_date, description: fallbackDescription },
      selectedEventAttendees: [],
      loadingEventAttendees: true,
      // Selecting an occurrence is mutually exclusive with a group selection (shared right panel).
      selectedGroupRec: false,
      selectedGroup_id: null,
      selectedGroupIds: [],
      selectedGroupMembersPerGroup: {},
      selectedGroupMembers: false,
      sortedGroupMembers: [],
      intersectionMode: false,
      intersectingEventKey: false,
      selectedPersonRowIds: [],
    }, true);
    const occ = await occurrenceData({ client_id: state.session.client_id, event_id, occurrence_id: occurrence_date }).catch(() => null);
    // Participant-style signups key each slot by the attendee's own person_id (the slot name IS
    // the person); owner there is just the family account that booked it, and can differ from who's
    // actually attending - using owner for those would break group-membership matching (see repo notes).
    const isParticipantSignup = !['time', 'seats'].includes(occ?.signup_type);
    const attendees = Object.entries(occ?.slots || {})
      .filter(([, slotInfo]) => !!slotInfo?.owner)
      .map(([slot_id, slotInfo]) => {
        const parts = (slotInfo.display_name || '').trim().split(' ');
        const isGuestSlot = slot_id.toLowerCase().startsWith('guest:');
        const attendeePersonId = (isParticipantSignup && !isGuestSlot) ? slot_id : slotInfo.owner;
        return {
          person_id: attendeePersonId,
          slot_id,
          owner: slotInfo.owner,
          display_name: slotInfo.display_name || '',
          name: { first: parts[0] || '', last: parts.slice(1).join(' ') }
        };
      })
      .sort((a, b) => (a.display_name > b.display_name ? 1 : -1));
    updateReactData({
      selectedEventOccurrence: {
        event_id,
        occurrence_date,
        description: occ?.description || fallbackDescription,
        time: occ?.time,
        location: occ?.location
      },
      selectedEventAttendees: attendees,
      loadingEventAttendees: false
    }, true);
  }

  // ---- Upload: a "Create new accounts"-format spreadsheet resolved to a list of people -------
  // Each row is matched (client-scoped) to an existing account by email, then phone, then name;
  // unmatched rows become new accounts only if the user confirms. The resulting list is shown on
  // the right like any group's members and lasts for this GroupControl session only.
  const openUploadPicker = () => {
    if (reactData.uploadBusy || !uploadInputRef.current) { return; }
    uploadInputRef.current.value = ''; // so choosing the same file again still fires onChange
    uploadInputRef.current.click();
  };

  const uploadMember = (person_id, rec, row) => {
    const first = (rec?.name?.first ?? row.firstName ?? '').trim();
    const last = (rec?.name?.last ?? row.lastName ?? '').trim();
    return {
      person_id,
      name: { first, last },
      display_name: rec?.display_name || `${first} ${last}`.trim() || person_id,
      search_data: rec?.search_data || `${first} ${last}`.toLowerCase(),
    };
  };

  const showUploadedList = (list = reactData.uploadedList) => {
    if (!list) { return; }
    updateReactData({
      uploadedList: list,
      uploadBusy: false,
      selectedGroupRec: { group_id: null, group_name: list.fileName, upload: true, multi: true },
      selectedGroup_id: null,
      selectedGroupIds: [],
      selectedGroupMembersPerGroup: {},
      selectedGroupMembers: (Object.keys(list.members).length > 0) ? list.members : false,
      sortedGroupMembers: sortGroupMembers(list.members),
      intersectionMode: false,
      intersectingEventKey: false,
      selectedPerson_id: false,
      selectedPersonRec: false,
      selectedPersonFirstName: false,
      selectedPersonLastName: false,
      selectedPersonRowIds: [],
      showFamilyMembers: false,
      showPrimaryCaregivers: false,
      extraPeople: [],
      selectedEventOccurrence: false,
      selectedEventAttendees: [],
    }, true);
  };

  const showUploadIssues = (list = reactData.uploadedList) => {
    if (!list) { return; }
    updateReactData({
      alert: {
        severity: (list.issues.length > 0) ? 'warning' : 'info',
        title: list.fileName,
        message: <div>
          <div>{`${list.summary.rows} spreadsheet row${(list.summary.rows === 1) ? '' : 's'}: ${list.summary.matched} matched existing accounts, ${list.summary.created} new account${(list.summary.created === 1) ? '' : 's'} created, ${list.summary.skipped} skipped.`}</div>
          {(list.issues.length > 0) &&
            <ul style={{ margin: '8px 0 0 0', paddingLeft: '20px' }}>
              {list.issues.map((msg, x) => <li key={`upl_issue_${x}`}>{msg}</li>)}
            </ul>
          }
        </div>
      }
    }, true);
  };

  // Adds accounts created by an upload to the cached accessList (same entry shape as
  // AVAGroups.accountAccess builds), so group drags, "already a member" checks and the rest of the
  // app treat them like everyone else without a reload. One dispatch for the whole batch.
  const addCreatedPeopleToAccessList = (peopleRecs) => {
    const cid = pSession.client_id;
    const clientRec = state.accessList?.[cid];
    if (!clientRec?.list || (peopleRecs.length === 0)) { return; }
    const existingIds = new Set(clientRec.list.map((p) => p.person_id));
    const access = (['master', 'admin'].includes(state.user?.account_class)) ? 'proxy' : 'view';
    const newEntries = peopleRecs
      .filter((rec) => rec?.person_id && !existingIds.has(rec.person_id))
      .map((rec) => ({
        person_id: rec.person_id,
        name: rec.name,
        first: rec.name.first,
        last: rec.name.last,
        display_name: `${rec.name.first} ${rec.name.last}`,
        preferred_method: rec.preferred_method,
        id: rec.person_id,
        access,
        signature_key: null,
        groups: rec.groups,
        messaging: rec.messaging,
        search_data: rec.search_data,
      }));
    if (newEntries.length === 0) { return; }
    const byLastFirst = (a, b) => ((a.last > b.last) ? 1 : (a.last < b.last) ? -1 : (a.first > b.first) ? 1 : (a.first < b.first) ? -1 : 0);
    const list = [...clientRec.list, ...newEntries].sort(byLastFirst);
    const count = { ...(clientRec.count || {}) };
    newEntries.forEach((p) => { count[access] = (count[access] || 0) + 1; });
    const shortList = Array.isArray(clientRec.shortList)
      ? [...clientRec.shortList, ...newEntries.map((p) => {
        let searchString = [...Object.values(p.name), p.search_data].join(' ');
        if (p.messaging) { searchString += Object.values(p.messaging).join(' '); }
        return `${p.name.last}, ${p.name.first}:${p.person_id}:${searchString}`;
      })]
      : clientRec.shortList;
    dispatch({
      type: SET_ACCESSLIST,
      payload: { ...state.accessList, [cid]: { ...clientRec, list, count, shortList } }
    });
  };

  const finishUpload = async (pending, createNew) => {
    const client_id = state.session.client_id;
    const members = {};
    const issues = [...pending.issues];
    let matchedCount = 0;
    let createdCount = 0;
    const createdRecs = [];
    for (const { row, person_id, personRec } of pending.matched) {
      members[person_id] = uploadMember(person_id, personRec, row);
      matchedCount++;
    }
    if (pending.unmatched.length > 0) {
      if (createNew) {
        updateReactData({ uploadBusy: `Creating ${pending.unmatched.length} account${(pending.unmatched.length === 1) ? '' : 's'}...` }, true);
        const idStyle = await loadClientIdStyle(client_id);
        const usedIds = new Set();
        for (const row of pending.unmatched) {
          const label = `Row ${row.rowNum} (${row.firstName} ${row.lastName})`;
          try {
            const created = await createPersonAccount({ client_id, idStyle, usedIds, ...row });
            if (created.error) {
              issues.push(`${label}: ${created.error} — skipped.`);
            }
            else if (members[created.user_id]) {
              issues.push(`${label}: same account as an earlier row (${created.user_id}) — skipped.`);
            }
            else if (created.alreadyExists) {
              members[created.user_id] = uploadMember(created.user_id, null, row);
              matchedCount++;
              issues.push(`${label}: matched existing account "${created.user_id}" by user ID.`);
            }
            else {
              members[created.user_id] = uploadMember(created.user_id, created.peopleRecord, row);
              createdRecs.push(created.peopleRecord);
              createdCount++;
            }
          } catch (err) {
            cl({ 'GroupControl upload: create account error': { row, err } });
            issues.push(`${label}: ${err.message} — not created.`);
          }
        }
      }
      else {
        for (const row of pending.unmatched) {
          issues.push(`Row ${row.rowNum} (${row.firstName} ${row.lastName}): no matching account — not created.`);
        }
      }
    }
    const list = {
      fileName: pending.fileName,
      members,
      issues,
      summary: {
        rows: pending.rowCount,
        matched: matchedCount,
        created: createdCount,
        skipped: pending.rowCount - Object.keys(members).length,
      }
    };
    showUploadedList(list);
    if (createdCount > 0) {
      addCreatedPeopleToAccessList(createdRecs);
      updateReactData({ updatesMade: true });
    }
  };

  const handleUploadFileChosen = async (e) => {
    const file = e.target.files?.[0];
    if (!file) { return; }
    updateReactData({ uploadBusy: `Reading ${file.name}...` }, true);
    let parsed, rowCount;
    try {
      const { headers, rows } = await readSpreadsheetFile(file);
      rowCount = rows.length;
      parsed = parseCreatePeopleRows(headers, rows);
    } catch (err) {
      cl({ 'GroupControl upload: read error': err });
      updateReactData({ uploadBusy: false, alert: { severity: 'error', title: `Couldn't read ${file.name}`, message: err.message || 'The file could not be read as a spreadsheet.' } }, true);
      return;
    }
    if (parsed.columnError || (parsed.people.length === 0)) {
      updateReactData({
        uploadBusy: false,
        alert: {
          severity: 'error',
          title: `Nothing to upload from ${file.name}`,
          message: parsed.columnError
            || <div>
              <div>{'No usable rows were found.'}</div>
              <ul style={{ margin: '8px 0 0 0', paddingLeft: '20px' }}>
                {[...parsed.errors.map((er) => er.message), ...parsed.warnings].map((msg, x) => <li key={`upl_err_${x}`}>{msg}</li>)}
              </ul>
            </div>
        }
      }, true);
      return;
    }
    const client_id = state.session.client_id;
    const peopleCache = {};
    const matched = [];
    const unmatched = [];
    const issues = [...parsed.errors.map((er) => er.message), ...parsed.warnings];
    const matchedIds = new Set();
    for (let x = 0; x < parsed.people.length; x++) {
      const row = parsed.people[x];
      updateReactData({ uploadBusy: `Matching ${x + 1} of ${parsed.people.length}...` }, true);
      const found = await matchExistingPerson({ client_id, peopleCache, ...row });
      if (!found) {
        unmatched.push(row);
        continue;
      }
      const label = `Row ${row.rowNum} (${row.firstName} ${row.lastName})`;
      if (matchedIds.has(found.person_id)) {
        issues.push(`${label}: same account as an earlier row (${found.person_id}) — skipped.`);
        continue;
      }
      matchedIds.add(found.person_id);
      matched.push({ row, ...found });
      if (found.note) { issues.push(`${label}: ${found.note}.`); }
    }
    const pending = { fileName: file.name, rowCount, matched, unmatched, issues };
    if (unmatched.length > 0) {
      updateReactData({ uploadBusy: false }, true);
      setUploadCreateConfirm(pending);
      return;
    }
    await finishUpload(pending, false);
  };

  // ---- Drag a person (right-side member row) onto an event occurrence (left list) ----------
  const eventEntryKey =  (entry) => `${entry.event_id}_${entry.occurrence_date}`;

  const handleDrop_personOnEvent = (ev, entry) => {
    ev.preventDefault();
    setEventDropHoverKey(null);
    let draggedFrom;
    try { draggedFrom = JSON.parse(ev.dataTransfer.getData('id')); }
    catch { return; }
    if (!draggedFrom?.personObj?.person_id || (draggedFrom.intent !== 'person')) {
      updateReactData({
        alert: {
          severity: 'error',
          title: `You can't drop that there!`,
          message: 'Only a person can be dragged onto an event.'
        }
      }, true);
      return;
    }
    const people = (draggedBulk(draggedFrom) || [draggedFrom.personObj])
      .map((p) => ({ person_id: p.person_id, person_name: personDisplayName(p) }));
    setEventDropConfirm({ entry, people });
  };

  async function executeAddPeopleToEvent({ entry, people }) {
    const eventLabel = `${entry.description} (${makeDate(entry.occurrence_date).absolute})`;
    const single = (people.length === 1);
    updateReactData({ alert: { severity: 'info', title: 'Adding...', message: `${single ? people[0].person_name : `${people.length} people`} \u2192 ${eventLabel}` } }, true);
    const occ = await occurrenceData({ client_id: state.session.client_id, event_id: entry.event_id, occurrence_id: entry.occurrence_date }).catch(() => null);
    if (!occ || !occ.slots) {
      updateReactData({ alert: { severity: 'error', title: 'Event not found', message: `Could not read ${eventLabel}.` } }, true);
      return;
    }
    const isPast = entry.occurrence_date < todayNumeric$;
    const outcome = { added: [], already: [], full: [], failed: [] };
    for (const { person_id, person_name } of people) {
      const choice = chooseEventSlot(occ, person_id);
      if (choice.alreadyAttending) { outcome.already.push(person_name); continue; }
      if (choice.full) { outcome.full.push(person_name); continue; }
      const result = await writeSlot({
        client: state.session.client_id,
        event: `${entry.event_id}#${entry.occurrence_date}`,
        occurrence_date: entry.occurrence_date,
        owner: person_id,
        slot: choice.slot,
        status: 'selected',
        show_this_slot: true,
        rejectDuplicate: true,
        // Don't announce additions to an occurrence that has already happened.
        no_messaging: isPast,
        ...(occ.signup_type ? { signup_type: occ.signup_type } : {})
      }).catch((error) => {
        cl(`Error adding ${person_id} to ${entry.event_id}#${entry.occurrence_date}: ${error}`);
        return { success: false, message: `${error}` };
      });
      if (result && (result.success === false)) {
        outcome.failed.push(single ? `${person_name}: ${result.message || 'unknown error'}` : person_name);
        continue;
      }
      // Keep the local slot map current so the next person in the batch gets the next open slot.
      occ.slots[choice.slot] = { ...(occ.slots[choice.slot] || {}), owner: person_id };
      outcome.added.push(person_name);
    }
    if (outcome.added.length > 0) {
      localStorage.setItem('calendarChanged', true);
      if ((reactData.selectedEventOccurrence?.event_id === entry.event_id) && (reactData.selectedEventOccurrence?.occurrence_date === entry.occurrence_date)) {
        await selectEventOccurrence(entry.event_id, entry.occurrence_date, entry.description);
      }
    }
    if (single) {
      const name = people[0].person_name;
      if (outcome.already.length > 0) {
        updateReactData({ alert: { severity: 'warning', title: 'Already attending', message: `${name} is already signed up for ${eventLabel}.` } }, true);
      }
      else if (outcome.full.length > 0) {
        updateReactData({ alert: { severity: 'error', title: 'No open slots', message: `${eventLabel} has no open slots for ${name}.` } }, true);
      }
      else if (outcome.failed.length > 0) {
        updateReactData({ alert: { severity: 'error', title: 'Not added', message: `${name} was not added to ${eventLabel}: ${outcome.failed[0].split(': ').slice(1).join(': ')}` } }, true);
      }
      else {
        updateReactData({ alert: { severity: 'success', title: 'Added', message: `${name} \u2192 ${eventLabel}` } }, true);
      }
      return;
    }
    const lines = [`${outcome.added.length} of ${people.length} added to ${eventLabel}.`];
    if (outcome.already.length > 0) { lines.push(`Already attending: ${listFromArray(outcome.already)}.`); }
    if (outcome.full.length > 0) { lines.push(`No open slot for: ${listFromArray(outcome.full)}.`); }
    if (outcome.failed.length > 0) { lines.push(`Failed: ${listFromArray(outcome.failed)}.`); }
    const allAdded = (outcome.added.length === people.length);
    updateReactData({
      alert: { severity: allAdded ? 'success' : 'warning', title: allAdded ? 'Added' : 'Partially added', message: lines.join('  ') },
      ...(allAdded ? { selectedPersonRowIds: [] } : {})
    }, true);
  }

  // ---- Drag an attendee (event right panel) onto the event trash can to release their slot ----
  const handleDrop_removeEventAttendee = (ev) => {
    ev.preventDefault();
    let draggedFrom;
    try { draggedFrom = JSON.parse(ev.dataTransfer.getData('id')); }
    catch { return; }
    const occ = reactData.selectedEventOccurrence;
    if ((draggedFrom?.intent !== 'eventAttendee') || !draggedFrom.attendeeObj?.slot_id || !occ) {
      updateReactData({
        alert: {
          severity: 'error',
          title: `You can't drop that there!`,
          message: 'Only an attendee of this event can be dragged here.'
        }
      }, true);
      return;
    }
    if ((draggedFrom.event_id !== occ.event_id) || (draggedFrom.occurrence_date !== occ.occurrence_date)) { return; }
    setEventRemoveConfirm({
      entry: { event_id: occ.event_id, occurrence_date: occ.occurrence_date, description: occ.description },
      attendees: draggedBulk(draggedFrom) || [draggedFrom.attendeeObj]
    });
  };

  async function executeRemoveAttendeesFromEvent({ entry, attendees }) {
    const eventLabel = `${entry.description} (${makeDate(entry.occurrence_date).absolute})`;
    const isPast = entry.occurrence_date < todayNumeric$;
    const removed = [];
    const failed = [];
    for (const attendee of attendees) {
      const person_name = attendee.display_name || attendee.person_id;
      const result = await writeSlot({
        client: state.session.client_id,
        event: `${entry.event_id}#${entry.occurrence_date}`,
        occurrence_date: entry.occurrence_date,
        owner: attendee.owner || attendee.person_id,
        slot: attendee.slot_id,
        status: 'released',
        show_this_slot: false,
        // Don't announce removals from an occurrence that has already happened.
        no_messaging: isPast
      }).catch((error) => {
        cl(`Error removing ${attendee.slot_id} from ${entry.event_id}#${entry.occurrence_date}: ${error}`);
        return { success: false, message: `${error}` };
      });
      if (result && (result.success === false)) {
        failed.push({ person_name, message: result.message || 'unknown error' });
      }
      else {
        removed.push(person_name);
      }
    }
    if (removed.length > 0) {
      localStorage.setItem('calendarChanged', true);
      await selectEventOccurrence(entry.event_id, entry.occurrence_date, entry.description);
    }
    if (attendees.length === 1) {
      const person_name = attendees[0].display_name || attendees[0].person_id;
      updateReactData({
        alert: (failed.length > 0)
          ? { severity: 'error', title: 'Not removed', message: `${person_name} was not removed from ${eventLabel}: ${failed[0].message}` }
          : { severity: 'success', title: 'Removed', message: `${person_name} was removed from ${eventLabel}` }
      }, true);
      return;
    }
    updateReactData({
      alert: {
        severity: (failed.length > 0) ? 'warning' : 'success',
        title: (failed.length > 0) ? 'Partially removed' : 'Removed',
        message: `${removed.length} of ${attendees.length} removed from ${eventLabel}.${(failed.length > 0) ? `  Failed: ${listFromArray(failed.map((f) => f.person_name))}.` : ''}`
      }
    }, true);
  }

  async function initialize() {
    let assignmentList = [];
    if (reactData.assignmentView && reactData.allowAssign && !reactData.assignmentList) {
      // Normalize to one deduplicated group list and fetch members in a single call.
      const assignmentGroupIds = [];
      if (typeof (reactData.allowAssign) === 'string') {
        assignmentGroupIds.push(reactData.allowAssign);
      }
      else {
        for (let this_row of reactData.allowAssign) {
          if (isObject(this_row)) {
            assignmentGroupIds.push(...[(this_row.groups || this_row.group)].flat());
          }
          else {
            assignmentGroupIds.push(...[this_row].flat());
          }
        }
      }
      const uniqueAssignmentGroupIds = [...new Set(assignmentGroupIds.filter(Boolean))];
      if (uniqueAssignmentGroupIds.length > 0) {
        assignmentList.push(...await getGroupMembers({
          groupList: uniqueAssignmentGroupIds,
          short: true
        }));
      }
      if (assignmentList.length > 0) {
        assignmentList = assignmentList.sort((a, b) => {
          if (a.last_name < b.last_name) { return -1; }
          else if (a.last_name > b.last_name) { return 1; }
          else if (a.first_name < b.first_name) { return -1; }
          else { return 1; }
        });
      }
    };
    // Pre-select a group if requested
    let preSelectUpdates = {};
    const preGroups = preSelectedGroup
      ? (Array.isArray(preSelectedGroup) ? preSelectedGroup : [preSelectedGroup]).filter(id => groupsManagedObject[id])
      : [];
    if (preGroups.length > 0) {
      const newMembersPerGroup = {};
      for (const id of preGroups) {
        newMembersPerGroup[id] = await selectMembers(id, { live: true });
      }
      const newGroupMembers = {};
      for (const id of preGroups) { Object.assign(newGroupMembers, newMembersPerGroup[id] || {}); }
      const titledIds = preGroups.filter(id => Object.keys(newMembersPerGroup[id] || {}).length > 0);
      const titleSource = titledIds.length > 0 ? titledIds : preGroups;
      const singleGroup = titleSource.length === 1;
      const selectedGroupRec = singleGroup
        ? groupsManagedObject[titleSource[0]]
        : { group_id: null, group_name: 'Multiple Groups', multi: true };
      const selectedGroup_id = singleGroup ? titleSource[0] : null;
      const sortedGroupMembers = sortGroupMembers(newGroupMembers);
      preSelectUpdates = {
        selectedGroupIds: preGroups,
        selectedGroupMembersPerGroup: newMembersPerGroup,
        selectedGroup_id,
        selectedGroupRec,
        selectedGroupMembers: Object.keys(newGroupMembers).length > 0 ? newGroupMembers : false,
        sortedGroupMembers,
      };
      if (preGroups.length > 0 && preSelectedFunction === 'directory') {
        // When explicit group IDs were requested, bypass accessList.list and pass raw person_id
        // strings — GroupPhotoDirectory fetches any missing records from DB directly.
        const visiblePeople = (directoryGroupIds && directoryGroupIds.length > 0)
          ? sortedGroupMembers
          : state.accessList[state.session.client_id].list.filter(p => sortedGroupMembers.includes(p.person_id));
        preSelectUpdates.showPhotoDirectory = (visiblePeople.length > 0);
        preSelectUpdates.photoDirectoryPeople = visiblePeople;
      } else if (preGroups.length > 0 && preSelectedFunction === 'maintenance') {
        preSelectUpdates.viewGroupMaintenance = preGroups[0];
      }
    }
    updateReactData({ assignmentList, building: 'done', ...preSelectUpdates }, true);
  }

  React.useEffect(() => {
    isMounted.current = true;
    isExiting.current = false;
    initialize();
    window.addEventListener('resize', handleResize);
    return () => {
      isMounted.current = false;
      window.removeEventListener('resize', handleResize);
      clearTimeout(filterTimeoutRef.current);
      clearTimeout(personRowDragResetRef.current);
    };
  }, [pSession]); // eslint-disable-line react-hooks/exhaustive-deps


  // **************************

  const dialogContent = (
    <React.Fragment>
      {reactData.building !== 'done'
        ?
        <Box display='flex' flexDirection='column' justifyContent='center' alignItems='center' style={{ padding: '32px 16px' }}>
          <Typography style={{ marginBottom: 16 }}>{reactData.progressMessage || 'Loading...'}</Typography>
          <LinearProgress style={{ width: '80%' }} />
        </Box>
        : Object.keys(groupsManagedObject).length === 0
        ?
        <Box display='flex' flexDirection='column' justifyContent='center' alignItems='center'>
          <Typography
            style={{
              marginTop: 4,
              marginBottom: 2,
              marginLeft: 2,
              marginRight: 2,
              paddingTop: 3,
            }}
          >
            {`No Groups to show for ${pSession.patient_display_name || 'your account'}`}
          </Typography>
        </Box>
        : !suppressGroupSelectionUI
          ?
        <React.Fragment>
          <Box style={{ borderRadius: '30px 30px 30px 30px', marginRight: '16px' }}
            key={'topRow'}
            display='flex' flexDirection='row' justifyContent='space-between' alignItems='flex-end'
          >
            <Box
              key={'topBox'}
              display='flex' flexDirection='column' justifyContent='center' alignItems='flex-start'
            >
              <Typography
                className={classes.title}
                style={AVATextStyle({ size: 1.3, bold: true, margin: { top: 1.5, left: 1.5, right: 1 } })}
                id='scroll-dialog-title'
              >
                {'Manage Groups and People'}
              </Typography>
              <TextField
                style={{
                  marginLeft: '24px',
                  marginRight: '16px',
                  marginBottom: '16px',
                  paddingLeft: 0,
                  paddingRight: 0,
                  paddingBottom: '8px',
                  width: '400px',
                  verticalAlign: 'middle',
                  fontSize: 0.4,
                  minHeight: 2.8,
                }}
                id='List Filter'
                key={`filter_${reactData.people_filter_reset}`}
                className={classes.freeInput}
                defaultValue={reactData.lower_people_filter || null}
                onChange={event => (handleChangePersonFilter(event.target.value))}
                helperText={'Filter People'}
                inputProps={{ style: { fontSize: `${user_fontSize}rem`, lineHeight: `${user_fontSize * 1.2}rem` } }}
                FormHelperTextProps={{ style: { fontSize: `${user_fontSize * 0.75}rem`, lineHeight: `${user_fontSize * 0.9}rem` } }}
                variant={'standard'}
                autoComplete='off'
              />
            </Box>
            <Avatar
              className={AVAClass.AVAAvatar}
              src={state.session?.client_logo || process.env.REACT_APP_AVA_LOGO}
              alt={pSession.client_id}
              style={{ cursor: 'pointer', marginBottom: '40px' }}
              onClick={(event) => {
                updateReactData({
                  anchorEl: event.currentTarget,
                  popUpOpen: true
                }, true);
              }}
            />
            <Menu
              id='hidden-menu'
              anchorEl={reactData.anchorEl}
              open={reactData.popUpOpen}
              classes={{ paper: classes.clientPopUp }}
              onClose={() => {
                updateReactData({
                  popUpOpen: false
                }, true);
              }}
              keepMounted
            >
              <MenuList className={classes.popUpMenu}>
                {canDragManage &&
                  <MenuItem
                    onClick={() => {
                      updateReactData({
                        adminMode: !reactData.adminMode,
                        popUpOpen: false
                      }, true);
                    }}
                  >
                    <Box display='flex' flexDirection='row' alignItems={'center'} key={'vRowAdminMode'}>
                      <BuildIcon />
                      <Typography className={classes.popUpMenuRow}>{reactData.adminMode ? 'Switch to View Mode' : 'Switch to Admin Mode'}</Typography>
                    </Box>
                  </MenuItem>
                }
                {reactData.administrative_account &&
                  <MenuItem
                    onClick={() => {
                      handleToggleShowFamilyMembers();
                    }}
                  >
                    <Box display='flex' flexDirection='row' alignItems={'center'} key={'vRowFamily'}>
                      <PeopleIcon />
                      <Typography className={classes.popUpMenuRow}>{reactData.showFamilyMembers ? 'Hide Family Members' : 'Show Family Members'}</Typography>
                    </Box>
                  </MenuItem>
                }
                {reactData.administrative_account &&
                  <MenuItem
                    onClick={() => {
                      handleToggleShowPrimaryCaregivers();
                    }}
                  >
                    <Box display='flex' flexDirection='row' alignItems={'center'} key={'vRowCaregivers'}>
                      <SupervisorAccountIcon />
                      <Typography className={classes.popUpMenuRow}>{reactData.showPrimaryCaregivers ? 'Hide Primary Caregivers' : 'Show Primary Caregivers'}</Typography>
                    </Box>
                  </MenuItem>
                }
                <MenuItem
                  onClick={() => {
                    updateReactData({ popUpOpen: false }, true);
                    onCancel();
                  }}
                >
                  <Box display='flex' flexDirection='row' alignItems={'center'} key={'vRowHome'}>
                    <HomeIcon />
                    <Typography className={classes.popUpMenuRow}>{'Go to AVA Menu'}</Typography>
                  </Box>
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    let jumpTo = window.location.origin;
                    window.location.replace(jumpTo);
                  }}
                >
                  <Box display='flex' flexDirection='row' alignItems={'center'} key={'vRowRefresh'}>
                    <AutorenewIcon />
                    <Typography className={classes.popUpMenuRow}>{'Restart AVA'}</Typography>
                  </Box>
                </MenuItem>
                <MenuItem>
                  <Box display='flex' flexDirection='column' justifyContent={'center'} alignItems={'flex-start'} key={'vRowFooter'}>
                    <Typography className={classes.popUpFooter}>{`AVA vers ${process.env.REACT_APP_AVA_VERSION}${window.location.href.split('//')[1].slice(0, 1).toUpperCase()}`}</Typography>
                    <Typography className={classes.popUpFooter}>{`User ${state.session.user_id}`}</Typography>
                    <Typography className={classes.popUpFooter}>{`Function: Manage Groups`}</Typography>
                  </Box>
                </MenuItem>
              </MenuList>
            </Menu>
          </Box>

          <Box display='flex' flexDirection={isSmallScreen() ? 'column' : 'row'} style={{ flexGrow: 1, height: '100px' }}>

            {/* LEFT SIDE */}
            {(!isSmallScreen() || !(reactData.selectedGroupRec || reactData.selectedEventOccurrence)) &&
              <Box display='flex' style={{ width: isSmallScreen() ? '95%' : '44.5%', overflow: 'auto' }}
                flexDirection='column'
                justifyContent='flex-start'
                alignItems='flex-start'
                marginLeft={'32px'}
              >
                <Typography
                  key={`g_client_name_header`}
                  style={AVATextStyle({
                    size: 1.5,
                    bold: true,
                    overflow: 'visible',
                    margin: { top: 1, bottom: 1 },
                  })}>
                  {`${state.session.client_name} Groups`}
                </Typography>
                <Paper component={Box} width='100%' elevation={0} overflow='auto' square
                  style={{ paddingRight: '8px', scrollbarWidth: 'thin', flexGrow: 1, display: 'flex' }}
                >
                  <Box display='flex' flexDirection='column'
                    key={`activity-list_${reactData.groupListRefreshKey}`}
                    justifyContent='flex-start'
                    alignItems='flex-start'
                  >
                    {Object.entries(getGroupDisplayDepths(groupsManagedObject)).map(([listEntry, displayDepth], listIndex) => (
                      <React.Fragment key={`frag_${listIndex}`}>
                        {(((groupsManagedObject[listEntry].level - reactData.minimumGroupLevel) < 3) ||
                          !(reactData.levelHidden[listIndex] ?? reactData.defaultCollapsed)) &&
                          <React.Fragment>
                          <Box
                            display='flex' flexDirection='row'
                            justifyContent='flex-start'
                            alignItems='center'
                            key={`activity-list_${listIndex}_${((listIndex === focusAt) ? 'selected' : '')}`}
                            draggable={canDragManage && groupsManagedObject[listEntry].group_type !== 'header'}
                            onDragStart={(e) => handleDragStart(e, {
                              group_id: listEntry,
                              groupObj: groupsManagedObject[listEntry],
                              listIndex
                            })}
                            onDragOver={(e) => handleDragOver(e)}
                            onDrop={async (e) => {
                              // Intentionally avoid onRefresh() here so the current
                              // right-side selection/member view does not reset.
                              await handleDrop(e, {
                                droppedOn: {
                                  group_id: listEntry,
                                  groupObj: groupsManagedObject[listEntry],
                                  listIndex
                                }
                              });
                            }}
                            onContextMenu={async (e) => {
                              if (groupsManagedObject[listEntry].group_type === 'header') return;
                              e.preventDefault();
                              if (!(await guardGroupAuthorization(listEntry))) { return; }
                              updateReactData({
                                viewGroupMaintenance: listEntry
                              }, true);
                            }}
                          >
                            <Typography
                              key={`g_text_${listIndex}_${(listIndex === focusAt) ? 'selected' : ''}`}
                              onClick={async (event) => {
                                if (groupsManagedObject[listEntry].group_type === 'header') return;
                                const currentIds = reactData.selectedGroupIds || [];
                                // Subtree = this group + all its descendants (recursive)
                                const subtree = [listEntry, ...getDescendants(listEntry)];
                                const allSelected = subtree.every(id => currentIds.includes(id));
                                let newIds, newMembersPerGroup, intersectionMode = false;
                                // Preserved by default across a chained ctrl-click; explicitly cleared by the shift/plain branches below.
                                let intersectingEventKey = reactData.intersectingEventKey || false;
                                // Ctrl-click narrows the existing display rather than starting over, so the family/caregiver
                                // toggle (and its already-loaded extraPeople) should survive it instead of being reset below.
                                let keepExtrasToggle = false;
                                let narrowedExtraPeople = reactData.extraPeople;
                                if (event.ctrlKey || event.metaKey) {
                                  intersectionMode = true;
                                  // Ctrl/Cmd+click: intersection — narrow current display to members also in this group's subtree
                                  // PeopleGroups hierarchy: querying the root covers all descendants — no need to loop subtree
                                  const intersectPerGroup = {};
                                  intersectPerGroup[listEntry] = await selectMembers(listEntry, { live: true });
                                  if (currentIds.length === 0 && reactData.selectedEventOccurrence) {
                                    // No group was previously selected — the current right-side list is an event's
                                    // attendees, so intersect this group's members against that attendee list instead.
                                    const eventAttendeeIds = new Set((reactData.selectedEventAttendees || []).map((a) => a.person_id));
                                    const filtered = Object.fromEntries(
                                      Object.entries(intersectPerGroup[listEntry] || {}).filter(([pid]) => eventAttendeeIds.has(pid))
                                    );
                                    newMembersPerGroup = {};
                                    if (Object.keys(filtered).length > 0) newMembersPerGroup[listEntry] = filtered;
                                    intersectingEventKey = `${reactData.selectedEventOccurrence.event_id}_${reactData.selectedEventOccurrence.occurrence_date}`;
                                  } else if (currentIds.length === 0 && reactData.selectedGroupRec?.upload) {
                                    // Current right-side list is an uploaded spreadsheet - intersect against it.
                                    const uploadedIds = new Set(reactData.sortedGroupMembers || []);
                                    const filtered = Object.fromEntries(
                                      Object.entries(intersectPerGroup[listEntry] || {}).filter(([pid]) => uploadedIds.has(pid))
                                    );
                                    newMembersPerGroup = {};
                                    if (Object.keys(filtered).length > 0) newMembersPerGroup[listEntry] = filtered;
                                    intersectingEventKey = false;
                                  } else {
                                    const intersectPersonIds = new Set(Object.keys(intersectPerGroup[listEntry] || {}));
                                    // Filter each currently-selected group's member list to the intersection
                                    const currentPerGroup = reactData.selectedGroupMembersPerGroup || {};
                                    newMembersPerGroup = {};
                                    for (const id of currentIds) {
                                      const filtered = Object.fromEntries(
                                        Object.entries(currentPerGroup[id] || {}).filter(([pid]) => intersectPersonIds.has(pid))
                                      );
                                      if (Object.keys(filtered).length > 0) newMembersPerGroup[id] = filtered;
                                    }
                                    // A family member/caregiver can survive an intersection independent of the base person
                                    // who linked them in - e.g. a caregiver who's directly a member of the ctrl-clicked
                                    // group, even though the child they belong to isn't. Narrow extraPeople the same way,
                                    // rather than letting it be wholly re-derived from (and limited to) the new base.
                                    keepExtrasToggle = true;
                                    narrowedExtraPeople = (reactData.extraPeople || []).filter(e => intersectPersonIds.has(e.person_id));
                                  }
                                  // Add the Ctrl+clicked subtree to selectedGroupIds so it appears highlighted;
                                  // member filtering is driven by newMembersPerGroup, not newIds
                                  newIds = [...new Set([...currentIds, ...subtree])];
                                  // Preserve existing intersectionMode if already active
                                  intersectionMode = true;
                                } else if (event.shiftKey) {
                                  intersectingEventKey = false;
                                  // Shift+click: union/toggle — add this subtree to (or remove from) existing selection
                                  if (allSelected) {
                                    // All in subtree selected → deselect all of them
                                    newIds = currentIds.filter(id => !subtree.includes(id));
                                    newMembersPerGroup = { ...(reactData.selectedGroupMembersPerGroup || {}) };
                                    for (const id of subtree) { delete newMembersPerGroup[id]; }
                                    // Prune any ancestor that no longer has all its descendants selected.
                                    const toPrune = newIds.filter(id =>
                                      getDescendants(id).some(d => groupsManagedObject[d] && !newIds.includes(d))
                                    );
                                    for (const id of toPrune) { delete newMembersPerGroup[id]; }
                                    newIds = newIds.filter(id => !toPrune.includes(id));
                                  } else {
                                    // Some or none selected → add missing subtree members to current selection
                                    // PeopleGroups hierarchy: querying the root covers all descendants — no need to loop subtree
                                    const toAdd = subtree.filter(id => !currentIds.includes(id));
                                    newMembersPerGroup = { ...(reactData.selectedGroupMembersPerGroup || {}) };
                                    if (toAdd.length > 0) {
                                      newMembersPerGroup[listEntry] = await selectMembers(listEntry, { live: true });
                                    }
                                    newIds = [...currentIds, ...toAdd];
                                  }
                                } else {
                                  intersectingEventKey = false;
                                  // Plain click: replace selection with only this subtree
                                  // (toggle off if this subtree is already the entire selection)
                                  const onlyThisSelected = allSelected && currentIds.every(id => subtree.includes(id));
                                  if (onlyThisSelected) {
                                    newIds = [];
                                    newMembersPerGroup = {};
                                  } else {
                                    // PeopleGroups hierarchy: querying the root covers all descendants — no need to loop subtree
                                    newMembersPerGroup = {};
                                    newMembersPerGroup[listEntry] = await selectMembers(listEntry, { live: true });
                                    newIds = [...subtree];
                                  }
                                }
                                // Every selected group contributes its members.
                                // Object.assign deduplicates by person_id, so overlap between
                                // parent and child lists is handled automatically.
                                const newGroupMembers = {};
                                for (const id of newIds) { Object.assign(newGroupMembers, newMembersPerGroup[id] || {}); }
                                // Title reflects which groups have members; if none do yet (all empty),
                                // fall back to all selected groups so the panel still shows.
                                const titledIds = newIds.filter(id => Object.keys(newMembersPerGroup[id] || {}).length > 0);
                                const titleSource = titledIds.length > 0 ? titledIds : newIds;
                                const singleGroup = titleSource.length === 1;
                                const newSelectedGroupRec = newIds.length === 0
                                  ? false
                                  : singleGroup
                                    ? groupsManagedObject[titleSource[0]]
                                    : { group_id: null, group_name: 'Multiple Groups', multi: true };
                                const newSelectedGroup_id = singleGroup ? titleSource[0] : null;
                                if (keepExtrasToggle) { skipExtrasRecomputeRef.current = true; }
                                updateReactData({
                                  selectedGroupIds: newIds,
                                  selectedGroupMembersPerGroup: newMembersPerGroup,
                                  intersectionMode,
                                  intersectingEventKey,
                                  selectedGroup_id: newSelectedGroup_id,
                                  selectedGroupRec: newSelectedGroupRec,
                                  selectedGroupMembers: Object.keys(newGroupMembers).length > 0 ? newGroupMembers : false,
                                  sortedGroupMembers: sortGroupMembers(newGroupMembers),
                                  selectedPerson_id: false,
                                  selectedPersonRec: false,
                                  selectedPersonFirstName: false,
                                  selectedPersonLastName: false,
                                  selectedPersonRowIds: [],
                                  showFamilyMembers: keepExtrasToggle ? reactData.showFamilyMembers : false,
                                  showPrimaryCaregivers: keepExtrasToggle ? reactData.showPrimaryCaregivers : false,
                                  extraPeople: keepExtrasToggle ? narrowedExtraPeople : [],
                                  // Selecting a group is mutually exclusive with an event occurrence selection.
                                  selectedEventOccurrence: false,
                                  selectedEventAttendees: [],
                                }, true);
                              }}
                              style={AVATextStyle({
                                size: 1.2,
                                color: ((reactData.selectedPersonRec && reactData.selectedPersonRec?.groups?.includes(listEntry))
                                  ? 'orange'
                                  : (reactData.intersectionMode && [listEntry, ...getDescendants(listEntry)].every(id => (reactData.selectedGroupIds || []).includes(id)))
                                    ? '#c62828'
                                    : null
                                ),
                                weight: (((reactData.selectedPersonRec && reactData.selectedPersonRec?.groups?.includes(listEntry)) || [listEntry, ...getDescendants(listEntry)].every(id => (reactData.selectedGroupIds || []).includes(id))) ? 'bold' : null),
                                cursor: canDragManage ? 'grab' : null,
                                userSelect: 'none',
                                margin: { left: displayDepth * 1.5, top: 0.35, bottom: 0.65, right: 0.8 },
                              })}>
                              {groupsManagedObject[listEntry].group_name}
                            </Typography>
                            {/* The Public/Private headers are UI-only placeholders, not real groups -
                                only the Public Groups header also gets an add icon (creates a new
                                top-level public group), gated the same as the old New Group button. */}
                            {reactData.adminMode && canDragManage &&
                              (groupsManagedObject[listEntry].group_type !== 'header'
                                || (listEntry === '__PUBLIC_GROUPS__' && pSession?.adminAccount)) &&
                              <AddCircleOutlineIcon
                                style={{ fontSize: '1rem', marginRight: '0.4rem', cursor: 'pointer' }}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if ((groupsManagedObject[listEntry].group_type !== 'header') && !(await guardGroupAuthorization(listEntry))) { return; }
                                  setAddGroupTarget(listEntry);
                                  setAddGroupName("");
                                }}
                              />
                            }
                            {/* Same as right-clicking the group name - opens Group Maintenance. */}
                            {reactData.adminMode && canDragManage && (groupsManagedObject[listEntry].group_type !== 'header') &&
                              <EditIcon
                                style={{ fontSize: '1rem', marginRight: '0.4rem', cursor: 'pointer' }}
                                aria-label="edit_group_icon"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (!(await guardGroupAuthorization(listEntry))) { return; }
                                  updateReactData({
                                    viewGroupMaintenance: listEntry
                                  }, true);
                                }}
                              />
                            }
                            {/* Move is scoped to the admin hierarchy only - no public/private/header rows. */}
                            {reactData.adminMode && canDragManage && (groupsManagedObject[listEntry].group_type === 'admin') &&
                              <OpenWithIcon
                                style={{ fontSize: '1rem', marginRight: '0.4rem', cursor: 'pointer' }}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (!(await guardGroupAuthorization(listEntry))) { return; }
                                  setMoveGroupSource(listEntry);
                                  setMoveGroupCandidate(null);
                                  setMoveGroupFilter("");
                                  setMoveGroupExpanded(new Set());
                                }}
                              />
                            }
                            {/* Leaf rows only (no sub-groups) - matches drag-to-trash's own rule, just
                                surfaced as a discoverable click target. "Empty" (no members) is checked
                                live on click (see requestDeleteGroup), not precomputed per row. */}
                            {reactData.adminMode && canDragManage && (groupsManagedObject[listEntry].group_type === 'admin') && !hasChildren(listIndex) &&
                              <DeleteIcon
                                style={{ fontSize: '1rem', marginRight: '0.4rem', cursor: 'pointer' }}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  await requestDeleteGroup(listEntry);
                                }}
                              />
                            }
                            {(groupsManagedObject[listEntry].level - reactData.minimumGroupLevel > 1) && hasChildren(listIndex) && (
                              (reactData.levelHidden[listIndex + 1] ?? reactData.defaultCollapsed) ? (
                                <ExpandMoreIcon
                                  style={{ size: 8, fontSize: '1rem' }}
                                  onClick={async () => {
                                    let keyList = Object.keys(groupsManagedObject);
                                    let kLL = keyList.length;
                                    for (let i = listIndex + 1; ((i < kLL) && (groupsManagedObject[keyList[i]].level > groupsManagedObject[listEntry].level)); i++) {
                                      if (groupsManagedObject[keyList[i]].level === (groupsManagedObject[listEntry].level + 1)) {
                                        reactData.levelHidden[i] = false;
                                      }
                                    }
                                    _savedLevelHidden = reactData.levelHidden;
                                    updateReactData({
                                      levelHidden: reactData.levelHidden
                                    }, true);
                                  }}
                                />
                              ) : (
                                <ExpandLessIcon
                                  style={{ size: 8, fontSize: '1rem' }}
                                  onClick={async () => {
                                    let keyList = Object.keys(groupsManagedObject);
                                    let kLL = keyList.length;
                                    for (let i = listIndex + 1; ((i < kLL) && (groupsManagedObject[keyList[i]].level > groupsManagedObject[listEntry].level)); i++) {
                                      reactData.levelHidden[i] = true;
                                    }
                                    _savedLevelHidden = reactData.levelHidden;
                                    updateReactData({
                                      levelHidden: reactData.levelHidden
                                    }, true);
                                  }}
                                />
                              )
                            )}
                          </Box>
                          {addGroupTarget === listEntry &&
                            <Box
                              display='flex' flexDirection='row'
                              justifyContent='flex-start'
                              alignItems='center'
                              style={{
                                marginLeft: `${(displayDepth + 1) * 1.5}rem`,
                                marginTop: 2, marginBottom: 2,
                              }}
                            >
                              <TextField
                                key={`add_group_input_${listIndex}_${addGroupRowSeed}`}
                                defaultValue={""}
                                autoFocus
                                onChange={(e) => { setAddGroupName(e.target.value); }}
                                style={AVATextStyle({ size: 1.0, margin: { top: -0.2, bottom: 0 } })}
                              />
                              <SaveIcon
                                style={{ fontSize: '0.9rem', marginLeft: '0.5rem', cursor: 'pointer' }}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  await saveNewChildGroup(listEntry, listIndex);
                                }}
                              />
                              <HighlightOffIcon
                                style={{ fontSize: '0.9rem', marginLeft: '0.4rem', cursor: 'pointer' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAddGroupTarget(null);
                                  setAddGroupName("");
                                }}
                              />
                            </Box>
                          }
                          </React.Fragment>
                        }
                      </React.Fragment>
                    ))}

                    {/* EVENTS SECTION - visually appended to the same scrolling list as Groups
                        above, but backed by entirely separate state/data (see repo memory
                        notes/events-in-groupcontrol-notes.md). No group-management actions
                        (add/move/copy/delete/drag) ever apply to these rows. Date-oriented: the
                        top-level split is Past/Upcoming (across ALL events), then adaptive
                        Year/Month date groups, then individual occurrences (which may belong to
                        different events sharing the same date). */}
                    <Box
                      display='flex' flexDirection='row'
                      justifyContent='flex-start' alignItems='center'
                      key='events_section_header'
                      style={{ marginTop: '12px', cursor: 'pointer' }}
                      onClick={async () => {
                        if (!reactData.eventOccurrences) { await loadEventOccurrences(); }
                        toggleEventsExpanded('__EVENTS_ROOT__');
                      }}
                    >
                      <EventIcon style={{ fontSize: '1.1rem', marginRight: '0.4rem' }} />
                      <Typography style={AVATextStyle({ size: 1.2, bold: true, overflow: 'visible', userSelect: 'none' })}>
                        {'Events'}
                      </Typography>
                      {reactData.eventsLoading
                        ? <CircularProgress size={14} style={{ marginLeft: '8px' }} />
                        : (eventsExpanded.has('__EVENTS_ROOT__')
                          ? <ExpandLessIcon style={{ fontSize: '1rem', marginLeft: '0.4rem' }} />
                          : <ExpandMoreIcon style={{ fontSize: '1rem', marginLeft: '0.4rem' }} />)
                      }
                    </Box>
                    {eventsExpanded.has('__EVENTS_ROOT__') && (
                      (reactData.eventOccurrences || []).length === 0
                        ? (!reactData.eventsLoading &&
                          <Typography key='events_none' style={AVATextStyle({ size: 1, color: 'textSecondary', margin: { left: 1.5 } })}>
                            {'No events found'}
                          </Typography>)
                        : ['upcoming', 'past'].map((sectionName) => {
                          const sectionEntries = sectionName === 'upcoming' ? upcomingEventOccurrences : pastEventOccurrences;
                          const isSectionExpanded = eventsExpanded.has(sectionName);
                          return (
                            <React.Fragment key={`events_section_${sectionName}`}>
                              <Box
                                display='flex' flexDirection='row'
                                justifyContent='flex-start' alignItems='center'
                                style={{ marginLeft: '1.5rem', cursor: 'pointer' }}
                                onClick={() => { toggleEventsExpanded(sectionName); }}
                              >
                                <Typography style={AVATextStyle({ size: 1.2, overflow: 'visible', userSelect: 'none', margin: { top: 0.35, bottom: 0.35, right: 0.8 } })}>
                                  {`${sectionName === 'upcoming' ? 'Upcoming' : 'Past'} (${sectionEntries.length})`}
                                </Typography>
                                {isSectionExpanded ? <ExpandLessIcon style={{ fontSize: '1rem' }} /> : <ExpandMoreIcon style={{ fontSize: '1rem' }} />}
                              </Box>
                              {isSectionExpanded && (
                                sectionEntries.length === 0
                                  ? <Typography style={AVATextStyle({ size: 0.95, color: 'textSecondary', margin: { left: 3 } })}>{'None found'}</Typography>
                                  : renderEventDateNode(sectionEntries, 0, sectionName)
                              )}
                            </React.Fragment>
                          );
                        })
                    )}

                    {/* UPLOAD SECTION - a spreadsheet ("Create new accounts" format) resolved to a people
                        list shown on the right. Tap: pick a file if none yet, otherwise show the list. */}
                    <Tooltip title={reactData.uploadedList ? 'Show the uploaded list' : 'Upload a spreadsheet of people (Create new accounts format)'}>
                      <Box
                        display='flex' flexDirection='row'
                        justifyContent='flex-start' alignItems='center'
                        key='upload_section_header'
                        style={{ marginTop: '12px', cursor: reactData.uploadBusy ? 'progress' : 'pointer' }}
                        onClick={() => {
                          if (reactData.uploadBusy) { return; }
                          if (reactData.uploadedList) { showUploadedList(); }
                          else { openUploadPicker(); }
                        }}
                      >
                        <CloudUploadIcon style={{ fontSize: '1.1rem', marginRight: '0.4rem' }} />
                        <Typography style={AVATextStyle({ size: 1.2, bold: true, overflow: 'visible', userSelect: 'none' })}>
                          {'Upload'}
                        </Typography>
                        {reactData.uploadBusy && <CircularProgress size={14} style={{ marginLeft: '8px' }} />}
                      </Box>
                    </Tooltip>
                    {reactData.uploadBusy &&
                      <Typography key='upload_busy' style={AVATextStyle({ size: 0.9, color: 'textSecondary', margin: { left: 1.5 } })}>
                        {reactData.uploadBusy}
                      </Typography>
                    }
                    {!reactData.uploadBusy && reactData.uploadedList &&
                      <Typography
                        key='upload_file_row'
                        onClick={() => { showUploadedList(); }}
                        style={AVATextStyle({
                          size: 1.2,
                          overflow: 'visible',
                          userSelect: 'none',
                          cursor: 'pointer',
                          bold: !!reactData.selectedGroupRec?.upload,
                          margin: { left: 1.5, top: 0.35, bottom: 0.35 },
                        })}
                      >
                        {`${reactData.uploadedList.fileName} (${Object.keys(reactData.uploadedList.members).length})`}
                      </Typography>
                    }
                  </Box>
                </Paper>
              </Box>
            }

            {/* RIGHT SIDE */}
            {reactData.selectedGroupRec && !reactData.selectedEventOccurrence &&
              <Box display='flex' style={{ width: isSmallScreen() ? '95%' : '50%', overflow: 'auto' }} flexDirection='column'
                justifyContent='flex-start'
                alignItems='flex-start'
                borderLeft={isSmallScreen() ? 0 : 2}
                marginLeft='16px'
                paddingLeft={'32px'}
              >
                <Tooltip title={reactData.selectedGroupRec.upload ? 'Tap to choose a different spreadsheet' : ''}>
                <Typography
                  key={`g_name`}
                  onClick={reactData.selectedGroupRec.upload
                    ? () => { openUploadPicker(); }
                    : reactData.selectedGroupRec.multi ? undefined : async () => {
                    if (!(await guardGroupAuthorization(reactData.selectedGroupRec.group_id))) { return; }
                    updateReactData({
                      viewGroupMaintenance: reactData.selectedGroupRec.group_id
                    }, true);
                  }}
                  style={AVATextStyle({
                    size: 1.5,
                    overflow: 'visible',
                    bold: true,
                    color: reactData.intersectionMode ? '#c62828' : null,
                    cursor: reactData.selectedGroupRec.upload ? 'pointer' : (reactData.selectedGroupRec.multi ? 'default' : null),
                    margin: { top: 1, bottom: 0 },
                  })}>
                  {reactData.selectedGroupRec.upload &&
                    <CloudUploadIcon style={{ fontSize: '1.3rem', marginRight: '0.4rem', verticalAlign: 'middle' }} />
                  }
                  {reactData.selectedGroupRec.group_name}
                </Typography>
                </Tooltip>
                <Box display='flex' flexDirection='row' alignItems='center'>
                  <Typography
                    onClick={reactData.selectedGroupRec.upload ? () => { showUploadIssues(); } : undefined}
                    style={AVATextStyle({
                      size: 0.9,
                      margin: { top: 0, bottom: (reactData.lower_people_filter ? 0 : 1.2) },
                      color: 'textSecondary',
                      cursor: reactData.selectedGroupRec.upload ? 'pointer' : null,
                      overflow: 'visible'
                    })}
                  >
                    {(reactData.selectedGroupRec.upload && reactData.uploadedList)
                      ? `${reactData.sortedGroupMembers?.length || 0} people from spreadsheet (${reactData.uploadedList.summary.matched} matched, ${reactData.uploadedList.summary.created} new${(reactData.uploadedList.summary.skipped > 0) ? `, ${reactData.uploadedList.summary.skipped} skipped` : ''})${(reactData.uploadedList.issues.length > 0) ? ' - tap for details' : ''}`
                      : `${reactData.sortedGroupMembers?.length || 0} ${(reactData.selectedGroupIds || []).length > 1 ? 'people across selected groups' : 'people in the group'}${(reactData.extraPeople?.length > 0) ? ` (+${reactData.extraPeople.length} ${reactData.showFamilyMembers ? 'family members' : 'primary caregivers'})` : ''}`}
                  </Typography>
                  {reactData.loadingExtraPeople &&
                    <CircularProgress size={14} style={{ marginLeft: '8px', marginBottom: (reactData.lower_people_filter ? 0 : '12px') }} />
                  }
                </Box>
                {(reactData.selectedPersonRowIds?.length > 0) &&
                  <Box display='flex' flexDirection='row'
                    justifyContent='flex-start'
                    alignItems='center'
                    style={{ marginBottom: 18, marginTop: -20 }}
                    onClick={() => {
                      updateReactData({ selectedPersonRowIds: [] }, true);
                    }}
                  >
                    <Typography
                      style={AVATextStyle({
                        size: 0.9,
                        margin: { top: 0, bottom: 0, right: 1 },
                        color: 'textSecondary',
                        overflow: 'visible'
                      })}
                    >
                      {`${reactData.selectedPersonRowIds.length} selected.  Tap to clear`}
                    </Typography>
                    <HighlightOffIcon />
                  </Box>
                }
                {!reactData.loadingExtraPeople && (reactData.showFamilyMembers || reactData.showPrimaryCaregivers) && (reactData.extraPeople?.length === 0) &&
                  <Typography
                    style={AVATextStyle({
                      size: 0.9,
                      margin: { top: 0, bottom: 1.2 },
                      color: 'textSecondary',
                      overflow: 'visible'
                    })}
                  >
                    {`No linked ${reactData.showFamilyMembers ? 'family members' : 'primary caregivers'} found`}
                  </Typography>
                }
                {reactData.lower_people_filter &&
                  <Box display='flex' flexDirection='row'
                    justifyContent='flex-start'
                    alignItems='center'
                    style={{ marginBottom: 1.2, marginTop: 0 }}
                    onClick={() => {
                      handleChangePersonFilter('');
                    }}
                  >
                    <Typography
                      style={AVATextStyle({
                        size: 0.9,
                        margin: { top: 0, bottom: 0, right: 1 },
                        color: 'textSecondary',
                        overflow: 'visible'
                      })}
                    >
                      {'This is a filtered subset.  Tap to remove the filter'}
                    </Typography>
                    <HighlightOffIcon />
                  </Box>
                }
                <Paper component={Box} width='100%' elevation={0} overflow='auto' square
                  style={{ scrollbarWidth: 'thin', flexGrow: 1, display: 'flex' }}
                >
                  <Box display='flex' flexDirection='column'
                    justifyContent='flex-start'
                    alignItems='flex-start'
                  >
                    {personListDisplayRows.map((this_row, cX) => (
                      this_row.isExtra ?
                        <Typography
                          key={`g_textextra-${cX}`}
                          style={{
                            ...AVATextStyle({
                              overflow: 'visible',
                              size: 1.2,
                              userSelect: 'none',
                              margin: { top: 0, bottom: 0.8 },
                            }),
                            paddingLeft: '24px',
                            borderRadius: '4px',
                            ...personRowSelectedStyle(this_row.person_id),
                          }}
                          onClick={(e) => {
                            if (handlePersonRowSelectClick(e, this_row, cX, personListDisplayRows)) { return; }
                            updateReactData({
                              viewPeopleMaintenance: this_row.person_id
                            }, true);
                          }}
                        >
                          {this_row.display_name}
                        </Typography>
                        : this_row.isPhantomOwner ?
                          // narrowed out of the selection by a ctrl-click intersection, but still shown
                          // (very translucent, non-interactive) as the anchor for a surviving indented extra below
                          <Typography
                            key={`g_textphantom-${cX}`}
                            style={{
                              ...AVATextStyle({
                                overflow: 'visible',
                                size: 1.2,
                                userSelect: 'none',
                                margin: { top: 0, bottom: 0.8 },
                              }),
                              opacity: 0.3,
                              borderRadius: '4px',
                            }}
                          >
                            {this_row.display_name}
                          </Typography>
                          :
                        <Typography
                          key={`g_textpeople-${cX}`}
                          style={{
                            ...AVATextStyle({
                              overflow: 'visible',
                              size: 1.2,
                              cursor: canDragManage ? 'grab' : null,
                              userSelect: 'none',
                              margin: { top: 0, bottom: 0.8 },
                            }),
                            borderRadius: '4px',
                            ...personRowSelectedStyle(this_row.person_id),
                          }}
                          onClick={async (e) => {
                            if (personRowDragActiveRef.current) {
                              return;
                            }
                            if (handlePersonRowSelectClick(e, this_row, cX, personListDisplayRows)) { return; }
                            updateReactData({
                              viewPeopleMaintenance: this_row.person_id
                            }, true);
                          }}
                          onContextMenu={async (e) => {
                            e.preventDefault();
                            updateReactData({
                              selectedPerson_id: reactData.selectedGroupMembers[this_row.person_id].person_id,
                              selectedPersonRec: await getPerson(reactData.selectedGroupMembers[this_row.person_id].person_id, '*all', true),
                              selectedPersonFirstName: (reactData.selectedGroupMembers[this_row.person_id].name.first || '').trim(),
                              selectedPersonLastName: (reactData.selectedGroupMembers[this_row.person_id].name.last || '').trim(),
                              alert: {
                                severity: 'info',
                                title: `${(reactData.selectedGroupMembers[this_row.person_id].name.first || '').trim()} ${(reactData.selectedGroupMembers[this_row.person_id].name.last || '').trim()}`,
                                message: <div>
                                  Person ID: <strong>{reactData.selectedGroupMembers[this_row.person_id].person_id}</strong></div>
                              }
                            }, true);
                          }}
                          draggable={canDragManage}
                          onDragStart={(e) => {
                            personRowDragActiveRef.current = true;
                            clearTimeout(personRowDragResetRef.current);
                            handleDragStart(e, {
                              personGroup: reactData.selectedGroup_id,
                              personObj: reactData.selectedGroupMembers[this_row.person_id],
                              intent: 'person',
                              // Slimmed to what the drop handlers use - keeps the dataTransfer payload small.
                              bulk: checkedBulkFor(this_row.person_id, (id) => {
                                const m = reactData.selectedGroupMembers?.[id];
                                return m ? { person_id: m.person_id, name: { first: m.name?.first, last: m.name?.last } } : null;
                              })
                            });
                          }}
                          onDragEnd={() => {
                            clearTimeout(personRowDragResetRef.current);
                            personRowDragResetRef.current = setTimeout(() => {
                              personRowDragActiveRef.current = false;
                            }, 150);
                          }}
                        >
                          {showPersonCheckboxes && renderPersonRowCheckbox(this_row.person_id, cX, personListDisplayRows)}
                          {`${this_row.first} ${this_row.last}`}
                        </Typography>
                    ))}
                  </Box>
                </Paper>
                <Box
                  display='flex'
                  flexDirection='row'
                  justifyContent='center'
                  alignItems='center'
                  style={{ alignSelf: 'center', marginTop: '6px' }}
                >
                  <SendIcon
                    classes={{ root: classes.rowButton }}
                    size='medium'
                    style={{ marginRight: '12px', cursor: 'pointer' }}
                    aria-label="send_mail_icon"
                    onClick={() => {
                      const rowSelection = reactData.selectedPersonRowIds || [];
                      if (rowSelection.length > 0) {
                        // A specific ctrl/shift-selected subset of the right-side list takes
                        // priority over the left-side group selection.
                        const sendMessage = rowSelection.map((person_id) => {
                          const member = reactData.selectedGroupMembers?.[person_id];
                          if (member) {
                            return { person_id, person_name: `${(member.name.first || '').trim()} ${(member.name.last || '').trim()}` };
                          }
                          const extra = (reactData.extraPeople || []).find((p) => (p.person_id === person_id));
                          return { person_id, person_name: extra?.display_name || '' };
                        });
                        if (sendMessage.length > 0) {
                          updateReactData({ sendMessage }, true);
                        }
                        return;
                      }
                      const selectedIds = reactData.selectedGroupIds || [];
                      if (selectedIds.length === 0) { return; }
                      let sendMessage = [];
                      if (reactData.intersectionMode) {
                        // ctrl-tap union mode: send to the individuals shown in the right column
                        const members = reactData.selectedGroupMembers || {};
                        for (const person_id of (reactData.sortedGroupMembers || [])) {
                          const p = members[person_id];
                          if (p) {
                            sendMessage.push({
                              person_id,
                              person_name: `${(p.name.first || '').trim()} ${(p.name.last || '').trim()}`
                            });
                          }
                        }
                      } else {
                        // Normal selection: send to root-of-selection groups
                        // (those whose parent is NOT also selected)
                        // parentOf is built from adminHierarchy where belongs_to is the actual parent group_id string
                        const selectedSet = new Set(selectedIds);
                        const parentOf = {};
                        for (const h of (state.groups.adminHierarchy || [])) {
                          if (h.belongs_to) { parentOf[h.id] = h.belongs_to; }
                        }
                        for (const group_id of selectedIds) {
                          const grp = groupsManagedObject[group_id];
                          if (!grp) { continue; }
                          const parent_id = parentOf[group_id];
                          if (!parent_id || !selectedSet.has(parent_id)) {
                            sendMessage.push({
                              group_id,
                              group_name: grp.group_name
                            });
                          }
                        }
                      }
                      if (sendMessage.length > 0) {
                        updateReactData({ sendMessage }, true);
                      }
                    }}
                    onDragOver={(e) => handleDragOver(e)}
                    onDrop={async (e) => {
                      e.preventDefault();
                      let draggedFrom = JSON.parse(e.dataTransfer.getData('id'));
                      let sendMessage = [];
                      if (draggedBulk(draggedFrom)) {
                        sendMessage.push(...draggedFrom.bulk.map((p) => ({ person_id: p.person_id, person_name: personDisplayName(p) })));
                      }
                      else if (draggedFrom.hasOwnProperty('personObj')) {
                        sendMessage.push({
                          person_id: draggedFrom.personObj.person_id,
                          person_name: `${(draggedFrom.personObj.name.first || '').trim()} ${(draggedFrom.personObj.name.last || '').trim()}`
                        });
                      }
                      else {
                        sendMessage.push({
                          group_id: draggedFrom.group_id,
                          group_name: draggedFrom.groupObj.group_name
                        });
                      }
                      updateReactData({
                        sendMessage
                      }, true);
                    }}
                    edge="start"
                  />
                  <PhotoLibraryIcon
                    classes={{ root: classes.rowButton }}
                    size='medium'
                    style={{ marginRight: '12px', opacity: hasExportablePeople ? 1 : 0.4 }}
                    aria-label="open_photo_directory_icon"
                    onDragOver={(e) => handleDragOver(e)}
                    onDrop={(e) => { handleDrop_peopleOnListAction(e, (ids) => openPhotoDirectory(ids)); }}
                    onClick={() => {
                      if (hasExportablePeople) {
                        openPhotoDirectory();
                      }
                    }}
                  />
                  <GetAppIcon
                    classes={{ root: classes.rowButton }}
                    size='medium'
                    style={{ marginRight: reactData.administrative_account ? '12px' : 0, opacity: hasExportablePeople ? 1 : 0.4 }}
                    aria-label="download_csv_icon"
                    onDragOver={(e) => handleDragOver(e)}
                    onDrop={(e) => { handleDrop_peopleOnListAction(e, (ids) => openFieldPicker(ids)); }}
                    onClick={() => {
                      if (hasExportablePeople) {
                        openFieldPicker();
                      }
                    }}
                  />
                  {reactData.administrative_account &&
                    <DeleteIcon
                      classes={{ root: classes.rowButton }}
                      size='medium'
                      style={{ alignSelf: 'center' }}
                      aria-label="trash_icon"
                      onDragOver={(e) => handleDragOver(e)}
                      onDrop={async (e) => {
                        // Same rule for removals: apply local updates only,
                        // do not force a full dialog refresh.
                        await handleDrop_removePerson(e);
                      }}
                      edge="start"
                    />
                  }
                </Box>
              </Box>
            }

            {/* RIGHT SIDE - Event occurrence attendees. Fully separate from the group right panel
                above: no rename-on-click; dragging a name to this panel's trash releases that slot. Send/Directory/Export icons are
                shared via getVisibleRawPeopleList(), which reads attendees instead of group members. */}
            {reactData.selectedEventOccurrence && !reactData.selectedGroupRec &&
              <Box display='flex' style={{ width: isSmallScreen() ? '95%' : '50%', overflow: 'auto' }} flexDirection='column'
                justifyContent='flex-start'
                alignItems='flex-start'
                borderLeft={isSmallScreen() ? 0 : 2}
                marginLeft='16px'
                paddingLeft={'32px'}
              >
                <Typography
                  key={'ev_name'}
                  style={AVATextStyle({
                    size: 1.5,
                    overflow: 'visible',
                    bold: true,
                    margin: { top: 1, bottom: 0 },
                  })}>
                  {reactData.selectedEventOccurrence.description}
                </Typography>
                <Typography
                  style={AVATextStyle({
                    size: 1.0,
                    overflow: 'visible',
                    color: 'textSecondary',
                    margin: { top: 0, bottom: 0.3 },
                  })}>
                  {`${makeDate(reactData.selectedEventOccurrence.occurrence_date).absolute}${reactData.selectedEventOccurrence.time ? ` \u2022 ${reactData.selectedEventOccurrence.time}` : ''}`}
                </Typography>
                <Typography
                  style={AVATextStyle({
                    size: 0.9,
                    margin: { top: 0, bottom: 1.2 },
                    color: 'textSecondary',
                    overflow: 'visible'
                  })}
                >
                  {`${reactData.selectedEventAttendees.length} attending`}
                </Typography>
                <Paper component={Box} width='100%' elevation={0} overflow='auto' square
                  style={{ scrollbarWidth: 'thin', flexGrow: 1, display: 'flex' }}
                >
                  <Box display='flex' flexDirection='column'
                    justifyContent='flex-start'
                    alignItems='flex-start'
                  >
                    {reactData.loadingEventAttendees
                      ? <CircularProgress size={20} style={{ margin: '8px' }} />
                      : reactData.selectedEventAttendees.length === 0
                        ? <Typography style={AVATextStyle({ size: 1, color: 'textSecondary' })}>{'No attendees signed up yet'}</Typography>
                        : eventAttendeeDisplayRows.map((attendee, aX) => (
                          <Typography
                            key={`ev_attendee_${attendee.person_id}`}
                            style={{
                              ...AVATextStyle({
                                overflow: 'visible',
                                size: 1.2,
                                cursor: 'pointer',
                                userSelect: 'none',
                                margin: { top: 0, bottom: 0.8 },
                              }),
                              borderRadius: '4px',
                              ...personRowSelectedStyle(attendee.person_id),
                            }}
                            onClick={(e) => { handlePersonRowSelectClick(e, attendee, aX, eventAttendeeDisplayRows); }}
                            draggable={canDragManage}
                            onDragStart={canDragManage
                              ? (e) => handleDragStart(e, {
                                intent: 'eventAttendee',
                                attendeeObj: attendee,
                                event_id: reactData.selectedEventOccurrence.event_id,
                                occurrence_date: reactData.selectedEventOccurrence.occurrence_date,
                                bulk: checkedBulkFor(attendee.person_id, (id) => reactData.selectedEventAttendees.find((a) => (a.person_id === id)))
                              })
                              : undefined}
                          >
                            {showPersonCheckboxes && renderPersonRowCheckbox(attendee.person_id, aX, eventAttendeeDisplayRows)}
                            {attendee.display_name}
                          </Typography>
                        ))
                    }
                  </Box>
                </Paper>
                <Box
                  display='flex'
                  flexDirection='row'
                  justifyContent='center'
                  alignItems='center'
                  style={{ alignSelf: 'center', marginTop: '6px' }}
                >
                  <SendIcon
                    classes={{ root: classes.rowButton }}
                    size='medium'
                    style={{ marginRight: '12px', opacity: (reactData.selectedEventAttendees.length > 0) ? 1 : 0.4, cursor: (reactData.selectedEventAttendees.length > 0) ? 'pointer' : 'default' }}
                    aria-label="send_mail_icon_event"
                    onDragOver={(e) => handleDragOver(e)}
                    onDrop={(e) => {
                      e.preventDefault();
                      let draggedFrom;
                      try { draggedFrom = JSON.parse(e.dataTransfer.getData('id')); }
                      catch { return; }
                      const people = draggedBulk(draggedFrom) || (draggedFrom?.attendeeObj ? [draggedFrom.attendeeObj] : (draggedFrom?.personObj ? [draggedFrom.personObj] : []));
                      if (people.length === 0) { return; }
                      updateReactData({ sendMessage: people.map((p) => ({ person_id: p.person_id, person_name: personDisplayName(p) })) }, true);
                    }}
                    onClick={() => {
                      const rowSelection = reactData.selectedPersonRowIds || [];
                      const sourceAttendees = rowSelection.length > 0
                        ? reactData.selectedEventAttendees.filter((a) => rowSelection.includes(a.person_id))
                        : reactData.selectedEventAttendees;
                      if (sourceAttendees.length === 0) { return; }
                      const sendMessage = sourceAttendees.map((a) => ({ person_id: a.person_id, person_name: a.display_name }));
                      updateReactData({ sendMessage }, true);
                    }}
                    edge="start"
                  />
                  <PhotoLibraryIcon
                    classes={{ root: classes.rowButton }}
                    size='medium'
                    style={{ marginRight: '12px', opacity: (reactData.selectedEventAttendees.length > 0) ? 1 : 0.4 }}
                    aria-label="open_photo_directory_icon_event"
                    onDragOver={(e) => handleDragOver(e)}
                    onDrop={(e) => { handleDrop_peopleOnListAction(e, (ids) => openPhotoDirectory(ids)); }}
                    onClick={() => {
                      if (reactData.selectedEventAttendees.length > 0) {
                        openPhotoDirectory();
                      }
                    }}
                  />
                  <GetAppIcon
                    classes={{ root: classes.rowButton }}
                    size='medium'
                    style={{ marginRight: canDragManage ? '12px' : 0, opacity: (reactData.selectedEventAttendees.length > 0) ? 1 : 0.4 }}
                    aria-label="download_csv_icon_event"
                    onDragOver={(e) => handleDragOver(e)}
                    onDrop={(e) => { handleDrop_peopleOnListAction(e, (ids) => openFieldPicker(ids)); }}
                    onClick={() => {
                      if (reactData.selectedEventAttendees.length > 0) {
                        openFieldPicker();
                      }
                    }}
                  />
                  {canDragManage &&
                    <Tooltip title='Drag a name here to remove them from this event'>
                      <DeleteIcon
                        classes={{ root: classes.rowButton }}
                        size='medium'
                        style={{ alignSelf: 'center' }}
                        aria-label="trash_icon_event"
                        onDragOver={(e) => handleDragOver(e)}
                        onDrop={(e) => { handleDrop_removeEventAttendee(e); }}
                      />
                    </Tooltip>
                  }
                </Box>
              </Box>
            }
          </Box>

        </React.Fragment>
          : null
      }
      {suppressGroupSelectionUI && (reactData.building === 'done') && !reactData.showPhotoDirectory &&
        <Box display='flex' flexDirection='column' justifyContent='center' alignItems='center' style={{ padding: '32px 16px' }}>
          <Typography style={{ marginBottom: 16 }}>{'Opening photo directory...'}</Typography>
          <LinearProgress style={{ width: '80%' }} />
        </Box>
      }
      {!suppressGroupSelectionUI && reactData.showFieldPicker &&
        <Dialog
          open={reactData.showFieldPicker}
          PaperProps={{ style: { borderRadius: '30px', display: 'flex', flexDirection: 'column', maxHeight: '80vh', overflow: 'hidden' } }}
          onClose={() => {
            updateReactData({
              showFieldPicker: false
            }, true);
          }}
          maxWidth='md'
          fullWidth
        >
          <Box px={2} pt={2} pb={1} style={{ flexShrink: 0 }}>
            <Typography
              style={AVATextStyle({ size: 1.3, bold: true, margin: { bottom: 0.5 } })}
            >
              {'Choose fields to include in the output file'}
            </Typography>
            <Typography
              style={AVATextStyle({ size: 0.9, color: 'textSecondary', margin: { bottom: 1 } })}
            >
              Select data to include in export columns.<br />(Report always includes User ID and Name.)
            </Typography>

            <Box display='flex' flexDirection='row' alignItems='center' flexWrap='wrap' mb={1.5} style={{ gap: '8px' }}>
              <TextField
                select
                SelectProps={{ native: true }}
                InputLabelProps={{ shrink: true }}
                label='Saved report'
                value={reactData.selectedReportId || ''}
                onChange={(e) => {
                  const reportId = e.target.value;
                  if (!reportId) {
                    updateReactData({ selectedReportId: null, reportNameInput: '', selectedExportFieldNames: [], hasUnsavedSelections: false }, true);
                    return;
                  }
                  const report = reactData.savedReports.find(r => r.report_id === reportId);
                  if (report) {
                    const validFields = report.selected_fields.filter(f =>
                      reactData.exportFieldOptions.some(opt => opt.field_key === f)
                    );
                    updateReactData({
                      selectedReportId: reportId,
                      reportNameInput: report.report_name,
                      selectedExportFieldNames: validFields,
                      hasUnsavedSelections: false
                    }, true);
                  }
                }}
                size='small'
                variant='outlined'
                style={{ minWidth: '180px' }}
              >
                <option value=''>— Select saved report —</option>
                {reactData.savedReports.map(r => (
                  <option key={r.report_id} value={r.report_id}>{r.report_name}</option>
                ))}
              </TextField>
              <TextField
                label='Report name'
                value={reactData.reportNameInput || ''}
                onChange={(e) => {
                  updateReactData({ reportNameInput: e.target.value, selectedReportId: null }, true);
                }}
                size='small'
                variant='outlined'
                style={{ minWidth: '160px' }}
              />
              <Button
                className={AVAClass.AVAButton}
                style={{ backgroundColor: 'blue', color: 'white' }}
                size='small'
                disabled={!reactData.reportNameInput?.trim() || reactData.loadingExportFields || reactData.exportInProgress}
                onClick={async () => {
                  const reportName = reactData.reportNameInput.trim();
                  const clientId = pSession?.client_id;
                  const exportScope = 'people_list_shared';
                  const reportId = reactData.selectedReportId
                    || (sanitizeExportBaseName(reportName, 'report') + '_' + Date.now());
                  await saveReport({ clientId, exportScope, reportId, reportName, selectedFieldNames: reactData.selectedExportFieldNames });
                  const savedReports = await listSavedReports({ clientId, exportScope });
                  updateReactData({ savedReports, selectedReportId: reportId, hasUnsavedSelections: false }, true);
                }}
              >
                {'Save Report'}
              </Button>
            </Box>

            {reactData.exportInProgress && (reactData.exportProgressTotal > 0) &&
              <Box mb={1.5}>
                <Typography style={AVATextStyle({ size: 0.9, margin: { bottom: 0.4 } })}>
                  {`${reactData.exportProgressLabel || 'Preparing export data...'} ${reactData.exportProgressCurrent}/${reactData.exportProgressTotal}`}
                </Typography>
                <LinearProgress
                  variant='determinate'
                  value={Math.min(100, Math.round((reactData.exportProgressCurrent / reactData.exportProgressTotal) * 100))}
                />
              </Box>
            }
          </Box>
          <Box px={2} pb={1} style={{ flexGrow: 1, overflowY: 'auto' }}>
            {reactData.loadingExportFields
              ?
              <Typography style={AVATextStyle({ size: 1 })}>
                {'Loading field list...'}
              </Typography>
              :
              <Box
                display='flex'
                flexDirection={(reactData.window_width < 960) ? 'column' : 'row'}
                style={{ gap: '12px' }}
              >
                {reactData.exportFieldOptions.length === 0
                  ?
                  <Typography style={AVATextStyle({ size: 1 })}>
                    {'No DataDictionary fields were found for this client.'}
                  </Typography>
                  :
                  <React.Fragment>
                    <Box
                      style={{
                        flex: 1,
                        minWidth: 0,
                        border: '1px solid #ddd',
                        borderRadius: '8px',
                        padding: '8px',
                        maxHeight: '46vh',
                        overflowY: 'auto'
                      }}
                    >
                      <Typography style={AVATextStyle({ size: 0.9, bold: true, margin: { left: 0.6, bottom: 0.4 } })}>
                        {'Available fields'}
                      </Typography>
                      {Object.keys(reactData.exportFieldOptions.reduce((acc, fieldRec) => {
                        const category = fieldRec.category || 'Other';
                        if (!acc[category]) {
                          acc[category] = [];
                        }
                        acc[category].push(fieldRec);
                        return acc;
                      }, {})).sort((a, b) => a.localeCompare(b)).map((categoryKey) => {
                        const groupedFields = reactData.exportFieldOptions.filter((fieldRec) => {
                          return (fieldRec.category || 'Other') === categoryKey;
                        });
                        return (
                          <Box key={`csv_field_group_${categoryKey}`} mb={1}>
                            <Typography
                              style={AVATextStyle({ size: 0.9, bold: true, margin: { left: 1, top: 0.5, bottom: 0.2 } })}
                            >
                              {categoryKey}
                            </Typography>
                            {groupedFields.map((fieldRec) => {
                              const isChecked = reactData.selectedExportFieldNames.includes(fieldRec.field_key);
                              return (
                                <FormControlLabel
                                  key={`csv_field_${fieldRec.field_key}`}
                                  control={
                                    <Checkbox
                                      color='primary'
                                      style={{ marginLeft: '0.7rem' }}
                                      checked={isChecked}
                                      disabled={reactData.exportInProgress}
                                      onChange={() => {
                                        toggleExportFieldSelection(fieldRec.field_key);
                                      }}
                                    />
                                  }
                                  label={
                                    <span>
                                      {fieldRec.description}
                                      {Array.isArray(fieldRec.export_formats) && (
                                        <span style={{
                                          marginLeft: '6px', fontSize: '0.65em', color: 'white',
                                          backgroundColor: (fieldRec.export_formats.includes('pdf') && !fieldRec.export_formats.includes('csv')) ? '#1565C0' : '#2E7D32',
                                          borderRadius: '8px', padding: '1px 5px',
                                        }}>
                                          {(fieldRec.export_formats.includes('pdf') && !fieldRec.export_formats.includes('csv')) ? 'PDF' : 'CSV/XLS'}
                                        </span>
                                      )}
                                    </span>
                                  }
                                />
                              );
                            })}
                          </Box>
                        );
                      })}
                    </Box>
                    <Box
                      style={{
                        flex: 1,
                        minWidth: 0,
                        border: '1px solid #ddd',
                        borderRadius: '8px',
                        padding: '8px',
                        maxHeight: '46vh',
                        overflowY: 'auto'
                      }}
                    >
                      <Typography style={AVATextStyle({ size: 0.9, bold: true, margin: { left: 0.6, bottom: 0.2 } })}>
                        {`Selected fields (${reactData.selectedExportFieldNames.length})`}
                      </Typography>
                      <Typography style={AVATextStyle({ size: 0.8, color: 'textSecondary', margin: { left: 0.6, bottom: 0.6 } })}>
                        {'Drag rows to change export order.'}
                      </Typography>
                      {reactData.selectedExportFieldNames.length === 0
                        ?
                        <Typography style={AVATextStyle({ size: 0.9, color: 'textSecondary', margin: { left: 0.6 } })}>
                          {'No fields selected yet.'}
                        </Typography>
                        :
                        reactData.selectedExportFieldNames
                          .map((fieldKey, index) => {
                            const fieldRec = reactData.exportFieldOptions.find(opt => opt.field_key === fieldKey);
                            if (!fieldRec) {
                              return null;
                            }
                            const category = fieldRec.category || 'Other';
                            const previousFieldKey = reactData.selectedExportFieldNames[index - 1];
                            const previousCategory = previousFieldKey
                              ? (reactData.exportFieldOptions.find(opt => opt.field_key === previousFieldKey)?.category || 'Other')
                              : null;
                            const showCategoryHeader = (index === 0) || (category !== previousCategory);

                            return (
                              <React.Fragment key={`selected_export_field_row_${fieldRec.field_key}_${index}`}>
                                {showCategoryHeader &&
                                  <Typography
                                    style={AVATextStyle({ size: 0.8, bold: true, margin: { left: 0.6, top: 0.6, bottom: 0.2 } })}
                                  >
                                    {category}
                                  </Typography>
                                }
                                <Box
                                  draggable={!reactData.exportInProgress}
                                  onDragStart={(event) => {
                                    if (reactData.exportInProgress) {
                                      return;
                                    }
                                    event.dataTransfer.effectAllowed = 'move';
                                    event.dataTransfer.setData('selectedExportFieldIndex', `${index}`);
                                    setSelectedFieldDragIndex(index);
                                    setSelectedFieldDropTargetIndex(index);
                                  }}
                                  onDragEnd={() => {
                                    setSelectedFieldDropTargetIndex(null);
                                    setSelectedFieldDragIndex(null);
                                  }}
                                  onDragOver={(event) => {
                                    if (!reactData.exportInProgress) {
                                      event.preventDefault();
                                      if (selectedFieldDropTargetIndex !== index) {
                                        setSelectedFieldDropTargetIndex(index);
                                      }
                                    }
                                  }}
                                  onDragEnter={() => {
                                    if (!reactData.exportInProgress && selectedFieldDropTargetIndex !== index) {
                                      setSelectedFieldDropTargetIndex(index);
                                    }
                                  }}
                                  onDragLeave={(event) => {
                                    if (!event.currentTarget.contains(event.relatedTarget)) {
                                      setSelectedFieldDropTargetIndex(null);
                                    }
                                  }}
                                  onDrop={(event) => {
                                    if (!reactData.exportInProgress) {
                                      handleSelectedFieldDrop(event, index);
                                    }
                                  }}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    border: (selectedFieldDropTargetIndex === index && selectedFieldDragIndex !== index)
                                      ? '2px dashed #1976d2'
                                      : '1px solid #e0e0e0',
                                    borderRadius: '6px',
                                    padding: '6px 8px',
                                    marginBottom: '6px',
                                    backgroundColor: (selectedFieldDropTargetIndex === index && selectedFieldDragIndex !== index)
                                      ? '#e3f2fd'
                                      : '#fafafa',
                                    opacity: reactData.exportInProgress ? 0.6 : 1,
                                    cursor: reactData.exportInProgress ? 'default' : 'move'
                                  }}
                                >
                                  <Box style={{ width: '38px', color: '#777', textAlign: 'center', fontWeight: 700 }}>
                                    {`#${index + 1}`}
                                  </Box>
                                  <Box style={{ color: '#777', marginRight: '6px', fontSize: '1rem', lineHeight: 1 }}>
                                    {'::'}
                                  </Box>
                                  <Box style={{ flexGrow: 1, minWidth: 0 }}>
                                    <Typography style={AVATextStyle({ size: 0.88 })}>
                                      {fieldRec.description}
                                    </Typography>
                                  </Box>
                                  <Button
                                    size='small'
                                    disabled={reactData.exportInProgress}
                                    onClick={() => toggleExportFieldSelection(fieldRec.field_key)}
                                    style={{ minWidth: '56px' }}
                                  >
                                    {'Remove'}
                                  </Button>
                                </Box>
                              </React.Fragment>
                            );
                          })}
                    </Box>
                  </React.Fragment>
                }
              </Box>
            }
          </Box>
          <DialogActions className={classes.buttonArea} style={{ marginBottom: '0' }} >
            {reactData.showDownloadConfirm
              ?
              <Box display='flex' flexDirection='column' alignItems='center' style={{ width: '100%', gap: '8px' }}>
                <Typography style={AVATextStyle({ size: 0.95, bold: true, margin: { bottom: 0.5 } })}>
                  {'These selections haven\u2019t been saved as a report.'}
                </Typography>
                <Box display='flex' flexDirection='row' style={{ gap: '8px' }}>
                  <Button
                    className={AVAClass.AVAButton}
                    style={{ backgroundColor: 'blue', color: 'white' }}
                    size='small'
                    onClick={() => updateReactData({ showDownloadConfirm: null }, true)}
                  >
                    {'Go back and save'}
                  </Button>
                  <Button
                    className={AVAClass.AVAButton}
                    style={{ backgroundColor: 'green', color: 'white' }}
                    size='small'
                    onClick={async () => {
                      const fmt = reactData.showDownloadConfirm;
                      updateReactData({ showDownloadConfirm: null }, true);
                      const fn = fmt === 'xlsx' ? downloadCurrentPeopleListXlsx : fmt === 'pdf' ? downloadCurrentPeopleListPdf : downloadCurrentPeopleListCsv;
                      const result = await fn();
                      if (result) updateReactData({ showFieldPicker: false }, true);
                    }}
                  >
                    {`Download ${reactData.showDownloadConfirm === 'xlsx' ? 'Excel' : reactData.showDownloadConfirm === 'pdf' ? 'PDF' : 'CSV'} anyway`}
                  </Button>
                  <Button
                    className={AVAClass.AVAButton}
                    style={{ backgroundColor: 'red', color: 'white' }}
                    size='small'
                    onClick={() => updateReactData({ showFieldPicker: false }, true)}
                  >
                    {'Cancel'}
                  </Button>
                </Box>
              </Box>
              :
              (() => {
                const selectedFieldObjects = reactData.exportFieldOptions.filter(
                  f => reactData.selectedExportFieldNames.includes(f.field_key));
                const csvBlockers = selectedFieldObjects
                  .filter(f => Array.isArray(f.export_formats) && !f.export_formats.includes('csv'))
                  .map(f => f.description);
                const xlsxBlockers = selectedFieldObjects
                  .filter(f => Array.isArray(f.export_formats) && !f.export_formats.includes('xlsx'))
                  .map(f => f.description);
                const pdfBlockers = selectedFieldObjects
                  .filter(f => Array.isArray(f.export_formats) && !f.export_formats.includes('pdf'))
                  .map(f => f.description);
                return (
              <React.Fragment>
            <Tooltip placement='top' title={csvBlockers.length > 0 ? `Not available with: ${csvBlockers.join(', ')}` : ''}>
              <span>
            <Button
              className={AVAClass.AVAButton}
              style={{ backgroundColor: csvBlockers.length > 0 ? '#aaa' : 'green', color: 'white' }}
              size='small'
              onClick={async () => {
                if (reactData.hasUnsavedSelections && reactData.selectedExportFieldNames.length > 0) {
                  updateReactData({ showDownloadConfirm: 'csv' }, true);
                  return;
                }
                const result = await downloadCurrentPeopleListCsv();
                if (result) {
                  updateReactData({
                    showFieldPicker: false
                  }, true);
                }
              }}
              disabled={reactData.loadingExportFields || reactData.exportInProgress || csvBlockers.length > 0}
            >
              {'Download CSV'}
            </Button>
              </span>
            </Tooltip>
            <Tooltip placement='top' title={xlsxBlockers.length > 0 ? `Not available with: ${xlsxBlockers.join(', ')}` : ''}>
              <span>
            <Button
              className={AVAClass.AVAButton}
              style={{ backgroundColor: xlsxBlockers.length > 0 ? '#aaa' : 'green', color: 'white' }}
              size='small'
              onClick={async () => {
                if (reactData.hasUnsavedSelections && reactData.selectedExportFieldNames.length > 0) {
                  updateReactData({ showDownloadConfirm: 'xlsx' }, true);
                  return;
                }
                const result = await downloadCurrentPeopleListXlsx();
                if (result) {
                  updateReactData({
                    showFieldPicker: false
                  }, true);
                }
              }}
              disabled={reactData.loadingExportFields || reactData.exportInProgress || xlsxBlockers.length > 0}
            >
              {'Download Excel'}
            </Button>
              </span>
            </Tooltip>
            <Tooltip placement='top' title={pdfBlockers.length > 0 ? `Not available with: ${pdfBlockers.join(', ')}` : ''}>
              <span>
            <Button
              className={AVAClass.AVAButton}
              style={{ backgroundColor: pdfBlockers.length > 0 ? '#aaa' : 'blue', color: 'white' }}
              size='small'
              onClick={async () => {
                if (reactData.hasUnsavedSelections && reactData.selectedExportFieldNames.length > 0) {
                  updateReactData({ showDownloadConfirm: 'pdf' }, true);
                  return;
                }
                const result = await downloadCurrentPeopleListPdf();
                if (result) {
                  updateReactData({
                    showFieldPicker: false
                  }, true);
                }
              }}
              disabled={reactData.loadingExportFields || reactData.exportInProgress || pdfBlockers.length > 0}
            >
              {'Download PDF'}
            </Button>
              </span>
            </Tooltip>
            <Button
              className={AVAClass.AVAButton}
              style={{ backgroundColor: 'red', color: 'white' }}
              size='small'
              onClick={() => {
                updateReactData({
                  showFieldPicker: false
                }, true);
              }}
              disabled={reactData.exportInProgress}
            >
              {'Close'}
            </Button>
              </React.Fragment>
                );
              })()
            }
          </DialogActions>
        </Dialog>
      }
      {reactData.showExportFilterPrompt && (
        <ExportFilterPrompt
          promptSpecs={reactData.exportFilterPromptSpecs || []}
          onComplete={async (resolvedValues) => {
            updateReactData({ showExportFilterPrompt: false }, true);
            const result = await downloadCurrentPeopleListPdf(resolvedValues);
            if (result) { updateReactData({ showFieldPicker: false }, true); }
          }}
          onCancel={() => updateReactData({ showExportFilterPrompt: false }, true)}
        />
      )}
      {reactData.showPhotoDirectory &&
        (() => {
          const bypassMode = !!(preSelectedGroup && preSelectedFunction === 'directory');
          const closeDirectory = () => {
            updateReactData({ showPhotoDirectory: false, photoDirectoryPeople: [] }, true);
            if (bypassMode) { onCancel(); }
          };
          return (
        <Dialog
          open={reactData.showPhotoDirectory}
          onClose={closeDirectory}
          fullScreen
          scroll='paper'
          PaperProps={{
            style: {
              margin: 0,
              height: '100%',
              maxHeight: '100%',
              overflow: 'hidden'
            }
          }}
        >
          <Box style={{ height: '100%', minHeight: 0, overflow: 'hidden' }}>
            <GroupPhotoDirectory
              options={{
                groupMemberList: reactData.photoDirectoryPeople,
                pClient: pSession.client_id,
                pGroup: reactData.selectedGroup_id,
                pGroupName: reactData.selectedEventOccurrence?.description || reactData.selectedGroupRec?.group_name || reactData.selectedGroup_id,
                groupFilters: (reactData.selectedEventOccurrence || reactData.selectedGroupRec?.upload)
                  ? []
                  : Object.entries(reactData.selectedGroupMembersPerGroup || {}).map(([groupId, members]) => ({
                    groupId,
                    groupName: groupsManagedObject[groupId]?.group_name || groupId,
                    personIds: Object.keys(members || {}),
                  })),
                hideContactInfo: reactData.no_contact_directory
              }}
              onReset={closeDirectory}
            />
          </Box>
        </Dialog>
          );
        })()
      }
      {moveGroupSource &&
        <Dialog
          open={!!moveGroupSource}
          onClose={() => { setMoveGroupSource(null); setMoveGroupCandidate(null); setMoveGroupFilter(""); setMoveGroupExpanded(new Set()); }}
          PaperProps={{ style: { borderRadius: '30px', display: 'flex', flexDirection: 'column', maxHeight: '80vh' } }}
          maxWidth='sm'
          fullWidth
        >
          <Box px={2} pt={2} pb={1} style={{ flexShrink: 0 }}>
            <Typography style={AVATextStyle({ size: 1.3, bold: true, margin: { bottom: 0.5 } })}>
              {`Move or copy "${groupsManagedObject[moveGroupSource]?.group_name}" to a new parent`}
            </Typography>
            <TextField
              autoFocus
              placeholder='Filter groups...'
              value={moveGroupFilter}
              onChange={(e) => { setMoveGroupFilter(e.target.value); }}
              style={{ width: '100%' }}
              variant='standard'
            />
          </Box>
          <Box px={2} pb={1} style={{ flexGrow: 1, overflowY: 'auto' }}>
            {(() => {
              const disabledDescendants = new Set(getDescendants(moveGroupSource));
              const currentParentId = myParent(moveGroupSource);
              const lowerFilter = moveGroupFilter.trim().toLowerCase();
              const allCandidateIds = Object.keys(groupsManagedObject).filter((id) => (
                (id !== moveGroupSource)
                && (groupsManagedObject[id].group_type === 'admin')
                && isMoveDestinationAuthorized(id)
              ));
              const candidateIdSet = new Set(allCandidateIds);

              // Base the "lowest 2 levels" default on the shallowest level actually PRESENT among
              // this picker's candidates, not reactData.minimumGroupLevel (the whole tree's floor)
              // - some clients have candidate roots that sit deeper than the tree's absolute
              // minimum (e.g. an unauthorized or non-admin ancestor above them), which would
              // otherwise leave only that one root row visible with its children stuck collapsed.
              const candidateMinLevel = Math.min(...allCandidateIds.map((id) => groupsManagedObject[id].level));

              // Parent -> immediate children map (children scoped to allCandidateIds only) drives
              // both the eyeball expand icon and the collapse/expand visibility walk below.
              const childrenMap = {};
              allCandidateIds.forEach((id) => {
                const parentId = myParent(id);
                if (parentId && candidateIdSet.has(parentId)) {
                  (childrenMap[parentId] = childrenMap[parentId] || []).push(id);
                }
              });

              // Lowest + next-to-lowest levels always show; deeper rows require every ancestor
              // down the chain to have been individually expanded via the eyeball icon. A parent
              // that's excluded from candidates entirely (e.g. moveGroupSource itself, which never
              // renders a row and so can never be expanded) can never reveal its own descendants -
              // those rows stay hidden past the default 2 levels rather than falling back to visible.
              const isRowVisible = (id) => {
                const relLevel = groupsManagedObject[id].level - candidateMinLevel;
                if (relLevel < 2) { return true; }
                const parentId = myParent(id);
                if (!parentId) { return true; }
                if (!candidateIdSet.has(parentId)) { return false; }
                return moveGroupExpanded.has(parentId) && isRowVisible(parentId);
              };

              const searchFiltered = lowerFilter
                ? allCandidateIds.filter((id) => groupsManagedObject[id].group_name.toLowerCase().includes(lowerFilter))
                : allCandidateIds;
              // An active text filter bypasses collapse state entirely - the point of searching is
              // to jump straight to a match regardless of what's currently expanded.
              const visibleCandidateIds = lowerFilter ? searchFiltered : searchFiltered.filter(isRowVisible);

              if (visibleCandidateIds.length === 0) {
                return (
                  <Typography style={AVATextStyle({ size: 1, color: 'textSecondary' })}>
                    {'No matching groups found.'}
                  </Typography>
                );
              }
              return visibleCandidateIds.map((id) => {
                const isDescendant = disabledDescendants.has(id);
                const isCurrentParent = (id === currentParentId);
                const disabled = isDescendant || isCurrentParent;
                const isSelected = (moveGroupCandidate === id);
                const hasChildrenHere = (childrenMap[id]?.length > 0);
                const isExpanded = moveGroupExpanded.has(id);
                return (
                  <Box
                    key={`move_candidate_${id}`}
                    display='flex' flexDirection='row' alignItems='center'
                    onClick={() => { if (!disabled) { setMoveGroupCandidate(id); } }}
                    style={{
                      marginLeft: `${(groupsManagedObject[id].level - reactData.minimumGroupLevel) * 1.5}rem`,
                      padding: '4px 8px',
                      borderRadius: '6px',
                      cursor: disabled ? 'default' : 'pointer',
                      opacity: disabled ? 0.4 : 1,
                      backgroundColor: isSelected ? (reactData.isDarkMode ? '#0d47a1' : '#90caf9') : 'transparent',
                    }}
                  >
                    <Typography style={AVATextStyle({ size: 1.0 })}>
                      {`${groupsManagedObject[id].group_name}${isDescendant ? ' (would create a loop)' : (isCurrentParent ? ' (current location)' : '')}`}
                    </Typography>
                    {hasChildrenHere && !lowerFilter && (
                      isExpanded ? (
                        <ExpandLessIcon
                          style={{ fontSize: '1rem', marginLeft: '0.4rem', cursor: 'pointer' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMoveGroupExpanded((prev) => {
                              const next = new Set(prev);
                              next.delete(id);
                              return next;
                            });
                          }}
                        />
                      ) : (
                        <ExpandMoreIcon
                          style={{ fontSize: '1rem', marginLeft: '0.4rem', cursor: 'pointer' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMoveGroupExpanded((prev) => new Set(prev).add(id));
                          }}
                        />
                      )
                    )}
                  </Box>
                );
              });
            })()}
          </Box>
          <DialogActions className={classes.buttonArea}>
            <Button
              className={AVAClass.AVAButton}
              style={{ backgroundColor: moveGroupCandidate ? 'blue' : '#aaa', color: 'white' }}
              size='small'
              disabled={!moveGroupCandidate}
              onClick={async () => { await performMoveGroup(moveGroupSource, moveGroupCandidate); }}
            >
              {'Move Here'}
            </Button>
            <Button
              className={AVAClass.AVAButton}
              style={{ backgroundColor: moveGroupCandidate ? 'green' : '#aaa', color: 'white' }}
              size='small'
              disabled={!moveGroupCandidate}
              onClick={async () => { await performCopyGroup(moveGroupSource, moveGroupCandidate); }}
            >
              {'Copy Here'}
            </Button>
            <Button
              className={AVAClass.AVAButton}
              style={{ backgroundColor: 'red', color: 'white' }}
              size='small'
              onClick={() => { setMoveGroupSource(null); setMoveGroupCandidate(null); setMoveGroupFilter(""); setMoveGroupExpanded(new Set()); }}
            >
              {'Cancel'}
            </Button>
          </DialogActions>
        </Dialog>
      }
      {eventDropConfirm &&
        <AVAConfirm
          promptText={[
            'Add to Event?',
            `Add ${(eventDropConfirm.people.length === 1) ? eventDropConfirm.people[0].person_name : `${eventDropConfirm.people.length} people (${listFromArray(eventDropConfirm.people.map((p) => p.person_name))})`} to ${eventDropConfirm.entry.description} on ${makeDate(eventDropConfirm.entry.occurrence_date).absolute}?`,
            ...((eventDropConfirm.entry.occurrence_date < todayNumeric$) ? ['This occurrence is in the past - no notification will be sent.'] : [])
          ]}
          cancelText={'Cancel'}
          confirmText={'Add'}
          onCancel={() => { setEventDropConfirm(null); }}
          onConfirm={async () => {
            const pending = eventDropConfirm;
            setEventDropConfirm(null);
            await executeAddPeopleToEvent(pending);
          }}
        />
      }
      {/* Upload's file picker - kept outside the left panel, which is hidden on small screens while the right side shows. */}
      <input
        type='file'
        accept='.xlsx,.xls,.csv'
        ref={uploadInputRef}
        style={{ display: 'none' }}
        onChange={handleUploadFileChosen}
      />
      {uploadCreateConfirm &&
        <AVAConfirm
          promptText={[
            'Create new accounts?',
            `${uploadCreateConfirm.fileName}: ${uploadCreateConfirm.matched.length} matched existing account${(uploadCreateConfirm.matched.length === 1) ? '' : 's'}.`,
            `${uploadCreateConfirm.unmatched.length} ${(uploadCreateConfirm.unmatched.length === 1) ? 'row has' : 'rows have'} no matching account (by email, phone, or name): ${listFromArray(uploadCreateConfirm.unmatched.map((r) => `${r.firstName} ${r.lastName}`))}.`,
            `Create ${(uploadCreateConfirm.unmatched.length === 1) ? 'an account for this person' : 'accounts for these people'}, or continue with matched people only?`
          ]}
          cancelText={'Matched only'}
          confirmText={'Create'}
          onCancel={async () => {
            const pending = uploadCreateConfirm;
            setUploadCreateConfirm(null);
            await finishUpload(pending, false);
          }}
          onConfirm={async () => {
            const pending = uploadCreateConfirm;
            setUploadCreateConfirm(null);
            await finishUpload(pending, true);
          }}
        />
      }
      {eventRemoveConfirm &&
        <AVAConfirm
          promptText={[
            'Remove from Event?',
            `Remove ${(eventRemoveConfirm.attendees.length === 1) ? (eventRemoveConfirm.attendees[0].display_name || eventRemoveConfirm.attendees[0].person_id) : `${eventRemoveConfirm.attendees.length} people (${listFromArray(eventRemoveConfirm.attendees.map((a) => a.display_name || a.person_id))})`} from ${eventRemoveConfirm.entry.description} on ${makeDate(eventRemoveConfirm.entry.occurrence_date).absolute}?`,
            ...((eventRemoveConfirm.entry.occurrence_date < todayNumeric$) ? ['This occurrence is in the past - no notification will be sent.'] : [])
          ]}
          cancelText={'Cancel'}
          confirmText={'Remove'}
          onCancel={() => { setEventRemoveConfirm(null); }}
          onConfirm={async () => {
            const pending = eventRemoveConfirm;
            setEventRemoveConfirm(null);
            await executeRemoveAttendeesFromEvent(pending);
          }}
        />
      }
      {deleteGroupConfirmTarget &&
        <AVAConfirm
          promptText={[
            'Are you sure?',
            `Delete "${groupsManagedObject[deleteGroupConfirmTarget]?.group_name || 'this group'}"? This cannot be undone.`
          ]}
          cancelText={'Cancel'}
          confirmText={'Delete'}
          onCancel={() => { setDeleteGroupConfirmTarget(null); }}
          onConfirm={async () => {
            const groupName = groupsManagedObject[deleteGroupConfirmTarget]?.group_name;
            setDeleteGroupConfirmTarget(null);
            await executeDeleteGroup(deleteGroupConfirmTarget, groupName);
          }}
        />
      }
      {removeConflict && removeConflict.bulk &&
        <AVAConfirm
          promptText={[
            'Still a Member of a Sub-Group',
            `Some of these people are also still active members of sub-groups of ${groupsManagedObject[removeConflict.draggedFrom.personGroup]?.group_name || 'this group'}: ${Object.entries(removeConflict.conflictsByPerson).map(([pid, gids]) => `${personDisplayName(removeConflict.draggedFrom.bulk.find((p) => (p.person_id === pid)))} (${listFromArray(gids.map(g => groupsManagedObject[g]?.group_name || g))})`).join('; ')}.`,
            `${removeConflict.action === 'move' ? 'Moving' : 'Removing'} them from here alone won't fully remove their access to this branch. Tap "Remove From All" to also remove them from those sub-groups at the same time.`
          ]}
          cancelText={'Cancel'}
          confirmText={'Remove From All'}
          onCancel={() => { setRemoveConflict(null); }}
          onConfirm={async () => {
            const { draggedFrom, droppedOn, conflictsByPerson, action } = removeConflict;
            setRemoveConflict(null);
            await runBulkGroupOp(action, draggedFrom, droppedOn, conflictsByPerson);
          }}
        />
      }
      {removeConflict && !removeConflict.bulk &&
        <AVAConfirm
          promptText={[
            'Still a Member of a Sub-Group',
            `${(removeConflict.draggedFrom.personObj.name?.first || '').trim() || 'This person'} is also still an active member of ${listFromArray(removeConflict.conflictGroupIds.map(g => groupsManagedObject[g]?.group_name || g))}, which ${removeConflict.conflictGroupIds.length > 1 ? 'are' : 'is'} sub-group${removeConflict.conflictGroupIds.length > 1 ? 's' : ''} of ${groupsManagedObject[removeConflict.draggedFrom.personGroup]?.group_name || 'this group'}.`,
            `${removeConflict.action === 'move' ? 'Moving' : 'Removing'} them from here alone won't fully remove their access to this branch. Remove them from the sub-group${removeConflict.conflictGroupIds.length > 1 ? 's' : ''} first, or tap "Remove From All" to also remove them from the sub-group${removeConflict.conflictGroupIds.length > 1 ? 's' : ''} at the same time.`
          ]}
          cancelText={'Cancel'}
          confirmText={'Remove From All'}
          onCancel={() => { setRemoveConflict(null); }}
          onConfirm={async () => {
            const { draggedFrom, droppedOn, conflictGroupIds, action } = removeConflict;
            setRemoveConflict(null);
            if (action === 'move') {
              await executeMovePerson(draggedFrom, droppedOn, conflictGroupIds);
            }
            else {
              await executeRemovePersonFromGroup(draggedFrom, conflictGroupIds);
            }
          }}
        />
      }
      {reactData.sendMessage &&
        <MessageForm
          pPerson={state.session.patient_id}
          pClient={state.session.client_id}
          pMessageList={[]}
          pSession={state.session}
          onReset={() => {
            updateReactData({
              sendMessage: false
            }, true);
          }}
          options={{
            newMessage: true,
            recipients: reactData.sendMessage
          }}
        />
      }
      {reactData.viewPeopleMaintenance &&
        <PeopleMaintenance
          person_id={reactData.viewPeopleMaintenance}
          key={`goForPeople_${reactData.viewPeopleMaintenance}`}
          initialValues={{ color: 'green' }}
          options={{
            sectionToShow: ['snapshot']
          }}
          onClose={async () => {
            const editedPersonId = reactData.viewPeopleMaintenance;
            let reactUpd = {
              viewPeopleMaintenance: false,
              updatesMade: true,
            };

            if (editedPersonId) {
              const freshPerson = await getPerson(editedPersonId, '*all', true).catch(() => null);
              const freshDisplayName = String(
                freshPerson?.display_name
                || `${freshPerson?.name?.first || ''} ${freshPerson?.name?.last || ''}`.trim()
                || ''
              ).trim();

              if (freshPerson?.person_id && state.accessList?.[pSession.client_id]?.list) {
                dispatch({
                  type: SET_ACCESSLIST,
                  payload: {
                    ...state.accessList,
                    [pSession.client_id]: {
                      ...state.accessList[pSession.client_id],
                      list: state.accessList[pSession.client_id].list.map((personRec) => {
                        if (personRec.person_id !== editedPersonId) {
                          return personRec;
                        }
                        return {
                          ...personRec,
                          ...freshPerson,
                          name: freshPerson.name || personRec.name,
                          display_name: freshDisplayName || personRec.display_name,
                          search_data: freshPerson.search_data || personRec.search_data,
                        };
                      })
                    }
                  }
                });
              }

              if (reactData.selectedGroupMembers?.[editedPersonId]) {
                reactUpd.selectedGroupMembers = {
                  ...reactData.selectedGroupMembers,
                  [editedPersonId]: {
                    ...reactData.selectedGroupMembers[editedPersonId],
                    ...(freshPerson || {}),
                    name: freshPerson?.name || reactData.selectedGroupMembers[editedPersonId]?.name,
                    display_name: freshDisplayName || reactData.selectedGroupMembers[editedPersonId]?.display_name,
                    search_data: freshPerson?.search_data || reactData.selectedGroupMembers[editedPersonId]?.search_data,
                  }
                };
                reactUpd.sortedGroupMembers = sortGroupMembers(reactUpd.selectedGroupMembers);
              }

              if (reactData.selectedGroupMembersPerGroup && Object.keys(reactData.selectedGroupMembersPerGroup).length > 0) {
                const nextMembersPerGroup = { ...reactData.selectedGroupMembersPerGroup };
                let changed = false;
                Object.keys(nextMembersPerGroup).forEach((groupId) => {
                  const thisGroupMembers = nextMembersPerGroup[groupId] || {};
                  if (!thisGroupMembers[editedPersonId]) {
                    return;
                  }
                  nextMembersPerGroup[groupId] = {
                    ...thisGroupMembers,
                    [editedPersonId]: {
                      ...thisGroupMembers[editedPersonId],
                      ...(freshPerson || {}),
                      name: freshPerson?.name || thisGroupMembers[editedPersonId]?.name,
                      display_name: freshDisplayName || thisGroupMembers[editedPersonId]?.display_name,
                      search_data: freshPerson?.search_data || thisGroupMembers[editedPersonId]?.search_data,
                    }
                  };
                  changed = true;
                });
                if (changed) {
                  reactUpd.selectedGroupMembersPerGroup = nextMembersPerGroup;
                }
              }
            }

            if (reactData.selectedGroup_id) {
              // Live DB fetch (bypass cache) so edits are visible immediately
              reactUpd.selectedGroupMembers = await selectMembers(reactData.selectedGroup_id, { live: true });
              reactUpd.sortedGroupMembers = sortGroupMembers(reactUpd.selectedGroupMembers);
              reactUpd.showFamilyMembers = false;
              reactUpd.showPrimaryCaregivers = false;
            }
            updateReactData(reactUpd, true);
            // Silent background re-check after Lambda has had time to run
            if (reactData.selectedGroup_id) {
              const groupIdAtClose = reactData.selectedGroup_id;
              setTimeout(async () => {
                if (!isMounted.current) return;
                const freshMembers = await selectMembers(groupIdAtClose, { live: true });
                updateReactData({
                  selectedGroupMembers: freshMembers,
                  sortedGroupMembers: sortGroupMembers(freshMembers),
                  showFamilyMembers: false,
                  showPrimaryCaregivers: false,
                }, true);
              }, 4000);
            }
          }}
        />
      }
      {reactData.viewGroupMaintenance &&
        <GroupMaintenance
          pK={reactData.viewGroupMaintenance}
          client_id={state.session.client_id}
          overrideValues={null}
          tableName='Groups'
          pKName='group_id'
          options={{
            sectionToShow: null,
            color: 'blue',
            groupsManagedObject,
            minimumGroupLevel: reactData.minimumGroupLevel,

          }}
          onModuleClose={async ({ response = {}, reason }) => {
            console.log(`Exit from GroupMaintenance with reason: `, reason);
            let reactUpd = {};
            if (response.reload) {
              let jumpTo = `${window.location.href.replace('refresh', 'theseus')}?goto=group_management`;
              window.location.replace(jumpTo);
            }
            if (response.refresh) {
              exitGroupControl({
                mode: 'refresh',
                reason: reason || 'group_maintenance_reload',
                payload: {
                  source: 'group_maintenance',
                  restart: true
                }
              });
              return;
            }
            else {
              if (response.rename) {
                groupsManagedObject[reactData.viewGroupMaintenance].group_name = response.rename;
              }
              if (response.membership) {
                reactUpd.updatesMade = true;
                reactUpd.selectedGroupMembers = await selectMembers(reactData.viewGroupMaintenance, { live: true });
                reactUpd.sortedGroupMembers = sortGroupMembers(reactUpd.selectedGroupMembers);
                reactUpd.showFamilyMembers = false;
                reactUpd.showPrimaryCaregivers = false;
              }
            }
            reactUpd.viewGroupMaintenance = false;
            updateReactData(reactUpd, true);
          }}
        />
      }
      {(rowsDisplayed === 0) &&
        <Box display='flex' flexDirection='row' minWidth='100%' justifyContent='space-between' alignItems='center'>
          <Typography
            key={`g_text_end`}
            style={AVATextStyle({
              size: 1.5,
              margin: { bottom: 1 },
            })}>
            {'This Group has no members'}
          </Typography>
        </Box>
      }
      <DialogActions className={classes.buttonArea} >
        {(isSmallScreen() && (reactData.selectedPersonRec || reactData.selectedGroupRec || reactData.selectedEventOccurrence)) &&
          <Button
            className={AVAClass.AVAButton}
            style={{ backgroundColor: 'white', color: 'blue' }}
            size='small'
            startIcon={<ArrowBackIcon fontSize="small" />}
            onClick={() => {
              updateReactData({
                showQuickSearch: false,
                selectedGroup_id: false,
                selectedGroupRec: false,
                seletedGroupMembers: false,
                selectedPerson_id: false,
                selectedPersonRec: false,
                selectedPersonFirstName: false,
                selectedPersonLastName: false,
                selectedEventOccurrence: false,
                selectedEventAttendees: [],
              }, true);
            }}
          >
            {'Back'}
          </Button>
        }
        <Button
          className={AVAClass.AVAButton}
          style={{ backgroundColor: 'red', color: 'white' }}
          size='small'
          startIcon={<CloseIcon fontSize="small" />}
          onClick={() => {
            exitGroupControl({
              mode: 'cancel',
              reason: 'done'
            });
          }}
        >
          {'Done'}
        </Button>
      </DialogActions>
      {reactData.alert &&
        <Snackbar
          open={!!reactData.alert}
          px={3}
          key={`alert_wrapper`}
          autoHideDuration={(reactData.alert.severity === 'success') ? 5000 : ((reactData.alert.severity === 'info') ? 15000 : null)}
          onClose={() => {
            updateReactData({
              alert: false
            }, true);
          }}
          anchorOrigin={{
            vertical: 'bottom',
            horizontal: 'center'
          }}
        >
          <Alert
            severity={reactData.alert.severity || 'info'}
            key={`alert_box`}
            style={{ marginX: '8px', borderRadius: '20px', border: 1 }}
            action={(reactData.alert.action
              ?
              <Box
                display='flex'
                key={`alert_action`}
                mx={1}
                overflow='auto'
                flexDirection='column'
              >
                {([reactData.alert.action].flat()).map((this_action, actionNdx) => (
                  <Button
                    key={`alert_button__${actionNdx}`}
                    className={AVAClass.AVAButton} color="inherit"
                    onClick={() => this_action.function()}
                  >
                    {this_action.text}
                  </Button>
                ))}
              </Box>
              : null
            )}
            variant='filled'
            onClose={() => {
              updateReactData({
                alert: false
              }, true);
            }}
          >
            {reactData.alert.title && <AlertTitle>{reactData.alert.title}</AlertTitle>}
            {reactData.alert.message}
          </Alert>
        </Snackbar >
      }
    </React.Fragment>
  );

  if (!renderAsDialog) {
    return dialogContent;
  }

  return (
    <Dialog
      open={true || refreshTrigger}
      maxWidth={false}
      classes={{
        paper: classes.paperPallette
      }}
      style={{
        borderRadius: ('25px 25px 25px 25px'),
      }}
    >
      {dialogContent}
    </Dialog>
  );
};
