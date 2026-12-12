import React from 'react';
import { answerSnapshot, applyClearRules, hasAnswer, resolveAnswerFieldKey, sectionAnswerError } from '../../util/AVAFormAnswerRules';

import { dbClient, cl, makeArray, deepCopy, isEmpty, getDb, listFromArray, array_in_array, recordExists, isObject, titleCase, uuid, isMobile, s3, cloudfront, getObject, booleanLikeToken, resolveData } from '../../util/AVAUtilities';
import { putTask, parseQuickActivity } from '../../util/AVATasks';
import { addMember, removeMember } from '../../util/AVAGroups';
import { AVAclasses, AVATextStyle } from '../../util/AVAStyles';
import { formatPhone, makeName, createPersonPhotoThumbFromUrl } from '../../util/AVAPeople';
import { makeDate, makeTime, addDays } from '../../util/AVADateTime';
import AVAConfirm from './AVAConfirm';
import AVAUploadFile from '../../util/AVAUploadFile';

import { printFromHTML, sendMessages, printDocumentHtmlB, printElementWysiwygB } from '../../util/AVAMessages';
import { printEmptyDocument } from '../../util/AVAMessages';
import { postPostOffice } from '../../util/AVAPostOffice';
import SignatureCanvas from 'react-signature-canvas';
import Select from "react-dropdown-select";
import CloudUploadIcon from '@material-ui/icons/CloudUpload';
import EditIcon from '@material-ui/icons/Edit';
import PrintIcon from '@material-ui/icons/Print';
import LockIcon from '@material-ui/icons/Lock';
import LockOpenIcon from '@material-ui/icons/LockOpen';
import InsertDriveFileIcon from '@material-ui/icons/InsertDriveFile';
import CloseIcon from '@material-ui/icons/Close';
import { Dialog, DialogContent, Snackbar, Box, Typography, FormControlLabel, Button, TextField, Checkbox, IconButton, Chip } from '@material-ui/core';
import LinearProgress from '@material-ui/core/LinearProgress';
import { Alert, AlertTitle } from '@material-ui/lab/';
import makeStyles from '@material-ui/core/styles/makeStyles';

import AVA_AlertSound from '../../ava_alert.mp3';
import useSound from 'use-sound';

import useSession from '../../hooks/useSession';
import useDarkMode from '../../hooks/useDarkMode';
import { syncPersonToSessionCaches } from '../../util/AVASessionSync';
import { useIdleTimer } from 'react-idle-timer';
import { updateDocument, createDocument } from '../../util/AVADocuments';
import { writeSlot, getCalendarEntries } from '../../util/AVACalendars';
import { createNotification } from '../../util/AVANotifications';

const useStyles = makeStyles(theme => ({
  dialogPaper: {
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  dialogTitleArea: {
    flexShrink: 0,
  },
  dialogBox: {
    flex: '1 1 auto',
    minHeight: 0,
    paddingTop: 0,
    paddingLeft: 0,
    paddingBottom: theme.spacing(1),
    overflowX: 'hidden',
    overflowY: 'auto',
    marginLeft: theme.spacing(2),
  },
  dialogFooter: {
    flexShrink: 0,
  },
  buttonArea: {
    justifyContent: 'space-around',
    minWidth: '100%',
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center'
  },
  formControl: {
    margin: 0,
    paddingTop: 0,
    paddingBottom: 0,
  },
  formControlCheckGroup: {
    marginTop: 0,
    paddingTop: 0,
    minWidth: 0,
    maxWidth: '100%',
  },
  checkboxWrappedIndent: {
    marginLeft: 32,
  },
  formControlTitle: {
    margin: 0,
    marginLeft: 0,
    marginRight: '2px',
    paddingTop: '16px',
    paddingBottom: 0,
    fontSize: theme.typography.fontSize * 0.8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 0,
    marginBottom: 0,
  },
  imageArea: {
    minWidth: '150px',
    maxWidth: '150px'
  },
  formControlDays: {
    margin: 0,
    marginLeft: '-8px',
    marginRight: '2px',
    height: 'auto',
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    marginTop: 0,
    marginBottom: '4px',
  },
  radioDays: {
    // Pulls the label text in toward its checkbox by about half of the checkbox's own
    // built-in right-side padding (9px), tightening the default gap without touching the
    // checkbox itself.
    marginLeft: '-6px',
    marginRight: '16px',
    '&.MuiInputBase-input': {
      paddingBottom: '0px'
    }
  },
  clientBackground: {
    borderRadius: '30px',
    maxWidth: '95%',
    paddingLeft: '4px',
    paddingRight: '4px',
    marginLeft: '4px',
    marginRight: '4px'
  },
  reject: {
    backgroundColor: theme.palette.reject[theme.palette.type],
  },
  breakRow: {
    flexBasis: '100%',
    height: 0
  },
  inputDisplay: {
    '&.MuiInputBase-input': {
      paddingBottom: '0px',
      color: 'red'
    },
    '&.MuiInput-input': {
      paddingBottom: '22px',
      color: 'red'
    },
    '&.MuiInputBase-root': {
      'Mui-disabled': {
        color: 'black'
      }
    }
  },
  selectionFieldBox: {
    position: 'relative',
    border: `1px solid ${theme.palette.divider}`,
    borderRadius: 4,
    boxSizing: 'border-box',
    paddingTop: theme.spacing(0.5),
    // Extra right padding (vs. the 1-spacing-unit left/top/bottom) so shrink-to-fit boxes
    // (select/yes-no fields with no configured width) don't size themselves so tightly that
    // wrapped label text appears to touch the right edge.
    paddingRight: theme.spacing(1.5),
    paddingBottom: theme.spacing(0.5),
    paddingLeft: theme.spacing(1),
  },
  selectionFieldLabel: {
    position: 'absolute',
    top: -9,
    left: 10,
    padding: '3px 0 4px',
    backgroundColor: theme.palette.background.paper,
    color: theme.palette.text.secondary,
    fontSize: '1rem',
    lineHeight: 1.2,
  },
  selectionFieldLabelInline: {
    padding: '2px 0 4px 0',
    color: theme.palette.text.secondary,
    fontSize: '1rem',
    lineHeight: 1.2,
    overflowWrap: 'anywhere',
  },
  selectionFieldHelper: {
    color: theme.palette.text.secondary,
    fontSize: theme.typography.fontSize * 0.72,
    marginTop: 0,
    marginBottom: theme.spacing(0.5),
    marginLeft: theme.spacing(0.5),
    marginRight: theme.spacing(0.5),
  },
  sectionStickyTitle: {
    position: 'sticky',
    top: 0,
    zIndex: 2,
    backgroundColor: theme.palette.background.paper,
    paddingTop: theme.spacing(0.5),
    marginBottom: theme.spacing(1),
  },
  '@global': {
    '.react-dropdown-select-dropdown': {
      zIndex: '10 !important',
      backgroundColor: '#ffffff !important',
      color: '#000000 !important',
    },
    '.react-dropdown-select-item': {
      color: '#000000 !important',
    },
    '.react-dropdown-select-item:hover': {
      backgroundColor: '#e8e8e8 !important',
    },
    '.react-dropdown-select-item.react-dropdown-select-item-selected': {
      backgroundColor: '#bbdefb !important',
      color: '#000000 !important',
    },
  },
  requiredTextField: {
    '& .MuiInputLabel-asterisk': {
      color: theme.palette.success.main,
      fontWeight: 700,
    },
    '& .MuiOutlinedInput-root .MuiOutlinedInput-notchedOutline': {
      borderColor: theme.palette.success.main,
    },
    '& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline': {
      borderColor: theme.palette.success.main,
    },
    '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': {
      borderColor: theme.palette.success.main,
      borderWidth: 2,
    }
  },
  requiredOutline: {
    borderColor: `${theme.palette.success.main} !important`,
  },
  requiredLabel: {
    color: theme.palette.success.main,
  },
  requiredAsterisk: {
    color: theme.palette.success.main,
    fontWeight: 700,
    marginLeft: 3,
  },
  ratingBubble: {
    width: 32,
    height: 32,
    minWidth: 32,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.background.paper,
    cursor: 'pointer',
    userSelect: 'none',
    transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
  },
  ratingBubbleSelected: {
    borderColor: theme.palette.primary.dark,
    backgroundColor: theme.palette.primary.dark,
    color: theme.palette.primary.contrastText,
    fontWeight: 700,
  },
  ratingBubbleDisabled: {
    cursor: 'default',
    opacity: 0.6,
  },
  ratingEndLabel: {
    color: theme.palette.text.secondary,
    fontSize: theme.typography.fontSize * 0.75,
    whiteSpace: 'nowrap',
  },
}));

export default ({ request = {}, onClose }) => {
  const MIN_FIELD_WIDTH_PX = 400;
  const FORM_PAPER_WIDTH_VW = 80;
  const MAX_FIELD_WIDTH_VW = (.93 * FORM_PAPER_WIDTH_VW);
  const PRINT_SNAPSHOT_VERSION = 1;
  // 'image'/'upload'/'profile_photo' fields assume their value is an absolute URL (e.g. an S3
  // link) - a defaulted-from-DataDictionary value of some other shape (a date, a number, an
  // object, etc.) would otherwise reach this_image.split('.') and throw, which - since there's
  // no error boundary around individual fields, only the single app-wide one in App.js - takes
  // down the whole app rather than just this field. Anything that isn't a parseable absolute
  // URL is treated as "not displayable" so the UI can show a safe fallback instead of crashing.
  const isDisplayableFileUrl = (value) => {
    if (typeof value !== 'string' || !value.trim()) { return false; }
    try {
      // eslint-disable-next-line no-new
      new URL(value);
      return true;
    } catch {
      return false;
    }
  };
  // 'family&guests' fields append free-text guest names (people with no AVA person_id) to the
  // same value array as selected family member person_ids; this prefix is how consumers tell
  // the two apart (person_ids never contain a colon). Falling back to the raw prefixed string
  // when a consumer doesn't know the convention still reads as a reasonable guest name.
  const GUEST_VALUE_PREFIX = 'guest:';
  const isGuestValue = (v) => (typeof v === 'string') && v.startsWith(GUEST_VALUE_PREFIX);
  const stripGuestPrefix = (v) => v.slice(GUEST_VALUE_PREFIX.length);
  // Matches CalendarEventEditForm's addGuestForOwner slug convention, so writeSlot's own
  // 'guest:'-prefix display-name fallback stays sane if override_name is ever omitted.
  const slugifyGuestName = (name) => (name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'guest';
  // Stable (non-timestamped) per-field-per-name slot key, so re-saving the form updates the
  // same guest's slot instead of creating a new one each time.
  const guestSlotToken = (fieldName, guestName) => `${GUEST_VALUE_PREFIX}${fieldName}_${slugifyGuestName(guestName)}`;
  const classes = useStyles();
  const AVAClass = AVAclasses();
  const signatureRef = [React.useRef(null), React.useRef(null), React.useRef(null)];

  const { state: sessionState, dispatch } = useSession();
  const { state: darkModeState } = useDarkMode();
  const isDarkMode = darkModeState?.mode === 'dark';

  // Replaces hard-coded colors in HTML strings with dark-mode-friendly alternatives.
  // Only active when dark mode is on; passes through unchanged in light mode.
  const adaptHtml = (html) => {
    if (!isDarkMode || !html) { return html; }
    return html
      .replace(/color\s*:\s*red\b/gi,   'color:#ff6b6b')   // red  → soft red
      .replace(/color\s*:\s*blue\b/gi,  'color:#7ab3ff')   // blue → soft blue
      .replace(/color\s*:\s*green\b/gi, 'color:#6fcf6f')   // green → soft green
      .replace(/color\s*:\s*black\b/gi, 'color:#e0e0e0')   // black → near-white
      .replace(/color\s*:\s*#[0-9a-f]{3,6};?\s*"/gi, (match) => {
        // Leave any other explicit hex colors alone — they were intentionally chosen
        return match;
      });
  };

  // This ref is to capture the entire form contents for HTML output
  const formContainerRef = React.useRef(null);
  // Print capture area excludes the bottom action bar to better match final form output.
  const printContentRef = React.useRef(null);

  // calc(100% - 16px) alone bounds this correctly against the field's real containing block at
  // render time, regardless of browser viewport/zoom/DevTools - a vw-based term used to be
  // ANDed in here too, but vw is relative to the raw browser viewport, not this dialog's actual
  // rendered width, so on a narrower viewport (DevTools open, a smaller window, etc.) it could
  // silently undercut an explicit author-requested width well before the container itself ran out
  // of room.
  const clampRequestedWidthToContainer = (requestedWidthPx, fallbackWidthPx) => {
    const requestedWidth = Number(requestedWidthPx);
    if (Number.isFinite(requestedWidth) && requestedWidth > 0) {
      return `min(${requestedWidth}px, calc(100% - 16px))`;
    }

    const fallbackWidth = Number(fallbackWidthPx);
    if (Number.isFinite(fallbackWidth) && fallbackWidth > 0) {
      return `min(${fallbackWidth}px, calc(100% - 16px))`;
    }

    return `calc(100% - 16px)`;
  };

  const generateHtmlOutput = () => {
    // Access outerHTML when needed
    const scrubHTML = (html) => {
      // Create a temporary DOM to avoid modifying the visible UI
      let checkpoint = { type: typeof html, isElement: html instanceof Element, outerHTMLLength: html.outerHTML?.length };
      console.log('scrubHTML input:', checkpoint);
      const tempDiv = document.createElement('div');
      // tempDiv.innerHTML = html.outerHTML;
      tempDiv.innerHTML = html.innerHTML;
      console.log('scrubHTML tempDiv created:', { tempDivType: typeof tempDiv, tempDivLength: tempDiv.outerHTML.length });

      let finalDiv = document.createElement('div');
      const re = /^<div class="MuiBox-root MuiBox-root-\d+"><p class="MuiTypography-root/;

      let styleSheet = '';
      for (let style of tempDiv.querySelectorAll('style')) {
        console.log('scrubHTML found style div:', { divContent: style.innerHTML });
        styleSheet += style.outerHTML;
      }

      for (let div of tempDiv.querySelectorAll('div')) {
        if (div.innerHTML && (div.innerHTML.includes('Please tap') || div.innerHTML.includes('Please click')) && div.innerHTML.includes('href')) {
          // divsToRemove.push(div);
          console.log('scrubHTML removing div:', { divContent: div.innerHTML });
        }
        else if (div.innerHTML && (div.innerHTML.includes(reactData.document_title))) {
          if (re.test(div.innerHTML.trim())) {
            console.log('scrubHTML found title div:', { divContent: div.innerHTML });
            tempDiv.innerHTML = styleSheet + div.innerHTML;
            break;
          }
        }
        else if (div.innerHTML && (div.innerHTML.includes('aria-hidden="true"'))) {
          // divsToRemove.push(div);
        }
      }
      // divsToRemove.forEach(div => div.remove());

      // const nosToRemove = [];
      // tempDiv.querySelectorAll('noscript').forEach(noscript => {
      //   nosToRemove.push(noscript);
      // });
      // nosToRemove.forEach(noscript => noscript.remove());

      console.log('scrubHTML returning:', { type: typeof finalDiv, isElement: finalDiv instanceof Element });

      return tempDiv;
    };

    if (formContainerRef.current) {
      const htmlText = document.documentElement.outerHTML;
      console.log('generateHtmlOutput htmlText:', { length: htmlText.length });
      const scrubbedHtml = scrubHTML(document.documentElement);
      let checkpoint2 = { type: typeof scrubbedHtml, isElement: scrubbedHtml instanceof Element, outerHTMLLength: scrubbedHtml.outerHTML?.length };
      console.log('generateHtmlOutput scrubbedHtml:', checkpoint2);
      printFromHTML({ htmlContent: scrubbedHtml });
    }

  };

  let options = {};
  if (Array.isArray(request)) {
    request.forEach((req) => {
      if (typeof (req) === 'string') {
        let [key, value] = req.split('=');
        options[key] = value;
      }
      else {
        Object.assign(options, req);
      }
    });
  }
  else if (typeof (request) === 'string') {
    options.document_id = request;
    options.form_id = request;
  }
  else {
    options = Object.assign({}, request);
  }

  // Account-creation forms can open before there is a signed-in user or session.
  const state = sessionState.user?.account_class && sessionState.session ? sessionState : {
    ...sessionState,
    user: sessionState.user?.account_class ? sessionState.user : { ...sessionState.user, account_class: 'local' },
    session: sessionState.session || { client_id: options.client_id, patient_id: options.person_id },
  };

  const [play] = useSound(AVA_AlertSound, { volume: 1 });

  const nowObj = new Date();

  const [reactData, setReactData] = React.useState({
    form_id: options.form_id,
    options,
    document_id: options.document_id,
    document_title: options.document_title,
    administrative_account: (['admin', 'support', 'master'].includes(state.user.account_class)),
    fields: {},
    /* 
    fields is keyed by field_name: {
      prompt:
      type:
      value:
      valueText:
      selectionObj:
      options:
      isError: 
      errorMessage:
    }
    */
    sections: {},
    /* 
    sections comes directly from FormRec.sections and describes the sequence: [{
      sectionName:
      fields: []
      form_stage: <stage_name>
    }]
    */

    formStages: [{}],  // this loads from the Form template (FormRec.stages)
    previous_formStage: 'default',
    current_formStage: null,
    form_stageStatus: {}, // keyed by stage_name: 'not_started', 'in_progress', 'complete'
    number_of_errorsOnForm: 0,
    /* 
     A form can define a stages array in its form record.  
     The stage objects will be sequential in the array and imply progress through the form. 
     If not present, always assume "default" as the element 0 entry and "complete" as the final entry.
     Here's how form stages works:
     formRec.stages = [
       {
         stage_name: 'default',
         on_entry_message: {
           template_id: <template_id>,
           text: 'Form has not been started yet',
           recipientList: {
             people: [<user_id>, <user_id>, ...],
             groups: [<group_id>, <group_id>, ...]
           }
         },
         on_complete_message: {
           template_id: <template_id>,
           text: 'Form has entered <stage_name> stage',
           recipientList: {
             people: [<user_id>, <user_id>, ...],
             groups: [<group_id>, <group_id>, ...]
           }
         }
       }, ... 
       'application', 'review', 'approved', 'assigned', 'complete']
 
     Then...  each section may include a stage property indicating which stage it belongs to.
     If a section does not declare a stage, it is assumed to belong to the 'default' stage.
     Multiple sections may belong to the same stage, and FormFillB can show multiple stages all at the same time.
     If all fields in all sections in a stage are valid, that stage is marked complete.
 
     reactData.previous_formStage keeps track of the last known stage status so we can detect transitions.
     When loading from a document, reactData.previous_formStage is populated with the document's form_stage value.
     If a document has no form_stage, we assume 'default'.
     If loading from a FormRec (new form), we assume 'default'.
     */
    formRec: {},
    sessionRec: {},
    peopleRec: {},
    docRec: {},
    familyRec: false,
    family_id: options.family_id || false,
    newPerson: false,
    newFamily: false,
    stage: 'initialize',
    messageList: ['In progress'],
    viewOnlyMode: options.viewOnly || false,
    formUpdates: 0,
    lastActiveTime: nowObj,
    version: 1,
    idleState: false,
    pertains_to: options.person_id || state.session.patient_id,
    // Explicit override so FormFillB can run for a person who doesn't have a real authenticated
    // session yet (e.g. QuickAdd filling in a brand-new placeholder account pre-login) - falls
    // back to the logged-in operator's own client_id for every other existing caller.
    client_id: options.client_id || state.session.client_id,
    clientSampleMode: (!options.document_id && (options.person_id === state.session.client_id)),
    activeSectionOccurrences: {}
  });

  function uploadIcon(this_field, occ_index) {
    const IconToRender = (makeArray(reactData.fields[this_field].valueText).length > 1) ? EditIcon : CloudUploadIcon;
    const isDisabled = (reactData.fields[this_field].options.viewOnly || reactData.viewOnlyMode || reactData.docRec?.formLocked);
    const isProfilePhotoField = (reactData.fields[this_field].type === 'profile_photo');
    return (
      <IconButton
        classes={{ root: classes.rowButton }}
        style={{ marginLeft: 0, marginTop: 0, marginBottom: 0, paddingTop: 0 }}
        key={`radio-button_upload`}
        id={`radio-button_upload`}
        disabled={isDisabled}
        size='medium'
        onClick={() => {
          if (isDisabled) {
            return;
          }
          updateReactData({
            stage: 'uploadField',
            field_title: reconcilePrompt({
              rawValue: reactData.fields[this_field].prompt?.value,
              this_field
            }),
            oneOnly: (isProfilePhotoField
              ? true
              : (reactData.fields[this_field].prompt && reactData.fields[this_field].prompt.hasOwnProperty('oneOnly')
              ? reactData.fields[this_field].prompt.oneOnly
              : true
              )
            ),
            upload_data: {
              prop: this_field,
              occ_index,
              accept: (isProfilePhotoField ? 'image/*,.png,.jpg,.jpeg,.gif,.webp,.bmp,.svg' : null),
            }
          }, true);
        }}
      >
        <IconToRender />
      </IconButton>
    );
  };

  const [forceRedisplay, setForceRedisplay] = React.useState(false);
  const [fieldDebugSnack, setFieldDebugSnack] = React.useState(null);
  const [loadingProgress, setLoadingProgress] = React.useState(0);
  const [loadingMessage, setLoadingMessage] = React.useState('Loading form...');

  const [renderedSectionCount, setRenderedSectionCount] = React.useState(0);
  const sectionRenderTimerRef = React.useRef(null);
  const formFieldDefinitionCacheRef = React.useRef({});
  const commonFieldDefinitionCacheRef = React.useRef({});
  const dictionaryFieldDefinitionCacheRef = React.useRef({});
  // Passed to resolveData() as its dictionaryCache option, so repeated 'dictionary.<field_key>'
  // default resolutions across fields/renders reuse the same DataDictionaryV3 record reads.
  const dictionaryValueResolutionCacheRef = React.useRef({});
  const answerSnapshotRef = React.useRef({});
  const [clearNotice, setClearNotice] = React.useState('');
  const updateReactData = (newData, force = false, editedKey) => {
    const fields = newData.fields || reactData.fields || {};
    if (newData.formUpdates > 0 && !reactData.viewOnlyMode && !reactData.docRec?.formLocked
      && !['initialize', 'still_initializing'].includes(reactData.stage)) {
      const cleared = applyClearRules({
        fields,
        editedKey,
        previous: answerSnapshotRef.current,
        resolveKey: (key, field) => resolveAnswerFieldKey(key, field._occurrence_number, fields),
        matches: (test, field) => checkIgnore({ ignoreObj: [test], occurrenceNumber: field._occurrence_number, fields }),
        canClear: (key, field) => !field.options?.viewOnly && !field.ignore,
      });
      if (cleared.length) {
        cleared.forEach(key => {
          if (fields[key].type === 'signature') {
            const canvas = signatureRef[fields[key].options?.sigRefNumber || 0]?.current;
            if (canvas) { canvas.clear(); }
          }
        });
        setClearNotice(`Cleared related answers: ${cleared.map(key => toInlineFieldText(fields[key].prompt?.value || key)).join(', ')}`);
      }
    }
    if (newData.formUpdates !== undefined || ['initialize', 'still_initializing'].includes(reactData.stage)) {
      answerSnapshotRef.current = answerSnapshot(fields);
    }
    setReactData((prevValues) => (Object.assign(
      prevValues,
      newData
    )));
    if (force) {
      setForceRedisplay(value => !value);
    }
  };

  const isInitializing = () => {
    return ((reactData.stage === 'still_initializing') || (reactData.stage === 'initialize'));
  };

  const valuesChanged = () => {
    return !!reactData.formUpdates;
  };

  const oneMinute = 1000 * 60;
  const msBeforeSleeping = 1 * oneMinute;

  function onAction() {
    let now = new Date();
    if ((reactData.idleState) || ((now.getTime() - reactData.lastActiveTime.getTime()) > oneMinute)) {
      cl(`Action/Update at ${now.toLocaleString()}.  Last active at ${reactData.lastActiveTime.toLocaleString()}`);
      updateReactData({
        lastActiveTime: now,
        idleState: false,
      }, false);
    }
    reset();
  };

  const onIdle = async () => {
    let now = new Date();
    let minutesSinceActive = 0;
    let reactUpdObj = {
      idleState: true,
      enteredIdleStateTime: now,
    };
    if (!reactData.idleState) {
      updateReactData(reactUpdObj, true);
    }
    else {
      minutesSinceActive = Math.floor((now.getTime() - reactData.enteredIdleStateTime.getTime()) / oneMinute);
      cl(`Still idle at ${new Date().toLocaleString()}.  Idle for ${minutesSinceActive} minutes.`);
    }
    if (minutesSinceActive > 5) {
      let timeoutDocumentId = reactData.document_id;
      let timeoutRecWritten = reactData.recWritten;
      if (!isInitializing() && valuesChanged() && !reactData.saveInProcess && getDisplayState().hasDisplayableContent) {
        let response = await handleSave({
          document_id: reactData.document_id,
          final: false,
          timeout: true
        });
        if (response.goodPut) {
          timeoutDocumentId = response.document_id || timeoutDocumentId;
          timeoutRecWritten = response.recWritten || timeoutRecWritten;
        }
      }
      onClose('timeout', {
        document_id: timeoutDocumentId,
        document_title: reactData.document_title,
        document_status: (reactData.clientSampleMode ? 'cancel' : 'work_in_process'),
        pertains_to: reactData.pertains_to,
        recWritten: timeoutRecWritten,
        formLocked: reactData.docRec?.formLocked
      });
    }
    else if (minutesSinceActive >= 5) {
      play();
      updateReactData({
        alert: {
          severity: 'warning',
          title: `Close imminent`,
          message: <div>Heads up!  We'll automatically {reactData.clientSampleMode ? '' : 'save your work and '} close this form in 1 minute!<br />
            <strong>To keep this form active, just move your mouse or tap somewhere.</strong></div>
        }
      }, true);
    }
    else if (minutesSinceActive > 3) {
      updateReactData({
        alert: {
          severity: 'info',
          title: `Are you there?`,
          message: <div>We haven't heard from you in over {minutesSinceActive} minutes.<br />
            We'll automatically {reactData.clientSampleMode ? '' : 'save your work and '} close this form in {6 - minutesSinceActive} minutes.<br />
            To keep this form active, just move your mouse or tap somewhere.</div>
        }
      }, true);
    }
    reset();
  };

  const { start, reset } = useIdleTimer({
    onIdle,
    onAction,
    timeout: msBeforeSleeping,
    throttle: 500
  });

  // **************************

  const checkIgnore = (tests) => {
    const { ignoreObj, showObj, occurrenceNumber, fields = reactData.fields } = tests;

    // Resolve a field key to its occurrence-specific version when inside a repeating block.
    // Handles both '1'-placeholder keys (field_1_name → field_N_name) and _occ1 suffix keys.
    const resolveOccFieldKey = (fieldKey) => {
      return resolveAnswerFieldKey(fieldKey, occurrenceNumber, fields);
    };
    const matchValues = (valToCheck, valuesToMatch) => {
      // Normalize valuesToMatch: convert string values to lowercase without mutating the original
      const normalizedValues = Array.isArray(valuesToMatch)
        ? valuesToMatch.map(v => typeof v === 'string' ? v.toLowerCase() : v)
        : valuesToMatch;

      // '*' matches any non-blank value
      if (normalizedValues.includes('*')) {
        return hasAnswer(valToCheck);
      }

      if (isEmpty(valToCheck) && normalizedValues.includes('%%no_data%%')) {
        return true;
      }
      else if (
        (valToCheck === false && normalizedValues.includes('false')) ||
        (valToCheck === true && normalizedValues.includes('true')) ||
        (typeof valToCheck === 'string' && normalizedValues.includes(valToCheck.toLowerCase())) ||
        (Array.isArray(valToCheck) && array_in_array(normalizedValues, valToCheck.map(v => typeof v === 'string' ? v.toLowerCase() : v)))
      ) {
        return true;
      }
      // Fallback: neither side matched literally - try again treating both as boolean-like
      // (true/false/yes/no in any casing/type) in case this is a Yes/No or boolean field.
      const valueTokens = (Array.isArray(valToCheck) ? valToCheck : [valToCheck]).map(booleanLikeToken).filter(t => t !== null);
      if (valueTokens.length > 0) {
        const testTokens = normalizedValues.map(booleanLikeToken).filter(t => t !== null);
        if (valueTokens.some(t => testTokens.includes(t))) {
          return true;
        }
      }
      return false;
    };
    const matchesFieldTest = this_test => {
      const fieldKey = resolveOccFieldKey(this_test.field || this_test.data?.split('.').slice(-1)[0]);
      const source = fields[fieldKey];
      const values = makeArray(this_test.values);
      const answer = values.includes('*')
        ? [source?.value, source?.bonusText, source?.guestNames]
        : source?.value ?? null;
      return matchValues(answer, values);
    };
    let ignoreResult = false;
    if (ignoreObj) {
      // ignore_if is an array of tests: [{ field: "field_name", values: [...] }, ...]
      // Also supports legacy scalar form with a .data property for backward compatibility.
      const testList = Array.isArray(ignoreObj) ? ignoreObj : [ignoreObj];
      ignoreResult = testList.some(matchesFieldTest);
    }
    else if (showObj) {
      // show_if is an array of tests: [{ field: "field_name", values: [...] }, ...]
      // (same shape as section-level show_if handled by okToShowSection)
      // Also supports legacy scalar form with a .data property for backward compatibility.
      const testList = Array.isArray(showObj) ? showObj : [showObj];
      const isShown = testList.some(matchesFieldTest);
      ignoreResult = !isShown;
    }
    return ignoreResult;
  };

  /*
  // **************************
  // Helper to recursively get all descendants (children, grandchildren, etc.) of groups in a list
  const getAllChildrenOfGroups = (groupList) => {
    if (!groupList || !Array.isArray(groupList) || groupList.length === 0) {
      return [];
    }

    const allDescendants = new Set(groupList); // Pre-load with original groups
    const visited = new Set(); // Track visited nodes to prevent infinite loops

    // Recursive helper to add a group's children and all their descendants
    const addDescendants = (group_id) => {
      // If we've already visited this group, skip it (circular reference protection)
      if (visited.has(group_id)) {
        return;
      }

      // Mark this group as visited
      visited.add(group_id);

      // Check if this group has children
      if (state.groups.parent_of && state.groups.parent_of.hasOwnProperty(group_id)) {
        // For each child
        for (const child of state.groups.parent_of[group_id]) {
          // Add the child to the set
          allDescendants.add(child);
          // Recursively add the child's descendants
          addDescendants(child);
        }
      }
    };

    // Process each group in the input list
    for (const this_group of groupList) {
      addDescendants(this_group);
    }

    // Convert Set back to array and return
    return Array.from(allDescendants);
  };

  // **************************
  // Helper to recursively get all ancestors (parents, grandparents, etc.) of groups in a list
  const getAllParentsOfGroups = (groupList) => {
    if (!groupList || !Array.isArray(groupList) || groupList.length === 0) {
      return [];
    }

    const allAncestors = new Set(groupList); // Pre-load with original groups
    const visited = new Set(); // Track visited nodes to prevent infinite loops

    // Helper to find a group's parent
    const getParent = (group_id) => {
      const groupInfo = state.groups.adminHierarchy?.find(g => g.id === group_id);
      if (groupInfo && groupInfo.belongs_to && !groupInfo.belongs_to.toLowerCase().includes('_top_')) {
        return groupInfo.belongs_to;
      }
      return null;
    };

    // Recursive helper to add a group's parents and all their ancestors
    const addAncestors = (group_id) => {
      // If we've already visited this group, skip it (circular reference protection)
      if (visited.has(group_id)) {
        return;
      }

      // Mark this group as visited
      visited.add(group_id);

      // Get the parent of this group
      const parent = getParent(group_id);
      if (parent) {
        // Add the parent to the set
        allAncestors.add(parent);
        // Recursively add the parent's ancestors
        addAncestors(parent);
      }
    };

    // Process each group in the input list
    for (const this_group of groupList) {
      addAncestors(this_group);
    }

    // Convert Set back to array and return
    return Array.from(allAncestors);
  };
  */

  // **************************
  // Shared by getDefaultValueForField/setFieldDefault for a 'dictionary.<field_key>' default
  // source - resolves the named DataDictionaryV3 field to its current raw value (the same
  // resolution engine PeopleMaintenance uses for localdata_fields), so FormFillB's own
  // formatValue()/type handling (not the dictionary's) formats it for display.
  const resolveDictionaryDefault = async (dictFieldKey) => {
    if (!dictFieldKey) { return undefined; }
    const [resolvedEntry] = await resolveData(
      reactData.client_id,
      reactData.pertains_to,
      [dictFieldKey],
      { dictionaryCache: dictionaryValueResolutionCacheRef.current }
    );
    return resolvedEntry?.raw;
  };

  // **************************
  // Consolidated helper to resolve and return default value for a field
  const getDefaultValueForField = async ({ fieldRec, fieldName }) => {
    // fieldRec: the field record from formRec.fields[fieldName]
    // Returns: { value: <resolved_value> } or empty object if no default found
    if (!fieldRec || !fieldRec.default) {
      return {};
    }

    let response = {};
    const defaultObj = {};

    // Handle default.source
    if (fieldRec.default.source) {
      let sourceDefaults = [];
      if (Array.isArray(fieldRec.default.source)) {
        sourceDefaults = fieldRec.default.source;
      } else {
        sourceDefaults = [fieldRec.default.source];
      }

      for (const this_default of sourceDefaults) {
        defaultObj.source_path = makeArray(this_default, '.');
        const source_file = defaultObj.source_path.shift();

        if (source_file.toLowerCase().startsWith('session')) {
          if (!reactData.sessionRec[reactData.pertains_to]) {
            reactData.sessionRec[reactData.pertains_to] = await getDb({
              Key: {
                session_id: reactData.pertains_to
              },
              TableName: "SessionsV2",
              ...(request.consistentAccountReads ? { ConsistentRead: true } : {})
            });
            updateReactData({
              sessionRec: reactData.sessionRec
            }, false);
          }
          response.value = resolve({
            object: reactData.sessionRec[reactData.pertains_to],
            key: defaultObj.source_path
          });
        }
        else if ((source_file.toLowerCase().startsWith('person')) || (source_file.toLowerCase().startsWith('people'))) {
          response.value = resolve({
            object: reactData.peopleRec[reactData.pertains_to],
            key: defaultObj.source_path
          });
        }
        else if (source_file.startsWith('family')) {
          if (!reactData.familyRec && reactData.family_id) {
            reactData.familyRec = await getDb({
              Key: {
                client_id: reactData.client_id,
                composite_key: reactData.family_id
              },
              TableName: "FamilyGroups"
            });
            updateReactData({
              familyRec: reactData.familyRec
            }, false);
          }
          if (reactData.familyRec) {
            response.value = resolve({
              object: reactData.familyRec,
              key: defaultObj.source_path
            });
          }
        }
        else if (source_file.toLowerCase().startsWith('user')) {
          if (!reactData.peopleRec[state.session.user_id]) {
            reactData.peopleRec[state.session.user_id] = await getDb({
              Key: {
                person_id: state.session.user_id
              },
              TableName: "People"
            });
            updateReactData({
              peopleRec: reactData.peopleRec
            }, false);
          }
          response.value = resolve({
            object: reactData.peopleRec[state.session.user_id],
            key: defaultObj.source_path
          });
        }
        else if (source_file.startsWith('formData') || (source_file.startsWith('field'))) {
          response.value = reactData.fields[defaultObj.source_path[0]]?.value ?? '';
        }
        else if (source_file.toLowerCase().startsWith('dictionary')) {
          response.value = await resolveDictionaryDefault(defaultObj.source_path[0]);
        }

        if (response.value) {
          break;
        }
      }
    }

    // Handle default.value
    if (!response.value && fieldRec.default.value) {
      if (fieldRec.default.type === 'url') {
        response.value = fieldRec.default.value;
        return response;
      }
      defaultObj.value_path = makeArray(fieldRec.default.value, '.');
      if (defaultObj.value_path[0].toLowerCase() === 'date') {
        response.value = makeDate(defaultObj.value_path[1], { notime: true })[defaultObj.value_path[2]];
      }
      else if (defaultObj.value_path[0].toLowerCase() === 'time') {
        response.value = makeDate(defaultObj.value_path[1])[defaultObj.value_path[2]];
      }
      else if (defaultObj.value_path[0].toLowerCase() === 'name') {
        let pertains_to;
        if (['person', 'patient', 'pertains', 'pertain_to'].includes(defaultObj.value_path[1])) {
          pertains_to = reactData.pertains_to;
        }
        else if (defaultObj.value_path[1] === 'user') {
          pertains_to = state.session.user_id;
        }
        else {
          pertains_to = defaultObj.value_path[1];
        }
        response.value = makeName(pertains_to);
      }
      else if (defaultObj.value_path[0].toLowerCase() === 'field') {
        if (defaultObj.value_path[1]) {
          response.value = reactData.fields[defaultObj.value_path[1]].value;
        }
      }
      else if (defaultObj.value_path.length === 1) {
        response.value = defaultObj.value_path[0];
      }
    }

    return response;
  };

  const setFieldDefault = async ({ this_field }) => {
    let response = {};
    // Set default value
    const defaultObj = {};
    if (!reactData.formRec.fields.hasOwnProperty(this_field)) {
      const formFieldRec = await getDb({
        Key: {
          client_id: reactData.client_id,
          field_name: this_field
        },
        TableName: "Form_Fields"
      });
      if (formFieldRec) {
        reactData.formRec.fields[this_field] = formFieldRec;
        updateReactData({
          formRec: reactData.formRec
        }, false);
      }
      else {
        response.ignore = true;
        return response;
      }
    }
    if (reactData.formRec.fields[this_field].default) {
      if (reactData.formRec.fields[this_field].default.source) {
        let sourceDefaults = [];
        if (Array.isArray(reactData.formRec.fields[this_field].default.source)) {
          sourceDefaults = reactData.formRec.fields[this_field].default.source;
        }
        else {
          sourceDefaults = [reactData.formRec.fields[this_field].default.source];
        }
        for (const this_default of sourceDefaults) {
          // if defaultObj has a source, the source is going to tell you where to find the default data
          // this should be EITHER an array OR a string; we want to make an array out of it
          defaultObj.source_path = makeArray(this_default, '.');
          const source_file = defaultObj.source_path.shift();
          if (source_file.toLowerCase().startsWith('session')) {
            if (!reactData.sessionRec[reactData.pertains_to]) {
              reactData.sessionRec[reactData.pertains_to] = await getDb({
                Key: {
                  session_id: reactData.pertains_to
                },
                TableName: "SessionsV2",
                ...(request.consistentAccountReads ? { ConsistentRead: true } : {})
              });
              updateReactData({
                sessionRec: reactData.sessionRec
              }, false);
            }
            response.value = resolve({
              object: reactData.sessionRec[reactData.pertains_to],
              key: defaultObj.source_path
            });
          }
          else if ((source_file.toLowerCase().startsWith('person'))
            || (source_file.toLowerCase().startsWith('people'))) {
            response.value = resolve({
              object: reactData.peopleRec[reactData.pertains_to],
              key: defaultObj.source_path
            });
          }
          else if (source_file.startsWith('family')) {
            // we need to get the familyRec; do we have it already?
            if (source_file.toLowerCase().startsWith('family')) {
              if (!reactData.familyRec && reactData.family_id) {
                reactData.familyRec = await getDb({
                  Key: {
                    client_id: reactData.client_id,
                    composite_key: reactData.family_id
                  },
                  TableName: "FamilyGroups"
                });
                updateReactData({
                  familyRec: reactData.familyRec
                }, false);
              }
            }
            if (reactData.familyRec) {
              response.value = resolve({
                object: reactData.familyRec,
                key: defaultObj.source_path
              });
            }
          }
          else if (source_file.toLowerCase().startsWith('user')) {
            if (!reactData.peopleRec[state.session.user_id]) {
              reactData.peopleRec[state.session.user_id] = await getDb({
                Key: {
                  person_id: state.session.user_id
                },
                TableName: "People"
              });
              updateReactData({
                peopleRec: reactData.peopleRec
              }, false);
            }
            response.value = resolve({
              object: reactData.peopleRec[state.session.user_id],
              key: defaultObj.source_path
            });
          }
          else if (source_file.startsWith('formData') || (source_file.startsWith('field'))) {
            response.value = reactData.fields[defaultObj.source_path[0]]?.value ?? '';
          }
          else if (source_file.toLowerCase().startsWith('dictionary')) {
            response.value = await resolveDictionaryDefault(defaultObj.source_path[0]);
          }
          if (response.value) {
            break;
          }
        }
      }
    }
    return response;
  };

  async function getFieldVariables({ field_key, field_name, fieldEntry, formRec }) {
    // fieldVariables will contain the field's created keys such as prompt, default, etc
    // build it like this: 
    //  first, look in Form_fields table for field_key
    //  second, look in Common_Fields for field_key to override any of those values
    //  third, values in formRec[field_name] to override any of those values
    //  finally, if fieldEntry is an object, use those values to override any of those values
    let field_variables = {};

    const loadFormFieldRec = async () => {
      if (Object.prototype.hasOwnProperty.call(formFieldDefinitionCacheRef.current, field_key)) {
        return formFieldDefinitionCacheRef.current[field_key];
      }
      const fetchedFormFieldRec = await getDb({
        Key: {
          client_id: reactData.client_id,
          field_name: field_key
        },
        TableName: "Form_Fields"
      });
      formFieldDefinitionCacheRef.current[field_key] = fetchedFormFieldRec || null;
      return formFieldDefinitionCacheRef.current[field_key];
    };

    const loadCommonFieldRec = async () => {
      if (Object.prototype.hasOwnProperty.call(commonFieldDefinitionCacheRef.current, field_key)) {
        return commonFieldDefinitionCacheRef.current[field_key];
      }
      const fetchedCommonFieldRec = await getDb({
        Key: {
          client_id: reactData.client_id,
          field_id: field_key
        },
        TableName: "Common_Fields"
      });
      commonFieldDefinitionCacheRef.current[field_key] = fetchedCommonFieldRec || null;
      return commonFieldDefinitionCacheRef.current[field_key];
    };

    const [formFieldRec, commonFieldRec] = await Promise.all([
      loadFormFieldRec(),
      loadCommonFieldRec()
    ]);

    let _field_sources = [];

    if (formFieldRec) {
      // Found in Form_Fields table
      _field_sources.push('Form_Fields table');
      field_variables = Object.assign({}, formFieldRec);
    }

    if (commonFieldRec) {
      // Found in Common_Fields table
      _field_sources.push('Common_Fields table');
      field_variables = Object.assign({}, field_variables, commonFieldRec.value, commonFieldRec);
    }

    // Now override with any values in formRec.fields — try field_name first, then field_key
    // (DB may key entries by field_id which equals field_key, not by field_name)
    const _formSpecEntry = formRec.fields && (formRec.fields[field_name] || (field_key !== field_name && formRec.fields[field_key]));

    // An explicit default authored AT THE FORM LEVEL (via FormBuilder's "Default value?" picker,
    // or hand-authored) is the only thing allowed to override a dictionary-adopted field's
    // default below - a same-keyed Form_Fields/Common_Fields library record's `default` doesn't
    // count, since that's an incidental key collision, not an authored choice for this field.
    const explicitFormLevelDefault = (isObject(_formSpecEntry) && _formSpecEntry.default)
      || (isObject(fieldEntry) && fieldEntry.default);

    if (_formSpecEntry) {
      if (!_field_sources.includes('form spec')) { _field_sources.push('form spec'); }
      field_variables = Object.assign({}, field_variables, _formSpecEntry);
    }

    if (isObject(fieldEntry)) {
      // Finally, override with any values in fieldEntry object
      if (!_field_sources.includes('form spec')) { _field_sources.push('form spec'); }
      field_variables = Object.assign({}, field_variables, fieldEntry);
    }

    // A field "adopted" from the Data Dictionary in FormBuilder (dictionary_field_key set)
    // is assumed to default to that DD field's current resolved value. Force that here so it
    // wins over any `default` a same-keyed Form_Fields/Common_Fields library record happens to
    // define (see getDefaultValueForField/resolveDictionaryDefault for 'dictionary.<key>'
    // handling) - unless the form itself explicitly authored a different default.
    if (field_variables.dictionary_field_key && !explicitFormLevelDefault) {
      field_variables.default = { source: `dictionary.${field_variables.dictionary_field_key}` };
    }

    // Likewise, a dictionary-adopted field is assumed to save back to the DD's first declared
    // person-sourced path, winning over a same-keyed Form_Fields/Common_Fields library record's
    // saveAs - unless the form itself explicitly authored a different saveAs.
    const explicitFormLevelSaveAs = (isObject(_formSpecEntry) && !isEmpty(_formSpecEntry.value?.saveAs))
      || (isObject(fieldEntry) && !isEmpty(fieldEntry.value?.saveAs));
    if (field_variables.dictionary_field_key && !explicitFormLevelSaveAs) {
      const dictRec = await loadDictionaryFieldRec(field_variables.dictionary_field_key);
      const inferredSaveAs = inferPersonSaveAsFromDictionary(dictRec);
      if (inferredSaveAs) {
        field_variables.value = Object.assign({}, field_variables.value, { saveAs: inferredSaveAs });
      }
    }

    field_variables._field_sources = _field_sources.length > 0 ? _field_sources : ['form spec'];
    field_variables._field_key = field_key;
    return field_variables;
  };

  // A dictionary-linked field has no authored saveAs of its own - it should always write back to
  // the People record attribute the DD considers authoritative. Finds the DD record's first
  // declared "person"/"people"-sourced path (NOT necessarily the path that actually resolved the
  // field's current value - e.g. a root-attribute-with-local_data-fallback field always saves
  // back to the root attribute) and returns it as a 'person.<path>' saveAs string (consumed by
  // the "set saveAs" normalization in processFieldForSectionField). Returns null when the DD
  // record has no person-sourced path (e.g. a document-only field), so no saveAs is inferred.
  const inferPersonSaveAsFromDictionary = (dictRec) => {
    if (!dictRec) { return null; }
    const multiCandidates = [
      ...(dictRec.sources || []),
      ...(dictRec.source_options || []),
      ...(dictRec.source_candidates || []),
      ...(dictRec.resolution_sources || []),
    ].filter((c) => c && typeof c === 'object');
    const candidates = multiCandidates.length > 0 ? multiCandidates : [dictRec];
    const personCandidate = candidates.find((c) => {
      const src = (c.source || '').toString().toLowerCase();
      return src === 'person' || src === 'people';
    });
    if (!personCandidate) { return null; }
    const firstPath = Array.isArray(personCandidate.path) ? personCandidate.path[0] : personCandidate.path;
    return (typeof firstPath === 'string' && firstPath.trim()) ? `person.${firstPath.trim()}` : null;
  };

  // DataDictionaryV3 is the authoritative type declaration for a dictionary-linked field - a
  // FormBuilder-authored 'yes/no' field still needs this to know whether its underlying DB
  // attribute (People/Session/Family, via saveAs) should be persisted as a real boolean.
  const loadDictionaryFieldRec = async (field_key) => {
    if (!field_key) { return null; }
    if (Object.prototype.hasOwnProperty.call(dictionaryFieldDefinitionCacheRef.current, field_key)) {
      return dictionaryFieldDefinitionCacheRef.current[field_key];
    }
    const fetchedDictionaryRec = await getDb({
      Key: {
        client_id: reactData.client_id,
        field_key
      },
      TableName: "DataDictionaryV3"
    });
    dictionaryFieldDefinitionCacheRef.current[field_key] = fetchedDictionaryRec || null;
    return dictionaryFieldDefinitionCacheRef.current[field_key];
  };

  const coerceNumericFieldValue = (value, type) => {
    if (!['number', 'numeric', 'rating'].includes(type)) {
      return value;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) { return null; }
      const coercedValues = value.map(item => coerceNumericFieldValue(item, type));
      return coercedValues.some(item => item !== null) ? coercedValues : null;
    }
    if ((typeof value !== 'string') && (typeof value !== 'number')) {
      return null;
    }
    if ((typeof value === 'string') && !value.trim()) {
      return null;
    }
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : null;
  };

  // Helper function to process a single field from a section
  const processFieldForSectionField = async ({ field_name, field_key, fieldEntry, docFields, index, section, formRec, response }) => {

    let returnObj = {};
    let field_variables = await getFieldVariables({ field_key, field_name, fieldEntry, formRec });

    // Legacy (pre-FormBuilder) field defs stored their input-box size as value.width/value.rows -
    // that authoring tool is retired, and those stale sizes render far worse than the current
    // auto-width default, so they're excluded here rather than bleeding into prompt.width/rows.
    const { width: _legacyWidth, rows: _legacyRows, ...legacyValueForPrompt } = field_variables.value || {};
    if (isObject(field_variables.prompt)) {
      returnObj.prompt = Object.assign({}, legacyValueForPrompt, field_variables.prompt);
    } else {
      returnObj.prompt = Object.assign({}, legacyValueForPrompt, { value: field_variables.prompt });
    }

    if (isObject(field_variables.default)) {
      returnObj.default = Object.assign({}, field_variables.default);
    }

    // Set default value
    if (docFields && docFields.hasOwnProperty(field_name) && docFields[field_name] !== null && docFields[field_name] !== undefined) {
      // if we have a document field value, use it
      returnObj.field_value = docFields[field_name];
    }
    // if this is an image or html type field, set the value to the prompt value if present
    else if (returnObj.prompt?.value && (field_variables.value?.type || field_variables.default?.type) === 'html') {
      returnObj.field_value = returnObj.prompt?.value;
    }
    else if (returnObj.prompt?.occurrences && returnObj.prompt?.occurrences > 1) {
      returnObj.field_value = new Array(returnObj.prompt?.occurrences).fill(null);
    }
    else {
      const defaultValueObj = await getDefaultValueForField({ fieldRec: field_variables, fieldName: field_name });
      if (defaultValueObj.value !== undefined) {
        returnObj.field_value = defaultValueObj.value;
      }
      else {
        returnObj.field_value = null;
      }
    }

    // Set type
    let yesNoType = false;
    returnObj.type = field_variables.type || field_variables.value?.type || field_variables.default?.type || 'text';
    // If 'select' type and custom_selection is true, set type to 'select&text'
    if (returnObj.type === 'select' && field_variables.custom_selection) {
      returnObj.type = 'select&text';
    }
    else if (returnObj.type === 'yes/no') {
      yesNoType = true;
      returnObj.type = 'select';
      const yesNoMin = (field_variables.value?.selection?.min !== undefined && field_variables.value?.selection?.min !== null)
        ? Number(field_variables.value.selection.min)
        : (field_variables.required ? 1 : 0);
      returnObj.selectionObj = {
        selectionList: ['yes', 'no'],
        min: yesNoMin,
        max: 1
      };
      // A default sourced from a boolean-typed DataDictionary/People/Session/Family record can
      // arrive here as a real true/false - coerce it to the literal 'yes'/'no' string the
      // selection UI (and handleMakeSelection) expect, so it renders pre-selected. null/undefined/''
      // (no data) is left alone rather than defaulting to 'no' - "unanswered" isn't "false".
      const yesNoToken = booleanLikeToken(returnObj.field_value);
      if (yesNoToken !== null) {
        returnObj.field_value = (yesNoToken === 'true') ? 'yes' : 'no';
      }

      // The DB attribute this field's saveAs writes to may be typed as a real boolean elsewhere
      // (e.g. PeopleMaintenance's AdministrativeSection) - DataDictionary is authoritative for
      // that when this field is dictionary-linked; otherwise trust whatever Form_Fields/
      // Common_Fields/the Form's own field def already declared (field_variables.value.type -
      // field_variables.type is FormBuilder's 'yes/no' UI type, not the persisted attribute type).
      let persistAsBooleanType = false;
      if (field_variables.dictionary_field_key) {
        const dictRec = await loadDictionaryFieldRec(field_variables.dictionary_field_key);
        persistAsBooleanType = ['boolean', 'bool'].includes((dictRec?.type || '').toString().toLowerCase());
      }
      else {
        persistAsBooleanType = ['boolean', 'bool'].includes((field_variables.value?.type || '').toString().toLowerCase());
      }
      returnObj.persistAsBoolean = persistAsBooleanType;
    }
    else if (returnObj.type === 'family' || returnObj.type === 'family&guests') {
      // No family_id (and thus no familyRec) is fine - the logged-in account holder fallback
      // below still needs to run so the field isn't left with an empty familyMembers list.
      let familyMembers = [];
      if (reactData.familyRec) {
        // Add primary contact
        familyMembers.push({
          id: reactData.familyRec.primary_contact.id,
          name: reactData.familyRec.primary_contact.name,
          nickname: reactData.familyRec.primary_contact.nickname
        });
        // Add other members
        if (reactData.familyRec.other_members && Array.isArray(reactData.familyRec.other_members)) {
          for (let member of reactData.familyRec.other_members) {
            familyMembers.push({
              id: member.id,
              name: member.name,
              nickname: member.nickname
            });
          }
        }
      }

      // the logged-in account holder should always be a selectable family member, even if
      // the family record fetched for reactData.pertains_to doesn't happen to list them
      if (state.session.person_id && !familyMembers.some(member => member.id === state.session.person_id)) {
        familyMembers.push({
          id: state.session.person_id,
          name: await makeName(state.session.person_id),
          nickname: null
        });
      }

      returnObj.familyMembers = familyMembers;
      updateReactData({
        familyRec: reactData.familyRec,
        family_id: reactData.family_id || false,
      }, false);
    }

    // Override computed defaults with preset values (if any)
    if (preset_values && preset_values[field_name]) {
      returnObj.og_default = formatValue({
        rawValue: returnObj.field_value,
        type: returnObj.type,
        date_format: field_variables.options?.date_format,
        numeric_options: field_variables.options
      });
      returnObj.field_value = preset_values[field_name];
    }

    returnObj.field_value = coerceNumericFieldValue(returnObj.field_value, returnObj.type);

    // format the default value for display
    returnObj.field_valueText = formatValue({
      rawValue: returnObj.field_value,
      type: returnObj.type,
      date_format: field_variables.options?.date_format,
      numeric_options: field_variables.options
    });

    // Selection Obj should be set for the special case - type = select or type = select & text
    if (!yesNoType && (returnObj.type.startsWith('select') || returnObj.type.startsWith('drop'))) {
      returnObj.selectionObj = Object.assign({},
        { min: 0, max: 999 },
        field_variables.value,
        field_variables.value?.selection,
        field_variables.column !== undefined ? { column: field_variables.column } : {}
      );
    }

    // For select_event type, dynamically populate selectionList from future calendar occurrences
    if (returnObj.type === 'select_event' && returnObj.selectionObj?.event_id) {
      const todayNumeric = makeDate('today').numeric;

      // Normalize event_id to an array to support single or multiple events
      const rawEventIds = returnObj.selectionObj.event_id;
      const eventIds = Array.isArray(rawEventIds) ? rawEventIds : [rawEventIds];

      // Fetch calendar records for all event IDs in parallel
      const perEventResults = await Promise.all(
        eventIds.map(eid => getCalendarEntries({
          client_id: reactData.client_id,
          event_id: eid,
          type: 'all'
        }))
      );

      // Format hhmm (24h integer, e.g. 830, 1400) → "h:mm AM/PM"
      const formatHHMM = (hhmm) => {
        const n = Number(hhmm);
        const h = Math.floor(n / 100);
        const m = n % 100;
        const ampm = h < 12 ? 'AM' : 'PM';
        const h12 = h % 12 || 12;
        return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
      };

      // Format minutes-since-midnight → "h:mm AM/PM"
      const formatMins = (mins) => {
        const h = Math.floor(Number(mins) / 60);
        const m = Number(mins) % 60;
        const ampm = h < 12 ? 'AM' : 'PM';
        const h12 = h % 12 || 12;
        return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
      };

      // 3-row checkbox label: event name (bold), date/time, location
      const buildEventOptionDisplay = ({ eventName, dateTimeLine, eventLocation }) => (
        <span style={{ display: 'flex', flexDirection: 'column', whiteSpace: 'normal', lineHeight: 1.3 }}>
          {!!eventName && <span style={{ fontWeight: 'bold' }}>{eventName}</span>}
          <span>{dateTimeLine}</span>
          {!!eventLocation && <span>{eventLocation}</span>}
        </span>
      );

      // Build a flat list of future occurrences, each tagged with its parent event's metadata
      const allFutureOccurrences = [];
      for (let i = 0; i < eventIds.length; i++) {
        const allCalRecords = perEventResults[i];
        const eventRec = allCalRecords.find(rec =>
          rec.record_type === 'event' || !rec.event_key?.includes('#')
        );
        const rawType = eventRec?.eventData?.event_data?.type || eventRec?.eventData?.sign_up?.type || '';
        const eventType = (rawType === 'time') ? 'time' : (rawType === 'seats') ? 'seats' : 'open';
        const eventStartMins = eventRec?.eventData?.event_data?.time?.from_minutesSinceMidnight;
        const eventLocation = eventRec?.eventData?.event_data?.location?.description;
        const eventDescription = eventRec?.eventData?.event_data?.description;
        const baseSlotPattern = eventRec?.eventData?.slotPattern || [];
        const signUpWindow = eventRec?.eventData?.sign_up?.window;
        allCalRecords
          .filter(rec => {
            const keyParts = rec.event_key?.split('#');
            if (keyParts?.length !== 2 || !rec.occurrence_date || rec.occurrence_date < todayNumeric) return false;
            if (signUpWindow) {
              const occDate = makeDate(rec.occurrence_date).date;
              const windowStart = Number(signUpWindow.start);
              const windowEnd = Number(signUpWindow.end);
              if (windowStart > 0) {
                // Registration opens `start` days before the occurrence
                const windowOpenNumeric = makeDate(addDays(occDate, -windowStart)).numeric;
                if (todayNumeric < windowOpenNumeric) return false;
              }
              if (windowEnd > 0) {
                // Registration closes `end` days before the occurrence
                const windowCloseNumeric = makeDate(addDays(occDate, -windowEnd)).numeric;
                if (todayNumeric > windowCloseNumeric) return false;
              }
            }
            return true;
          })
          .forEach(occRec => {
            allFutureOccurrences.push({ occRec, eventType, eventStartMins, eventLocation, eventDescription, baseSlotPattern });
          });
      }

      // Sort all occurrences chronologically: date first, then event start time
      allFutureOccurrences.sort((a, b) => {
        const dateDiff = (a.occRec.occurrence_date || 0) - (b.occRec.occurrence_date || 0);
        if (dateDiff !== 0) return dateDiff;
        return (a.eventStartMins || 0) - (b.eventStartMins || 0);
      });

      // Apply event_filter if present; occurrence/occurrence_id wins over count
      const eventFilter = returnObj.selectionObj?.event_filter;
      let filteredOccurrences = allFutureOccurrences;
      if (eventFilter) {
        const filterByOcc = eventFilter.occurrence ?? eventFilter.occurrence_id;
        if (filterByOcc != null) {
          const filterSet = new Set([].concat(filterByOcc));
          filteredOccurrences = allFutureOccurrences.filter(({ occRec }) => filterSet.has(occRec.event_key));
        } else if (eventFilter.count != null) {
          filteredOccurrences = allFutureOccurrences.slice(0, Number(eventFilter.count));
        }
      }

      const selectionList = [];
      const preSelectedValues = [];  // values to pre-populate as already selected

      for (const { occRec, eventType, eventStartMins, eventLocation, eventDescription, baseSlotPattern } of filteredOccurrences) {
        const occEventKey = occRec.event_key;  // <event_id>#<occurrence_date>
        const occSlotPattern = occRec.occData?.slotPattern || baseSlotPattern;
        const occDateDisplay = makeDate(occRec.occurrence_date).absolute_full;
        // occurrence-level description overrides the parent event's description, if present
        const eventName = occRec.occData?.description || eventDescription || '';

        if (eventType === 'open') {
          // Open events: one entry per occurrence, no slot interrogation needed
          const dateTimeLine = [occDateDisplay, eventStartMins != null ? `at ${formatMins(eventStartMins)}` : null].filter(Boolean).join(' ');
          selectionList.push({
            value: occEventKey,
            display: buildEventOptionDisplay({ eventName, dateTimeLine, eventLocation }),
            event_type: eventType,
            slotPattern: occSlotPattern
          });
        }
        else {
          // seats or time: interrogate existing slot records to find occupancy
          const slotQueryResults = await getCalendarEntries({
            client_id: reactData.client_id,
            event_id: occEventKey,
            type: 'slot'
          });
          // Actual slot records have 3 '#'-separated parts in event_key
          const actualSlotRecs = slotQueryResults.filter(rec => rec.event_key?.split('#').length === 3);
          const activeSlotRecs = actualSlotRecs.filter(rec => rec.slotData?.status?.current !== 'released');
          // A slot is occupied when its record exists and status is not 'released'
          const occupiedSlots = new Set(activeSlotRecs.map(rec => String(rec.event_key.split('#')[2])));
          // Find any slot already held by the current user
          const mySlotRec = activeSlotRecs.find(rec => rec.slot_owner === reactData.pertains_to);
          const mySlotId = mySlotRec ? String(mySlotRec.event_key.split('#')[2]) : null;

          if (eventType === 'seats') {
            // Include this occurrence if there's a free seat OR the user already holds a seat here
            const availableSlots = occSlotPattern.filter(slot => !occupiedSlots.has(String(slot)));
            const allOccupied = occSlotPattern.length > 0 && availableSlots.length === 0;
            if (!allOccupied || mySlotId) {
              const dateTimeLine = [occDateDisplay, eventStartMins != null ? `at ${formatMins(eventStartMins)}` : null].filter(Boolean).join(' ');
              selectionList.push({
                value: occEventKey,
                display: buildEventOptionDisplay({ eventName, dateTimeLine, eventLocation }),
                event_type: eventType,
                slotPattern: occSlotPattern,
                availableSlots,
                mySlotId   // null when not already registered; slot identifier when already registered
              });
              if (mySlotId) { preSelectedValues.push(occEventKey); }
            }
          }
          else {
            // time-based: one entry per unoccupied slot, plus any slot the user already holds
            for (const slot of occSlotPattern) {
              const slotStr = String(slot);
              const isMySlot = (mySlotId === slotStr);
              if (!occupiedSlots.has(slotStr) || isMySlot) {
                const dateTimeLine = `${occDateDisplay} at ${formatHHMM(slot)}`;
                selectionList.push({
                  value: `${occEventKey}#${slotStr}`,
                  display: buildEventOptionDisplay({ eventName, dateTimeLine, eventLocation }),
                  event_type: eventType,
                  slotPattern: occSlotPattern,
                  slot_id: slotStr,
                  mySlotId: isMySlot ? slotStr : null
                });
                if (isMySlot) { preSelectedValues.push(`${occEventKey}#${slotStr}`); }
              }
            }
          }
        }
      }

      returnObj.selectionObj.selectionList = selectionList.slice(0, 20);
      // Pre-populate field value with any slots the user already holds
      if (preSelectedValues.length > 0) {
        returnObj.field_value = preSelectedValues.length === 1 ? preSelectedValues[0] : preSelectedValues;
      }
    }

    // set options — spread field_variables.options first so extra properties (e.g. date_format) pass through
    returnObj.options = Object.assign({}, field_variables.options || {}, {
      required: field_variables.required !== undefined
        ? !!field_variables.required
        : !!field_variables.value?.required,
      log_results: field_variables.value?.log_results || false,
      viewOnly: (field_variables.value?.edit === 'view'),
      hidden: (field_variables.value?.edit === 'hidden'),
      ifEmpty: field_variables.options ? field_variables.options.ifEmpty : null,
      resetFields: (field_variables.value?.resetFields
        || (field_variables.options ? field_variables.options.resetFields : null))
    });

    // gather show_if/show_ifAll/ignore_if in response
    returnObj.show_if = field_variables.show_if || null;
    returnObj.show_ifAll = field_variables.show_ifAll || null;
    returnObj.ignore_if = field_variables.ignore_if || null;
    returnObj.clear_if = field_variables.clear_if || null;
    returnObj._clearedByRule = !!returnObj.clear_if && Object.prototype.hasOwnProperty.call(docFields || {}, field_name)
      && !hasAnswer(docFields[field_name]);

    // set signature reference number if signature type
    if (returnObj.type === 'signature') {
      returnObj.options.sigRefNumber = field_variables.sigRefNumber;
    }

    // set saveAs
    if (!isEmpty(field_variables.value?.saveAs)) {
      let wip_saveAs = makeArray(field_variables.value?.saveAs, ".");
      const wip_file = wip_saveAs[0].slice(0, 6).toLowerCase();
      let found_index = ['person', 'people', 'sessio', 'family'].findIndex(this_word => {
        return (wip_file === this_word);
      });
      if (found_index < 0) {
        wip_saveAs.unshift('peopleRec');
      }
      else if (found_index < 2) {
        wip_saveAs[0] = 'peopleRec';
      }
      else if (found_index === 2) {
        wip_saveAs[0] = 'sessionRec';
      }
      else if (found_index === 3) {
        wip_saveAs[0] = 'familyRec';
      }
      returnObj.saveAs = wip_saveAs;
    }
    else {
      returnObj.saveAs = false;
    }

    // set logAs
    if (!isEmpty(field_variables.value?.log_results)) {
      returnObj.logAs = field_variables.value?.log_results.path;
    }
    else {
      returnObj.logAs = false;
    }

    // finish initializations
    returnObj.isError = false;
    returnObj._field_key = field_key;
    returnObj._field_name = field_name;
    returnObj._section_name = section?.section_name || '';
    returnObj._field_sources = field_variables._field_sources || ['form spec'];

    formRec.fields[field_name] = Object.assign({}, returnObj);
    response.fields[field_name] = Object.assign({}, returnObj);

    return returnObj;
  };

  const initializeFromFormDefinition = async ({ form_id, docFields = {} }) => {
    // Preview mode (used by FormBuilder's Preview button) passes the in-progress, unsaved
    // form definition directly rather than reading a persisted Forms record.
    const formRec = options.previewFormRec
      ? deepCopy(options.previewFormRec)
      : await getDb({
        Key: {
          client_id: reactData.client_id,
          form_id
        },
        TableName: "Forms"
      });
    if (!formRec) {
      return {
        fields: {},
        sections: [],
        form_stages: [{
          stage_name: 'default'
        }],
      };
    }

    let complete_stage = { stage_name: 'complete' };
    // Ensure stages array is properly set up
    if (!formRec.stages || !Array.isArray(formRec.stages) || (formRec.stages.length === 0)) {
      formRec.stages = [{ stage_name: 'default' }];
    }
    else {
      if (formRec.stages[0].stage_name !== 'default') {
        formRec.stages.unshift({ stage_name: 'default' });
      }
      // Remove any 'complete' stage(s) from the stages array
      let existingCompleteStage = formRec.stages.find(stage => stage.stage_name === 'complete');
      if (existingCompleteStage) {
        complete_stage = existingCompleteStage;
        formRec.stages = formRec.stages.filter(stage => stage.stage_name !== 'complete');
      }
    }
    for (const this_section of formRec.sections) {
      if (!this_section.belongs_to_stage) {
        this_section.belongs_to_stage = 'default';
      }
      if (formRec.stages.findIndex(stage => stage.stage_name === this_section.belongs_to_stage) === -1) {
        formRec.stages.push({
          stage_name: this_section.belongs_to_stage
        });
      }
    }
    formRec.stages.push(complete_stage);
    // Ensure formRec.fields is initialized — a newly created form may not have this property in the DB
    if (!formRec.fields || typeof formRec.fields !== 'object') {
      formRec.fields = {};
    }
    // We have a person - do they have a familyRec?  If so, go ahead and get it
    updateReactData({
      peopleRec: reactData.peopleRec || {},
      formRec
    }, false);
    let response = {
      fields: {},
      sections: formRec.sections,
      formStages: formRec.stages,
      document_title: `${formRec.form_name}`,
      formRec
    };

    // Count total fields across all sections (+ noData_section) to drive the progress bar
    const totalFieldCount = formRec.sections.reduce((sum, s) => sum + (s.fields?.length || 0), 0)
      + (formRec.noData_section?.fields?.length || 0);
    let processedFieldCount = 0;
    const reportFieldProgress = () => {
      processedFieldCount++;
      const pct = totalFieldCount > 0 ? Math.round((processedFieldCount / totalFieldCount) * 100) : 0;
      setLoadingProgress(pct);
      setLoadingMessage(`Loading form… (${processedFieldCount} of ${totalFieldCount} fields)`);
    };

    // update all section and field names with resolved variables
    for (let this_section of response.sections) {
      this_section.section_name = await resolveVariables(this_section.section_name);
      for (let [index, fieldEntry] of this_section.fields.entries()) {

        // fieldEntry is either a string - in which case it is the field_name and the field_key
        // or it is an object - in which case it will name the field_name and may name the field_key
        let field_name = this_section.section_name + '_field_' + index;
        let field_key = field_name;
        if (isObject(fieldEntry)) {
          if (fieldEntry.field_name) {
            field_name = fieldEntry.field_name || fieldEntry.field_key;
          } else if (fieldEntry.form_field) {
            // When field_name isn't explicit, treat form_field as the field_name so that
            // reactData.fields is keyed by the Form_Fields table key (not an auto-generated name)
            field_name = fieldEntry.form_field;
          }
          if (fieldEntry.field_key) {
            field_key = fieldEntry.field_key;
          } else {
            field_key = fieldEntry.form_field || fieldEntry.field_id || fieldEntry.field_name || field_name;
          }
        } else {
          field_name = fieldEntry;
          field_key = fieldEntry;
        }

        formRec.fields[field_name] = await processFieldForSectionField({
          field_name,
          field_key,
          fieldEntry,
          docFields,
          index,
          section: this_section,
          formRec,
          response
        });

        reactData.fields[field_name] = Object.assign({}, formRec.fields[field_name],
          (() => {
            const rawValue = formRec.fields[field_name].field_value;
            const fieldType = formRec.fields[field_name].type;
            if (fieldType === 'select&text' && rawValue) {
              const knownValues = new Set(
                (formRec.fields[field_name].selectionObj?.selectionList || []).map(e => e.value ?? e)
              );
              const vals = [rawValue].flat();
              const bonus = vals.find(v => v && !knownValues.has(v));
              const cleanVals = vals.filter(v => knownValues.has(v));
              if (bonus) {
                return {
                  value: cleanVals.length === 1 ? cleanVals[0] : cleanVals,
                  valueText: formRec.fields[field_name].field_valueText,
                  bonusText: bonus
                };
              }
            }
            if (fieldType === 'family&guests') {
              const vals = [rawValue].flat().filter(v => !isEmpty(v));
              const personIds = vals.filter(v => !isGuestValue(v));
              const guestNames = vals.filter(isGuestValue).map(stripGuestPrefix);
              return {
                value: personIds,
                valueText: formRec.fields[field_name].field_valueText,
                guestNames: [...guestNames, '']
              };
            }
            return {
              value: rawValue,
              valueText: formRec.fields[field_name].field_valueText
            };
          })()
        );
        reportFieldProgress();
      };
    };

    if (formRec.noData_section && Array.isArray(formRec.noData_section.fields)) {
      formRec.noData_section = Object.assign({}, formRec.noData_section);
      formRec.noData_section.section_name = await resolveVariables(formRec.noData_section.section_name || 'No data');
      for (let [index, fieldEntry] of formRec.noData_section.fields.entries()) {
        let field_name = formRec.noData_section.section_name + '_field_' + index;
        let field_key = field_name;
        if (isObject(fieldEntry)) {
          if (fieldEntry.field_name) {
            field_name = fieldEntry.field_name || fieldEntry.field_key;
          }
          if (fieldEntry.field_key) {
            field_key = fieldEntry.field_key;
          } else {
            field_key = fieldEntry.form_field || fieldEntry.field_id || fieldEntry.field_name || field_name;
          }
        } else {
          field_name = fieldEntry;
          field_key = fieldEntry;
        }

        formRec.fields[field_name] = await processFieldForSectionField({
          field_name,
          field_key,
          fieldEntry,
          docFields,
          index,
          section: formRec.noData_section,
          formRec,
          response
        });

        reactData.fields[field_name] = Object.assign({}, formRec.fields[field_name],
          (() => {
            const rawValue = formRec.fields[field_name].field_value;
            const fieldType = formRec.fields[field_name].type;
            if (fieldType === 'select&text' && rawValue) {
              const knownValues = new Set(
                (formRec.fields[field_name].selectionObj?.selectionList || []).map(e => e.value ?? e)
              );
              const vals = [rawValue].flat();
              const bonus = vals.find(v => v && !knownValues.has(v));
              const cleanVals = vals.filter(v => knownValues.has(v));
              if (bonus) {
                return {
                  value: cleanVals.length === 1 ? cleanVals[0] : cleanVals,
                  valueText: formRec.fields[field_name].field_valueText,
                  bonusText: bonus
                };
              }
            }
            if (fieldType === 'family&guests') {
              const vals = [rawValue].flat().filter(v => !isEmpty(v));
              const personIds = vals.filter(v => !isGuestValue(v));
              const guestNames = vals.filter(isGuestValue).map(stripGuestPrefix);
              return {
                value: personIds,
                valueText: formRec.fields[field_name].field_valueText,
                guestNames: [...guestNames, '']
              };
            }
            return {
              value: rawValue,
              valueText: formRec.fields[field_name].field_valueText
            };
          })()
        );
        reportFieldProgress();
      }
    }

    updateReactData({
      formRec,
      fields: reactData.fields,
      formStages: response.formStages
    }, false);

    return response;

  };

  const initializeFromDoc = async ({ form_id, pertains_to, documentRec = {} }) => {

    let pertains_to_name;
    if (!pertains_to) {
      pertains_to = state.session.patient_id;
    }
    if (!reactData.peopleRec || !reactData.peopleRec[pertains_to]) {
      let gotPerson = await getDb({
        Key: {
          person_id: pertains_to
        },
        TableName: "People",
        ...(request.consistentAccountReads ? { ConsistentRead: true } : {})
      });
      let familyRec = null;
      if (gotPerson.family_groups && Array.isArray(gotPerson.family_groups) && gotPerson.family_groups.length > 0) {
        familyRec = await getDb({
          Key: {
            client_id: reactData.client_id,
            composite_key: gotPerson.family_groups[0]
          },
          TableName: "FamilyGroups"
        });
      }
      updateReactData({
        familyRec: familyRec || null,
        family_id: gotPerson.family_groups ? gotPerson.family_groups[0] : (gotPerson.family_id || false),
        peopleRec: Object.assign({}, reactData.peopleRec || {}, { [pertains_to]: gotPerson })
      }, false);
    }

    const { formRec } = await initializeFromFormDefinition({ form_id, docFields: documentRec.field_values || {} });

    if (request.overrideFormRec && isObject(request.overrideFormRec)) {
      Object.assign({}, formRec, request.overrideFormRec);
    }
    updateReactData({
      formRec
    }, false);

    if (reactData.clientSampleMode) {
      pertains_to_name = state.session.client_name;
    }
    else {
      pertains_to_name = `${reactData.peopleRec[pertains_to]?.name?.first || ''} ${reactData.peopleRec[pertains_to]?.name?.last || ''}`.trim();
    }
    let tempTitle;
    if (pertains_to_name) {
      tempTitle = `${formRec.form_name} for ${pertains_to_name}`;
    }
    else {
      tempTitle = `${formRec.form_name}`;
    }
    let response = {
      fields: {},
      sections: [],
      document_title: reactData.document_title || tempTitle
    };
    const docFieldValues = documentRec.field_values || {};
    const activeSectionOccurrences = {};
    for (let this_section of formRec.sections) {
      if (this_section.occurrences && !isNaN(this_section.occurrences)) {
        const templateName = this_section.section_name;
        const maxOccurrences = Number(this_section.occurrences);
        // Determine how many occurrences have saved data (used to restore expanded state on reload)
        let highestActive = 1;
        for (let n = maxOccurrences; n >= 2; n--) {
          const hasValue = this_section.fields.some(f => {
            const baseFn = typeof f === 'string' ? f : (f.field_name || f.form_field || f.field_key || f.field_id);
            const replaced = baseFn?.replace('1', String(n));
            // When '1' is not in the field name, fall back to the _occN suffix scheme
            const fn = (replaced === baseFn && n !== 1) ? `${baseFn}_occ${n}` : replaced;
            return fn && docFieldValues[fn] != null;
          });
          if (hasValue) { highestActive = n; break; }
        }
        activeSectionOccurrences[templateName] = highestActive;
        for (let section_number = 1; section_number <= maxOccurrences; section_number++) {
          let sectionIndex = response.sections.push(deepCopy(this_section)) - 1;
          response.sections[sectionIndex].section_name = this_section.section_name.replace('1', section_number);
          response.sections[sectionIndex].occurrence_template = templateName;
          response.sections[sectionIndex].occurrence_number = section_number;
          response.sections[sectionIndex].occurrence_max = maxOccurrences;
          for (let [field_index, this_field] of this_section.fields.entries()) {
            // Resolve the base field name regardless of entry format (string, {field_name}, {form_field}, etc.)
            const baseFieldName = typeof this_field === 'string'
              ? this_field
              : (this_field.field_name || this_field.form_field || this_field.field_key || this_field.field_id);
            const newFieldName = baseFieldName.replace('1', String(section_number));
            // When the base field name has no '1' placeholder, replace() is a no-op and every
            // occurrence would share the same in-memory field key — causing all dropdowns to
            // display the same selected value.  Generate a unique key for occurrences beyond
            // the first so each occurrence has independent state in reactData.fields.
            const resolvedFieldName = (newFieldName === baseFieldName && section_number !== 1)
              ? `${baseFieldName}_occ${section_number}`
              : newFieldName;
            // Ensure the deep-copied entry is an object with field_name set
            if (typeof response.sections[sectionIndex].fields[field_index] !== 'object'
              || response.sections[sectionIndex].fields[field_index] === null) {
              response.sections[sectionIndex].fields[field_index] = {};
            }
            response.sections[sectionIndex].fields[field_index].field_name = resolvedFieldName;
            // default_source is an inline-only property on the raw section field entry
            const rawDefaultSource = isObject(this_field) ? this_field.default_source : undefined;
            response.sections[sectionIndex].fields[field_index].default_source = rawDefaultSource
              ? rawDefaultSource.replace('1', String(section_number))
              : null;
            // saveAs is a processed array on the enriched field record (from Form_Fields lookup);
            // replace '1' in each path segment for this occurrence number
            const enrichedField = reactData.fields[baseFieldName];
            const baseSaveAs = enrichedField?.saveAs;
            response.sections[sectionIndex].fields[field_index].saveAs = baseSaveAs
              ? (Array.isArray(baseSaveAs)
                ? baseSaveAs.map(s => typeof s === 'string' ? s.replace('1', String(section_number)) : s)
                : false)
              : false;
            // For occurrences beyond the first, reactData.fields was never initialized for the
            // expanded field name.  Deep-copy the base field definition and apply the doc value.
            if (section_number > 1) {
              if (enrichedField) {
                const docFieldValue = docFieldValues.hasOwnProperty(resolvedFieldName)
                  ? docFieldValues[resolvedFieldName]
                  : null;
                const occurrenceFieldValue = coerceNumericFieldValue(
                  docFieldValue,
                  reactData.fields[baseFieldName].type
                );
                reactData.fields[resolvedFieldName] = Object.assign({}, deepCopy(reactData.fields[baseFieldName]), {
                  value: occurrenceFieldValue,
                  valueText: formatValue({
                    rawValue: occurrenceFieldValue,
                    type: reactData.fields[baseFieldName].type,
                    date_format: reactData.fields[baseFieldName].options?.date_format,
                    numeric_options: reactData.fields[baseFieldName].options
                  }),
                  _occurrence_number: section_number,
                  _clearedByRule: !!enrichedField.clear_if && Object.prototype.hasOwnProperty.call(docFieldValues, resolvedFieldName)
                    && !hasAnswer(occurrenceFieldValue),
                });
              }
            } else if (enrichedField) {
              // Stamp occurrence 1 so checkIgnore can resolve sibling field keys consistently
              reactData.fields[baseFieldName]._occurrence_number = 1;
            }
          }
        }
      }
      else {
        response.sections.push(this_section);
      }
    }
    updateReactData({ activeSectionOccurrences }, false);

    return response;
  };

  const resolve = ({ object, key }) => {
    const this_key = key.shift();
    if (!object || !object.hasOwnProperty(this_key)) {
      return null;
    }
    if (key.length === 0) {
      return deepCopy(object[this_key]);
    }
    else {
      return resolve({ object: object[this_key], key });
    }
  };

  const parseNumericConstraint = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const resolveNumericDisplayOptions = (numeric_options = {}) => {
    const minValue = parseNumericConstraint(numeric_options?.minValue ?? numeric_options?.min_value);
    const maxValue = parseNumericConstraint(numeric_options?.maxValue ?? numeric_options?.max_value);

    const configuredPadLength = Number.parseInt(
      numeric_options?.padLength
      ?? numeric_options?.pad_length
      ?? numeric_options?.displayDigits
      ?? numeric_options?.display_digits,
      10
    );

    // Only pad when a field explicitly opts in via pad_length/displayDigits (e.g. a 3-digit
    // badge/room number). There's no columnar display anywhere numeric fields need to line up,
    // so we no longer invent a pad length from min_value/max_value's digit count - that just
    // made ordinary answers like "2 adults" render as "02", including in prompt-text
    // substitutions (reconcilePrompt's %%value%%) and printed output.
    const padLength = Number.isFinite(configuredPadLength) && configuredPadLength > 0
      ? configuredPadLength
      : null;

    return {
      minValue,
      maxValue,
      padLength,
    };
  };

  const formatNumericDisplayValue = ({ value, numeric_options }) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return value;
    }

    const normalized = Math.trunc(parsed);
    const { padLength } = resolveNumericDisplayOptions(numeric_options);
    const absDigits = String(Math.abs(normalized));
    const paddedDigits = (Number.isFinite(padLength) && padLength > 0)
      ? absDigits.padStart(padLength, '0')
      : absDigits;

    return `${normalized < 0 ? '-' : ''}${paddedDigits}`;
  };

  const formatValue = ({ rawValue, type, date_format, numeric_options }) => {
    let source = makeArray(rawValue);
    let response = [];
    for (let [index, this_value] of source.entries()) {
      switch (type) {
        case 'phone': {
          // return formatPhone(rawValue);
          response[index] = formatPhone(this_value);
          break;
        }
        case 'date_select':
        case 'date_past':
        case 'date': {
          const dateObj = makeDate(this_value, { noTime: true, noYearCorrection: true });
          response[index] = dateObj[date_format] ?? dateObj.absolute;
          break;
        }
        case 'time': {
          // return makeDate(rawValue, { noTime: true, noYearCorrection: true }).timeOnly;
          response[index] = makeTime(this_value).time;
          break;
        }
        case 'number':
        case 'numeric': {
          response[index] = formatNumericDisplayValue({ value: this_value, numeric_options });
          break;
        }
        case 'id': {
          if (reactData.peopleRec[rawValue]) {
            // return reactData.peopleRec[rawValue].display_name
            //  || (`${reactData.peopleRec[rawValue]?.name.first} ${reactData.peopleRec[rawValue]?.name.last}`).trim();
            response[index] = reactData.peopleRec[this_value].display_name
              || (`${reactData.peopleRec[this_value]?.name.first} ${reactData.peopleRec[this_value]?.name.last}`).trim();
            break;
          }
          else {
            // return await makeName(rawValue);
            response[index] = this_value;
            makeName(this_value)
              .then((gotName) => {
                response[index] = gotName;
              });
            break;
          }
        }
        default: {
          // return rawValue;
          response[index] = this_value;
        }
      }
    }
    if (source.length === 1) {
      return response[0];
    }
    else {
      return response;
    }
  };

  const makeNextAction = ({ instruction }) => {
    let response = {
      action: instruction.action
    };
    if (instruction.target) {
      response.target = reconcilePrompt({
        rawValue: instruction.target,
        this_field: 'null'
      });
    }
    return response;
  };

  const handleChangeValue = async ({ newText, newValue, newList, prop, occ_index, sentenceCase, reactUpdObj }) => {
    if (sentenceCase && newText && (newText.length === 1)) {
      newText = newText.toUpperCase();
    }
    const resolvedValue = (newValue !== undefined)
      ? newValue
      : ((newList !== undefined)
        ? newList
        : newText);
    if (reactData.fields[prop].prompt?.occurrences && (reactData.fields[prop].prompt?.occurrences > 1)) {
      reactData.fields[prop].value[occ_index] = resolvedValue;
    }
    else {
      reactData.fields[prop].value = resolvedValue;
    }
    reactData.fields[prop].valueText = formatValue({
      rawValue: reactData.fields[prop].value,
      type: reactData.fields[prop].type,
      date_format: reactData.fields[prop].options?.date_format,
      numeric_options: reactData.fields[prop].options
    });
    if (reactData.fields[prop].options.resetFields) {
      for (const this_resetter of makeArray(reactData.fields[prop].options.resetFields)) {
        const { ignore, value } = await setFieldDefault({ this_field: this_resetter });
        reactData.fields[this_resetter].value = value;
        if (ignore) {
          reactData.fields[this_resetter].ignore = ignore;
        }
        else {
          reactData.fields[this_resetter].ignore = false;
        }
        reactData.fields[this_resetter].valueText = formatValue({
          rawValue: reactData.fields[this_resetter].value,
          type: reactData.fields[this_resetter].type,
          date_format: reactData.fields[this_resetter].options?.date_format,
          numeric_options: reactData.fields[this_resetter].options
        });
      }
    }
    // Delay forced re-render to prevent race condition with checkbox clicks
    setTimeout(() => {
      updateReactData(Object.assign({}, (reactUpdObj || {}), {
        formUpdates: ++reactData.formUpdates,
        fields: reactData.fields
      }), true, prop);
    }, 0);
  };

  const handleMakeSelection = async (props) => {
    if (isEmpty(reactData.fields[props.prop].value)) {
      reactData.fields[props.prop].value = props.singleValue ? props.clickText : [props.clickText];
    }
    else if (props.singleValue) {
      reactData.fields[props.prop].value = props.deselect ? [] : props.clickText;
    }
    else {
      if (!Array.isArray(reactData.fields[props.prop].value)) {
        reactData.fields[props.prop].value = [reactData.fields[props.prop].value];
      }
      let foundAt = reactData.fields[props.prop].value.indexOf(props.clickText);
      if (foundAt < 0) {
        reactData.fields[props.prop].value.push(props.clickText);
        const max = reactData.fields[props.prop].selectionObj?.max || 99;
        if (max < reactData.fields[props.prop].value.length) {
          reactData.fields[props.prop].value.shift();
        }
      }
      else {
        reactData.fields[props.prop].value.splice(foundAt, 1);
      }
    }
    if (reactData.fields[props.prop].options.resetFields) {
      for (const this_resetter of makeArray(reactData.fields[props.prop].options.resetFields)) {
        if (!reactData.fields[this_resetter]) {
          continue;
        }
        const { ignore, value } = await setFieldDefault({ this_field: this_resetter });
        reactData.fields[this_resetter].value = deepCopy(value);
        if (ignore) {
          reactData.fields[this_resetter].ignore = ignore;
        }
        else {
          reactData.fields[this_resetter].ignore = false;
        }
        reactData.fields[this_resetter].valueText = formatValue({
          rawValue: reactData.fields[this_resetter].value,
          type: reactData.fields[this_resetter].type,
          date_format: reactData.fields[this_resetter].options?.date_format,
          numeric_options: reactData.fields[this_resetter].options
        });
      }
    }
    updateReactData({
      formUpdates: ++reactData.formUpdates,
      fields: reactData.fields
    }, true, props.prop);
  };

  const getSelectionMinRequirement = (fieldRec) => {
    if (!fieldRec || typeof fieldRec.type !== 'string') {
      return 0;
    }
    if (!(fieldRec.type.startsWith('select') || fieldRec.type.startsWith('drop'))) {
      return 0;
    }
    return Number(fieldRec.selectionObj?.min || 0);
  };

  const isFieldRequired = (fieldRec) => {
    if (!fieldRec || fieldRec.options?.viewOnly) {
      return false;
    }
    return !!(
      fieldRec.required
      || fieldRec.options?.required
      || fieldRec.value?.required
      || (getSelectionMinRequirement(fieldRec) > 0)
    );
  };

  const escapeHtmlForRender = (value) => {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  const decodeHtmlEntitiesForRender = (value) => {
    if (typeof value !== 'string' || !value) {
      return '';
    }
    const textarea = document.createElement('textarea');
    textarea.innerHTML = value;
    return textarea.value;
  };

  const normalizePromptMarkup = (value) => {
    const sourceText = String(value || '');
    if (!sourceText.trim()) {
      return '';
    }

    const decodedText = decodeHtmlEntitiesForRender(sourceText);
    const hasLikelyHtml = /<(?:\/)?(?:p|div|span|br|strong|em|b|i|u|ul|ol|li|a|h[1-6]|table|thead|tbody|tr|td|th|blockquote|img|hr|sup|sub)\b[^>]*>/i.test(decodedText)
      || /<\/[a-z][^>]*>/i.test(decodedText);

    if (hasLikelyHtml) {
      return decodedText;
    }

    return escapeHtmlForRender(sourceText).replace(/\r?\n/g, '<br />');
  };

  const toInlineFieldText = (value) => {
    const normalizedMarkup = normalizePromptMarkup(value);
    if (!normalizedMarkup) {
      return '';
    }
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = normalizedMarkup;
    return String(tempDiv.textContent || tempDiv.innerText || '')
      .replace(/\s+/g, ' ')
      .trim();
  };
  /*
  const getPromptLength = (value) => {
      const inlineText = toInlineFieldText(value);
      const inlineLength = inlineText.length;
  
      if (typeof value !== 'string') {
        return inlineLength;
      }
  
      const rawTextLength = value
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim()
        .length;
  
      return Math.max(inlineLength, rawTextLength);
    };
    
  const getFieldOccurrenceTextValue = (fieldRec, occ_index = 0) => {
      if (!fieldRec) {
        return '';
      }
      const valueText = fieldRec.valueText;
      if (Array.isArray(valueText)) {
        return String(valueText[occ_index] || '').trim();
      }
      return String(valueText || '').trim();
    };
  
    const isLongPromptField = (this_field) => {
      const fullPromptText = reconcilePrompt({
        rawValue: reactData.fields?.[this_field]?.prompt?.value,
        this_field,
        includeRequiredMarker: false
      });
      return getPromptLength(fullPromptText) > 70;
    };
  
    const getInlinePromptFieldProps = ({ this_field, helperValue = '', hidePrompt = false, forceShrink = false, fieldInstanceKey = '', hasCurrentValue = false }) => {
      if (hidePrompt) {
        return {
          label: '',
          placeholder: '',
          InputLabelProps: forceShrink ? { shrink: true } : undefined
        };
      }
  
      const fullPromptText = toInlineFieldText(reconcilePrompt({
        rawValue: reactData.fields?.[this_field]?.prompt?.value,
        this_field,
        includeRequiredMarker: false
      }));
      const isLongPrompt = fullPromptText.length > 70;
      const truncatedPromptText = isLongPrompt
        ? `${fullPromptText.slice(0, 87).trimEnd()}…`
        : fullPromptText;
  
      const helperText = toInlineFieldText(helperValue || '');
      const longPromptShouldUseNotch = isLongPrompt && (forceShrink || hasCurrentValue || (fieldInstanceKey === activePromptFieldKey));
      const shouldShrink = forceShrink || (!isLongPrompt) || longPromptShouldUseNotch;
  
      if (isLongPrompt && !longPromptShouldUseNotch) {
        const isRequired = isFieldRequired(reactData.fields?.[this_field]);
        return {
          label: '',
          placeholder: isRequired ? `${fullPromptText}\u00A0*` : fullPromptText,
          InputLabelProps: shouldShrink ? { shrink: true } : undefined
        };
      }
  
      return {
        label: truncatedPromptText,
        placeholder: isLongPrompt ? '' : helperText,
        InputLabelProps: {
          ...(shouldShrink ? { shrink: true } : {}),
          ...(isLongPrompt ? { title: fullPromptText } : {}),
          ...(shouldShrink ? {
            style: {
              maxWidth: 'calc(100% - 10px)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              display: 'block'
            }
          } : {})
        }
      };
    };
  */
  const addRequiredPromptMarker = (promptText) => {
    if (typeof promptText !== 'string') {
      return promptText;
    }

    const marker = '\u00A0*';
    const trailingHtmlRegex = /(\s*(?:<br\s*\/?>|<\/[^>]+>)\s*)+$/i;
    const trailingHtmlMatch = promptText.match(trailingHtmlRegex);
    const trailingStart = trailingHtmlMatch
      ? (promptText.length - trailingHtmlMatch[0].length)
      : promptText.length;

    const contentPart = promptText.slice(0, trailingStart).trimEnd();
    if (contentPart.endsWith('*')) {
      return promptText;
    }

    return `${promptText.slice(0, trailingStart)}${marker}${promptText.slice(trailingStart)}`;
  };

  const reconcilePrompt = ({ rawValue, this_field, includeRequiredMarker = true }) => {
    let response = rawValue;
    if (!rawValue) { return this_field; }
    let answer = response.match(/%%.*?%%/);
    let rememberAnswer = false;
    if (answer) {
      do {
        let variable = answer[0];
        if (variable === '%%value%%') {
          let vValue = (reactData.fields[this_field] ? reactData.fields[this_field].valueText : '');
          if (!vValue) {
            vValue = `<${titleCase(this_field.toLowerCase().replace(/[^a-z]/, ' '))}>`;
          }
          response = response.replace(variable, vValue);
        }
        else if ((variable === '%%default%%') || (variable === '%%OG_default%%')) {
          let vValue = (reactData.fields[this_field] ? (reactData.fields[this_field].og_default || reactData.fields[this_field].valueText) : '');
          if (!vValue) {
            vValue = `<${titleCase(this_field.toLowerCase().replace(/[^a-z]/, ' '))}>`;
          }
          response = response.replace(variable, vValue);
          if (variable === '%%OG_default%%') {
            rememberAnswer = true;
          }
        }
        else {
          let extracted_field = variable.slice(2, -2);
          let [, ...reconcile_key] = extracted_field.split('.');
          let table_value = resolve({
            object: reactData.peopleRec[reactData.pertains_to],
            key: reconcile_key
          });
          console.log(`reconcilePrompt: token=${variable} extracted=${extracted_field} table_value=${table_value} fieldExists=${!!reactData.fields[extracted_field]} valueText=${reactData.fields[extracted_field]?.valueText}`);
          if (table_value) {
            response = response.replace(variable, `${[table_value].flat()[0]}`);
          }
          else if (reconcile_key.length > 0) {
            response = response.replace(variable, 'this person');
          }
          else if (reactData.fields[extracted_field] && reactData.fields[extracted_field].valueText) {
            let vValue = reactData.fields[extracted_field].valueText;
            vValue = listFromArray(formatValue({
              rawValue: reactData.fields[extracted_field].value,
              type: reactData.fields[extracted_field].type,
              numeric_options: reactData.fields[extracted_field].options
            }));
            if (!vValue) {
              vValue = `<${titleCase(extracted_field.toLowerCase().replace(/[^a-z]/, ' '))}>`;
            }
            response = response.replace(variable, vValue);
            console.log(`reconcilePrompt: substituted ${variable} => ${vValue}`);
          }
          else if (extracted_field.includes('//')) {
            let [field_part, regex_part] = extracted_field.split('//');
            if (reactData.fields[field_part]) {
              let vValue = reactData.fields[field_part].value.match(RegExp(regex_part, 'gm'))[0];
              if (!vValue) {
                vValue = `<${titleCase(field_part.toLowerCase().replace(/[^a-z]/, ' '))}>`;
              }
              response = response.replace(variable, vValue);
            }
            else {
              response = response.replace(variable, '');
            }
          }
          else if (extracted_field === 'client_id') {
            response = response.replace(variable, reactData.client_id);
          }
          else {
            response = response.replace(variable, '');
          }
        }
        answer = response.match(/%%.*?%%/);
      }
      while (answer);
    }
    if (!response.endsWith(')') && reactData.fields[this_field] && reactData.fields[this_field].prompt?.show_log && reactData.fields[this_field].logAs) {
      let path = reactData.fields[this_field].logAs.split('.');
      let pathFile = path.shift();
      let logLine = resolve({
        object: reactData[pathFile]?.[reactData.pertains_to],
        key: path
      });
      response += ` (${logLine})`;
    }

    const thisFieldRec = reactData.fields?.[this_field];
    const isRequiredPrompt = isFieldRequired(thisFieldRec);
    if (includeRequiredMarker && isRequiredPrompt && (typeof response === 'string')) {
      response = addRequiredPromptMarker(response);
    }

    if (rememberAnswer) {
      reactData.fields[this_field].prompt.value = response;
    }
    return response;
  };

  // Returns a shallow copy of reactData.fields with all %%...%% tokens in prompt.value resolved,
  // and for html-type fields the .value also resolved.  Used before calling printDocumentB so
  // the PDF sees the same substituted text that the screen renders.
  const resolveFieldsForPrint = () => {
    const resolved = {};
    for (const [fieldName, fieldRec] of Object.entries(reactData.fields)) {
      if (!fieldRec) { continue; }
      const resolvedPromptValue = fieldRec.prompt?.value
        ? reconcilePrompt({ rawValue: fieldRec.prompt.value, this_field: fieldName, includeRequiredMarker: false })
        : fieldRec.prompt?.value;
      const resolvedValue = (fieldRec.type === 'html' && typeof fieldRec.value === 'string')
        ? reconcilePrompt({ rawValue: fieldRec.value, this_field: fieldName, includeRequiredMarker: false })
        : fieldRec.value;
      resolved[fieldName] = {
        ...fieldRec,
        value: resolvedValue,
        prompt: fieldRec.prompt
          ? { ...fieldRec.prompt, value: resolvedPromptValue }
          : fieldRec.prompt
      };
    }
    return resolved;
  };

  const buildPrintableFieldsSubset = ({ displaySections, resolvedFields }) => {
    const printableFieldNames = new Set();
    for (const sectionObj of (displaySections || [])) {
      for (const fieldName of makeArray(sectionObj.fields)) {
        printableFieldNames.add(fieldName);
      }
    }

    const fieldSubset = {};
    for (const fieldName of printableFieldNames) {
      const sourceField = resolvedFields?.[fieldName] || reactData.fields?.[fieldName];
      if (!sourceField) {
        continue;
      }
      fieldSubset[fieldName] = {
        type: sourceField.type,
        hidden: !!sourceField.hidden,
        ignore: !!sourceField.ignore,
        value: sourceField.value,
        valueText: sourceField.valueText,
        bonusText: sourceField.bonusText || '',
        selectionObj: sourceField.selectionObj || null,
        options: sourceField.options || {},
        prompt: sourceField.prompt
          ? {
            value: sourceField.prompt.value,
            noPrint: sourceField.prompt.noPrint,
            compressPrint: sourceField.prompt.compressPrint,
            showNA: sourceField.prompt.showNA,
            other: sourceField.prompt.other,
          }
          : {},
      };
    }
    return fieldSubset;
  };

  const buildPrintSnapshotPayload = () => {
    const { displaySections } = getDisplayState();
    const resolvedFields = resolveFieldsForPrint();
    const signatures = collectSignaturesForPrint();
    return {
      version: PRINT_SNAPSHOT_VERSION,
      generated_at: new Date().toISOString(),
      source_form_id: reactData.form_id,
      source_document_id: reactData.document_id || null,
      title: reactData.document_title,
      sections: deepCopy(displaySections || []),
      fields: buildPrintableFieldsSubset({ displaySections, resolvedFields }),
      signatures,
    };
  };

  const getPrintDocumentPayloadFromLive = () => {
    const signatures = collectSignaturesForPrint();
    const { displaySections } = getDisplayState();
    return {
      sections: displaySections,
      fields: resolveFieldsForPrint(),
      signatures,
      docID: reactData.document_id,
      client_id: reactData.client_id,
      title: reactData.document_title,
      person_id: reactData.pertains_to,
    };
  };

  const getPrintDocumentPayloadFromSnapshot = () => {
    const snapshot = reactData.docRec?.print_snapshot;
    if (!snapshot || !snapshot.sections || !snapshot.fields) {
      return null;
    }
    return {
      sections: deepCopy(snapshot.sections),
      fields: deepCopy(snapshot.fields),
      signatures: deepCopy(snapshot.signatures || []),
      docID: reactData.document_id || snapshot.source_document_id,
      client_id: reactData.client_id,
      title: snapshot.title || reactData.document_title,
      person_id: reactData.pertains_to,
    };
  };

  const collectSignaturesForPrint = () => {
    let signatures = [];
    for (const fieldName in reactData.fields) {
      if (reactData.fields[fieldName]?.type === 'signature') {
        const sigRefNumber = reactData.fields[fieldName].options?.sigRefNumber ?? 0;
        if (reactData.fields[fieldName].value && String(reactData.fields[fieldName].value).startsWith('data:image/')) {
          signatures[sigRefNumber] = reactData.fields[fieldName].value;
        }
      }
    }
    return signatures;
  };

  const printWithLegacyPdfEngine = async (printOptions = {}) => {
    const hasUnsavedChanges = valuesChanged();
    const snapshotVersion = Number(reactData.docRec?.print_snapshot?.version || 0);
    const shouldUseSnapshot = (!hasUnsavedChanges) && (snapshotVersion >= PRINT_SNAPSHOT_VERSION);
    const snapshotPayload = shouldUseSnapshot ? getPrintDocumentPayloadFromSnapshot() : null;
    const payload = snapshotPayload || getPrintDocumentPayloadFromLive();
    const printSource = snapshotPayload
      ? 'snapshot'
      : (hasUnsavedChanges ? 'live_dirty' : 'live_no_snapshot');

    cl({
      print_source: printSource,
      document_id: reactData.document_id || payload?.docID || null,
      form_id: reactData.form_id,
      snapshot_version: snapshotVersion,
      has_unsaved_changes: hasUnsavedChanges,
    });

    // Use printDocumentHtmlB: constructs clean HTML from field data and renders it via
    // jsPDF's doc.html() engine, which preserves <strong>, <ol>, <li>, <table> etc.
    await printDocumentHtmlB({
      documentList: [payload],
      options: printOptions,
    });
  };

  const printCurrentForm = async (printOptions = {}) => {
    try {
      if (printContentRef.current) {
        cl({ print_path: 'wysiwyg_primary' });
        await printElementWysiwygB({
          element: printContentRef.current,
          docID: reactData.document_id,
          client_id: reactData.client_id,
          title: reactData.document_title,
          options: printOptions,
        });
        return;
      }
    } catch (error) {
      console.error('WYSIWYG print failed, falling back to legacy PDF renderer:', error);
    }

    cl({ print_path: 'legacy_fallback' });
    await printWithLegacyPdfEngine(printOptions);
  };

  const waitForHiddenPrintRender = async (maxWaitMs = 3000) => {
    const start = Date.now();
    while ((Date.now() - start) < maxWaitMs) {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (printContentRef.current && printContentRef.current.scrollHeight > 0) {
        return true;
      }
    }
    return false;
  };

  const resolveFieldKeyForOccurrence = ({ fieldKey, occurrenceNumber }) => {
    if (!fieldKey || !occurrenceNumber || occurrenceNumber === 1) {
      return fieldKey;
    }

    const candidateKeys = [];

    // _occ style (deceased_date_of_birth -> deceased_date_of_birth_occ2)
    if (/_occ\d+$/.test(fieldKey)) {
      candidateKeys.push(fieldKey.replace(/_occ\d+$/, `_occ${occurrenceNumber}`));
    }
    else {
      candidateKeys.push(`${fieldKey}_occ${occurrenceNumber}`);
    }

    // '1'-placeholder style used in FormFillB section expansion
    const replaceFirstOne = `${fieldKey}`.replace('1', String(occurrenceNumber));
    if (replaceFirstOne !== fieldKey) {
      candidateKeys.push(replaceFirstOne);
    }

    // Token-like '1' replacement fallback (matches checkIgnore strategy)
    const replaceStandaloneOne = `${fieldKey}`.replace(/(^|[^0-9])1($|[^0-9])/, `$1${occurrenceNumber}$2`);
    if (replaceStandaloneOne !== fieldKey) {
      candidateKeys.push(replaceStandaloneOne);
    }

    // Keep input key as final fallback.
    candidateKeys.push(fieldKey);

    const deduped = candidateKeys.filter((candidate, index) => {
      return candidate && candidateKeys.indexOf(candidate) === index;
    });

    const existing = deduped.find((candidate) => reactData.fields?.[candidate]);
    return existing || deduped[0] || fieldKey;
  };

  const computeAgeValueForField = (fieldName) => {
    const ageFieldRec = reactData.fields?.[fieldName];
    if (!ageFieldRec || ageFieldRec.type !== 'age') {
      return null;
    }

    // The age config (from_field, to_field, unit) is merged into prompt.
    const ageFieldDef = ageFieldRec.prompt || {};
    const occurrenceNumber = ageFieldRec._occurrence_number ?? null;
    const fromFieldName = resolveFieldKeyForOccurrence({
      fieldKey: ageFieldDef.from_field,
      occurrenceNumber
    });
    const toFieldName = resolveFieldKeyForOccurrence({
      fieldKey: ageFieldDef.to_field,
      occurrenceNumber
    });
    const unit = ageFieldDef.unit || 'years';

    // Prefer the in-form source field value, then optional from_source fallback.
    let fromRawValue = fromFieldName ? (reactData.fields[fromFieldName]?.value ?? null) : null;
    if (!fromRawValue && ageFieldDef.from_source) {
      const fromSourcePath = makeArray(ageFieldDef.from_source, '.');
      const fromSourceFile = fromSourcePath[0].toLowerCase();
      const fromSourceKey = fromSourcePath.slice(1);
      if (fromSourceFile.startsWith('person') || fromSourceFile.startsWith('people')) {
        fromRawValue = resolve({ object: reactData.peopleRec[reactData.pertains_to], key: fromSourceKey });
      }
      else if (fromSourceFile.startsWith('session')) {
        fromRawValue = resolve({ object: reactData.sessionRec[reactData.pertains_to], key: fromSourceKey });
      }
    }

    const toRawValue = toFieldName
      ? (reactData.fields[toFieldName]?.value ?? null)
      : (ageFieldDef.to_date ?? null);

    let computedAge = null;
    if (fromRawValue) {
      const fromObj = makeDate(fromRawValue, { noTime: true, noYearCorrection: true });
      if (!fromObj.error) {
        const toDate = toRawValue
          ? (() => { const d = makeDate(toRawValue, { noTime: true, noYearCorrection: true }); return d.error ? null : d.date; })()
          : (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
        if (toDate) {
          const from = fromObj.date;
          if (unit === 'days') {
            computedAge = String(Math.floor((toDate - from) / (1000 * 60 * 60 * 24)));
          } else if (unit === 'months') {
            let months = (toDate.getFullYear() - from.getFullYear()) * 12 + (toDate.getMonth() - from.getMonth());
            if (toDate.getDate() < from.getDate()) { months--; }
            computedAge = String(Math.max(0, months));
          } else {
            // years (default)
            let years = toDate.getFullYear() - from.getFullYear();
            if (toDate.getMonth() < from.getMonth() || (toDate.getMonth() === from.getMonth() && toDate.getDate() < from.getDate())) { years--; }
            computedAge = String(Math.max(0, years));
          }
        }
      }
    }

    return computedAge;
  };

  // **************************

  const processFieldForDisplay = async (fieldName) => {
    // Process a field before displaying it in the form
    // May modify field properties or set skip flag
    // - Validate field visibility based on other fields
    // - Introduce or modify field values
    // - Set field.ignore = true to skip field display
    // - Add dynamic defaults based on reactData state

    if (!reactData.fields[fieldName] || reactData.fields[fieldName].options?.hidden) {
      const previousIgnore = reactData.fields?.[fieldName]?.ignore;
      if (reactData.fields?.[fieldName]) {
        reactData.fields[fieldName].ignore = true;
      }
      return previousIgnore !== true;
    }

    let hasChanges = false;

    // Resolve default value if not already set
    if (!reactData.fields[fieldName].value && !reactData.fields[fieldName]._clearedByRule && reactData.formRec.fields[fieldName]) {
      const defaultResult = await getDefaultValueForField({
        fieldRec: reactData.formRec.fields[fieldName],
        fieldName
      });
      if (defaultResult.value !== undefined) {
        hasChanges = true;
        reactData.fields[fieldName].value = defaultResult.value;
        reactData.fields[fieldName].valueText = formatValue({
          rawValue: reactData.fields[fieldName].value,
          type: reactData.fields[fieldName].type,
          date_format: reactData.fields[fieldName].options?.date_format,
          numeric_options: reactData.fields[fieldName].options
        });
      }
    }

    // For html-type fields, resolve any %%field%% tokens now (after all carrier fields are loaded)
    // so the stored value already has substitutions applied before the first render.
    if (reactData.fields[fieldName].type === 'html' && typeof reactData.fields[fieldName].value === 'string') {
      const resolved = reconcilePrompt({
        rawValue: reactData.fields[fieldName].value,
        this_field: fieldName,
        includeRequiredMarker: false
      });
      if (resolved !== reactData.fields[fieldName].value) {
        hasChanges = true;
        reactData.fields[fieldName].value = resolved;
        reactData.fields[fieldName].valueText = resolved;
      }
    }

    // Compute value for 'age' type fields — always read-only, derived from source date fields
    if (reactData.fields[fieldName].type === 'age') {
      const computedAge = computeAgeValueForField(fieldName);
      const computedAgeText = computedAge ?? '';

      if (reactData.fields[fieldName].value !== computedAge || reactData.fields[fieldName].valueText !== computedAgeText) {
        hasChanges = true;
        reactData.fields[fieldName].value = computedAge;
        reactData.fields[fieldName].valueText = computedAgeText;
      }
      // age fields are always read-only
      reactData.fields[fieldName].options = Object.assign({}, reactData.fields[fieldName].options, { viewOnly: true });
    }

    const nextIgnore = checkIgnore({
      ignoreObj: reactData.fields[fieldName]?.ignore_if || reactData.fields[fieldName]?.prompt?.ignore_if,
      showObj: reactData.fields[fieldName]?.show_if,
      occurrenceNumber: reactData.fields[fieldName]?._occurrence_number ?? null,
    });
    if (reactData.fields[fieldName].ignore !== nextIgnore) {
      hasChanges = true;
    }
    reactData.fields[fieldName].ignore = nextIgnore;

    return hasChanges;
  };

  // **************************

  const normalizeSelectionList = (selectionList) => {
    return makeArray(selectionList).map((this_option) => {
      if (isObject(this_option)) {
        const optionValue = this_option.value ?? this_option.id ?? this_option.key ?? this_option.display ?? this_option.label;
        const optionDisplay = this_option.display ?? this_option.label ?? this_option.value ?? this_option.id ?? this_option.key;
        return Object.assign({}, this_option, {
          value: optionValue,
          display: optionDisplay
        });
      }
      return {
        value: this_option,
        display: this_option
      };
    });
  };

  const isSelectionOptionSelected = ({ selectedValue, optionValue, optionDisplay }) => {
    const selectedList = [selectedValue].flat().filter(v => (v !== null && v !== undefined));
    return selectedList.some(v => (v === optionValue) || (v === optionDisplay));
  };

  const AVADropDown = (props) => {
    // props should contain
    //   prop
    //   prompt
    //   text - an array of options, each can independently go true or false
    const fieldRec = reactData.fields[props.prop];
    if (!fieldRec) {
      return null;
    }

    const isRequiredField = isFieldRequired(fieldRec);
    const isDisabled = fieldRec.options.viewOnly || reactData.viewOnlyMode || reactData.docRec?.formLocked;
    let optionList = normalizeSelectionList(props.text)
      .map(this_option => ({ value: this_option.value, label: this_option.display }))
      .sort((a, b) => `${a.label}`.localeCompare(`${b.label}`));
    const promptText = normalizePromptMarkup(reconcilePrompt({
      rawValue: fieldRec.prompt?.value,
      this_field: props.prop,
      includeRequiredMarker: false
    }));
    const helperText = toInlineFieldText(fieldRec.prompt?.helper || '');
    const promptWidth = fieldRec.prompt?.width;
    const containerStyle = {
      width: clampRequestedWidthToContainer(promptWidth, 320),
      minWidth: clampRequestedWidthToContainer(MIN_FIELD_WIDTH_PX, MIN_FIELD_WIDTH_PX),
      maxWidth: 'calc(100% - 16px)',
      marginTop: '24px',
      marginLeft: '8px',
      marginRight: '8px',
      marginBottom: '8px'
    };
    const selectionMax = fieldRec?.selectionObj?.max;
    const isMulti = Number(selectionMax) > 1;
    const selectedValueList = [fieldRec?.value].flat().filter(v => !isEmpty(v));

    return (
      <Box flexDirection='column' key={`DropDown__${props.prop}`} className={classes.formControlCheckGroup}>
        <Box
          key={`DropDownBox__${props.prop}`}
          className={`${classes.selectionFieldBox} ${isRequiredField ? classes.requiredOutline : ''}`}
          style={containerStyle}
        >
          <Typography className={`${classes.selectionFieldLabelInline} ${isRequiredField ? classes.requiredLabel : ''}`}
            style={{ fontSize: `${reactData.user_fontSize}rem` }}>
            <span dangerouslySetInnerHTML={{ __html: adaptHtml(promptText || normalizePromptMarkup(props.prop)) }} />
            {isRequiredField && <span className={classes.requiredAsterisk}>&nbsp;*</span>}
          </Typography>
          {!!helperText && (
            <Typography className={classes.selectionFieldHelper}>{helperText}</Typography>
          )}
          <Box display='flex' flexDirection='column' marginTop={0.5}>
            <Select
              options={optionList}
              searchBy={'label'}
              style={{
                fontSize: '0.8rem',
                minHeight: '40px',
                border: 'none',
                borderRadius: '4px',
                borderColor: isRequiredField ? '#2e7d32' : undefined
              }}
              dropdownHandle={true}
              variant={'standard'}
              disabled={isDisabled}
              dropdownPosition={'auto'}
              values={(() => {
                if (selectedValueList.length === 0) return [];
                const matched = optionList.filter(opt =>
                  selectedValueList.includes(opt.value) || selectedValueList.includes(opt.label)
                );
                const matchedValues = matched.map(o => o.value);
                const custom = selectedValueList
                  .filter(v => !matchedValues.includes(v))
                  .map(v => ({ value: v, label: v }));
                return [...matched, ...custom];
              })()}
              clearable={true}
              clearOnSelect={false}
              placeholder={helperText || 'Tap to select'}
              clearOnBlur={false}
              key={`selectBox_selectdrop_${props.prop}`}
              searchable={true}
              multi={isMulti}
              closeOnClickInput={isMulti}
              closeOnSelect={isMulti}
              optionRenderer={isMulti ? ({ item, methods }) => (
                <Chip
                  label={item.label}
                  size='small'
                  color='primary'
                  onDelete={isDisabled ? undefined : (e) => {
                    e.stopPropagation();
                    methods.removeItem(e, item, false);
                  }}
                  style={{ margin: '2px 3px', fontSize: '0.72rem', maxWidth: '200px' }}
                />
              ) : undefined}
              create={true}
              keepSelectedInList={true}
              noDataLabel={''}
              onInputChange={async (values) => {
                if (!values || values.length === 0) {
                  return;
                }
                await handleMakeSelection({
                  clickText: values[0].value,
                  prop: props.prop,
                  singleValue: !isMulti
                });
              }}
              onChange={async (values) => {
                if (isMulti) {
                  // For multi-select, react-dropdown-select passes the COMPLETE new selection
                  // list on every change — not just the newly clicked item.  Set the value
                  // directly rather than toggling through handleMakeSelection (which would
                  // treat values[0] as a toggle and remove an already-selected item).
                  const newValue = (values || []).map(v => v.value);
                  reactData.fields[props.prop].value = newValue;
                  reactData.fields[props.prop].valueText = formatValue({
                    rawValue: newValue,
                    type: reactData.fields[props.prop].type,
                    numeric_options: reactData.fields[props.prop].options
                  });
                  updateReactData({
                    formUpdates: ++reactData.formUpdates,
                    fields: reactData.fields
                  }, true, props.prop);
                }
                else {
                  if (!values || values.length === 0) {
                    await handleChangeValue({ newList: [], prop: props.prop });
                    return;
                  }
                  await handleMakeSelection({
                    clickText: values[0].value,
                    prop: props.prop,
                    singleValue: true
                  });
                }
              }}
            />
          </Box>
        </Box>
      </Box>
    );
  };

  const AVASelectionCheckGroup = (props) => {
    const fieldRec = reactData.fields[props.prop];
    if (!fieldRec) {
      return null;
    }

    const isRequiredField = isFieldRequired(fieldRec);
    const isDisabled = fieldRec.options.viewOnly || reactData.viewOnlyMode || reactData.docRec?.formLocked;
    const promptText = normalizePromptMarkup(reconcilePrompt({
      rawValue: fieldRec.prompt?.value,
      this_field: props.prop,
      includeRequiredMarker: false
    }));
    const helperText = toInlineFieldText(fieldRec.prompt?.helper || '');
    const selectionMax = fieldRec?.selectionObj?.max;
    const shouldUseSingleSelection = Number.isFinite(selectionMax)
      ? (selectionMax <= 1)
      : !props.defaultMultiIfMaxMissing;

    // set prompt.width (or value.width) on the field to control its width; omitted = auto-size to content
    const requestedWidth = Number(fieldRec.prompt?.width);
    const hasRequestedWidth = Number.isFinite(requestedWidth) && requestedWidth > 0;

    const containerStyle = props.useFamilySizing
      ? {
        width: clampRequestedWidthToContainer(fieldRec.prompt?.width, 320),
        minWidth: clampRequestedWidthToContainer(MIN_FIELD_WIDTH_PX, MIN_FIELD_WIDTH_PX),
        maxWidth: 'calc(100% - 16px)',
        marginTop: '24px',
        marginLeft: '8px',
        marginRight: '8px',
        marginBottom: '8px'
      }
      : {
        ...(hasRequestedWidth ? { width: clampRequestedWidthToContainer(fieldRec.prompt?.width) } : {}),
        minWidth: clampRequestedWidthToContainer(MIN_FIELD_WIDTH_PX, MIN_FIELD_WIDTH_PX),
        maxWidth: 'calc(100% - 16px)',
        marginTop: '24px',
        marginLeft: '8px',
        marginRight: '8px',
        marginBottom: '8px'
      };

    const optionList = normalizeSelectionList(props.text);

    return (
      <Box flexDirection='column' key={`Box__${props.prop}`} className={classes.formControlCheckGroup}>
        <Box
          key={`CheckGroup__${props.prop}`}
          className={`${classes.selectionFieldBox} ${isRequiredField ? classes.requiredOutline : ''}`}
          style={containerStyle}
        >
          <Typography className={`${classes.selectionFieldLabelInline} ${isRequiredField ? classes.requiredLabel : ''}`}
            style={{ fontSize: `${reactData.user_fontSize}rem` }}>
            <span dangerouslySetInnerHTML={{ __html: adaptHtml(promptText || normalizePromptMarkup(props.prop)) }} />
            {isRequiredField && <span className={classes.requiredAsterisk}>&nbsp;*</span>}
          </Typography>
          {!!helperText && (
            <Typography className={classes.selectionFieldHelper}>{helperText}</Typography>
          )}
          <Box
            display='flex'
            flexDirection={props.column ? 'column' : 'row'}
            alignItems='flex-start'
            flexWrap={props.column ? 'nowrap' : 'wrap'}
            style={{ marginTop: '8px' }}
          >
            <React.Fragment key={`groupFrag__${props.prop}`}>
              {(optionList).map((text, tIndex) => (
                <FormControlLabel
                  className={classes.formControlDays}
                  style={{
                    ...props.optionRowStyle,
                    maxWidth: '100%',
                    height: 'auto',
                    alignItems: 'flex-start',
                  }}
                  key={`${props.prop}_${tIndex}_${text.value}`}
                  control={
                    <Checkbox
                      aria-label={`${props.prop}_${tIndex}`}
                      name={`${props.prop}_${tIndex}`}
                      key={`${props.groupKeyPrefix || 'CheckGroup'}__${props.prop}_${tIndex}`}
                      size='small'
                      style={{ flexShrink: 0 }}
                      disabled={isDisabled}
                      checked={text.remove_all ? false : isSelectionOptionSelected({
                        selectedValue: fieldRec.value,
                        optionValue: text.value,
                        optionDisplay: text.display
                      })}
                      onMouseDown={async () => {
                        if (text.remove_all) {
                          reactData.fields[props.prop].value = [];
                          updateReactData({
                            formUpdates: ++reactData.formUpdates,
                            fields: reactData.fields
                          }, true, props.prop);
                          return;
                        }
                        if (text.select_all) {
                          const isCurrentlyChecked = isSelectionOptionSelected({
                            selectedValue: fieldRec.value,
                            optionValue: text.value,
                            optionDisplay: text.display
                          });
                          reactData.fields[props.prop].value = isCurrentlyChecked
                            ? []
                            : optionList.map(o => o.value);
                          updateReactData({
                            formUpdates: ++reactData.formUpdates,
                            fields: reactData.fields
                          }, true, props.prop);
                          return;
                        }
                        const selectAllItem = optionList.find(o => o.select_all);
                        if (selectAllItem) {
                          const selectAllChecked = isSelectionOptionSelected({
                            selectedValue: fieldRec.value,
                            optionValue: selectAllItem.value,
                            optionDisplay: selectAllItem.display
                          });
                          if (selectAllChecked && Array.isArray(reactData.fields[props.prop].value)) {
                            const idx = reactData.fields[props.prop].value.indexOf(selectAllItem.value);
                            if (idx >= 0) { reactData.fields[props.prop].value.splice(idx, 1); }
                          }
                        }
                        // When single-select, clear the 'other' text so it doesn't compete
                        if (shouldUseSingleSelection && reactData.fields[props.prop].bonusText) {
                          reactData.fields[props.prop].bonusText = '';
                          const textInput = document.getElementById(`${props.prop}_otherText`);
                          if (textInput) { textInput.value = ''; }
                        }
                        await handleMakeSelection({
                          clickText: text.value,
                          prop: props.prop,
                          singleValue: shouldUseSingleSelection,
                          deselect: !isRequiredField && isSelectionOptionSelected({
                            selectedValue: fieldRec.value,
                            optionValue: text.value,
                            optionDisplay: text.display
                          })
                        });
                      }}
                      disableRipple
                      inputProps={{ 'aria-labelledby': `${props.ariaPrefix || 'message_routing'}_${tIndex}` }}
                    />
                  }
                  label={<Typography className={classes.radioDays} style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', minWidth: 0, paddingTop: '9px', lineHeight: '20px' }}>{text.display}</Typography>}
                  labelPlacement='end'
                />
              ))}
              {(optionList.length === 0) && !!props.noOptionsMessage && (
                <Typography style={AVATextStyle({ size: 0.8, margin: { left: 1 } })}>
                  {props.noOptionsMessage}
                </Typography>
              )}
              {(props.withPrompt) &&
                <FormControlLabel
                  className={classes.formControlDays}
                  style={{ maxWidth: '100%', height: 'auto', alignItems: 'center' }}
                  key={`${props.prop}_other`}
                  control={
                    <Checkbox
                      checked={!!fieldRec.bonusText}
                      disabled={isDisabled}
                      size='small'
                      style={{ padding: '4px', flexShrink: 0 }}
                      onChange={(e) => {
                        if (e.target.checked) {
                          const defaultText = toInlineFieldText(props.withPrompt || '');
                          fieldRec.bonusText = defaultText;
                          if (shouldUseSingleSelection) {
                            reactData.fields[props.prop].value = [];
                          } else {
                            const max = reactData.fields[props.prop].selectionObj?.max ?? 99;
                            const vals = [reactData.fields[props.prop].value].flat().filter(v => !isEmpty(v));
                            while (vals.length >= max) { vals.shift(); }
                            reactData.fields[props.prop].value = vals;
                          }
                          updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true, props.prop);
                          setTimeout(() => {
                            const textInput = document.getElementById(`${props.prop}_otherText`);
                            if (textInput) { textInput.focus(); textInput.select(); }
                          }, 150);
                        } else {
                          fieldRec.bonusText = '';
                          const textInput = document.getElementById(`${props.prop}_otherText`);
                          if (textInput) { textInput.value = ''; }
                          updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true, props.prop);
                        }
                      }}
                    />
                  }
                  label={
                    <TextField
                      autoComplete='off'
                      disabled={isDisabled}
                      id={`${props.prop}_otherText`}
                      multiline
                      maxRows={4}
                      defaultValue={fieldRec.bonusText || ''}
                      onChange={(event) => {
                        if (!fieldRec.value) { fieldRec.value = []; }
                        const wasEmpty = !fieldRec.bonusText;
                        fieldRec.bonusText = event.target.value;
                        if (wasEmpty && event.target.value) {
                          if (shouldUseSingleSelection) {
                            reactData.fields[props.prop].value = [];
                          } else {
                            const max = reactData.fields[props.prop].selectionObj?.max ?? 99;
                            const vals = [reactData.fields[props.prop].value].flat().filter(v => !isEmpty(v));
                            while (vals.length >= max) { vals.shift(); }
                            reactData.fields[props.prop].value = vals;
                          }
                          const cursorPos = event.target.selectionStart;
                          updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true, props.prop);
                          setTimeout(() => {
                            const textInput = document.getElementById(`${props.prop}_otherText`);
                            if (textInput) { textInput.focus(); textInput.setSelectionRange(cursorPos, cursorPos); }
                          }, 150);
                        }
                      }}
                      onBlur={() => {
                        updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true, props.prop);
                      }}
                      variant='standard'
                      placeholder={toInlineFieldText(props.withPrompt || '')}
                      inputProps={{
                        style: {
                          fontSize: `${reactData.user_fontSize * 0.85}rem`,
                          padding: '0 2px 2px',
                          width: '100%',
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word'
                        }
                      }}
                      style={{ width: '400px', minWidth: 0, maxWidth: 'calc(100% - 32px)', marginRight: '16px' }}
                    />
                  }
                  labelPlacement='end'
                />
              }
            </React.Fragment>
          </Box>
          {props.extraContent}
        </Box>
      </Box>
    );
  };

  const AVACheckBoxGroup = (props) => {
    return (
      <AVASelectionCheckGroup
        prop={props.prop}
        text={props.text}
        column={props.column}
        withPrompt={props.withPrompt}
        defaultMultiIfMaxMissing={false}
        useFamilySizing={false}
        groupKeyPrefix={'CheckGroup'}
        ariaPrefix={'message_routing'}
      />
    );
  };

  const AVAFamilyCheckBoxGroup = (props) => {
    const familyOptionList = (props.familyMembers || []).map((member) => ({
      value: member.id,
      display: `${member.name}${member.nickname ? (` (${member.nickname})`) : ''}`
    }));

    return (
      <AVASelectionCheckGroup
        prop={props.prop}
        text={familyOptionList}
        column={props.column !== undefined ? props.column : true}
        defaultMultiIfMaxMissing={true}
        useFamilySizing={true}
        groupKeyPrefix={'FamilyCheckGroup'}
        ariaPrefix={'family_member'}
        optionRowStyle={{ marginLeft: '16px' }}
        noOptionsMessage={'No family members found'}
        extraContent={props.extraContent}
      />
    );
  };

  // 'rating' fields are a single-select field under the hood (exactly one bubble/number can be
  // chosen at a time, same as AVASelectionCheckGroup's shouldUseSingleSelection path) but
  // rendered as a numbered scale instead of a checkbox list - FormBuilder's Lowest/Highest Value
  // drive which numbers appear (fieldRec.options.minValue/maxValue, the same options a 'numeric'
  // field uses for its bounds), and Low/High end tag default to 'Low'/'High' when blank.
  const AVARatingScale = (props) => {
    const fieldRec = reactData.fields[props.prop];
    if (!fieldRec) {
      return null;
    }

    const isRequiredField = isFieldRequired(fieldRec);
    const isDisabled = fieldRec.options.viewOnly || reactData.viewOnlyMode || reactData.docRec?.formLocked;
    const promptText = normalizePromptMarkup(reconcilePrompt({
      rawValue: fieldRec.prompt?.value,
      this_field: props.prop,
      includeRequiredMarker: false
    }));
    const helperText = toInlineFieldText(fieldRec.prompt?.helper || '');

    const ratingMin = parseNumericConstraint(fieldRec.options?.minValue ?? fieldRec.options?.min_value);
    const ratingMax = parseNumericConstraint(fieldRec.options?.maxValue ?? fieldRec.options?.max_value);
    const isConfigured = Number.isFinite(ratingMin) && Number.isFinite(ratingMax) && (ratingMax > ratingMin);
    const bubbleValues = isConfigured
      ? Array.from({ length: (ratingMax - ratingMin + 1) }, (_unused, i) => ratingMin + i)
      : [];
    const lowLabel = fieldRec.options?.lowLabel || fieldRec.options?.low_label || 'Low';
    const highLabel = fieldRec.options?.highLabel || fieldRec.options?.high_label || 'High';

    const containerStyle = {
      minWidth: clampRequestedWidthToContainer(MIN_FIELD_WIDTH_PX, MIN_FIELD_WIDTH_PX),
      maxWidth: 'calc(100% - 16px)',
      marginTop: '24px',
      marginLeft: '8px',
      marginRight: '8px',
      marginBottom: '8px'
    };

    const selectBubble = async (bubbleValue) => {
      if (isDisabled) { return; }
      const isSelected = isSelectionOptionSelected({ selectedValue: fieldRec.value, optionValue: bubbleValue, optionDisplay: bubbleValue });
      await handleMakeSelection({
        clickText: bubbleValue,
        prop: props.prop,
        singleValue: true,
        deselect: !isRequiredField && isSelected
      });
    };

    return (
      <Box flexDirection='column' key={`Box__${props.prop}`} className={classes.formControlCheckGroup}>
        <Box
          key={`RatingScale__${props.prop}`}
          className={`${classes.selectionFieldBox} ${isRequiredField ? classes.requiredOutline : ''}`}
          style={containerStyle}
        >
          <Typography className={`${classes.selectionFieldLabelInline} ${isRequiredField ? classes.requiredLabel : ''}`}
            style={{ fontSize: `${reactData.user_fontSize}rem` }}>
            <span dangerouslySetInnerHTML={{ __html: adaptHtml(promptText || normalizePromptMarkup(props.prop)) }} />
            {isRequiredField && <span className={classes.requiredAsterisk}>&nbsp;*</span>}
          </Typography>
          {!!helperText && (
            <Typography className={classes.selectionFieldHelper}>{helperText}</Typography>
          )}
          {isConfigured
            ? <React.Fragment>
              <Box display='flex' flexDirection='row' justifyContent='space-between' style={{ marginTop: '16px' }}>
                <Typography className={classes.ratingEndLabel}>{lowLabel}</Typography>
                <Typography className={classes.ratingEndLabel}>{highLabel}</Typography>
              </Box>
              <Box
                display='flex'
                flexDirection='row'
                flexWrap='wrap'
                justifyContent='space-between'
                alignItems='center'
                style={{ marginTop: '10px', gap: '10px', padding: '0 14px 14px' }}
              >
                {bubbleValues.map((bubbleValue) => {
                  const isSelected = isSelectionOptionSelected({ selectedValue: fieldRec.value, optionValue: bubbleValue, optionDisplay: bubbleValue });
                  return (
                    <Box
                      key={`rating__${props.prop}_${bubbleValue}`}
                      role='button'
                      aria-pressed={isSelected}
                      aria-label={`${props.prop}_${bubbleValue}`}
                      tabIndex={isDisabled ? -1 : 0}
                      onClick={() => selectBubble(bubbleValue)}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter') || (e.key === ' ')) {
                          e.preventDefault();
                          selectBubble(bubbleValue);
                        }
                      }}
                      className={`${classes.ratingBubble} ${isSelected ? classes.ratingBubbleSelected : ''} ${isDisabled ? classes.ratingBubbleDisabled : ''}`}
                    >
                      <Typography style={{ fontSize: `${reactData.user_fontSize * 0.78}rem` }}>{bubbleValue}</Typography>
                    </Box>
                  );
                })}
              </Box>
            </React.Fragment>
            : <Typography style={AVATextStyle({ size: 0.8, color: 'error', margin: { top: 1 } })}>
              {'Rating scale is not fully configured - set a Lowest Value and Highest Value in Form Builder.'}
            </Typography>
          }
        </Box>
      </Box>
    );
  };

  // Free-text guest lines for 'family&guests' fields - guests have no AVA person_id, so their
  // typed names live in fieldRec.guestNames until handleSave merges them (guest-prefixed) into
  // the same value array the family checkboxes populate. A new blank line appears as soon as
  // the current last line is given text, so authors never have to explicitly "add another".
  const AVAFamilyGuestLines = (props) => {
    const fieldRec = reactData.fields[props.prop];
    if (!fieldRec) { return null; }

    const isDisabled = fieldRec.options?.viewOnly || reactData.viewOnlyMode || reactData.docRec?.formLocked;
    const guestNames = (Array.isArray(fieldRec.guestNames) && fieldRec.guestNames.length) ? fieldRec.guestNames : [''];

    // Commits an edited/removed guest name list and (like every other text-like field in this
    // form - see renderTextLikeField's onBlur) only runs on blur, never on every keystroke.
    // This component is declared inline (a new function identity every render), so a forced
    // redisplay remounts this whole subtree and drops the input's focus; doing that per-
    // keystroke dropped every character typed after the row-adding keystroke. Committing on
    // blur means the remount only ever happens once the field no longer needs focus.
    // `focusIndex`, when given, moves focus to that row's input once the redisplay lands
    // (used for the Enter-to-advance shortcut below).
    const commitGuestNames = (names, { focusIndex = null } = {}) => {
      const next = [...names];
      if ((next.length === 0) || (next[next.length - 1] || '').trim() !== '') {
        next.push('');
      }
      reactData.fields[props.prop].guestNames = next;
      updateReactData({ formUpdates: ++reactData.formUpdates }, true, props.prop);
      if (focusIndex !== null) {
        setTimeout(() => {
          const textInput = document.getElementById(`${props.prop}_guest_${focusIndex}`);
          if (textInput) { textInput.focus(); }
        }, 0);
      }
    };

    return (
      <Box display='flex' flexDirection='column' style={{ marginTop: '8px', marginLeft: '16px',  marginBottom: '16px', gap: '2px' }}>
        <Typography className={classes.selectionFieldHelper}>{'Guest(s):'}</Typography>
        {guestNames.map((name, gIndex) => (
          <Box key={`${props.prop}_guest_${gIndex}`} display='flex' flexDirection='row' alignItems='center'>
            <TextField
              autoComplete='off'
              disabled={isDisabled}
              id={`${props.prop}_guest_${gIndex}`}
              defaultValue={name}
              placeholder='Guest name'
              variant='standard'
              style={{ width: '260px' }}
              onBlur={(event) => {
                const nextNames = [...guestNames];
                nextNames[gIndex] = event.target.value;
                commitGuestNames(nextNames);
              }}
              onKeyDown={(event) => {
                // Enter commits this row immediately and jumps to the next one (creating it
                // first if this was the last row), so you don't have to tab/click away to
                // start the next guest's name.
                if (event.key !== 'Enter') { return; }
                event.preventDefault();
                const nextNames = [...guestNames];
                nextNames[gIndex] = event.target.value;
                commitGuestNames(nextNames, { focusIndex: gIndex + 1 });
              }}
            />
            {(guestNames.length > 1) &&
              <IconButton
                size='small'
                disabled={isDisabled}
                onClick={() => commitGuestNames(guestNames.filter((_, idx) => idx !== gIndex))}
              >
                <CloseIcon fontSize='small' />
              </IconButton>
            }
          </Box>
        ))}
      </Box>
    );
  };

  // **************************

  const AWS = require('aws-sdk');
  AWS.config.update({ region: 'us-east-1' });

  const handleAbort = () => {
    onClose(0, {
      document_id: null,
      document_status: 'aborted',
      formLocked: reactData.docRec?.formLocked
    });
  };

  const leaveFormNow = () => {
    if (reactData.dataSaved) {
      onClose('docAdded',
        {
          document_id: reactData.document_id,
          document_title: reactData.document_title,
          document_status: 'work_in_process',
          pertains_to: reactData.pertains_to,
          recWritten: reactData.recWritten,
          formLocked: reactData.docRec?.formLocked
        }
      );
    }
    else {
      onClose('aborted',
        {
          document_id: 'n/a',
          document_status: 'aborted',
          formLocked: reactData.docRec?.formLocked
        }
      );
    }
  };

  const validateForm = ({ updateStage = true } = {}) => {
    // Validates all fields in the form and returns error information
    // Used by both handleReview and handleToggleLock
    let messageList = ['There are problems with this form'];
    let number_of_errorsOnForm = 0;
    let form_stageStatus = {};
    for (const sectionObj of reactData.sections) {
      let stage_name = sectionObj.belongs_to_stage || 'default';
      if (!form_stageStatus.hasOwnProperty(stage_name)) {
        form_stageStatus[stage_name] = {
          errors_in_stage: 0,
          visible_sections: 0,
        };
      }
      if (okToShowSection(sectionObj) &&
          !(sectionObj.occurrence_template && sectionObj.occurrence_number > (reactData.activeSectionOccurrences?.[sectionObj.occurrence_template] ?? 1))) {
        form_stageStatus[stage_name].visible_sections++;
        const applicableFields = [];
        for (const this_field of sectionObj.fields) {
          // this_field may be a plain string or an object with a field_name property
          // (repeating sections store objects so each occurrence has its own resolved field_name)
          const field_name = isObject(this_field) ? this_field.field_name : this_field;
          const thisFieldRec = reactData.fields[field_name];
          if (!thisFieldRec || thisFieldRec.ignore) {
            continue;
          }
          // Skip required-field check if field-level show_if/ignore_if hides this field
          const fieldIsHidden = checkIgnore({
            ignoreObj: thisFieldRec.ignore_if || thisFieldRec.prompt?.ignore_if,
            showObj: thisFieldRec.show_if,
            occurrenceNumber: thisFieldRec._occurrence_number ?? null,
          });
          if (fieldIsHidden) {
            continue;
          }
          thisFieldRec.isError = false;
          if (thisFieldRec?.options?.ifEmpty && isEmpty(thisFieldRec.value)) {
            // if there is a specific rule regarding empty value, apply it now
            thisFieldRec.value = reconcilePrompt({
              rawValue: thisFieldRec.options.ifEmpty,
              this_field: field_name
            });
          }
          applicableFields.push(thisFieldRec);
          if (thisFieldRec.clear_if && [thisFieldRec.value, thisFieldRec.bonusText, thisFieldRec.guestNames].some(hasAnswer)
            && checkIgnore({ ignoreObj: thisFieldRec.clear_if, occurrenceNumber: thisFieldRec._occurrence_number })) {
            const message = `Conflicting answer for ${reconcilePrompt({ rawValue: thisFieldRec.prompt?.value, this_field: field_name })}. Change or clear this answer.`;
            thisFieldRec.isError = true;
            thisFieldRec.errorMessage = message;
            messageList.push(message);
            number_of_errorsOnForm++;
            form_stageStatus[stage_name].errors_in_stage++;
          }
          if (isFieldRequired(thisFieldRec)) {
            const minSelectionRequired = getSelectionMinRequirement(thisFieldRec);
            if (minSelectionRequired > 0) {
              const selectedValues = [
                ...[thisFieldRec.value ?? []].flat(),
                ...(thisFieldRec.bonusText ? [thisFieldRec.bonusText] : [])
              ].filter(v => !isEmpty(v));
              const numberOfSelections = selectedValues.length;
              if (numberOfSelections < minSelectionRequired) {
                const prompt_part = reconcilePrompt({
                  rawValue: thisFieldRec.prompt?.value,
                  this_field: field_name
                });
                thisFieldRec.errorMessage = numberOfSelections === 0
                  ? `Please make a selection for ${prompt_part}`
                  : `You must make at least ${minSelectionRequired} selections for ${prompt_part}`;
                thisFieldRec.isError = true;
                messageList.push(thisFieldRec.errorMessage);
                number_of_errorsOnForm++;
                form_stageStatus[stage_name].errors_in_stage++;
              }
              continue;
            }

            // this is a required field
            let is_error = false;
            if (thisFieldRec.type === 'signature') {
              const sigRefNumber = thisFieldRec.options?.sigRefNumber ?? 0;
              const canvasHasSig = signatureRef[sigRefNumber]
                && signatureRef[sigRefNumber].current
                && !signatureRef[sigRefNumber].current.isEmpty();
              const fieldHasSavedSig = thisFieldRec.value && String(thisFieldRec.value).startsWith('data:image/');
              is_error = !canvasHasSig && !fieldHasSavedSig;
            }
            else {
              is_error = isEmpty(thisFieldRec.value);
            }
            if (is_error) {
              thisFieldRec.errorMessage = `${reconcilePrompt({
                rawValue: thisFieldRec.prompt?.value,
                this_field: field_name
              }).replace("*", "").trim()} is required`;
              thisFieldRec.isError = true;
              messageList.push(thisFieldRec.errorMessage);
              number_of_errorsOnForm++;
              form_stageStatus[stage_name].errors_in_stage++;
            }
          }
        }
        const sectionError = sectionAnswerError(sectionObj, applicableFields);
        if (sectionError) {
          messageList.push(sectionError);
          number_of_errorsOnForm++;
          form_stageStatus[stage_name].errors_in_stage++;
        }
      }
      // if the section is not being shown, then flag the stage that contains the section as "in error" (it can't be cleared yet) 
      else {
        form_stageStatus[stage_name].errors_in_stage++;
      }
    }
    // we've finished checking sections, the current stage is the first stage we reach that has an error
    // if no stage has an error, the current stage is "complete"
    let current_form_stage = null;
    for (const this_stage of reactData.formStages) {   // formStages was set up in initializeFromFormDefinition from formRec.stages and is sequential
      if (form_stageStatus.hasOwnProperty(this_stage.stage_name)) {
        if (form_stageStatus[this_stage.stage_name].errors_in_stage > 0) {
          // stop at the first stage that has errors
          current_form_stage = this_stage.stage_name;
          break;
        }
      }
    }
    if (!current_form_stage) {
      current_form_stage = 'complete';
    }
    if (updateStage) {
      updateReactData({
        current_formStage: current_form_stage,
        form_stageStatus: form_stageStatus
      }, false);
    }

    return {
      messageList,
      number_of_errorsOnForm,
      fields: reactData.fields,
      current_formStage: current_form_stage,
      form_stageStatus: form_stageStatus
    };
  };

  const handleReview = async () => {
    if (!getDisplayState().hasDisplayableContent) {
      updateReactData({
        alert: {
          severity: 'info',
          title: 'No data available',
          message: 'There are no displayable sections or fields available to save for this form.'
        }
      }, true);
      return;
    }

    const validationResult = validateForm();

    if (!validationResult.number_of_errorsOnForm) {
      validationResult.messageList = ['This form is complete!', 'Tap "Complete" below to save it.'];
    }

    updateReactData({
      messageList: validationResult.messageList,
      number_of_errorsOnForm: validationResult.number_of_errorsOnForm,
      fields: validationResult.fields,
      stage: 'confirm'
    }, true);
  };

  const resolveValue = (object, key, value) => {
    const this_key = key.shift();
    if (key.length === 0) {
      if (isEmpty(object) || typeof object !== 'object' || object === null) {
        return { [this_key]: value };
      }
      else {
        object[this_key] = value;
        return object;
      }
    }
    else if (isEmpty(object)) {
      return { [this_key]: resolveValue({}, key, value) };
    }
    else if (!object.hasOwnProperty(this_key)) {
      let resolvedObj = resolveValue({}, key, value);
      object[this_key] = resolvedObj;
      return object;
    }
    else {
      let resolvedObj = resolveValue(object[this_key], key, value);
      object[this_key] = resolvedObj;
      return object;
    }
  };

  function parseS3UrlToBucketAndKey(locationUrl) {
    if (!locationUrl || (typeof locationUrl !== 'string')) {
      return null;
    }
    if (locationUrl.startsWith('s3://')) {
      const withoutPrefix = locationUrl.replace('s3://', '');
      const firstSlash = withoutPrefix.indexOf('/');
      if (firstSlash < 1) {
        return null;
      }
      return {
        bucket: withoutPrefix.slice(0, firstSlash),
        key: decodeURIComponent(withoutPrefix.slice(firstSlash + 1))
      };
    }
    try {
      const parsed = new URL(locationUrl);
      const host = String(parsed.hostname || '').toLowerCase();
      let bucket = '';
      let key = decodeURIComponent(String(parsed.pathname || '').replace(/^\/+/, ''));

      const bucketInHost = host.match(/^(.*?)\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/i);
      if (bucketInHost?.[1]) {
        bucket = bucketInHost[1];
      }
      else if (host === 's3.amazonaws.com' || /^s3[.-][a-z0-9-]+\.amazonaws\.com$/i.test(host)) {
        const parts = key.split('/').filter(Boolean);
        if (parts.length > 1) {
          bucket = parts.shift();
          key = parts.join('/');
        }
      }

      if (!bucket || !key) {
        return null;
      }
      return { bucket, key };
    }
    catch (_error) {
      return null;
    }
  }

  async function persistProfilePhotoSelection(photoLocation) {
    if (!photoLocation || !reactData.pertains_to) {
      return { saved: false, reason: 'missing_photo_or_pertains_to' };
    }

    const source = parseS3UrlToBucketAndKey(photoLocation);

    const targetBucket = 'theseus-medical-storage';
    const sourceFileName = source?.key?.split('/').filter(Boolean).pop()
      || (() => {
        try {
          const parsed = new URL(photoLocation);
          return parsed.pathname.split('/').filter(Boolean).pop() || '';
        }
        catch (_error) {
          return '';
        }
      })();
    const extensionMatch = sourceFileName.match(/\.([a-zA-Z0-9]+)$/);
    const sourceExtension = (extensionMatch?.[1] || 'jpg').toLowerCase();
    const targetKey = `public/patients/${reactData.pertains_to}.${sourceExtension}`;

    let canonicalSaved = false;
    if (source?.bucket && source?.key) {
      try {
        const encodedSourceKey = source.key.split('/').map(pathPart => encodeURIComponent(pathPart)).join('/');
        await s3
          .copyObject({
            CopySource: `${source.bucket}/${encodedSourceKey}`,
            Bucket: targetBucket,
            Key: targetKey,
            ACL: 'public-read-write'
          })
          .promise();
        canonicalSaved = true;
      }
      catch (copyError) {
        cl({ formfill_profile_photo_copy_warning: copyError, photoLocation, source, targetKey });
      }
    }

    if (!canonicalSaved) {
      let sourceBlob = null;
      try {
        const sourceResponse = await fetch(photoLocation);
        if (sourceResponse.ok) {
          sourceBlob = await sourceResponse.blob();
        }
      }
      catch (_error) {
        sourceBlob = null;
      }

      if (!sourceBlob || sourceBlob.size === 0) {
        return { saved: false, reason: 'photo_fetch_failed' };
      }

      await s3
        .upload({
          Bucket: targetBucket,
          Key: targetKey,
          Body: sourceBlob,
          ACL: 'public-read-write',
          ContentType: sourceBlob.type || `image/${sourceExtension === 'jpg' ? 'jpeg' : sourceExtension}`
        })
        .promise();
    }

    const canonicalPhotoUrl = `https://${targetBucket}.s3.amazonaws.com/${targetKey}`;
    let thumbData = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const thumbCandidates = [
        canonicalPhotoUrl,
        getObject(`${reactData.pertains_to}.${sourceExtension}`, 'image'),
        photoLocation,
      ].filter(Boolean);
      for (const candidate of thumbCandidates) {
        thumbData = await createPersonPhotoThumbFromUrl(candidate);
        if (thumbData) {
          break;
        }
      }
      if (thumbData) {
        break;
      }
    }
    if (!thumbData) {
      thumbData = null;
    }

    reactData.peopleRec[reactData.pertains_to].person_photo = thumbData;

    await cloudfront
      .createInvalidation({
        DistributionId: 'E3DXPQ4WCODC8A',
        InvalidationBatch: {
          CallerReference: new Date().getTime().toString(),
          Paths: {
            Quantity: 1,
            Items: [`/${reactData.pertains_to}.${sourceExtension}`]
          }
        }
      })
      .promise()
      .catch(() => { });

    return { saved: true, thumbData };
  }

  const handleToggleLock = async () => {
    const currentLockedState = reactData.docRec?.formLocked;

    // If currently unlocked, we're locking - validate first
    // We don't want to lock a form that has problems
    // Consequently, locking a form forces its status to be 'complete'
    if (!currentLockedState) {
      if (!getDisplayState().hasDisplayableContent) {
        updateReactData({
          alert: {
            severity: 'info',
            title: 'No data available',
            message: 'There are no displayable sections or fields available to save for this form.'
          }
        }, true);
        return;
      }

      // Run validation
      const validationResult = validateForm();

      // If errors exist, warn the user and let them decide whether to lock anyway
      if (validationResult.number_of_errorsOnForm) {
        updateReactData({
          messageList: ['Warning: this form has incomplete or invalid fields.', ...validationResult.messageList.slice(1), 'Do you still want to lock the form?'],
          number_of_errorsOnForm: validationResult.number_of_errorsOnForm,
          fields: validationResult.fields,
          stage: 'confirmLock'
        }, true);
        return;
      }

      // No errors - proceed with locking and saving
      // Update docRec with locked state (not formRec)
      const updatedDocRec = Object.assign({}, reactData.docRec, {
        formLocked: true
      });

      // Update local state
      updateReactData({
        docRec: updatedDocRec
      }, false);

      try {
        // Save the document as final with formLocked = true
        await handleSave({
          document_id: reactData.document_id,
          final: true,
          formLocked: true
        });

        // Exit the form
        onClose('complete', {
          document_id: reactData.document_id,
          document_title: reactData.document_title,
          document_status: 'complete',
          pertains_to: reactData.pertains_to,
          formLocked: true
        });
      } catch (error) {
        cl('Error locking and saving form:', error);
      }
    } else {
      // Currently locked, just unlock (toggle behavior)
      const updatedDocRec = Object.assign({}, reactData.docRec, {
        formLocked: false
      });

      // Update local state and save document
      updateReactData({
        docRec: updatedDocRec
      }, true);

      // Save the unlocked state to the document
      try {
        await handleSave({
          document_id: reactData.document_id,
          final: false,
          formLocked: false
        });
      } catch (error) {
        cl('Error unlocking form:', error);
      }
    }
  };

  const handleSave = async ({ document_id, final, timeout, pending = false, formLocked }) => {
    // Preview mode never persists anything - report success without touching the DB.
    if (options.mode === 'preview') {
      return { goodPut: true, document_status: final ? 'complete' : 'in_process', document_id };
    }
    if (!getDisplayState().hasDisplayableContent) {
      if (!timeout) {
        updateReactData({
          alert: {
            severity: 'info',
            title: 'No data available',
            message: 'There are no displayable sections or fields available to save for this form.'
          }
        }, true);
      }
      return {
        goodPut: false,
        skippedNoData: true,
        putError: 'No displayable sections or fields available to save for this form.',
        document_status: 'no_data',
        status: 'no_data',
        document_id: document_id || reactData.document_id
      };
    }

    // Save/Continue and timeout saves do not review the form first. Determine group eligibility
    // from current validation without changing the transition baseline used by other actions.
    const groupValidation = reactData.formRec.stages?.some(stage => stage.on_complete_groups)
      ? validateForm({ updateStage: false })
      : null;

    // assure that peopleRec and sessionRec are available
    if (!reactData.peopleRec.hasOwnProperty(reactData.pertains_to)) {
      reactData.peopleRec[reactData.pertains_to] = await getDb({
        Key: { person_id: reactData.pertains_to },
        TableName: "People",
        ...(request.consistentAccountReads ? { ConsistentRead: true } : {})
      });
    }
    if (!reactData.sessionRec.hasOwnProperty(reactData.pertains_to)) {
      reactData.sessionRec[reactData.pertains_to] = await getDb({
        Key: { session_id: reactData.pertains_to },
        TableName: "SessionsV2",
        ...(request.consistentAccountReads ? { ConsistentRead: true } : {})
      });
    }
    updateReactData({
      saveInProcess: true,
      peopleRec: reactData.peopleRec,
      sessionRec: reactData.sessionRec,
      document_id: document_id || reactData.document_id || `${state.session.patient_id}_${reactData.form_id}_${new Date().getTime()}`
    }, false);

    let field_values = {};
    let signatures = [];
    let needsUpdate = { peopleRec: false, sessionRec: false };
    const profilePhotoSelections = [];
    const selectEventAssignments = new Map(); // Map<valueKey, {event, slot}>
    const selectEventReleases = new Map();    // Map<valueKey, {event, slot}>
    const normalizeSelectEventList = (rawValue) => {
      return [rawValue].flat()
        .map(v => (isObject(v) ? (v.value || v.event || v.event_id || v.id || null) : v))
        .filter(v => !isEmpty(v))
        .map(v => `${v}`);
    };
    // Determine who should be recorded as the slot owner for a set of family-signup participants:
    //   1. if the logged-in account holder (state.session.person_id) is among the participants, they own every slot
    //   2. else if the family's primary contact is among the participants, they own every slot
    //   3. otherwise each participant owns their own slot
    const resolveSlotOwner = (participants) => {
      if (state.session.person_id && participants.includes(state.session.person_id)) {
        return state.session.person_id;
      }
      const primaryContactId = reactData.familyRec?.primary_contact?.id;
      if (primaryContactId && participants.includes(primaryContactId)) {
        return primaryContactId;
      }
      return null;
    };

    // Merge 'other' bonus text and family&guests guest names into their fields' .value arrays
    // BEFORE the main per-field loop below, since the select_event branch reads a *different*
    // field's already-merged .value via selectionObj.family_signup_field - it must not depend
    // on object key iteration order to see guest entries that "belong" to a field visited later.
    for (const this_field in reactData.fields) {
      if (reactData.fields[this_field].bonusText) {   // an extra value added to the end of a list of selections (as in "other - please specify")
        let current_value = [reactData.fields[this_field].value].flat();
        current_value.push(reactData.fields[this_field].bonusText);
        current_value = current_value.filter(v => v && v.toString().trim() !== '');
        reactData.fields[this_field].value = current_value;
        reactData.fields[this_field].valueText = listFromArray(current_value);
      }
      if ((reactData.fields[this_field].type === 'family&guests') && Array.isArray(reactData.fields[this_field].guestNames)) {
        const guestNamesTrimmed = reactData.fields[this_field].guestNames.map(n => (n || '').trim()).filter(n => n);
        if (guestNamesTrimmed.length) {
          const current_value = [reactData.fields[this_field].value].flat().filter(v => !isEmpty(v));
          reactData.fields[this_field].value = [...current_value, ...guestNamesTrimmed.map(n => `${GUEST_VALUE_PREFIX}${n}`)];
          reactData.fields[this_field].valueText = listFromArray([...current_value, ...guestNamesTrimmed]);
        }
      }
    }

    for (const this_field in reactData.fields) {
      // Defensive recompute at save-time to avoid stale derived age values when users
      // click directly from a date field into Save/Complete.
      if (reactData.fields[this_field].type === 'age') {
        const computedAge = computeAgeValueForField(this_field);
        reactData.fields[this_field].value = computedAge;
        reactData.fields[this_field].valueText = computedAge ?? '';
        reactData.fields[this_field].options = Object.assign({}, reactData.fields[this_field].options, { viewOnly: true });
      }
      const includeComputedAge = (reactData.fields[this_field].type === 'age');
      if (!reactData.fields[this_field].options?.viewOnly || includeComputedAge) {
        field_values[this_field] = reactData.fields[this_field].value;
      }
      if (reactData.fields[this_field].ignore) { continue; }  // load the values, but don't save them anywhere
      if (reactData.fields[this_field].type === 'profile_photo') {
        const selectedPhoto = makeArray(reactData.fields[this_field].value || reactData.fields[this_field].valueText)
          .find(v => !!v);
        if (selectedPhoto) {
          profilePhotoSelections.push(selectedPhoto);
        }
      }
      if ((reactData.fields[this_field].type === 'select_event') && !reactData.fields[this_field].options?.viewOnly) {
        const participantId = reactData.pertains_to || state.session.patient_id;
        const selectionList = reactData.fields[this_field].selectionObj?.selectionList || [];
        const selectedEventList = normalizeSelectEventList(reactData.fields[this_field].value);
        const previousEventList = normalizeSelectEventList(reactData.docRec?.field_values?.[this_field]);

        // A linked 'family' field (selectionObj.family_signup_field) lets multiple family members
        // share one event sign-up - each selected member gets their own slot/row instead of just participantId.
        const familyFieldName = reactData.fields[this_field].selectionObj?.family_signup_field;
        const currentFamilySelection = familyFieldName
          ? makeArray(reactData.fields[familyFieldName]?.value).filter(v => !isEmpty(v))
          : null;
        const previousFamilySelection = familyFieldName
          ? makeArray(reactData.docRec?.field_values?.[familyFieldName]).filter(v => !isEmpty(v))
          : null;
        const eventParticipants = (currentFamilySelection?.length > 0) ? currentFamilySelection : [participantId];
        const resolvedFamilyOwner = resolveSlotOwner(eventParticipants);
        // Guests entered on a linked 'family&guests' field aren't real people - they never own
        // a slot themselves, so they're always tied to the form's pertains_to person instead,
        // using CalendarEventEditForm's addGuestForOwner as the template (owner/name = pertains_to,
        // guest:-prefixed slot key, no_messaging, slotData.guest marker).
        let participantName = null;
        const resolveParticipantSlot = (thisParticipant, fallbackOwner, forcedSlot) => {
          if (forcedSlot !== undefined) {
            return { slot: forcedSlot, owner: fallbackOwner || thisParticipant, isGuest: false };
          }
          if (isGuestValue(thisParticipant)) {
            return {
              slot: guestSlotToken(familyFieldName, stripGuestPrefix(thisParticipant)),
              owner: participantId,
              isGuest: true,
              guestName: stripGuestPrefix(thisParticipant)
            };
          }
          return { slot: thisParticipant, owner: fallbackOwner || thisParticipant, isGuest: false };
        };

        const splitEventValue = (rawValue) => {
          const valueParts = rawValue.split('#');
          // For time type, value encodes the slot as the 3rd part; strip it for the event key
          const eventKey = valueParts.length >= 3 ? `${valueParts[0]}#${valueParts[1]}` : rawValue;
          const matchingEntry = selectionList.find(entry => entry.value === rawValue);
          return { valueParts, eventKey, matchingEntry, entryEventType: matchingEntry?.event_type || 'open' };
        };

        const selectedSet = new Set(selectedEventList);
        for (const selectedValue of selectedEventList) {
          const { valueParts, eventKey, matchingEntry, entryEventType } = splitEventValue(selectedValue);

          if (entryEventType === 'time') {
            // a single time slot can only have one owner - family multi-signup doesn't apply here
            selectEventAssignments.set(selectedValue, { event: eventKey, slot: valueParts[2] || null, owner: resolvedFamilyOwner || participantId });
          }
          else if (entryEventType === 'seats') {
            // give each selected family member their own seat, skipping seats already claimed this save
            const claimedThisSave = new Set();
            const candidateSeats = (matchingEntry?.availableSlots || []).slice();
            for (const thisParticipant of eventParticipants) {
              let seat = ((thisParticipant === participantId) && matchingEntry?.mySlotId) ? matchingEntry.mySlotId : null;
              if (!seat) { seat = candidateSeats.find(s => !claimedThisSave.has(String(s))); }
              if (!seat) { continue; } // no seats left for this participant
              claimedThisSave.add(String(seat));
              const { owner: seatOwner, isGuest: seatIsGuest, guestName: seatGuestName } = resolveParticipantSlot(thisParticipant, resolvedFamilyOwner);
              if (seatIsGuest && !participantName) { participantName = await makeName(participantId); }
              selectEventAssignments.set(`${selectedValue}::${thisParticipant}`, {
                event: eventKey,
                slot: seat,
                owner: seatOwner,
                ...(seatIsGuest ? { override_name: seatGuestName, slotData: { guest: true, guest_source: 'form', guest_owner_name: participantName } } : {})
              });
            }
          }
          else {
            // open events have unlimited capacity - one row per selected participant
            for (const thisParticipant of eventParticipants) {
              const { slot: participantSlot, owner: participantOwner, isGuest, guestName } = resolveParticipantSlot(thisParticipant, resolvedFamilyOwner);
              if (isGuest && !participantName) { participantName = await makeName(participantId); }
              selectEventAssignments.set(`${selectedValue}::${thisParticipant}`, {
                event: eventKey,
                slot: participantSlot,
                owner: participantOwner,
                ...(isGuest ? { override_name: guestName, slotData: { guest: true, guest_source: 'form', guest_owner_name: participantName } } : {})
              });
            }
          }

          // release slots for family members (or guests) who were signed up here but are no longer selected
          if (previousFamilySelection) {
            const removedParticipants = previousFamilySelection.filter(p => !eventParticipants.includes(p));
            for (const removedParticipant of removedParticipants) {
              const forcedSlot = (entryEventType === 'time') ? (valueParts[2] || null) : undefined;
              const { slot, owner } = resolveParticipantSlot(removedParticipant, resolvedFamilyOwner, forcedSlot);
              selectEventReleases.set(`${selectedValue}::${removedParticipant}`, { event: eventKey, slot, owner });
            }
          }
        }
        for (const previousValue of previousEventList) {
          if (!selectedSet.has(previousValue)) {
            const { valueParts, eventKey } = splitEventValue(previousValue);
            const releaseParticipants = (previousFamilySelection?.length > 0) ? previousFamilySelection : [participantId];
            const resolvedPreviousFamilyOwner = resolveSlotOwner(releaseParticipants);
            for (const thisParticipant of releaseParticipants) {
              const forcedSlot = valueParts.length >= 3 ? valueParts[2] : undefined;
              const { slot, owner } = resolveParticipantSlot(thisParticipant, resolvedPreviousFamilyOwner, forcedSlot);
              selectEventReleases.set(`${previousValue}::${thisParticipant}`, { event: eventKey, slot, owner });
            }
          }
        }
      }
      if (reactData.fields[this_field].saveAs) {
        const [save_file, ...save_instructions] = reactData.fields[this_field].saveAs;
        // FormFillB's own 'yes/no' fields always hold the string 'yes'/'no' - but the target
        // People/Session attribute may be declared (by DataDictionary, if linked, else by
        // Form_Fields/Common_Fields/the Form's own field def) as a real boolean, which is what
        // other consumers (e.g. PeopleMaintenance's AdministrativeSection) expect there.
        let valueToSave = reactData.fields[this_field].value;
        if (reactData.fields[this_field].persistAsBoolean) {
          const saveToken = booleanLikeToken(valueToSave);
          if (saveToken !== null) { valueToSave = (saveToken === 'true'); }
        }
        if ((save_file === 'peopleRec') || (save_file === 'personRec')) {
          reactData.peopleRec[reactData.pertains_to] = resolveValue(
            reactData.peopleRec[reactData.pertains_to],
            save_instructions,
            valueToSave
          );
          needsUpdate.peopleRec = true;
        }
        else if (save_file === 'sessionRec') {
          reactData.sessionRec[reactData.pertains_to] = resolveValue(
            reactData.sessionRec[reactData.pertains_to],
            save_instructions,
            valueToSave
          );
          needsUpdate.sessionRec = true;
        }
      }
      if (reactData.fields[this_field].type === 'signature') {
        const sigRefNumber = reactData.fields[this_field].options.sigRefNumber ?? 0;
        let sigData = null;
        if (signatureRef[sigRefNumber] && signatureRef[sigRefNumber].current && !signatureRef[sigRefNumber].current.isEmpty()) {
          sigData = signatureRef[sigRefNumber].current.getTrimmedCanvas().toDataURL('image/png');
        }
        else if (reactData.fields[this_field].value && String(reactData.fields[this_field].value).startsWith('data:image/')) {
          sigData = reactData.fields[this_field].value;  // canvas unmounted but value was captured onEnd
        }
        if (sigData) {
          signatures[sigRefNumber] = sigData;
          field_values[this_field] = sigData;
          reactData.fields[this_field].value = sigData;
        }
      }
    }

    for (const [, { event: releasedEvent, slot: releasedSlot, owner: releasedOwner }] of selectEventReleases) {
      try {
        await writeSlot({
          client: reactData.client_id,
          event: releasedEvent,
          owner: releasedOwner || state.session.patient_id,
          slot: releasedSlot,
          status: 'released',
          show_this_slot: false,
          no_messaging: false
        });
      }
      catch (error) {
        cl(`Error releasing select_event slot for ${releasedEvent}: ${error}`);
      }
    }

    for (const [, { event: selectedEvent, slot: selectedSlot, owner: selectedOwner, override_name: selectedOverrideName, slotData: selectedSlotData }] of selectEventAssignments) {
      try {
        await writeSlot({
          client: reactData.client_id,
          event: selectedEvent,
          owner: selectedOwner || state.session.patient_id,
          slot: selectedSlot,
          show_this_slot: true,
          no_messaging: false,
          rejectDuplicate: true,
          ...(selectedOverrideName ? { override_name: selectedOverrideName } : {}),
          ...(selectedSlotData ? { slotData: selectedSlotData } : {})
        });
      }
      catch (error) {
        cl(`Error writing select_event slot for ${selectedEvent}: ${error}`);
      }
    }
    // all field data is now prepared for saving

    if (profilePhotoSelections.length > 0) {
      const selectedProfilePhoto = profilePhotoSelections[profilePhotoSelections.length - 1];
      const photoPersistResult = await persistProfilePhotoSelection(selectedProfilePhoto)
        .catch(error => {
          cl({ profile_photo_save_error: error });
          return { saved: false, reason: 'copy_failed' };
        });
      if (photoPersistResult?.saved) {
        needsUpdate.peopleRec = true;
      }
    }

    // check for actions needed leaving or entering stages
    //
    // Shape reference for hand-authoring stages[n].on_complete_message / on_entry_message
    // (consumed by send_stageMessage/resolveMessageInstructions) - either a single object or an
    // array of objects:
    //   {
    //     showIf: [<test>, ...],       // optional - same test shapes as a section's show_if
    //     ignoreIf: [<test>, ...],     // optional - same test shapes as a section's ignore_if (mutually exclusive with showIf)
    //     template_id: <template_id>,  // OR text below - looked up in MessageTemplates
    //     text: '<literal or %%field%% text>',
    //     subject: '<optional subject, %%field%% tokens resolved>',
    //     recipientList: ['person:<person_id>', 'group:<group_id>', 'user', 'pertains_to']
    //       // 'user' = the logged-in operator, 'pertains_to' = this form's subject.
    //       // OR the legacy shape { people: [<person_id>, ...], groups: [<group_id>, ...] } - unchanged.
    //   }
    //   on_complete_message is a point-in-time "here's your current status" notification, not a
    //   cumulative log: if several stages are completed/changed in the same save, only the
    //   highest (most-advanced) one's message is sent - see highestChangedIndex below.
    //
    // Shape reference for hand-authoring stages[n].on_complete_notify (consumed by
    // send_stageNotify) - either a single object or an array of objects. Writes to the
    // Notifications table (see AVANotifications.js) - a separate, in-app popup-alert mechanism
    // from on_complete_message's threaded messages. Behaves exactly like on_complete_message:
    // same showIf/ignoreIf gating, and only the highest-changed stage's instructions actually
    // create a notification this save - see highestChangedIndex below.
    //   {
    //     showIf: [<test>, ...],       // optional, same rules as above
    //     ignoreIf: [<test>, ...],     // optional, same rules as above
    //     template_id: <template_id>,  // OR text below - looked up in MessageTemplates;
    //       // template_body may be a string or an array of strings (joined, same convention as
    //       // MessageTemplateManager/MessageForm) and may contain HTML.
    //     text: '<literal or %%field%%/{{token}} HTML text>',
    //     title: '<optional title - resolved the same way as text>',
    //     available_to: ['person:<person_id>', 'group:<group_id>', '*all', '*admin', '*support', 'pertains_to', 'user'],
    //       // 'pertains_to'/'user' are resolved to person:<id> here before calling the
    //       // notification engine (same special values as on_complete_message's recipientList).
    //       // Falls back to ['person:<the logged-in user_id>'] if omitted entirely.
    //     notification_id: '<optional explicit id>', // default: `form-<document_id>-<stage_name>`
    //       // - this deterministic default means a repeat save for the same stage naturally
    //       // no-ops (createNotification's conditional put rejects a duplicate id) instead of
    //       // re-notifying; supply your own notification_id if a given stage's distinct outcomes
    //       // (e.g. different showIf branches) should each be able to notify independently.
    //     options: { ... }  // optional - Object.assign'd directly into the Notifications record
    //       // alongside message/title/available_to/notification_id above - e.g. priority,
    //       // dismissible, persist_until_dismissed, play_sound, resolution, action_url,
    //       // dont_show_before/dont_show_after. See createNotification in AVANotifications.js for
    //       // the full field list/defaults.
    //   }
    //
    // Shape reference for hand-authoring stages[n].on_complete_groups / on_entry_groups
    // (consumed by resolveGroupInstructions/applyGroupInstructionsToDispositions below) - either a
    // single object or an array of objects:
    //   {
    //     showIf: [<test>, ...],       // optional, same rules as above
    //     ignoreIf: [<test>, ...],     // optional, same rules as above
    //     add: ['<group_id>', ...],    // optional - group_id(s) to add pertains_to to
    //     remove: ['<group_id>', ...]  // optional - remove pertains_to from these groups and descendants
    //   }
    //   Unlike messages, on_complete_groups/on_complete_tasks are cumulative: every completed/
    //   changed stage's instructions apply, in ascending stage order. If the same group_id is
    //   mentioned by more than one of them (e.g. stage 1 adds it, stage 2 removes it), "last
    //   mention wins" - whichever stage (then whichever instruction within that stage) mentions a
    //   given group_id last determines that group_id's final disposition for the save.
    let this_stageIndex = reactData.formRec.stages.findIndex(s => s.stage_name === reactData.current_formStage);
    // Coerces a single group-instruction object or array of them, gates each on an optional
    // showIf/ignoreIf (evaluated exactly like section show_if/ignore_if), and collects add/remove group_ids.
    // fieldValueOverrides (optional) evaluates the gate against an explicit value map instead of
    // live state - see stageHasMaterialChange below. logLabel (optional) identifies this call in
    // the console for debugging (e.g. "stage 'Intake' (live)" / "stage 'Intake' (baseline)") -
    // this function is only ever used to diff an outcome, never to actually commit anything, so
    // its logging is scoped to explaining that diff.
    const resolveGroupInstructions = (groupInstructionsRaw, fieldValueOverrides, logLabel) => {
      const instructionList = [groupInstructionsRaw].flat().filter(Boolean);
      const removals = [];
      const additions = [];
      instructionList.forEach((this_instruction, idx) => {
        const showIgnoreTest = this_instruction.showIf
          ? { show_if: this_instruction.showIf }
          : (this_instruction.ignoreIf ? { ignore_if: this_instruction.ignoreIf } : {});
        const gatePassed = okToShowSection(showIgnoreTest, fieldValueOverrides);
        if (logLabel) {
          cl(`[on_complete_groups] ${logLabel} instruction #${idx}: gate ${gatePassed ? 'PASSED' : 'FAILED'}` +
            (this_instruction.showIf ? ` (showIf=${JSON.stringify(this_instruction.showIf)})` : '') +
            (this_instruction.ignoreIf ? ` (ignoreIf=${JSON.stringify(this_instruction.ignoreIf)})` : '') +
            (gatePassed ? ` -> add=${JSON.stringify(this_instruction.add || [])}, remove=${JSON.stringify(this_instruction.remove || [])}` : ' -> contributes nothing'));
        }
        if (!gatePassed) { return; }
        if (this_instruction.remove) { removals.push(...[this_instruction.remove].flat()); }
        if (this_instruction.add) { additions.push(...[this_instruction.add].flat()); }
      });
      return { removals, additions };
    };

    // group_id -> 'add' | 'remove', built by walking stages/instructions in order and overwriting
    // each mentioned group_id - this is the "last mention wins" conflict resolution described above.
    // stageLabel (optional) identifies which stage's on_complete_groups/on_entry_groups is being
    // applied, for debugging.
    const groupDispositions = new Map();
    const baselineGroupValues = reactData.docRec?.field_values || {};
    const savedStageIndex = reactData.formRec.stages.findIndex(stage => stage.stage_name === reactData.previous_formStage);
    const completedGroupStages = new Set(reactData.docRec?.group_completed_stages ||
      (reactData.docRec?.document_id ? reactData.formRec.stages
        .filter((stage, index) => index < savedStageIndex || (stage.stage_name === 'complete' && reactData.previous_formStage === 'complete'))
        .map(stage => stage.stage_name) : []));
    const groupRuleFieldChanged = instruction => {
      const tests = [...makeArray(instruction.showIf), ...makeArray(instruction.ignoreIf)];
      return tests.some(test => {
        if (!test?.field) { return false; }
        const field = reactData.fields?.[test.field];
        const normalize = value => {
          if (Array.isArray(value)) { return value.map(normalize).sort(); }
          return JSON.stringify(value ?? '');
        };
        const comparable = value => JSON.stringify(normalize(
          ['select', 'drop', 'select&text'].includes(field?.type) ? makeArray(value) : value
        ));
        return comparable(field?.value) !== comparable(baselineGroupValues[test.field]);
      });
    };
    const applyGroupInstructionsToDispositions = (groupInstructionsRaw, stageLabel, firstCompletion = true) => {
      const instructionList = [groupInstructionsRaw].flat().filter(Boolean);
      instructionList.forEach((this_instruction, idx) => {
        const showIgnoreTest = this_instruction.showIf
          ? { show_if: this_instruction.showIf }
          : (this_instruction.ignoreIf ? { ignore_if: this_instruction.ignoreIf } : {});
        const gatePassed = okToShowSection(showIgnoreTest);
        if (stageLabel) {
          cl(`[on_complete_groups] ${stageLabel} instruction #${idx}: gate ${gatePassed ? 'PASSED' : 'FAILED'}` +
            (this_instruction.showIf ? ` (showIf=${JSON.stringify(this_instruction.showIf)})` : '') +
            (this_instruction.ignoreIf ? ` (ignoreIf=${JSON.stringify(this_instruction.ignoreIf)})` : '') +
            (gatePassed ? ` -> add=${JSON.stringify(this_instruction.add || [])}, remove=${JSON.stringify(this_instruction.remove || [])}` : ' -> contributes nothing'));
        }
        if (!gatePassed) { return; }
        if (!firstCompletion && !groupRuleFieldChanged(this_instruction)) {
          cl(`[on_complete_groups] ${stageLabel} instruction #${idx}: skipped - referenced field values unchanged (or no field condition); stage already completed.`);
          return;
        }
        for (const this_group of [this_instruction.remove].flat().filter(Boolean)) {
          if (stageLabel && groupDispositions.has(this_group) && groupDispositions.get(this_group) !== 'remove') {
            cl(`[on_complete_groups] ${stageLabel}: group "${this_group}" disposition overwritten - was "${groupDispositions.get(this_group)}", now "remove" (last mention wins)`);
          }
          groupDispositions.set(this_group, 'remove');
        }
        for (const this_group of [this_instruction.add].flat().filter(Boolean)) {
          if (stageLabel && groupDispositions.has(this_group) && groupDispositions.get(this_group) !== 'add') {
            cl(`[on_complete_groups] ${stageLabel}: group "${this_group}" disposition overwritten - was "${groupDispositions.get(this_group)}", now "add" (last mention wins)`);
          }
          groupDispositions.set(this_group, 'add');
        }
      });
    };

    // True if evaluating this stage's on_complete_groups/on_complete_message/on_complete_tasks
    // against the document's last-saved field_values (baselineFieldValues) would produce a
    // different outcome than evaluating them against the live, about-to-be-saved field values
    // (liveFieldValues). This is what lets an already-finished stage (one the document moved past
    // in a prior, already-closed save) be reconsidered when a user edits a field it depends on -
    // see changedStageIndices below. This gates messages, notifications, and tasks only;
    // group rules use first completion or changes in their referenced field values.
    const stageHasMaterialChange = (stageDef, baselineFieldValues, liveFieldValues, stageLabel) => {
      const sameSet = (a, b) => {
        const normalize = (arr) => [...new Set(arr)].sort().join('\u0001');
        return normalize(a) === normalize(b);
      };
      // Shared by on_complete_message/on_complete_notify - both are plain showIf/ignoreIf-gated
      // instruction lists (resolveMessageInstructions only inspects showIf/ignoreIf, so it's
      // agnostic to the rest of either instruction shape).
      const instructionSetOutcomeChanged = (instructionsRaw) => {
        const livePassing = resolveMessageInstructions(instructionsRaw);
        const basePassing = resolveMessageInstructions(instructionsRaw, baselineFieldValues);
        return livePassing.length !== basePassing.length || livePassing.some((instr, i) => instr !== basePassing[i]);
      };
      if (stageDef.on_complete_groups) {
        const liveResult = resolveGroupInstructions(stageDef.on_complete_groups, undefined, stageLabel ? `${stageLabel} (live)` : undefined);
        const baseResult = resolveGroupInstructions(stageDef.on_complete_groups, baselineFieldValues, stageLabel ? `${stageLabel} (baseline)` : undefined);
        const groupsChanged = !sameSet(liveResult.additions, baseResult.additions) || !sameSet(liveResult.removals, baseResult.removals);
        if (stageLabel) {
          cl(`[on_complete_groups] ${stageLabel}: groups outcome ${groupsChanged ? 'CHANGED' : 'unchanged'} vs baseline (used only for message/notify/task eligibility)` +
            ` (live: add=${JSON.stringify(liveResult.additions)} remove=${JSON.stringify(liveResult.removals)};` +
            ` baseline: add=${JSON.stringify(baseResult.additions)} remove=${JSON.stringify(baseResult.removals)})`);
        }
        if (groupsChanged) { return true; }
      }
      if (stageDef.on_complete_message && instructionSetOutcomeChanged(stageDef.on_complete_message)) {
        return true;
      }
      if (stageDef.on_complete_notify && instructionSetOutcomeChanged(stageDef.on_complete_notify)) {
        return true;
      }
      if (stageDef.on_complete_tasks) {
        for (const template of [stageDef.on_complete_tasks].flat()) {
          if (isTaskTemplateEligible(template, liveFieldValues) !== isTaskTemplateEligible(template, baselineFieldValues)) {
            return true;
          }
        }
      }
      return false;
    };

    if (reactData.formRec.stages) {
      let previous_stageIndex = reactData.formRec.stages.findIndex(s => s.stage_name === reactData.previous_formStage);
      // The document's field_values as of the last successful save (or {} if this document has
      // never been saved) - the baseline that already-finished stages are diffed against.
      const baselineFieldValues = reactData.docRec?.field_values || {};

      cl(`[on_complete_groups] Form ${document_id}: current_formStage="${reactData.current_formStage}" (index ${this_stageIndex}), previous_formStage="${reactData.previous_formStage}" (index ${previous_stageIndex})`);

      // Stages eligible to have their on_complete_* instructions (re)applied this save: stages
      // newly crossed since the last save (original forward-only behavior), OR already-finished
      // stages (index < previous_stageIndex) whose conditions now resolve differently than they
      // did against baselineFieldValues.
      const changedStageIndices = [];
      for (let stage_we_finished = 0; stage_we_finished < this_stageIndex; stage_we_finished++) {
        const stageDef = reactData.formRec.stages[stage_we_finished];
        const stageLabel = `stage #${stage_we_finished} "${stageDef.stage_name}"`;
        const newlyCrossed = stage_we_finished >= previous_stageIndex;
        const materiallyChanged = !newlyCrossed && stageHasMaterialChange(stageDef, baselineFieldValues, field_values, stageLabel);
        const eligible = newlyCrossed || materiallyChanged;
        cl(`[on_complete_groups] ${stageLabel}: message/notify/task eligibility: newlyCrossed=${newlyCrossed}, materiallyChanged=${materiallyChanged} -> ${eligible ? 'ELIGIBLE this save' : 'skipped (nothing changed)'}`);
        if (eligible) {
          changedStageIndices.push(stage_we_finished);
        }
      }
      // The synthetic 'complete' stage (or a form-author-defined one with its own on_complete_*
      // properties - see initializeFromFormDefinition) is appended after every real stage, so
      // when reactData.current_formStage is 'complete', this_stageIndex points AT it - the loop
      // above deliberately stops one short of this_stageIndex (required for every other/real
      // current_formStage, which is always the first still-incomplete stage and must stay
      // excluded until it's actually done), which otherwise left this stage's own on_complete_*
      // permanently unreachable. Include it exactly like any other stage: eligible the save the
      // form first reaches 'complete', or (on a resave of an already-complete document) only if
      // a showIf/ignoreIf-gated instruction's outcome genuinely changed - never on every resave.
      if (reactData.current_formStage === 'complete') {
        const completeStageDef = reactData.formRec.stages[this_stageIndex];
        const wasAlreadyComplete = (reactData.previous_formStage === 'complete');
        const completeStageLabel = `stage #${this_stageIndex} "${completeStageDef.stage_name}" (complete)`;
        const materiallyChanged = wasAlreadyComplete && stageHasMaterialChange(completeStageDef, baselineFieldValues, field_values, completeStageLabel);
        const eligible = !wasAlreadyComplete || materiallyChanged;
        cl(`[on_complete_groups] ${completeStageLabel}: message/notify/task eligibility: wasAlreadyComplete=${wasAlreadyComplete}, materiallyChanged=${materiallyChanged} -> ${eligible ? 'ELIGIBLE this save' : 'skipped (nothing changed)'}`);
        if (eligible) {
          changedStageIndices.push(this_stageIndex);
        }
      }

      if (changedStageIndices.length > 0) {
        cl(`Form ${document_id}: stages eligible for completion messages/notifications/tasks this save: ${changedStageIndices.map(i => reactData.formRec.stages[i].stage_name).join(', ')}`);
      }
      else {
        cl(`[on_complete_groups] Form ${document_id}: no changed stages - completion messages/notifications/tasks will not fire; group rules use independent field-change checks.`);
      }

      // Only the highest (most-advanced) changed stage's on_complete_message is sent - see the
      // shape-reference note above. Tasks remain cumulative across the changed stages.
      const highestChangedIndex = changedStageIndices.length > 0 ? Math.max(...changedStageIndices) : -1;
      for (const stage_we_finished of changedStageIndices) {
        const stageDef = reactData.formRec.stages[stage_we_finished];
        if (stageDef.on_complete_message && (stage_we_finished === highestChangedIndex)) {
          await send_stageMessage(stageDef.on_complete_message); // send stage complete message
        }
        if (stageDef.on_complete_notify && (stage_we_finished === highestChangedIndex)) {
          await send_stageNotify(stageDef.on_complete_notify, stageDef.stage_name); // post stage complete notification
        }
        if (stageDef.on_complete_tasks) {
          await createTasksFromTemplates(stageDef.on_complete_tasks);
        }
      }

      // Group completion is independent of the first incomplete stage.
      for (let stageIndex = 0; stageIndex < reactData.formRec.stages.length; stageIndex++) {
        const stageDef = reactData.formRec.stages[stageIndex];
        if (stageDef.on_complete_groups) {
          const stageLabel = `stage #${stageIndex} "${stageDef.stage_name}" on_complete_groups`;
          const stageStatus = groupValidation?.form_stageStatus[stageDef.stage_name];
          const eligible = stageDef.stage_name === 'complete'
            ? groupValidation?.current_formStage === 'complete'
            : stageStatus?.visible_sections > 0 && stageStatus.errors_in_stage === 0;
          if (!eligible) {
            cl(`[on_complete_groups] Skipping ${stageLabel}: visible sections=${stageStatus?.visible_sections || 0}, validation errors=${stageStatus?.errors_in_stage || 0}, overall stage="${groupValidation?.current_formStage}"`);
            continue;
          }
          const firstCompletion = !completedGroupStages.has(stageDef.stage_name);
          cl(`[on_complete_groups] Evaluating ${stageLabel}: firstCompletion=${firstCompletion}; otherwise requires a referenced field change.`);
          applyGroupInstructionsToDispositions(stageDef.on_complete_groups, stageLabel, firstCompletion);
          completedGroupStages.add(stageDef.stage_name);
        }
      }
    }

    //check stage entry
    if (this_stageIndex >= 0) {
      // send message on stage entry
      let messageInstructions_onStageEntry = reactData.formRec.stages[this_stageIndex].on_entry_message;
      if (messageInstructions_onStageEntry) {
        await send_stageMessage(messageInstructions_onStageEntry); // send stage entered message
      }
      // remove and add groups from pertains_to account's group list if any - applied after the
      // finished-stages loop above, so entering the current stage takes "last mention wins"
      // precedence over any conflicting leftover disposition from a stage just exited.
      let groupInstructions_onStageEntry = reactData.formRec.stages[this_stageIndex].on_entry_groups;
      if (groupInstructions_onStageEntry) {
        const entryStageLabel = `stage #${this_stageIndex} "${reactData.formRec.stages[this_stageIndex].stage_name}" on_entry_groups`;
        cl(`[on_complete_groups] Applying ${entryStageLabel}:`);
        applyGroupInstructionsToDispositions(groupInstructions_onStageEntry, entryStageLabel,
          !reactData.docRec?.document_id || reactData.current_formStage !== (reactData.docRec.form_stage || reactData.previous_formStage));
      }
      // lock the form?
      if (reactData.formRec.stages[this_stageIndex].on_entry_lock) { formLocked = true; }
    }

    // Split the resolved per-group dispositions into final add/remove lists - every group_id
    // appears in exactly one (last-mention-wins already resolved exact-ID conflicts).
    // Subtree removals must finish before additions restore selected children and ancestors.
    const pendingGroupRemovals = [];
    const pendingGroupAdditions = [];
    for (const [group_id, disposition] of groupDispositions) {
      (disposition === 'remove' ? pendingGroupRemovals : pendingGroupAdditions).push(group_id);
    }
    if (groupDispositions.size > 0) {
      cl(`[on_complete_groups] Final resolved dispositions for ${reactData.pertains_to}: ${JSON.stringify(Object.fromEntries(groupDispositions))}`);
      cl(`[on_complete_groups] Will call addMember with: ${JSON.stringify(pendingGroupAdditions)}, removeMember with: ${JSON.stringify(pendingGroupRemovals)}`);
    }
    else {
      cl(`[on_complete_groups] No group dispositions resolved this save - addMember/removeMember will not be called.`);
    }


    let response = { goodPut: true };
    let peopleUpdated = false;
    // Reuse post-removal membership state; getPerson may return a pre-removal cached record.
    const personGroups = new Map();
    // save any changes to peopleRec and sessionRec that were indicated to be
    // done with the fields in the form
    if (needsUpdate.peopleRec || reactData.newPerson) {
      await dbClient
        .put({
          Item: reactData.peopleRec[reactData.pertains_to],
          TableName: 'People'
        })
        .promise()
        .catch(error => {
          cl(`Bad put to People. Error is: ${error}`);
          response = { goodPut: false, putError: `Bad put to People. Error is: ${error}` };
        });
      if (response.goodPut) {
        peopleUpdated = true;
      }
    }
    // Apply stage-transition group changes via addMember/removeMember.
    // These run after the saveAs People put so addMember reads the freshest record.
    // addMember/removeMember handle hierarchy, PeopleGroups, and onAdd/onRemove rule firing.
    if (pendingGroupRemovals.length > 0) {
      try {
        await removeMember(reactData.pertains_to, reactData.client_id, pendingGroupRemovals, { includeDescendants: true, _personGroups: personGroups });
      } catch (error) {
        cl('Failed to remove form group memberships:', error);
        const putError = `Unable to remove group memberships: ${error.message || error}`;
        updateReactData({ saveInProcess: false, alert: { severity: 'error', title: 'Unable to save', message: putError } }, true);
        return { goodPut: false, putError };
      }
      cl(`[on_complete_groups] removeMember completed for ${reactData.pertains_to}: ${JSON.stringify(pendingGroupRemovals)}`);
    }
    if (pendingGroupAdditions.length > 0) {
      await addMember(reactData.pertains_to, reactData.client_id, pendingGroupAdditions, { _personGroups: personGroups });
      cl(`[on_complete_groups] addMember completed for ${reactData.pertains_to}: ${JSON.stringify(pendingGroupAdditions)}`);
    }
    if (peopleUpdated || pendingGroupRemovals.length > 0 || pendingGroupAdditions.length > 0) {
      if (personGroups.has(reactData.pertains_to)) {
        reactData.peopleRec[reactData.pertains_to].groups = personGroups.get(reactData.pertains_to);
      }
      syncPersonToSessionCaches({
        state,
        dispatch,
        personRec: reactData.peopleRec[reactData.pertains_to]
      });
    }
    if (needsUpdate.sessionRec) {
      await dbClient
        .put({
          Item: reactData.sessionRec[reactData.pertains_to],
          TableName: 'SessionsV2'
        })
        .promise()
        .catch(error => {
          cl(`Bad put to SessionsV2. Error is: ${error}`);
          response = { goodPut: false, putError: `Bad put to SessionsV2. Error is: ${error}` };
        });
    }

    let docData = {
      client_id: reactData.client_id,
      document_id,
      title: reactData.document_title,
      pertains_to: reactData.pertains_to,
      status: final ? 'complete' : 'in_process',
      form_type: reactData.form_id,
      client_id_form_type: `${reactData.client_id}%%${reactData.form_id}`,
      field_values,
      options: reactData.formRec.options,
      formLocked: formLocked !== undefined ? formLocked : (reactData.docRec?.formLocked || false),
      history: reactData.docRec?.history || [],
      form_stage: reactData.current_formStage,
      group_completed_stages: [...completedGroupStages],
      // Persist print snapshot only during save cycle (never from print-only flows).
      print_snapshot: buildPrintSnapshotPayload()
    };

    const recWritten = await updateDocument({
      docData,
      author: state.session.patient_id,
      isNew: true,
      save_type: final ? 'save_final' : (timeout ? 'on_timeout' : 'in_process'),
    });

    const messageErrors = [];
    // send messages or create new forms as indicated in formRec options upon final save
    if (final && reactData.formRec?.options?.messaging) {
      // conditional based on responses should be allowed here
      // in user lists, user can be a person: person_id, group: group_id, or author: true
      for (let this_instruction of [reactData.formRec?.options?.messaging].flat()) {
        if (this_instruction.hasOwnProperty('status') && this_instruction.status !== docData.status) {
          continue;
        }
        if (this_instruction.hasOwnProperty('send_message')) {
          if (!this_instruction.send_message.subject) {
            this_instruction.send_message.subject = `Form update - status is ${docData.status}`;
          }
          else {
            this_instruction.send_message.subject = await deepResolve(this_instruction.send_message.subject, reactData.peopleRec[reactData.pertains_to]);
          }
          this_instruction.send_message.text = await deepResolve(this_instruction.send_message.text, reactData.peopleRec[reactData.pertains_to]);
          const messageResult = await sendMessage(this_instruction.send_message);
          if (!messageResult.sent) { messageErrors.push(messageResult.error); }
        }
        if (this_instruction.hasOwnProperty('instruction') && (this_instruction.instruction === 'create_form')) {
          await createForm({        // finishing this form issues an instruction to create another form ("teacher recommendation" use case, for example)
            instructions: this_instruction,
            source_doc: document_id,
            doc_location: response.document_id
          });
        }
      }
    }

    // create tasks as indicated in formRec options upon final save
    if (final && reactData.formRec?.options?.tasks) {
      await createTasksFromTemplates(reactData.formRec.options.tasks);
    }

    // apply conditional group assignments as indicated in formRec options upon final save
    // Each rule: { add: [...], remove: [...], require_complete_forms: [...] }
    // require_complete_forms: all listed form_ids must have at least one 'complete' document
    // for pertains_to before the add/remove takes effect.
    if (final && reactData.formRec?.options?.group_assignments) {
      for (const rule of [reactData.formRec.options.group_assignments].flat()) {
        let conditionMet = true;
        if (rule.require_complete_forms && rule.require_complete_forms.length > 0) {
          // Check each required form — query DocumentMaster by person_form-index
          // Skip the current form — it was just saved as 'complete' above and may not
          // yet be visible via an eventually-consistent GSI query.
          for (const required_form_id of rule.require_complete_forms) {
            if (required_form_id === reactData.form_id) { continue; }
            const foundDocs = await dbClient
              .query({
                TableName: 'DocumentMaster',
                IndexName: 'person_form-index',
                KeyConditionExpression: 'pertains_to = :p and form_type = :f',
                FilterExpression: '#s = :complete',
                ExpressionAttributeNames: { '#s': 'status' },
                ExpressionAttributeValues: {
                  ':p': reactData.pertains_to,
                  ':f': required_form_id,
                  ':complete': 'complete'
                }
              })
              .promise()
              .catch(error => {
                cl(`group_assignments: error querying DocumentMaster for ${required_form_id}: ${error}`);
                return null;
              });
            if (!foundDocs || !foundDocs.Items || foundDocs.Items.length === 0) {
              conditionMet = false;
              break;
            }
          }
        }
        if (!conditionMet) { continue; }
        // Use removeMember/addMember so hierarchy, PeopleGroups, and onAdd/onRemove rules all fire.
        if (rule.remove) {
          try {
            await removeMember(reactData.pertains_to, reactData.client_id, [rule.remove].flat(), { includeDescendants: true, _personGroups: personGroups });
          } catch (error) {
            cl('Failed to remove final-save group memberships:', error);
            const putError = `The document was saved, but group memberships could not be removed: ${error.message || error}`;
            updateReactData({ saveInProcess: false, alert: { severity: 'error', title: 'Group update failed', message: putError } }, true);
            return { goodPut: false, putError };
          }
        }
        if (rule.add) {
          await addMember(reactData.pertains_to, reactData.client_id, [rule.add].flat(), { _personGroups: personGroups });
        }
        if (personGroups.has(reactData.pertains_to)) {
          reactData.peopleRec[reactData.pertains_to].groups = personGroups.get(reactData.pertains_to);
        }
        syncPersonToSessionCaches({
          state,
          dispatch,
          personRec: reactData.peopleRec[reactData.pertains_to]
        });
      }
    }

    updateReactData({
      saveInProcess: false,
      document_id,
      docRec: recWritten,
      recWritten: recWritten,
      dataSaved: true,
      formUpdates: 0
    }, true);

    response = Object.assign({}, response, {
      document_status: docData.status,
      status: docData.status,
      document_id: docData.document_id,
      recWritten
    });
    if (messageErrors.length) {
      response.goodPut = false;
      response.putError = `The form was saved, but some messages could not be queued: ${messageErrors.join(' ')}`;
    }
    return response;
  };

  function resolveMessageTokens(text) {
    if (!text) { return text; }
    const person_id = reactData.pertains_to;
    const personRec = reactData.peopleRec?.[person_id] || {};
    const fullName = personRec.display_name || `${personRec.name?.first || ''} ${personRec.name?.last || ''}`.trim();
    return text.replace(/\{\{([^}]+)\}\}/gi, (match, token) => {
      const key = token.trim();
      if (/^user_id$/i.test(key)) { return person_id; }
      if (/^name$/i.test(key)) { return fullName; }
      const hrefMatch = key.match(/^href:(.+)$/i);
      if (hrefMatch) { return `<a href="${hrefMatch[1].trim()}">this link</a>`; }
      const fieldRec = reactData.fields?.[key];
      const valueText = formatValue({
        rawValue: fieldRec?.value,
        type: fieldRec?.type,
        numeric_options: fieldRec?.options
      });
      if (fieldRec) { return String(valueText || fieldRec.value || ''); }
      return match;
    });
  }

  // Returns the subset of a showIf/ignoreIf-gated instruction list (on_complete_message/
  // on_entry_message shape) whose gate currently passes. fieldValueOverrides (optional) lets the
  // gate be evaluated against an explicit value map (e.g. the document's last-saved field_values)
  // instead of live state - used to detect whether a stage's message outcome has changed since
  // the document was last saved.
  const resolveMessageInstructions = (messageInstructionsRaw, fieldValueOverrides) => {
    const instructionList = [messageInstructionsRaw].flat().filter(Boolean);
    return instructionList.filter(this_instruction => {
      const showIgnoreTest = this_instruction.showIf
        ? { show_if: this_instruction.showIf }
        : (this_instruction.ignoreIf ? { ignore_if: this_instruction.ignoreIf } : {});
      return okToShowSection(showIgnoreTest, fieldValueOverrides);
    });
  };

  // Resolves reactData.pertains_to's primary caregiver - the primary_contact on their
  // FamilyGroups record, the same relationship GroupControl.js/tesMailman.mjs call "Primary
  // Caregiver" elsewhere in this app - for use as a 'primary_caregiver' special value alongside
  // the existing 'user'/'pertains_to' values in on_complete_message's recipientList and
  // send_stageNotify's available_to. Reuses an already-loaded familyRec when one happens to be
  // cached for this person (see the family_id/familyRec lazy-load pattern above); otherwise looks
  // it up fresh rather than assume some other code path already populated it by this point.
  const resolvePrimaryCaregiverId = async () => {
    if (reactData.familyRec?.primary_contact?.id) {
      return reactData.familyRec.primary_contact.id;
    }
    const personRec = reactData.peopleRec?.[reactData.pertains_to];
    const familyId = reactData.family_id || personRec?.family_groups?.[0];
    if (!familyId) { return null; }
    const familyRec = await getDb({
      Key: {
        client_id: reactData.client_id,
        composite_key: familyId
      },
      TableName: "FamilyGroups"
    });
    return familyRec?.primary_contact?.id || null;
  };

  async function send_stageMessage(messageInstructions) {
    // showIf/ignoreIf gating already applied by resolveMessageInstructions - only passing
    // instructions reach this point.
    const instructionList = resolveMessageInstructions(messageInstructions);

    for (const this_instruction of instructionList) {
      let final_messageText = '';
      let final_html = '';
      if (this_instruction.template_id) {
        let templateRec = await getDb({
          Key: {
            client_id: reactData.client_id,
            template_id: this_instruction.template_id
          },
          TableName: 'MessageTemplates'
        });
        if (templateRec) {
          // MessageTemplates records use plain_text (string) and template_body (HTML - a string
          // or an array of strings, same join convention as MessageTemplateManager/MessageForm) -
          // message_text/html_text don't exist on a template record (those belong to a delivered
          // PostOffice message, a different record type).
          const rawHtmlBody = Array.isArray(templateRec.template_body) ? templateRec.template_body.join('') : (templateRec.template_body || '');
          final_messageText = await resolveVariables(templateRec.plain_text || '');
          final_html = rawHtmlBody ? await resolveVariables(rawHtmlBody) : final_messageText;
        }
      }
      else if (this_instruction.text) {
        final_messageText = await deepResolve(this_instruction.text, reactData.peopleRec[reactData.pertains_to]);
        final_html = final_messageText;
      }
      let recipientList = [];
      if (this_instruction.recipientList) {
        if (Array.isArray(this_instruction.recipientList)) {
          // person:<id> / group:<id> (same scheme as section audience), plus 'user' (the
          // logged-in operator), 'pertains_to' (this form's subject), and 'primary_caregiver'
          // (this form's subject's primary caregiver, if any) as special values.
          for (const entry of this_instruction.recipientList) {
            if (entry.startsWith('person:')) { recipientList.push(entry.slice(7)); }
            else if (entry.startsWith('group:')) { recipientList.push(`GRP//${entry.slice(6)}`); }
            else if (entry === 'user') { recipientList.push(state.session.user_id); }
            else if (entry === 'pertains_to') { recipientList.push(reactData.pertains_to); }
            else if (entry === 'primary_caregiver') {
              const caregiverId = await resolvePrimaryCaregiverId();
              if (caregiverId) { recipientList.push(caregiverId); }
            }
          }
        }
        else {
          // legacy shape: { people: [...], groups: [...] }
          if (this_instruction.recipientList.people) {
            recipientList = recipientList.concat(this_instruction.recipientList.people);
          }
          if (this_instruction.recipientList.groups) {
            for (const this_group of this_instruction.recipientList.groups) {
              recipientList.push(`GRP//${this_group}`);
            }
          }
        }
      }
      final_messageText = resolveMessageTokens(final_messageText);
      final_html = resolveMessageTokens(final_html);
      await sendMessages({
        client: reactData.client_id,
        author: state.session.user_id,
        person_id: state.session.patient_id,
        messageText: final_messageText,
        htmlText: final_html,
        recipientList: recipientList,
        subject: this_instruction.subject
          ? resolveMessageTokens(await resolveVariables(this_instruction.subject))
          : `A message from ${reactData.peopleRec[reactData.pertains_to].display_name || 'AVA Document Management'}`
      });
    }
  }

  // Posts to the (separate, in-app popup-alert) Notifications engine - see the on_complete_notify
  // shape reference near the stage-exit loop above. showIf/ignoreIf gating is handled by
  // resolveMessageInstructions, same as on_complete_message.
  async function send_stageNotify(notifyInstructions, stage_name) {
    const instructionList = resolveMessageInstructions(notifyInstructions);

    for (const this_instruction of instructionList) {
      let final_text = '';
      if (this_instruction.template_id) {
        let templateRec = await getDb({
          Key: {
            client_id: reactData.client_id,
            template_id: this_instruction.template_id
          },
          TableName: 'MessageTemplates'
        });
        if (templateRec) {
          // template_body may be a string or an array of strings - same join convention as
          // MessageTemplateManager/MessageForm use for this field.
          const rawBody = Array.isArray(templateRec.template_body) ? templateRec.template_body.join('') : (templateRec.template_body || '');
          final_text = await resolveVariables(rawBody);
        }
      }
      else if (this_instruction.text) {
        final_text = await deepResolve(this_instruction.text, reactData.peopleRec[reactData.pertains_to]);
      }
      final_text = resolveMessageTokens(final_text);

      const final_title = this_instruction.title
        ? resolveMessageTokens(await resolveVariables(this_instruction.title))
        : undefined;

      // 'pertains_to'/'user'/'primary_caregiver' are resolved to person:<id> here - same special
      // values as on_complete_message's recipientList - before reaching the Notifications
      // engine's available_to scheme (person:<id>/group:<id>/*all/*admin/*support pass straight
      // through). primary_caregiver is resolved once upfront (rather than inside the .map()
      // below, which is synchronous) only if it's actually present in the list.
      let available_to;
      if (this_instruction.available_to) {
        const availableToList = [this_instruction.available_to].flat();
        const primaryCaregiverId = availableToList.includes('primary_caregiver')
          ? await resolvePrimaryCaregiverId()
          : null;
        available_to = availableToList
          .map(entry => {
            if (entry === 'pertains_to') { return `person:${reactData.pertains_to}`; }
            if (entry === 'user') { return `person:${state.session.user_id}`; }
            if (entry === 'primary_caregiver') { return primaryCaregiverId ? `person:${primaryCaregiverId}` : null; }
            return entry;
          })
          .filter(Boolean);
      }
      else {
        available_to = [`person:${state.session.user_id}`];
      }

      // Deterministic by default so a repeat save for the same stage naturally no-ops (the
      // engine's conditional put rejects a duplicate notification_id) instead of re-notifying -
      // see the shape-reference note above.
      const notification_id = this_instruction.notification_id || `form-${reactData.document_id}-${stage_name}`;

      const notificationRec = {
        notification_id,
        message: final_text,
        ...(final_title ? { title: final_title } : {}),
        available_to,
        ...(this_instruction.options || {})
      };

      await createNotification({ dbClient, state, session: state.session, notificationRec });
    }
  }

  /*
  function update_stageGroups(groupInstructions) {
    let groupList = reactData.peopleRec[reactData.pertains_to].groups || [];
    if (groupInstructions.remove) {
      const removeList = (typeof groupInstructions.remove === 'string')
        ? [groupInstructions.remove]
        : groupInstructions.remove;
      // if i am removing a group that's a parent, you are also removing that group's children. So we need to check for that and remove those as well
      const allGroupstoRemove = getAllChildrenOfGroups(removeList, reactData.groupsRec);
      groupList = groupList.filter(g => !allGroupstoRemove.includes(g));
    }
    if (groupInstructions.add) {
      const addList = (typeof groupInstructions.add === 'string')
        ? [groupInstructions.add]
        : groupInstructions.add;
      // if i am adding a group that's a child, you are also adding that group's parents. So we need to check for that and add those as well
      const allGroupstoAdd = getAllParentsOfGroups(addList, reactData.groupsRec);
      for (const this_group of allGroupstoAdd) {
        if (!groupList.includes(this_group)) {
          groupList.push(this_group);
        }
      }
    }
    return groupList;
  }
  */
  
  // Coarse (occurrence-1) eligibility check for a single on_complete_tasks template - mirrors the
  // skip_if_blank/condition gating inside createTasksFromTemplates below, but as a pure boolean
  // against an explicit fieldValues map. Used only to detect whether a stage's task outcome has
  // changed since the document was last saved, not to actually create tasks.
  const isTaskTemplateEligible = (template, fieldValues) => {
    if (template.skip_if_blank) {
      const skipVal = fieldValues?.[template.skip_if_blank];
      if (!skipVal || String(skipVal).trim() === '') { return false; }
    }
    if (template.condition) {
      const condVal = fieldValues?.[template.condition.field];
      if (String(condVal ?? '').trim() !== String(template.condition.value ?? '').trim()) { return false; }
    }
    return true;
  };

  // Creates tasks from an array of task-template objects (used by on_complete_tasks and options.tasks).
  // Each template: { text, iterate_over?, skip_if_blank?, condition?: { field, value } }
  // All field references use occurrence-1 naming (e.g. med_1_name); iterate_over causes them to
  // be repeated for each active occurrence of that section template, substituting 1→N.
  const createTasksFromTemplates = async (templates) => {
    for (const template of [templates].flat()) {
      const occTemplate = template.iterate_over;
      const maxN = occTemplate
        ? (reactData.activeSectionOccurrences?.[occTemplate] ?? 1)
        : 1;
      for (let n = 1; n <= maxN; n++) {
        // Replace all {{field_1_name}} tokens with {{field_N_name}} for this occurrence
        const applyN = (str) => {
          if (!str || n === 1) { return str; }
          return str.replace(/\{\{([^}]+)\}\}/g, (match, token) => {
            const replaced = token.replace('1', String(n));
            return `{{${replaced === token ? `${token}_occ${n}` : replaced}}}`;
          });
        };
        const applyNtoField = (fieldName) => {
          if (!fieldName || n === 1) { return fieldName; }
          const replaced = fieldName.replace('1', String(n));
          return replaced === fieldName ? `${fieldName}_occ${n}` : replaced;
        };
        // skip_if_blank: skip this occurrence if the anchor field has no value
        const skipField = applyNtoField(template.skip_if_blank);
        if (skipField) {
          const skipRec = reactData.fields?.[skipField];
          const skipVal = skipRec?.valueText ?? skipRec?.value;
          if (!skipVal || String(skipVal).trim() === '') { continue; }
        }
        // condition: skip if the field value doesn't match expected
        if (template.condition) {
          const condField = applyNtoField(template.condition.field);
          const condRec = reactData.fields?.[condField];
          const condVal = condRec?.valueText ?? condRec?.value;
          if (String(condVal ?? '').trim() !== String(template.condition.value ?? '').trim()) { continue; }
        }
        // resolve {{tokens}} then parse the natural-language phrase
        const resolvedText = resolveMessageTokens(applyN(template.text || ''));
        if (!resolvedText?.trim()) { continue; }
        const { description, schedule, start_date } = parseQuickActivity(resolvedText);
        if (!description?.trim()) { continue; }
        await putTask({
          task_id: null,
          client_id: reactData.client_id,
          description,
          status: 'active',
          start_date,
          end_date: '',
          available_to: ['*all'],
          applies_to: [{
            type: 'person',
            id: reactData.pertains_to,
            name: reactData.peopleRec?.[reactData.pertains_to]?.display_name || reactData.pertains_to
          }],
          data_to_collect: [],
          schedule,
          remind_who: [],
          reminders: [],
          streak_rules: [],
          created_by: state.session.user_id,
          source: 'form',
        });
      }
    }
  };

  async function sendMessage(send_instructions) {
    let postTime = new Date().getTime();
    let newMessageThread = `${postTime}.${uuid(6)}`;
    let message_id = `${postTime}.${uuid(6)}.0~CuredMessage`;
    const reply_to = [state.session.person_id];
    let recipient_key = [send_instructions.send_to].flat();
    let PostOfficeRec = {
      Item: {
        thread_id: newMessageThread,
        message_id,
        allowReplyAll: false,
        client_id: reactData.client_id,
        deliver_time: postTime,
        from: state.session.patient_id,
        message_text: resolveMessageTokens(send_instructions.text),
        patient_id: state.session.patient_id,
        preferred_method: null,
        recipient_base: 'list',
        recipient_key,
        subject: resolveMessageTokens(send_instructions.subject) || ``,
        reply_to
      },
      TableName: 'PostOffice'
    };
    if (send_instructions.attach) {
      PostOfficeRec.Item.attachments = [send_instructions.url];
    }
    try {
      await postPostOffice(PostOfficeRec);
      return { sent: true };
    } catch (error) {
      cl(`Error writing to Post Office; error is ${error}`);
      return { sent: false, error: error.message };
    }
  }

  let preset_values = {};
  async function createForm({ instructions, source_doc, doc_location }) {
    //   { 
    //     instruction: 'create_form',
    //     form_id: <form_id>   make a new form of type form_id as wip 
    //     fields: [ {<field>: <value>}, {<field>: {form: <form_field>}}, <field> (as a string - same as {<field> : {form: <field>}})
    //     assign_to: [user, user, (author), (pertains_to)...]  put it on the forms list for this/these people
    //     pertains_to: <specific_user_id>
    //     document_title: (optional) <string>
    //     restricted_access: 'admin_only'
    //     message: {text: <text>, subject: <subject>} 
    //   }, {}, ...]
    /*
    Example: {
      "form_id": "recommendation_response",
      "assign_to": [
        "rsteele"
      ],
      "document_title": "Test Title",
      "fields": [
        {
          "camper_first_name": "%%camper_first_name%% %%camper_last_name%%"
        },
        "camper_last_name",
        "camper_school_grade_2024_2025",
        "teachers_name",
        "teachers_email"
      ],
      "instruction": "create_form",
      "message": {
        "subject": "Test subject goes here",
        "text": "This is the message";
      },
      "pertains_to": "ava-campdemo",
      "restricted_access": "admin_only";
    }
    */

    // prepare data fields
    if (instructions.fields) {
      //  array - each entry is one of these forms: 
      //    object with key = field to set and value is a string {<key>: <value>}, 
      // or object with key = field to set and value is an object as in {<key>: {form: <form_field>}}, 
      // or a string = field name from the source form
      for (let this_field of instructions.fields) {
        if (!isObject(this_field)) {
          if (reactData.fields.hasOwnProperty(this_field)) {
            preset_values[this_field] = reactData.fields[this_field].value;
          }
        }
        else {
          for (const [key, value] of Object.entries(this_field)) {
            if (typeof (value) === 'string') {
              preset_values[key] = await resolveVariables(value);
            }
            else {
              if (reactData.fields.hasOwnProperty(value.form)) {
                preset_values[key] = reactData.fields[value.form].value;
              }
            }
          }
        }
      }
    }
    let newDocumentID = await createDocument({
      docData: {
        client_id: reactData.client_id,
        form_type: instructions.form_id,
        pertains_to: instructions.pertains_to,
        field_values: preset_values
      },
      author: state.session.user_id
    });

    // Send messages as part of creating a new form (optional)
    if (instructions.message) {
      // the message.text and message.subject may contain variables in the form %%field_name%%
      let final_messageText = await resolveVariables(instructions.message.text);
      let jumpTo = window.location.origin;
      for (const this_assignment of instructions.assign_to) {
        let final_html = final_messageText + `<br><br>Please click on <a href=${jumpTo}?document=${newDocumentID}&&docUser=${this_assignment}>this link</a> to respond.`;
        final_messageText += `\r\n\nClick on this link to respond: ${jumpTo}?document=${newDocumentID}&&docUser=${this_assignment}`;
        await sendMessages({
          client: reactData.client_id,
          author: state.session.user_id,
          person_id: state.session.patient_id,
          messageText: final_messageText,
          htmlText: final_html,
          recipientList: this_assignment,
          attachments: doc_location,
          subject: instructions.message.subject
            ? await resolveVariables(instructions.message.subject)
            : `A message from ${reactData.peopleRec[instructions.pertains_to].display_name || 'AVA Document Management'}`
        });
      }
    }

  }

  async function deepResolve(s, o) {
    let a = s.match(/(.*?)%%(.*?)%%(.*)/);
    if (a) {
      do {
        let v = '';
        if (preset_values && preset_values.hasOwnProperty(a[2])) {
          v = preset_values[a[2]];
        }
        else if (reactData.fields.hasOwnProperty(a[2])) {
          v = formatValue({
            rawValue: reactData.fields[a[2]].value,
            type: reactData.fields[a[2]].type,
            numeric_options: reactData.fields[a[2]].options
          });
        }
        else if (o) {
          v = resolve({
            object: o,
            key: a[2].split('.')
          });
        }
        s = `${a[1]}${v}${a[3]}`;
        a = s.match(/(.*?)%%(.*?)%%(.*)/);
      } while (a);
    }
    return s;
  }

  async function resolveVariables(s, o) {
    let a = s.match(/(.*?)%%(.*?)%%(.*)/);
    if (a) {
      do {
        let v = '';
        if (preset_values && preset_values.hasOwnProperty(a[2])) {
          v = preset_values[a[2]];
        }
        else if (reactData.fields.hasOwnProperty(a[2])) {
          if (!reactData.fields[a[2]].value) {
            v = `<${reactData.fields[a[2]]?.prompt?.value || titleCase(a[2].toLowerCase().replace(/[^a-z]/, ' '))}>`;
          }
          else {
            v = formatValue({
              rawValue: reactData.fields[a[2]].value,
              type: reactData.fields[a[2]].type,
              numeric_options: reactData.fields[a[2]].options
            });
          }
        }
        else if (o && o.hasOwnProperty(a[2])) {
          if (!o[a[2]].value) {
            v = `<${o[a[2]]?.prompt?.value || titleCase(a[2].toLowerCase().replace(/[^a-z]/, ' '))}>`;
          }
          else {
            v = formatValue({
              rawValue: o[a[2]].value,
              type: o[a[2]].type,
              numeric_options: o[a[2]].options
            });
          }
        }
        s = `${a[1]}${v}${a[3]}`;
        a = s.match(/(.*?)%%(.*?)%%(.*)/);
      } while (a);
    }
    return s;
  }

  async function initialize() {
    // request can pass in a document_id - in this case, we'll try to pick up the WIP document and continue with it
    // if document_id is not found in DocumentsInProcess, check to see if it is in DocumentsAssigned in which case we will launch a new document
    // if it is also not in DocumentsAssigned, check Documents to see if it is completed.  If found there, offer to display it.
    // If no document_id is sent in, or the document_id wasn't found in the process above, look for a form_id
    // If a form_id is sent in, create a new document from that form
    // Otherwise the call returns an error.

    // mode === 'update': look up the most recent editable document for this person+form before doing anything else
    if (!reactData.document_id && options.mode === 'update' && reactData.form_id && reactData.pertains_to) {
      const gsiResult = await dbClient
        .query({
          TableName: 'DocumentMaster',
          IndexName: 'person_form-index',
          KeyConditionExpression: 'pertains_to = :p and form_type = :f',
          ExpressionAttributeValues: {
            ':p': reactData.pertains_to,
            ':f': reactData.form_id
          }
        })
        .promise()
        .catch(error => {
          cl(`in FormFillB -> initialize (update mode), bad query to DocumentMaster. Error is: ${error}`);
        });

      if (recordExists(gsiResult) && gsiResult.Items.length > 0) {
        let candidates = [...gsiResult.Items].sort((a, b) =>
          (b.document_id || '').localeCompare(a.document_id || '')  // newest first
        );
        // Prefer the most recent document that is still editable
        const editable = candidates.find(d => d.status !== 'complete' && !d.formLocked);
        const chosen = editable || candidates[0];
        // Inject the resolved document_id so the existing lookup path handles it
        updateReactData({ document_id: chosen.document_id }, false);
        reactData.document_id = chosen.document_id;
      }
    }

    if (reactData.document_id) {
      // first, look to see if the referenced document_id is completed.  If it is, show it and leave
      let docRec = await dbClient
        .get({
          Key: {
            document_id: reactData.document_id
          },
          TableName: "DocumentMaster"
        })
        .promise()
        .catch(error => {
          cl(`in FormFillB -> initialize, bad get to DocumentMaster with ${reactData.document_id || '(null)'}. Error is: ${error}`);
        });
      if (recordExists(docRec)) {
        if (docRec.Item.status === 'complete') {
          docRec.Item.form_stage = 'complete';
        };
        const { sections, document_title } = await initializeFromDoc({
          form_id: docRec.Item.form_type,
          pertains_to: docRec.Item.pertains_to,
          preset_values: docRec.Item.field_values,
          documentRec: docRec.Item
        });
        await processAllFieldsForDisplay();
        let setviewOnlyMode = false;
        if (options.mode !== 'update') {
          if (!options.hasOwnProperty('open_complete') || options.open_complete === false) {
            setviewOnlyMode = (docRec.Item.form_stage === 'complete');
          }
        }
        updateReactData({
          previous_formStage: docRec.Item.form_stage || 'default',
          viewOnlyMode: setviewOnlyMode,
          document_title: docRec.Item.title || document_title,
          pertains_to: docRec.Item.pertains_to,
          form_id: docRec.Item.form_type,
          sections,
          docRec: docRec.Item,
          formRec: Object.assign({}, reactData.formRec, { options: docRec.Item.options }),
          stage: 'fill'
        }, true);
        return;
      }
    }
    // if we got here, there was no existing document found with the passed in document_id
    // or no document_id was passed in at all. 
    // we couldn't find an appropriate document to continue with, so we'll start a new one
    const { sections, document_title } = await initializeFromDoc({
      form_id: reactData.form_id,
      pertains_to: reactData.pertains_to,
      documentRec: { field_values: request.initialFieldValues || {} }
    });
    await processAllFieldsForDisplay();
    let nowTime = new Date().getTime();
    const resolved_pertains_to = reactData.pertains_to || state.session.patient_id;
    updateReactData({
      document_id: `${resolved_pertains_to}_${reactData.form_id}_${nowTime}`,
      pertains_to: resolved_pertains_to,
      form_id: reactData.form_id,
      document_title,
      sections,
      stage: 'fill'
    }, true);
    return;
  }

  // Returns true if the test condition matches the given field value.
  // If test.values contains '*', matches any non-blank value.
  const matchesFieldValues = (test, fieldValue) => {
    const testValues = [test.values].flat();
    if (testValues.includes('*')) {
      if (Array.isArray(fieldValue)) { return fieldValue.length > 0; }
      return fieldValue !== null && fieldValue !== undefined && fieldValue !== '';
    }
    if (array_in_array(testValues, [fieldValue].flat())) { return true; }
    // Same true/false vs yes/no mismatch as checkIgnore's matchValues (field-level show_if/
    // ignore_if) - bridge it here too for section-level conditions on a boolean/Yes-No field.
    const fieldValueTokens = [fieldValue].flat().map(booleanLikeToken).filter(t => t !== null);
    if (fieldValueTokens.length > 0) {
      const testTokens = testValues.map(booleanLikeToken).filter(t => t !== null);
      if (fieldValueTokens.some(t => testTokens.includes(t))) { return true; }
    }
    return false;
  };


  const okToShowSection = (this_sectionObj, fieldValueOverrides) => {
    // Shared by show_if/show_ifAll/ignore_ifAll/ignore_if below - a single test can be a plain
    // {field, values} value test, the legacy group-only {pertainsTo_memberOf, memberOf} shape, the
    // session-patient {memberOf} shape, or the newer {currentUser_audience, audience} shape (mixed
    // 'group:<id>' / 'person:<id>' / bare account_class strings, authored via FormBuilder's
    // "Specific people, groups, or account types" section condition). currentUser_audience tests
    // the logged-in operator, NOT the form's pertains_to subject - it's how specific people (e.g.
    // support staff, a group leader) are authorized to view/edit sections of someone else's form.
    // fieldValueOverrides (optional) lets a {field, values} test be evaluated against an explicit
    // value map (e.g. the document's last-saved field_values) instead of live reactData.fields -
    // used to detect whether a stage's on_complete_* conditions changed since the last save.
    // Non-field tests (currentUser_audience/memberOf/pertainsTo_memberOf) have no saved baseline
    // to compare against, so they always evaluate against live state regardless of this override.
    const evaluateSectionTest = (this_test) => {
      if (this_test.hasOwnProperty('currentUser_audience')) {
        return [this_test.audience].flat().some(entry => {
          if (entry.startsWith('group:')) { return (state.user?.groups || []).includes(entry.slice(6)); }
          if (entry.startsWith('person:')) { return state.session.user_id === entry.slice(7); }
          if (entry === 'admin') { return state.user?.account_class && (['master', 'admin'].includes(state.user.account_class)); }
          if (entry === 'support') { return state.user?.account_class && (['master', 'admin', 'support'].includes(state.user.account_class)); }
          return state.user?.account_class === entry;
        });
      }
      if (this_test.hasOwnProperty('pertainsTo_memberOf')) {
        return (reactData.peopleRec[reactData.pertains_to]?.groups || []).some(g => {
          return [this_test.memberOf].flat().includes(g);
        });
      }
      if (this_test.hasOwnProperty('memberOf')) {
        return (state.patient?.groups || []).some(g => {
          return [this_test.memberOf].flat().includes(g);
        });
      }
      const this_value = fieldValueOverrides
        ? fieldValueOverrides[this_test.field]
        : reactData.fields?.[this_test.field]?.value;
      return matchesFieldValues(this_test, this_value);
    };

    if (this_sectionObj.hasOwnProperty('show_if')) {
      return (this_sectionObj.show_if.some(evaluateSectionTest));
    }
    else if (this_sectionObj.hasOwnProperty('show_ifAll') || this_sectionObj.hasOwnProperty('ignore_ifAll')) {
      const testList = this_sectionObj.show_ifAll || this_sectionObj.ignore_ifAll;
      const response = testList.every(evaluateSectionTest);
      if (this_sectionObj.hasOwnProperty('show_ifAll')) {
        return response;
      }
      else { return !response; }
    }
    else if (this_sectionObj.hasOwnProperty('ignore_if')) {
      return !(this_sectionObj.ignore_if.some(evaluateSectionTest));
    }
    else {
      return true;
    }
  };


  const getSectionFieldName = ({ sectionObj, fieldEntry, index }) => {
    if (isObject(fieldEntry)) {
      return (
        fieldEntry.field_name
        || fieldEntry.field_key
        || fieldEntry.form_field
        || fieldEntry.field_id
        || `${sectionObj.section_name}_field_${index}`
      );
    }
    return fieldEntry;
  };

  const getDisplayState = () => {
    const displaySections = [];

    for (const sectionObj of (Array.isArray(reactData.sections) ? reactData.sections : [])) {
      if (!okToShowSection(sectionObj)) {
        continue;
      }
      // Skip inactive occurrences for dynamic sections
      if (sectionObj.occurrence_template && sectionObj.occurrence_number > (reactData.activeSectionOccurrences?.[sectionObj.occurrence_template] ?? 1)) {
        continue;
      }
      const visibleFieldList = makeArray(sectionObj.fields)
        .map((fieldEntry, index) => getSectionFieldName({ sectionObj, fieldEntry, index }))
        .filter((fieldName) => (
          !!fieldName
          && !!reactData.fields?.[fieldName]
          && !reactData.fields[fieldName].ignore
        ));
      if (visibleFieldList.length > 0) {
        displaySections.push(Object.assign({}, sectionObj, { fields: visibleFieldList }));
      }
    }

    if (displaySections.length > 0) {
      return {
        displaySections,
        hasDisplayableContent: true,
      };
    }

    if (reactData.formRec?.noData_section) {
      const noDataSection = reactData.formRec.noData_section;
      const noDataFieldList = makeArray(noDataSection.fields)
        .map((fieldEntry, index) => getSectionFieldName({ sectionObj: noDataSection, fieldEntry, index }))
        .filter((fieldName) => (
          !!fieldName
          && !!reactData.fields?.[fieldName]
          && !reactData.fields[fieldName].ignore
        ));
      return {
        displaySections: [Object.assign({}, noDataSection, { fields: noDataFieldList })],
        hasDisplayableContent: false,
      };
    }

    return {
      displaySections: [],
      hasDisplayableContent: false,
    };
  };

  // **************************
  // Helper function to process all fields for display
  const processAllFieldsForDisplay = async () => {
    if (!reactData.fields || Object.keys(reactData.fields).length === 0) {
      return;
    }

    for (const fieldName in reactData.fields) {
      await processFieldForDisplay(fieldName);
    }
  };

  /********************
   * 
   * Initialize
   * 
   ********************/

  React.useEffect(() => {
    async function goLoad() {
      if (reactData.options.mode === 'printEmpty') {
        const { fields, sections, document_title } = await initializeFromFormDefinition({ form_id: reactData.form_id });
        await printEmptyDocument({
          documentList: [{
            sections,
            fields,
            client_id: reactData.client_id,
            title: document_title
          }]
        });
        onClose();
      }
      else if (['printPDF', 'printFirstPDF', 'printMidPDF', 'printLastPDF'].includes(reactData.options.mode)) {
        await initialize();
        // Hidden auto-print path: render FormFillB content first, then run WYSIWYG print.
        updateReactData({
          stage: 'fill'
        }, true);
        await waitForHiddenPrintRender();
        const printOptions = {};
        if (reactData.options.mode === 'printFirstPDF') {
          printOptions.multiPrint = {
            firstDoc: true,
            lastDoc: false,
            fileName: reactData.options.printBatchFileName,
          };
        }
        else if (reactData.options.mode === 'printMidPDF') {
          printOptions.multiPrint = {
            firstDoc: false,
            lastDoc: false,
            fileName: reactData.options.printBatchFileName,
          };
        }
        else if (reactData.options.mode === 'printLastPDF') {
          printOptions.multiPrint = {
            firstDoc: false,
            lastDoc: true,
            fileName: reactData.options.printBatchFileName,
          };
        }
        await printCurrentForm(printOptions);
        onClose('print', {
          document_id: reactData.document_id,
          document_title: reactData.document_title,
          document_status: 'aborted',
          pertains_to: reactData.pertains_to,
          formLocked: reactData.docRec?.formLocked
        });
      }
      else {
        await initialize();
        if (!reactData.sections) {
          onClose();
        }
        start();  // idle timer
        updateReactData({
          stage: 'fill'
        }, true);
      }
    }
    if (reactData.stage === 'initialize') {
      goLoad();
    }
    return (() => {
    });
  }, [reactData.form_id, reactData.document_id]);  // eslint-disable-line react-hooks/exhaustive-deps

  // **************************
  // Process all fields for display after each render to update all field properties
  React.useEffect(() => {
    async function processAllFields() {
      if (reactData.stage !== 'fill' || !reactData.fields || Object.keys(reactData.fields).length === 0) {
        return;
      }

      const fieldNames = Object.keys(reactData.fields);
      const changedFlags = await Promise.all(fieldNames.map((fieldName) => processFieldForDisplay(fieldName)));
      const hasAnyFieldChanges = changedFlags.some(Boolean);

      if (hasAnyFieldChanges) {
        updateReactData({
          fields: reactData.fields
        }, true);
      }
    }

    processAllFields();
  }, [reactData.stage, reactData.formUpdates, reactData.formRec, reactData.sessionRec, reactData.peopleRec]);  // eslint-disable-line react-hooks/exhaustive-deps

  // **************************

  const { displaySections, hasDisplayableContent } = React.useMemo(() => {
    return getDisplayState();
  }, [forceRedisplay, reactData.formUpdates, reactData.sections, reactData.formRec, reactData.peopleRec, reactData.pertains_to, reactData.stage, state.patient?.groups]);  // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (sectionRenderTimerRef.current) {
      clearTimeout(sectionRenderTimerRef.current);
      sectionRenderTimerRef.current = null;
    }

    const totalSections = displaySections.length;
    if (totalSections === 0) {
      setRenderedSectionCount(0);
      return undefined;
    }

    const initialChunk = Math.min(3, totalSections);
    setRenderedSectionCount(initialChunk);

    if (initialChunk >= totalSections) {
      return undefined;
    }

    const renderNextChunk = () => {
      setRenderedSectionCount((previousCount) => {
        const nextCount = Math.min(previousCount + 3, totalSections);
        if (nextCount < totalSections) {
          sectionRenderTimerRef.current = setTimeout(renderNextChunk, 16);
        }
        return nextCount;
      });
    };

    sectionRenderTimerRef.current = setTimeout(renderNextChunk, 16);

    return () => {
      if (sectionRenderTimerRef.current) {
        clearTimeout(sectionRenderTimerRef.current);
        sectionRenderTimerRef.current = null;
      }
    };
  }, [displaySections.length]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Restore saved signature images into SignatureCanvas after each render batch
  React.useEffect(() => {
    if (reactData.stage !== 'fill' || !reactData.fields) { return; }
    for (const fieldName in reactData.fields) {
      const fieldRec = reactData.fields[fieldName];
      if (fieldRec?.type === 'signature' && fieldRec.value && String(fieldRec.value).startsWith('data:image/')) {
        const sigRefNumber = fieldRec.options?.sigRefNumber ?? 0;
        if (signatureRef[sigRefNumber]?.current && signatureRef[sigRefNumber].current.isEmpty()) {
          signatureRef[sigRefNumber].current.fromDataURL(fieldRec.value);
        }
      }
    }
  }, [renderedSectionCount, reactData.stage]);  // eslint-disable-line react-hooks/exhaustive-deps

  const renderTextLikeField = ({ this_field, occ_index, sectionNdx, fieldNdx }) => {
    const fieldRec = reactData.fields[this_field];
    if (!fieldRec) {
      return null;
    }

    const fieldType = fieldRec.type;
    const isTextType = fieldType === 'text';
    const isNumericValueType = (fieldType === 'number') || (fieldType === 'numeric');
    const isPhoneType = fieldType === 'phone';
    const isEmailType = fieldType === 'email';
    const isIdentityConfirmType = fieldType === 'identity_confirm';
    const isDateSelectType = fieldType === 'date_select';
    const isDateOrTimeType = (fieldType === 'date') || (fieldType === 'date_past') || (fieldType === 'time');
    const isRequiredField = isFieldRequired(fieldRec);
    const isDisabled = fieldRec.options.viewOnly || reactData.viewOnlyMode || reactData.docRec?.formLocked;
    const promptWidth = fieldRec?.prompt?.width;
    const fallbackMinWidth = (isPhoneType || isNumericValueType || isDateSelectType || isDateOrTimeType) ? '20vw' : '60vw';
    const textRows = Number(fieldRec.prompt?.rows || fieldRec.value?.rows || 1);
    const resolvedMinWidth = promptWidth
      ? clampRequestedWidthToContainer(promptWidth, promptWidth)
      : fallbackMinWidth;
    const valueText = (fieldRec && fieldRec.valueText)
      ? (Array.isArray(fieldRec.valueText) ? fieldRec.valueText[occ_index] : fieldRec.valueText)
      : '';
    const rawValue = (fieldRec && fieldRec.value)
      ? (Array.isArray(fieldRec.value) ? fieldRec.value[occ_index] : fieldRec.value)
      : '';
    const effectiveTextForWrap = String(valueText || rawValue || '');
    const hasLongValueText = effectiveTextForWrap.length > 90;
    const shouldAutoWrapText = isTextType && ((textRows > 1) || hasLongValueText);
    const resolvedTextRows = (textRows > 1)
      ? textRows
      : (shouldAutoWrapText ? 2 : undefined);

    const promptText = occ_index > 0 ? '' : normalizePromptMarkup(reconcilePrompt({
      rawValue: fieldRec.prompt?.value,
      this_field,
      includeRequiredMarker: false
    }));
    const helperText = toInlineFieldText(fieldRec.prompt?.helper || '');

    const containerStyle = {
      width: resolvedMinWidth,
      minWidth: clampRequestedWidthToContainer(MIN_FIELD_WIDTH_PX, MIN_FIELD_WIDTH_PX),
      maxWidth: 'calc(100% - 16px)',
      marginTop: '24px',
      marginLeft: '8px',
      marginRight: '8px',
      marginBottom: '8px',
    };

    const sharedProps = {
      id: `field__${this_field}`,
      variant: 'standard',
      size: 'small',
      key: `field__${this_field}__${sectionNdx}__${valueText}`,
      placeholder: helperText || undefined,
      required: isRequiredField,
      disabled: isDisabled,
      error: !!fieldRec.isError,
      helperText: fieldRec.isError ? fieldRec.errorMessage : undefined,
      InputProps: { disableUnderline: true },
      style: {
        width: '100%',
        marginTop: '4px',
      },
      onFocus: () => {}
    };

    const promptLabel = !!promptText && (
      <Typography className={`${classes.selectionFieldLabelInline} ${isRequiredField ? classes.requiredLabel : ''}`}
        style={{ fontSize: `${reactData.user_fontSize}rem` }}>
        <span dangerouslySetInnerHTML={{ __html: adaptHtml(promptText) }} />
        {isRequiredField && <span className={classes.requiredAsterisk}>&nbsp;*</span>}
      </Typography>
    );

    if (isDateSelectType) {
      return (
        <Box
          display='flex'
          flexDirection='column'
          id={`dateBox__${this_field}`}
          key={`datebox__${fieldNdx}__${sectionNdx}_${(fieldRec && fieldRec.value)
            ? fieldRec.value
            : ''}`}
          className={`${classes.selectionFieldBox} ${isRequiredField ? classes.requiredOutline : ''}`}
          style={containerStyle}
        >
          {promptLabel}
          <TextField
            {...sharedProps}
            type='date'
            autoComplete='off'
            inputProps={{ 'data-lpignore': 'true', 'data-form-type': 'other' }}
            min={fieldRec.prompt?.min}
            max={fieldRec.prompt?.max}
            value={(!isEmpty(fieldRec?.valueText))
              ? makeDate(fieldRec.value).input
              : ''
            }
            onChange={async (event) => {
              if (event.target.value) {
                let dObj = makeDate(event.target.value, { noTime: true, noYearCorrection: true });
                if (!dObj.error) {
                  await handleChangeValue({
                    newText: dObj.absolute,
                    newValue: dObj.numeric$,
                    occ_index,
                    prop: this_field,
                    sentenceCase: false
                  });
                }
              }
            }}
            onBlur={() => {}}
          />
        </Box>
      );
    }

    const commonTextField = (
      <TextField
        {...sharedProps}
        multiline={isTextType ? shouldAutoWrapText : undefined}
        minRows={isTextType ? resolvedTextRows : undefined}
        autoComplete='off'
        inputProps={isTextType
          ? {
            'data-lpignore': 'true',
            'data-form-type': 'other',
            style: {
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere'
            }
          }
          : isNumericValueType
            ? {
              'data-lpignore': 'true',
              'data-form-type': 'other',
              inputMode: 'numeric',
              pattern: '[0-9]*'
            }
          : {
            'data-lpignore': 'true',
            'data-form-type': 'other'
          }
        }
        defaultValue={valueText}
        onBlur={async (event) => {
          if (isIdentityConfirmType) {
            const entry = (event.target.value || '').trim().toLowerCase();
            if (!entry) {
              return;
            }
            const displayName = (state.session.user_display_name || '').toLowerCase();
            const lastLogin = (state.session.last_login || '').toLowerCase();
            if (entry === displayName) {
              reactData.fields[this_field].isError = false;
              reactData.fields[this_field].errorMessage = '';
              await handleChangeValue({
                newText: event.target.value.trim(),
                prop: this_field,
                occ_index,
                sentenceCase: false
              });
              return;
            }
            if (lastLogin && entry === lastLogin) {
              reactData.fields[this_field].isError = false;
              reactData.fields[this_field].errorMessage = '';
              await handleChangeValue({
                newText: state.session.user_display_name,
                prop: this_field,
                occ_index,
                sentenceCase: false
              });
              return;
            }
            reactData.fields[this_field].isError = true;
            reactData.fields[this_field].errorMessage = 'Entry does not match your name or password';
            updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true, this_field);
            return;
          }

          if (isTextType || isEmailType) {
            if (isEmailType && event.target.value) {
              const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(event.target.value.trim());
              if (!emailValid) {
                reactData.fields[this_field].isError = true;
                reactData.fields[this_field].errorMessage = 'Please enter a valid email address';
                updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true, this_field);
                return;
              }
              reactData.fields[this_field].isError = false;
              reactData.fields[this_field].errorMessage = '';
            }
            await handleChangeValue({
              newText: event.target.value,
              prop: this_field,
              occ_index,
              sentenceCase: isTextType
            });
            return;
          }

          if (isNumericValueType) {
            const rawEntry = String(event.target.value || '').trim();
            if (!rawEntry) {
              reactData.fields[this_field].isError = false;
              reactData.fields[this_field].errorMessage = '';
              await handleChangeValue({
                newValue: null,
                prop: this_field,
                occ_index,
                sentenceCase: false
              });
              return;
            }

            const digitsOnly = rawEntry.replace(/\D/g, '');
            if (!digitsOnly) {
              reactData.fields[this_field].isError = true;
              reactData.fields[this_field].errorMessage = 'Please enter numbers only';
              updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true);
              return;
            }

            const parsedValue = Number.parseInt(digitsOnly, 10);
            const numericOptions = fieldRec.options || fieldRec.prompt || {};
            const { minValue, maxValue } = resolveNumericDisplayOptions(numericOptions);

            if (Number.isFinite(minValue) && parsedValue < minValue) {
              reactData.fields[this_field].isError = true;
              reactData.fields[this_field].errorMessage = `Value must be at least ${formatNumericDisplayValue({ value: minValue, numeric_options: numericOptions })}`;
              updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true);
              return;
            }

            if (Number.isFinite(maxValue) && parsedValue > maxValue) {
              reactData.fields[this_field].isError = true;
              reactData.fields[this_field].errorMessage = `Value must be ${formatNumericDisplayValue({ value: maxValue, numeric_options: numericOptions })} or less`;
              updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true);
              return;
            }

            reactData.fields[this_field].isError = false;
            reactData.fields[this_field].errorMessage = '';
            await handleChangeValue({
              newValue: parsedValue,
              prop: this_field,
              occ_index,
              sentenceCase: false
            });
            return;
          }

          if (!event.target.value) {
            return;
          }

          if (isPhoneType) {
            let fPhone = formatPhone(event.target.value);
            const phoneDigits = fPhone.replace(/\D/g, '');
            if (phoneDigits.length > 0 && phoneDigits.length < 10) {
              reactData.fields[this_field].isError = true;
              reactData.fields[this_field].errorMessage = 'Phone number must be at least 10 digits';
              updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true);
              return;
            }
            reactData.fields[this_field].isError = false;
            reactData.fields[this_field].errorMessage = '';
            await handleChangeValue({
              newText: fPhone,
              newValue: `+1${phoneDigits}`,
              occ_index,
              prop: this_field,
              sentenceCase: false
            });
            return;
          }

          if (fieldType === 'time') {
            let dObj = makeTime(event.target.value);
            if (!dObj.error) {
              await handleChangeValue({
                newText: dObj.time,
                newValue: dObj.time,
                prop: this_field,
                occ_index,
                sentenceCase: false
              });
            }
            return;
          }

          if (isDateOrTimeType) {
            let dObj = makeDate(event.target.value, {
              noTime: (fieldType === 'date' || fieldType === 'date_past'),
              noYearCorrection: true,
              noFuture: (fieldType === 'date_past')
            });
            if (dObj.error) {
              reactData.fields[this_field].isError = true;
              reactData.fields[this_field].errorMessage = dObj.absolute;
              updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true);
            } else {
              reactData.fields[this_field].isError = false;
              reactData.fields[this_field].errorMessage = '';
              await handleChangeValue({
                newText: dObj.absolute,
                newValue: ((fieldType === 'date' || fieldType === 'date_past')
                  ? dObj.numeric$
                  : dObj.timestamp),
                prop: this_field,
                occ_index,
                sentenceCase: false
              });
            }
          }
        }}
      />
    );

    return (
      <Box
        flexDirection='column'
        key={`Box__${this_field}`}
        className={`${classes.selectionFieldBox} ${isRequiredField ? classes.requiredOutline : ''}`}
        style={containerStyle}
      >
        {promptLabel}
        {commonTextField}
      </Box>
    );
  };

  const disableSaveActions = !hasDisplayableContent;
  const isPreviewMode = reactData.options?.mode === 'preview';

  return (
    <div ref={formContainerRef} id="content-to-export" className="my-form-container">
      <Dialog
        open={(forceRedisplay && (reactData.version > 0)) || true}
        key={`wholeScreen__`}
        onClose={(event, reason) => { if (reason !== 'backdropClick') { handleAbort(); } }}
        classes={{ paper: classes.clientBackground }}
        maxWidth={false}
        BackdropProps={['printPDF', 'printFirstPDF', 'printMidPDF', 'printLastPDF'].includes(reactData.options?.mode)
          ? { style: { visibility: 'hidden' } }
          : undefined}
        PaperProps={{
          className: classes.dialogPaper,
          style: {
            minWidth: `${FORM_PAPER_WIDTH_VW}vw`,
            maxWidth: `${FORM_PAPER_WIDTH_VW}vw`,
            maxHeight: 'calc(100dvh - 32px)',
            ...(['printPDF', 'printFirstPDF', 'printMidPDF', 'printLastPDF'].includes(reactData.options?.mode)
              ? { visibility: 'hidden', pointerEvents: 'none' }
              : {})
          }
        }}
      >
        {isInitializing() &&
          <Box style={{ padding: '40px 32px', minWidth: '40vw' }}>
            <Typography style={AVATextStyle({ size: 1.2, bold: true, margin: { bottom: 2 } })}>
              {loadingMessage}
            </Typography>
            <LinearProgress
              variant={loadingProgress > 0 ? 'determinate' : 'indeterminate'}
              value={loadingProgress}
              style={{ height: 8, borderRadius: 4 }}
            />
          </Box>
        }
        {!isInitializing() &&
          <React.Fragment>
            <div
              ref={printContentRef}
              style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, overflow: 'hidden' }}
            >
              <Box m={2} className={classes.dialogTitleArea} style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                {isPreviewMode &&
                  <Typography style={AVATextStyle({ size: 0.85, bold: true, color: '#b71c1c', margin: { bottom: 0.5 } })}>
                    {'PREVIEW — nothing entered here will be saved'}
                  </Typography>
                }
                <Typography style={AVATextStyle({
                size: isMobile() ? 1.4 : 1.8, bold: true, margin: {
                  bottom: 1,
                  top: 1,
                }
              })}>
                {reactData.document_title}
              </Typography>
            </Box>
            <DialogContent dividers={true} classes={{ dividers: classes.dialogBox }}>
              {displaySections.length > 0
                ? <React.Fragment>
                  {displaySections.slice(0, renderedSectionCount || displaySections.length).map((sectionObj, sectionNdx) => (
                    <div
                      key={`sectionFrag__${sectionObj.section_name}_${sectionNdx}`}
                    >
                      {sectionObj.section_header
                        ? <div
                            key={`section__${sectionObj.section_name}`}
                            className={classes.sectionStickyTitle}
                            style={{
                              ...AVATextStyle({
                                size: 1.3, bold: true, overflow: 'visible', margin: {
                                  bottom: 1,
                                  top: ((sectionNdx === 0) ? 1 : 3),
                                }
                              }),
                              zIndex: 2 + sectionNdx
                            }}
                            dangerouslySetInnerHTML={{ __html: adaptHtml(sectionObj.section_header) }}
                          />
                        : <div
                            key={`section__${sectionObj.section_name}`}
                            className={classes.sectionStickyTitle}
                            style={{
                              ...AVATextStyle({
                                size: 1.3, bold: true, overflow: 'visible', margin: {
                                  bottom: 1,
                                  top: ((sectionNdx === 0) ? 1 : 3),
                                }
                              }),
                              zIndex: 2 + sectionNdx
                            }}
                          >
                            {sectionObj.section_name}
                          </div>
                      }
                      {sectionObj.fields.map((this_field, fieldNdx) => {
                        return (
                          !reactData.fields[this_field].ignore &&
                          <Box
                            key={`fieldFrag__${this_field}_${sectionNdx}`}
                            sx={{
                              border: reactData.fields[this_field].isError ? '2px solid red' : 'none',
                              padding: reactData.fields[this_field].isError ? '8px' : '0px',
                              borderRadius: reactData.fields[this_field].isError ? '30px' : '0px'
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              const fieldRec = reactData.fields[this_field];
                              const fieldKey = fieldRec._field_key || this_field;
                              setFieldDebugSnack({
                                form_id: reactData.form_id,
                                section: sectionObj.section_name,
                                field_name: this_field,
                                field_key: fieldKey !== this_field ? fieldKey : null,
                                sources: (fieldRec._field_sources || []).join(', ') || 'form spec'
                              });
                            }}
                          >
                            {new Array(reactData.fields[this_field].prompt?.occurrences || 1).fill(0).map((a_zero, occ_index) => (
                              <React.Fragment
                                key={`innerFrag__${this_field}_${occ_index}`}
                              >
                                {reactData.fields[this_field].prompt?.newLine && (occ_index === 0) &&
                                  <Typography
                                    key={`section__${sectionObj.section_name}_${reactData.fields[this_field]}-breakRow`}
                                    className={classes.breakRow}
                                  >
                                    {''}
                                  </Typography>
                                }
                                {(['text', 'email', 'phone', 'number', 'numeric', 'date_select', 'date', 'date_past', 'time', 'age', 'identity_confirm'].includes(reactData.fields[this_field].type))
                                  && renderTextLikeField({ this_field, occ_index, sectionNdx, fieldNdx })
                                }
                                {(reactData.fields[this_field].type === 'header') && (occ_index === 0) &&
                                  <Typography
                                    style={AVATextStyle(Object.assign(
                                      {},
                                      {
                                        margin: { top: 1, bottom: 0.5, right: 3 }
                                      },
                                      reactData.fields[this_field].prompt?.style || {}
                                    ))}
                                    dangerouslySetInnerHTML={{
                                      __html: adaptHtml(normalizePromptMarkup(reconcilePrompt({
                                        rawValue: reactData.fields[this_field].prompt?.value,
                                        this_field
                                      })))
                                    }}
                                  />
                                }
                                {(reactData.fields[this_field].type === 'image') &&
                                  <React.Fragment>
                                    <Typography
                                      style={AVATextStyle(Object.assign(
                                        {},
                                        {
                                          size: 0.75,
                                          margin: { top: 2, bottom: 0.5, right: 3 }
                                        },
                                        reactData.fields[this_field].prompt?.style || {}
                                      ))}
                                    >
                                      <span
                                        dangerouslySetInnerHTML={{
                                          __html: adaptHtml(normalizePromptMarkup(reconcilePrompt({
                                            rawValue: reactData.fields[this_field].prompt?.value,
                                            this_field
                                          })))
                                        }}
                                      />
                                    </Typography>
                                    <Box
                                      display='flex'
                                      mb={0}
                                      flexDirection='row'
                                      justifyContent='flex-start'
                                      alignItems='center'
                                      padding={(makeArray(reactData.fields[this_field].valueText).length > 1) ? 1 : 0}
                                    >
                                      {makeArray(reactData.fields[this_field].valueText).map((this_image, imageNdx) => {
                                        const isDisplayableUrl = isDisplayableFileUrl(this_image);
                                        const fileExtension = isDisplayableUrl ? (this_image.split('.').pop() || '').toLowerCase() : '';
                                        const isImage = isDisplayableUrl && ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg'].includes(fileExtension);
                                        const isPDF = isDisplayableUrl && (fileExtension === 'pdf');

                                        return (
                                          <Box
                                            borderRadius={'20px'}
                                            border={1}
                                            marginRight={(makeArray(reactData.fields[this_field].valueText).length > 1) ? 1 : 0}
                                            key={`image_${sectionNdx}_${fieldNdx}_${imageNdx}`}
                                            onClick={() => {
                                              if (isDisplayableUrl) { window.open(this_image, `${fileExtension} File`); }
                                            }}
                                            style={{
                                              minWidth: '150px',
                                              maxWidth: '450px',
                                              minHeight: '150px',
                                              maxHeight: '450px',
                                              display: 'flex',
                                              flexDirection: 'column',
                                              justifyContent: 'center',
                                              alignItems: 'center',
                                              cursor: isDisplayableUrl ? 'pointer' : 'default',
                                              backgroundColor: isImage ? 'transparent' : '#f5f5f5',
                                              overflow: 'hidden'
                                            }}
                                          >
                                            {isImage ? (
                                              <Box
                                                component="img"
                                                alt={`${fileExtension} file`}
                                                src={this_image}
                                                style={{
                                                  width: '100%',
                                                  height: '100%',
                                                  objectFit: 'cover'
                                                }}
                                              />
                                            ) : isPDF ? (
                                              <iframe
                                                src={`${this_image}#toolbar=0&navpanes=0&scrollbar=0`}
                                                title={`PDF ${imageNdx}`}
                                                style={{
                                                  width: '100%',
                                                  height: '100%',
                                                  border: 'none',
                                                  pointerEvents: 'none'
                                                }}
                                              />
                                            ) : isDisplayableUrl ? (
                                              <>
                                                <InsertDriveFileIcon style={{ fontSize: '48px', color: '#666' }} />
                                                <Typography style={{ fontSize: '0.7rem', marginTop: '8px', textAlign: 'center' }}>
                                                  {fileExtension.toUpperCase()}
                                                </Typography>
                                                <Typography style={{ fontSize: '0.6rem', color: '#999', textAlign: 'center' }}>
                                                  Tap to view
                                                </Typography>
                                              </>
                                            ) : (
                                              <>
                                                <InsertDriveFileIcon style={{ fontSize: '48px', color: '#bbb' }} />
                                                <Typography style={{ fontSize: '0.65rem', color: '#999', textAlign: 'center', padding: '0 4px' }}>
                                                  {'Unable to display this file'}
                                                </Typography>
                                              </>
                                            )}
                                          </Box>
                                        );
                                      })}
                                    </Box>
                                  </React.Fragment>
                                }
                                {(['upload', 'profile_photo'].includes(reactData.fields[this_field].type)) &&
                                  <Box
                                    display='flex'
                                    mb={0}
                                    flexDirection='column'
                                    justifyContent='flex-start'
                                    alignItems='flex-start'
                                    style={{
                                      paddingTop: '16px',
                                    }}
                                  >
                                    <Box
                                      display='flex'
                                      mb={0}
                                      flexDirection='column'
                                      justifyContent='flex-start'
                                      alignItems='flex-start'
                                    >
                                      <Typography
                                        style={AVATextStyle(Object.assign(
                                          {},
                                          {
                                            size: 0.75,
                                            margin: { top: 2, bottom: 0.75, right: 3 }
                                          },
                                          reactData.fields[this_field].prompt?.style || {}
                                        ))}
                                      >
                                        <span
                                          dangerouslySetInnerHTML={{
                                            __html: adaptHtml(normalizePromptMarkup(reconcilePrompt({
                                              rawValue: reactData.fields[this_field].prompt?.value,
                                              this_field
                                            })))
                                          }}
                                        />
                                      </Typography>
                                      {!((reactData.fields[this_field].options.viewOnly || reactData.viewOnlyMode || reactData.docRec?.formLocked))
                                        && uploadIcon(this_field, occ_index)
                                      }
                                    </Box>
                                    <Box
                                      display='flex'
                                      mb={0}
                                      flexDirection='row'
                                      justifyContent='center'
                                      alignItems='center'
                                      padding={(makeArray(reactData.fields[this_field].valueText).length > 1) ? 1 : 0}
                                    >
                                      {makeArray(reactData.fields[this_field].valueText).map((this_image, imageNdx) => {
                                        const isDisplayableUrl = isDisplayableFileUrl(this_image);
                                        const fileExtension = isDisplayableUrl ? (this_image.split('.').pop() || '').toLowerCase() : '';
                                        const isImage = isDisplayableUrl && ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg'].includes(fileExtension);
                                        const isPDF = isDisplayableUrl && (fileExtension === 'pdf');

                                        return (
                                          <Box
                                            borderRadius={'20px'}
                                            border={1}
                                            marginRight={(makeArray(reactData.fields[this_field].valueText).length > 1) ? 1 : 0}
                                            key={`image_${sectionNdx}_${fieldNdx}_${imageNdx}`}
                                            onClick={() => {
                                              if (isDisplayableUrl) { window.open(this_image, `${fileExtension} File`); }
                                            }}
                                            style={{
                                              minWidth: '150px',
                                              maxWidth: '450px',
                                              minHeight: '150px',
                                              maxHeight: '450px',
                                              display: 'flex',
                                              flexDirection: 'column',
                                              justifyContent: 'center',
                                              alignItems: 'center',
                                              cursor: isDisplayableUrl ? 'pointer' : 'default',
                                              backgroundColor: isImage ? 'transparent' : '#f5f5f5',
                                              overflow: 'hidden'
                                            }}
                                          >
                                            {isImage ? (
                                              <Box
                                                component="img"
                                                alt={`${fileExtension} file`}
                                                src={this_image}
                                                style={{
                                                  width: '100%',
                                                  height: '100%',
                                                  objectFit: 'cover'
                                                }}
                                              />
                                            ) : isPDF ? (
                                              <iframe
                                                src={`${this_image}#toolbar=0&navpanes=0&scrollbar=0`}
                                                title={`PDF ${imageNdx}`}
                                                style={{
                                                  width: '100%',
                                                  height: '100%',
                                                  border: 'none',
                                                  pointerEvents: 'none'
                                                }}
                                              />
                                            ) : isDisplayableUrl ? (
                                              <>
                                                <InsertDriveFileIcon style={{ fontSize: '48px', color: '#666' }} />
                                                <Typography style={{ fontSize: '0.7rem', marginTop: '8px', textAlign: 'center' }}>
                                                  {fileExtension.toUpperCase()}
                                                </Typography>
                                                <Typography style={{ fontSize: '0.6rem', color: '#999', textAlign: 'center' }}>
                                                  Tap to view
                                                </Typography>
                                              </>
                                            ) : (
                                              <>
                                                <InsertDriveFileIcon style={{ fontSize: '48px', color: '#bbb' }} />
                                                <Typography style={{ fontSize: '0.65rem', color: '#999', textAlign: 'center', padding: '0 4px' }}>
                                                  {'Unable to display this file'}
                                                </Typography>
                                              </>
                                            )}
                                          </Box>
                                        );
                                      })}
                                    </Box>
                                  </Box>
                                }
                                {(reactData.fields[this_field].type.startsWith('select')) &&
                                  <Box
                                    display='flex'
                                    mb={1}
                                    flexDirection='row'
                                    justifyContent='flex-start'
                                    alignItems='center'
                                  >
                                    <AVACheckBoxGroup
                                      prop={this_field}
                                      text={reactData.fields[this_field].selectionObj.selectionList}
                                      withPrompt={(reactData.fields[this_field].type === 'select&text')
                                        ? reactData.fields[this_field].prompt?.other || 'other'
                                        : null
                                      }
                                      column={reactData.fields[this_field].selectionObj.column || false}
                                      multiLine={reactData.fields[this_field].type === 'select_event'}
                                    />
                                  </Box>
                                }
                                {(reactData.fields[this_field].type === 'rating') &&
                                  <Box
                                    display='flex'
                                    mb={1}
                                    flexDirection='row'
                                    justifyContent='flex-start'
                                    alignItems='center'
                                  >
                                    <AVARatingScale prop={this_field} />
                                  </Box>
                                }
                                {(reactData.fields[this_field].type.startsWith('drop')) &&
                                  <Box
                                    display='flex'
                                    mb={0}
                                    flexDirection='row'
                                    justifyContent='flex-start'
                                    alignItems='center'
                                  >
                                    <AVADropDown
                                      prop={this_field}
                                      text={reactData.fields[this_field].selectionObj.selectionList}
                                    />
                                  </Box>
                                }
                                {(reactData.fields[this_field].type === 'family' || reactData.fields[this_field].type === 'family&guests') &&
                                  <Box
                                    display='flex'
                                    mb={1}
                                    flexDirection='row'
                                    justifyContent='flex-start'
                                    alignItems='center'
                                  >
                                    <AVAFamilyCheckBoxGroup
                                      prop={this_field}
                                      familyMembers={reactData.fields[this_field].familyMembers || []}
                                      extraContent={(reactData.fields[this_field].type === 'family&guests') &&
                                        <AVAFamilyGuestLines prop={this_field} />}
                                    />
                                  </Box>
                                }
                                {(reactData.fields[this_field].type === 'html') &&
                                  <Box>
                                    <div
                                      dangerouslySetInnerHTML={{ '__html': adaptHtml(reconcilePrompt({ rawValue: reactData.fields[this_field].value, this_field })) }}
                                    />
                                  </Box>
                                }
                                {(reactData.fields[this_field].type === 'image') &&
                                  <img
                                    className={classes.imageArea}
                                    alt=''
                                    src={reactData.fields[this_field].value}
                                  />
                                }
                                {(reactData.fields[this_field].type === 'url') &&
                                  <a
                                    href={reactData.fields[this_field].value}
                                    style={{ color: 'inherit', textDecoration: 'none' }}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    <Typography
                                      style={AVATextStyle(Object.assign({}, {
                                        size: 0.75,
                                        margin: { top: 2, bottom: 0.5, left: 0.5, right: 3 }
                                      }))}
                                    >
                                      <u>
                                        <span
                                          dangerouslySetInnerHTML={{
                                            __html: adaptHtml(normalizePromptMarkup(reactData.fields[this_field].prompt?.helper || `Tap here for ${reconcilePrompt({
                                              rawValue: reactData.fields[this_field].prompt?.value,
                                              this_field
                                            })}`))
                                          }}
                                        />
                                      </u>
                                    </Typography>
                                  </a>
                                }
                                {(reactData.fields[this_field].type === 'signature') &&
                                  <Box
                                    display='flex'
                                    flexDirection='column'
                                    id={`sigBox__${this_field}`}
                                    key={`sigBox__${this_field}_${sectionNdx}`}
                                    justifyContent='flex-start'
                                    marginTop={2}
                                    marginBottom={2}
                                    alignItems='flex-start'
                                    width='97%'
                                  >
                                    <SignatureCanvas
                                      ref={signatureRef[reactData.fields[this_field].options.sigRefNumber || 0]}
                                      onEnd={() => {
                                        const sigRefNumber = reactData.fields[this_field].options.sigRefNumber || 0;
                                        if (signatureRef[sigRefNumber].current && !signatureRef[sigRefNumber].current.isEmpty()) {
                                          reactData.fields[this_field].value = signatureRef[sigRefNumber].current.getTrimmedCanvas().toDataURL('image/png');
                                          updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true);
                                        }
                                      }}
                                      canvasProps={{
                                        style: {
                                          backgroundColor: 'beige',
                                          width: '75%',
                                          marginLeft: '10px',
                                          marginRight: '10px',
                                          marginTop: '2px',
                                          height: '88px'
                                        }
                                      }}
                                    />
                                    {(occ_index === 0) &&
                                      <Typography
                                        id={`sigBoxText__${this_field}`}
                                        key={`sigBoxText__${this_field}_${sectionNdx}`}
                                        style={AVATextStyle({
                                          lineHeight: 1,
                                          minWidth: '60vw',
                                          maxWidth: `${MAX_FIELD_WIDTH_VW}vw`,
                                          size: 0.75,
                                          margin: { top: 0.5, bottom: 0.5, left: 0.5, right: 3 }
                                        })}
                                      >
                                        <span
                                          dangerouslySetInnerHTML={{
                                            __html: adaptHtml(normalizePromptMarkup(reconcilePrompt({
                                              rawValue: reactData.fields[this_field].prompt?.value,
                                              this_field
                                            })))
                                          }}
                                        />
                                      </Typography>
                                    }
                                    <Box display='flex' mt={0} mb={0} flexWrap='wrap' flexDirection='row' justifyContent='center' alignItems='center'>
                                      {signatureRef[reactData.fields[this_field].options.sigRefNumber || 0].current &&
                                        <Button
                                          className={AVAClass.AVAMicroButton}
                                          style={{ backgroundColor: 'white', color: 'red' }}
                                          size='small'
                                          onClick={() => {
                                            signatureRef[reactData.fields[this_field].options.sigRefNumber || 0].current.clear();
                                            reactData.fields[this_field].value = '';
                                            updateReactData({ formUpdates: ++reactData.formUpdates, fields: reactData.fields }, true);
                                          }}
                                        >
                                          {'Clear'}
                                        </Button>
                                      }
                                    </Box>
                                  </Box>
                                }
                                {(reactData.fields[this_field].type === 'id') &&
                                  (() => {
                                    const isRequiredField = isFieldRequired(reactData.fields[this_field]);
                                    return (
                                      <Box
                                        display='flex'
                                        flexDirection='row'
                                        key={`selectParent-${this_field}_${sectionNdx}`}
                                        id={`selectParent-${this_field}`}
                                        width={clampRequestedWidthToContainer(reactData.fields[this_field].prompt?.width, 200)}
                                        minWidth={clampRequestedWidthToContainer(MIN_FIELD_WIDTH_PX, MIN_FIELD_WIDTH_PX)}
                                        maxWidth={`${MAX_FIELD_WIDTH_VW}vw`}
                                        flexGrow={1}
                                        marginBottom={0}
                                        justifyContent='flex-start'
                                        alignItems='flex-start'
                                      >
                                        <Box
                                          key={`selectBox-${this_field}_${sectionNdx}`}
                                          display='flex' marginLeft={1} flexGrow={1} flexDirection='column'
                                        >
                                          <Select
                                            options={reactData.peopleList[reactData.fields[this_field].choose.ref]}
                                            searchBy={'label'}
                                            dropdownHandle={true}
                                            clearOnSelect={true}
                                            clearOnBlur={true}
                                            disabled={reactData.fields[this_field].options.viewOnly || reactData.viewOnlyMode || reactData.docRec?.formLocked}
                                            key={`selectOptions-${this_field}_${sectionNdx}`}
                                            searchable={true}
                                            create={false}
                                            closeOnClickInput={true}
                                            closeOnSelect={true}
                                            style={{
                                              lineHeight: 1,
                                              fontSize: `${reactData.user_fontSize * (1.05)}rem`,
                                              marginLeft: '-5px',
                                              marginBottom: '-4px',
                                              borderWidth: 0
                                            }}
                                            noDataLabel={`No ${reconcilePrompt({
                                              rawValue: reactData.fields[this_field].prompt?.value,
                                              this_field
                                            })}s match`}
                                            values={(reactData.fields[this_field]) ?
                                              (reactData.fields[this_field].valueText
                                                ? [{ label: reactData.fields[this_field].valueText, value: reactData.fields[this_field].value }]
                                                : (reactData.fields[this_field].valueList
                                                  ? reactData.fields[this_field].valueList.map(this_value => {
                                                    return {
                                                      label: (reactData.peopleList[reactData.fields[this_field].choose.ref].find(this_person => {
                                                        return (this_person.value === this_value);
                                                      })).label,
                                                      value: this_value
                                                    };
                                                  })
                                                  : []
                                                )
                                              ) : []
                                            }
                                            placeholder={``}
                                            onChange={async (values) => {
                                              if (values.length > 0) {
                                                await handleChangeValue({
                                                  newText: values[0].label,
                                                  newValue: values[0].value,
                                                  occ_index,
                                                  prop: this_field,
                                                  sentenceCase: false
                                                });
                                              }
                                            }}
                                          />
                                          {(occ_index === 0) &&
                                            <Box display='flex'
                                              flexDirection='row'
                                              paddingTop={'4px'}
                                              borderTop={1}
                                              key={`selectPromptBox-${this_field}_${sectionNdx}`}
                                            >
                                              <Typography
                                                key={`selectPrompt-${this_field}_${sectionNdx}`}
                                                id={`selectPrompt-${this_field}`}
                                                className={isRequiredField ? classes.requiredLabel : ''}
                                                style={AVATextStyle({
                                                  lineHeight: 1,
                                                  minWidth: '60vw',
                                                  maxWidth: `${MAX_FIELD_WIDTH_VW}vw`,
                                                  size: 0.75,
                                                  opacity: '60%',
                                                  margin: { top: 0.25, bottom: 0.5, left: 0, right: 3 }
                                                })}
                                              >
                                                <span
                                                  dangerouslySetInnerHTML={{
                                                    __html: adaptHtml(normalizePromptMarkup(reconcilePrompt({
                                                      rawValue: reactData.fields[this_field].prompt?.value,
                                                      this_field,
                                                      includeRequiredMarker: false
                                                    })))
                                                  }}
                                                />
                                                {isRequiredField && <span className={classes.requiredAsterisk}>&nbsp;*</span>}
                                              </Typography>
                                            </Box>
                                          }
                                        </Box>
                                      </Box>
                                    );
                                  })()
                                }
                              </React.Fragment>

                            ))}
                          </Box>
                        );
                      })}
                      {sectionObj.occurrence_template && !reactData.viewOnlyMode && !reactData.docRec?.formLocked && (() => {
                        const nextSection = displaySections[sectionNdx + 1];
                        const isLastInGroup = !nextSection || nextSection.occurrence_template !== sectionObj.occurrence_template;
                        const canAddMore = sectionObj.occurrence_number < sectionObj.occurrence_max;
                        const canRemove = isLastInGroup && sectionObj.occurrence_number > 1;
                        if (!isLastInGroup && !canRemove) return null;
                        if (isLastInGroup && !canAddMore && !canRemove) return null;
                        const addMoreLabel = reactData.formRec?.sections?.find(s => s.section_name === sectionObj.occurrence_template)?.add_more_label
                          || `Add another ${sectionObj.occurrence_template.replace(/\s*1\s*/, ' ').trim()}`;
                        return (
                          <Box key={`more_btn__${sectionObj.occurrence_template}`} display='flex' justifyContent='flex-start' marginTop={1} marginBottom={1} marginLeft={1} style={{ gap: '8px' }}>
                            {isLastInGroup && canAddMore && (
                              <Button
                                size='small'
                                className={AVAClass.AVAButton}
                                style={{ color: 'white', backgroundColor: '#1976d2' }}
                                onClick={() => {
                                  updateReactData({
                                    activeSectionOccurrences: Object.assign({}, reactData.activeSectionOccurrences, {
                                      [sectionObj.occurrence_template]: sectionObj.occurrence_number + 1
                                    })
                                  }, true);
                                }}
                              >
                                {`+ ${addMoreLabel}`}
                              </Button>
                            )}
                            {canRemove && (
                              <Button
                                size='small'
                                className={AVAClass.AVAButton}
                                style={{ color: 'white', backgroundColor: '#b71c1c' }}
                                onClick={() => {
                                  // Clear field values for this occurrence before removing it
                                  const fieldsToReset = sectionObj.fields;
                                  for (const fieldName of fieldsToReset) {
                                    if (reactData.fields[fieldName]) {
                                      reactData.fields[fieldName].value = null;
                                      reactData.fields[fieldName].valueText = null;
                                    }
                                  }
                                  updateReactData({
                                    fields: reactData.fields,
                                    activeSectionOccurrences: Object.assign({}, reactData.activeSectionOccurrences, {
                                      [sectionObj.occurrence_template]: sectionObj.occurrence_number - 1
                                    })
                                  }, true);
                                }}
                              >
                                {'- Remove'}
                              </Button>
                            )}
                          </Box>
                        );
                      })()}
                    </div>
                  ))}
                  <Box aria-hidden='true' style={{ height: '16px' }} />
                </React.Fragment>
                :
                <Typography style={AVATextStyle({ size: 0.9, margin: { top: 1, bottom: 1, left: 0.5, right: 3 } })}>
                  No data available for this form.
                </Typography>
              }
            </DialogContent>
            </div>
            <Box
              className={classes.dialogFooter}
              display='flex'
              flexDirection='row'
              alignItems={'center'}
              marginTop={'16px'}
              marginBottom={'16px'}
              justifyContent={'space-around'}
            >
              <Button
                className={AVAClass.AVAButton}
                style={{ backgroundColor: 'red', color: 'white' }}
                size='small'
                onClick={() => {
                  if (disableSaveActions) {
                    leaveFormNow();
                  }
                  else {
                    updateReactData({
                      stage: 'exit'
                    }, true);
                  }
                }}
              >
                {'Exit'}
              </Button>
              {!disableSaveActions &&
                <Box display='flex' flexDirection='row' justifyContent='flex-end' alignItems='center'>
                  {!isPreviewMode && reactData.administrative_account && !reactData.clientSampleMode && !reactData.formRec.upload_only && !reactData.viewOnlyMode &&
                    <Button
                      onClick={handleToggleLock}
                      className={AVAClass.AVAButton}
                      style={{
                        color: reactData.docRec?.formLocked ? 'green' : 'red',
                        borderColor: reactData.docRec?.formLocked ? 'green' : 'red',
                        borderWidth: 2,
                        borderStyle: 'solid',
                      }}
                      size='small'
                      startIcon={reactData.docRec?.formLocked ? <LockOpenIcon /> : <LockIcon />}
                    >
                      {reactData.docRec?.formLocked ? 'Unlock' : 'Lock/Save'}
                    </Button>
                  }
                  {!isPreviewMode && !reactData.formRec?.options?.noSaveContinue && !reactData.clientSampleMode && !reactData.formRec.upload_only && !reactData.viewOnlyMode && !reactData.docRec?.formLocked &&
                    <Button
                      onClick={async () => {
                        const document_id = reactData.document_id || `${state.session.patient_id}_${reactData.form_id}_${new Date().getTime()}`;
                        const saveResponse = await handleSave({
                          document_id,
                          final: false
                        });
                        if (saveResponse?.goodPut) {
                          updateReactData({
                            alert: {
                              severity: 'success',
                              title: 'Saved',
                              message: 'Your form has been saved.'
                            }
                          }, true);
                        }
                      }}
                      className={AVAClass.AVAButton}
                      style={{ backgroundColor: 'lightcyan', color: 'black' }}
                      size='small'
                    >
                      {isMobile() ? 'Save' : 'Save/Continue'}
                    </Button>
                  }
                  {!isPreviewMode && !reactData.clientSampleMode && !reactData.formRec.upload_only && !reactData.viewOnlyMode && !reactData.docRec?.formLocked &&
                    <Button
                      onClick={async () => {
                        await handleReview();
                      }}
                      className={AVAClass.AVAButton}
                      style={{ backgroundColor: 'green', color: 'white' }}
                      size='small'
                    >
                      {'Finish'}
                    </Button>
                  }
                  {false && !reactData.formRec.upload_only && !reactData.viewOnlyMode && !reactData.docRec?.formLocked &&
                    <PrintIcon
                      classes={{ root: classes.rowButton }}
                      size='medium'
                      aria-label="penciladd_icon"
                      onClick={async () => {
                        generateHtmlOutput();
                        // await printWIP({ document_id: reactData.document_id });
                      }}
                      edge="start"
                    />
                  }
                  {!isPreviewMode && !reactData.formRec.upload_only &&
                    <Button
                      onClick={async () => {
                        await printCurrentForm();
                      }}
                      className={AVAClass.AVAButton}
                      style={{ backgroundColor: 'lightblue', color: 'black' }}
                      size='small'
                      startIcon={<PrintIcon />}
                    >
                      {'Print'}
                    </Button>
                  }
                </Box>
              }
            </Box>
          </React.Fragment >
        }
        {
          (reactData.stage === 'upload') &&
          <AVAUploadFile
            options={{
              buttonText: ['Choose', 'Save & Continue'],
              title: [reactData.document_title, 'Tap "Choose a File" to select the content to upload'],
              oneOnly: reactData.hasOwnProperty('oneOnly') ? reactData.oneOnly : true,
            }}
            onCancel={() => {
              updateReactData({
                stage: 'fill'
              }, true);
            }}
            onLoad={async (response) => {
              let docTitle = reactData.document_title;
              const docRec = await updateDocument({
                docData: Object.assign({},
                  reactData.docRec,
                  {
                    document_id: reactData.document_id,
                    form_type: reactData.form_id,
                    pertains_to: reactData.pertains_to,
                    client_id: reactData.client_id,
                    title: docTitle
                  }
                ),
                author: state.session.user_id,
                save_type: 'uploaded',
                url: response[0].fLoc
              });
              if (!docRec) {
                updateReactData({
                  stage: 'fill'
                }, true);
              }
              else {
                onClose('docAdded',
                  {
                    document_id: reactData.document_id,
                    document_title: reactData.document_title,
                    document_status: 'uploaded',
                    location: response[0],
                    pertains_to: reactData.pertains_to,
                    recWritten: docRec,
                    nextAction: (reactData.formRec?.options?.onFinish
                      ? makeNextAction({ instruction: reactData.formRec?.options?.onFinish })
                      : null
                    ),
                    formLocked: reactData.docRec?.formLocked
                  }
                );
              };
            }}
          />
        }
        {
          (reactData.stage === 'uploadField') &&
          <AVAUploadFile
            options={{
              buttonText: ['Choose', 'Save & Continue'],
              title: [reactData.field_title],
              oneOnly: reactData.hasOwnProperty('oneOnly') ? reactData.oneOnly : true,
              accept: reactData.upload_data?.accept || undefined,
              prevSelected: ((makeArray(reactData.fields[reactData.upload_data.prop].valueText).length > 0)
                ? makeArray(reactData.fields[reactData.upload_data.prop].valueText).map(fLoc => {
                  let [fName, fType] = fLoc.split('/').pop().split('.');
                  return { fName, fLoc, fType, Key: fName, Location: fLoc };
                })
                : null
              )
            }}
            onCancel={() => {
              updateReactData({
                stage: 'fill'
              }, true);
            }}
            onLoad={async (response) => {
              await handleChangeValue({
                newValue: ((reactData.hasOwnProperty('oneOnly') && !reactData.oneOnly && (response.length > 1))
                  ? response.map(r => { return r.fLoc; })
                  : response[0].fLoc
                ),
                prop: reactData.upload_data.prop,
                occ_index: reactData.upload_data.occ_index,
                reactUpdObj: {
                  stage: 'fill'
                }
              });
            }}
          />
        }
        {(reactData.stage === 'confirmLock') &&
          <AVAConfirm
            promptText={reactData.messageList}
            cancelText={'No, go back'}
            confirmText={'Yes, lock anyway'}
            onCancel={() => {
              updateReactData({
                stage: 'fill'
              }, true);
            }}
            onConfirm={async () => {
              const updatedDocRec = Object.assign({}, reactData.docRec, { formLocked: true });
              updateReactData({ docRec: updatedDocRec }, false);
              try {
                await handleSave({
                  document_id: reactData.document_id,
                  final: true,
                  formLocked: true
                });
                onClose('complete', {
                  document_id: reactData.document_id,
                  document_title: reactData.document_title,
                  document_status: 'complete',
                  pertains_to: reactData.pertains_to,
                  formLocked: true
                });
              } catch (error) {
                cl('Error locking form with warnings:', error);
              }
            }}
          />
        }
        {(reactData.stage === 'confirm') &&
          <AVAConfirm
            promptText={reactData.messageList}
            cancelText={'Go back'}
            // if there were errors that this user is responsible for, we would not have gotten this far
            // number_of_errorsOnForm > 0 means there are errors on the form, but none of the errors are in a stage that this user has access to
            // this used to imply "pending" status, but that has been removed in favor of "in_process"
            confirmText={(reactData.number_of_errorsOnForm ? '*none*' : 'Complete')}
            onCancel={() => {
              updateReactData({
                stage: 'fill'
              }, true);
            }}
            onConfirm={async () => {
              let response = await handleSave({
                document_id: reactData.document_id,
                final: true,
                pending: !!reactData.number_of_errorsOnForm
              });
              if (!response.goodPut) {
                updateReactData({
                  stage: 'error',
                  errorMessage: makeArray(response.putError)
                }, true);
              }
              else {
                onClose('docAdded',
                  {
                    document_id: reactData.document_id,
                    document_title: reactData.document_title,
                    document_status: response.status,
                    location: response.location,
                    pertains_to: reactData.pertains_to,
                    recWritten: Object.assign({}, response.recWritten, reactData.peopleRec[reactData.pertains_to]),
                    nextAction: (reactData.formRec?.options?.onFinish
                      ? makeNextAction({ instruction: reactData.formRec?.options?.onFinish })
                      : null
                    ),
                    formLocked: reactData.docRec?.formLocked
                  }
                );
              }
            }}
          />
        }
        {
          (reactData.stage === 'exit') &&
          <AVAConfirm
            promptText={[`${valuesChanged() ? 'Warning! You have unsaved changes!  ' : ''}Are you sure you want to exit?`]}
            cancelText={`No, keep going`}
            confirmText={`Yes, exit`}
            onCancel={() => {
              updateReactData({
                stage: 'fill'
              }, true);
            }}
            onConfirm={async () => {
              leaveFormNow();
            }}
            allowCancel={true}
          />
        }
        {
          (reactData.stage === 'error') &&
          <AVAConfirm
            promptText={['Error', 'Something went wrong', ...reactData.errorMessage]}
            cancelText={'Try again'}
            confirmText={'*none*'}
            onCancel={() => {
              updateReactData({
                stage: 'fill'
              }, true);
            }}
          />
        }
        {
          clearNotice &&
          <Snackbar open={!!clearNotice} autoHideDuration={6000} onClose={() => setClearNotice('')}>
            <Alert severity='info' onClose={() => setClearNotice('')}>{clearNotice}</Alert>
          </Snackbar>
        }
        {
          fieldDebugSnack &&
          <Snackbar
            open={!!fieldDebugSnack}
            key={'fieldDebug_snackbar'}
            autoHideDuration={8000}
            onClose={() => setFieldDebugSnack(null)}
            anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
          >
            <Alert
              severity='info'
              variant='filled'
              key={'fieldDebug_alert'}
              style={{ borderRadius: '12px' }}
              onClose={() => setFieldDebugSnack(null)}
            >
              <AlertTitle>Field Info</AlertTitle>
              <Typography style={{ fontSize: '0.85rem' }}>{'form_id: ' + fieldDebugSnack.form_id}</Typography>
              <Typography style={{ fontSize: '0.85rem' }}>{'section: ' + fieldDebugSnack.section}</Typography>
              <Typography style={{ fontSize: '0.85rem' }}>{'field_name: ' + fieldDebugSnack.field_name}</Typography>
              {fieldDebugSnack.field_key &&
                <Typography style={{ fontSize: '0.85rem' }}>{'field_key: ' + fieldDebugSnack.field_key}</Typography>
              }
              <Typography style={{ fontSize: '0.85rem' }}>{'source(s): ' + fieldDebugSnack.sources}</Typography>
            </Alert>
          </Snackbar>
        }
        {
          reactData.alert &&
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
      </Dialog >
    </div>
  );

};
