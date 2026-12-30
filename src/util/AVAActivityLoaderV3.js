
import { getObservationOptions, getObservationItems, makeObservationList, getActivity } from '../util/AVAObservations';
import { getMemberList, prepareTargets } from '../util/AVAGroups';
import { recordExists, isObject, resolveVariables, makeArray, dbClient, deepCopy, makeObj } from '../util/AVAUtilities';
import { capturedDateExpression, capturedDateExpressions, resolveCapturedDate } from './AVACapturedDate';

let sessionState;
let checkbox = true;
let ignore = false;
let required = false;
let rowTestArray = [];
let multiColumn = false;
let displayBold = false;
let displayStyle = false;
let displayItalic = false;
let doneWithTopBox = false;
const defaultCheckedWords = ['checked', 'on', 'selected', 'true', 'always'];

export async function getActivityDetail(pActRec, state, capturedDates = {}, options = {}) {
  sessionState = state;
  if (pActRec.preLoad_code) {
    let preLoaded = await dbClient
      .get({
        Key: {
          client_id: sessionState.session.client_id,
          preLoad_key: pActRec.preLoad_code
        },
        TableName: "PreLoads",
      })
      .promise()
      .catch(error => {
        console.log({ 'Bad get on PreLoads - caught error is': error });
      });
    if (recordExists(preLoaded)) {
      return preLoaded.Item.preLoad_data;
    }
  }
  // Pre-fetch the activity record when only activity_code is provided so that
  // prepareDefaults can see default_value (and so makeObservationList avoids a second fetch).
  let actRec = pActRec.activity_rec;
  if (!actRec && pActRec.activity_code) {
    actRec = await getActivity(sessionState.session.client_id, pActRec.activity_code);
  }
  const sourceActivity = deepCopy(actRec || pActRec);
  const dateExpressions = capturedDateExpressions(sourceActivity.default_value);
  let [global_default_value, global_default_object] = await prepareDefaults(actRec || pActRec, capturedDates, options);
  let resolvedActivity = await makeObservationList(actRec || pActRec.activity_code, sessionState.session, global_default_object, { clean: true, throwOnError: options.throwOnError });
  if (pActRec.activity_name) {
    resolvedActivity.activityRec.name = await resolveVariables(pActRec.activity_name, sessionState.session);
  }
  resolvedActivity.activityRec.default_value = global_default_value;
  resolvedActivity.activityRec.default_object = global_default_object;
  if (dateExpressions.length) {
    resolvedActivity.activityRec.capturedDateSource = sourceActivity;
    resolvedActivity.activityRec.capturedDateExpressions = dateExpressions;
  }
  return resolvedActivity;
};

export async function prepareDefaults(fact, capturedDates = {}, options = {}) {
  let excludeList = ['reservation', 'play_video'];
  let returnArray = [];
  let returnObject = {};
  if (!fact.default_value) { return [returnArray, returnObject]; }
  if (excludeList.includes(fact.activity_rec?.type) || excludeList.includes(fact.type)) {
    return [fact.default_value, { default: fact.default_value }];
  }
  if (fact.activity_rec?.type === 'make_message') {

  }

  // check for default values in the person's record
  if (sessionState.patient.hasOwnProperty('defaultValues')) {
    let pDefaults = sessionState.patient.defaultValues;
    for (let key in pDefaults) {
      returnArray.push(`private~${key}=${pDefaults[key]}`);
    }
  }
  // now pull in default values associated with this specific function call
  let defaultValues = {};
  if (isObject(fact.default_value)) {
    defaultValues = Object.assign({}, fact.default_value);
  }
  else {
    // old style is a string of key/value pairs (in the form key=value) separated by " ~ "
    let dArray = makeArray(fact.default_value, /\s*~|~\s*/g);
    dArray.forEach((d, x) => {
      console.log(d);
      if (isObject(d)) {
        Object.assign(defaultValues, d);
      }
      else if (d.includes('=')) {
        let dO = d.split('=');
        defaultValues[dO[0]] = dO[1];
      }
      else {
        // a value may not be in the form key=value; in this case, just use value
        defaultValues[`_key_${x}`] = d;
      }
    });
  }
  for (let dField in defaultValues) {
    let dValue = await resolveDefaults(fact, dField, defaultValues[dField], capturedDates, options);
    // we're returning an array and an object, they are duplicates of one another and consumed as needed by their targets
    // each entry is a default value which could be:
    //     a string alone (as in "myDefault")
    //     a string with some field name (as in "requestType=myDefault")
    //     an object (as in {requestType: myDefault, peopleList: [person1, person2, ...], ...})
    let rKey;
    let k = dField.match(/_key_(.*)/);
    if (k) {          // if no field name was specified
      rKey = `d${k[1]}`;
    }
    else {
      rKey = (dField.split('.')).pop();
    }
    returnObject[rKey] = dValue;
    if (typeof dValue !== 'string') {
      returnArray.push({ [rKey]: dValue });
    }
    else {
      returnArray.push(`${k ? '' : (rKey + '=')}${dValue}`);
    }
  }
  return [returnArray, returnObject];
}

export async function resolveDefaults(fact, this_key, this_value, capturedDates = {}, options = {}) {
  const capturedDate = capturedDateExpression(this_value);
  if (capturedDate) {
    return await resolveCapturedDate(capturedDate, capturedDates, sessionState.session);
  }
  if (typeof (this_value) !== 'string') {
    let workObj = deepCopy(this_value);
    for (let aKey in workObj) {
      workObj[aKey] = await resolveDefaults(fact, aKey, workObj[aKey], capturedDates, options);
    }
    workObj = await specialCases(this_key, workObj);
    return workObj;
  }
  let a = this_value.split('.');
  // if there are two or more "." in the value, use the value itself 
  if (a.length > 2) {
    return this_value;
  }
  let dValue = await resolveVariables(a.pop(), sessionState.session, { ignoreArrayCheck: true });
  // if anything remains in array a (after the pop above), the value was in the form instruction=value
  // we'll act as per that instruction here
  if (a.length > 0) {
    dValue = await specialCases(a[0], dValue);
  }
  return dValue;

  async function specialCases(key, dValue) {
    switch (key) {
      case 'people': {
        let factClient;
        if (fact.activity_rec.client_id) { factClient = fact.activity_rec.client_id; }
        else if (fact.activity_code.includes('//')) { factClient = fact.activity_code.split('//')[0]; }
        else { factClient = sessionState.client_id; }
        dValue = await getMemberList(makeArray(dValue, ','), factClient, { sort: true, shortList: true });
        break;
      }
      case 'person': {
        if (dValue === 'patientRec') {
          dValue = sessionState.patient;
        }
        else if (dValue === 'userRec') {
          dValue = sessionState.user;
        }
        else {
          dValue = {
            'peopleList': [sessionState.patient]
          };
        }
        break;
      }
      case 'select': {
        if (dValue === 'accessList') {
          dValue = {
            'selectionList': sessionState.accessList[sessionState.session.client_id].shortList
          };
        }
        else if (sessionState.patients) {
          dValue = sessionState.patients;
        }
        else {
          let targetObj = await prepareTargets(sessionState.session.patient_id, sessionState.session.client_id, { includeGroups: true });
          dValue = targetObj.responsibleList.sort();
        }
        break;
      }
      case 'events': {
        if (!sessionState.hasOwnProperty('calendar')) {
          return { loadError: true };
        }
        else {
          dValue = deepCopy(sessionState.calendar);
        }
        break;
      }
      case 'activities': {
        // activities dValue is an object with
        //     global_defaults - pass to every column
        //     column_list - an array with info about each column to return
        //          response entries will be resolved activities (with observation records prepared as per the instructions in the array element)
        //          each element is an object with
        //              activity_id - optional; if missing use the activity_id that this is a part of
        //              column_defaults - add these to the global defaults when resolving and handling the activity
        let responseArray = [];
        let global_defaults = dValue.global_defaults;
        if (!dValue.hasOwnProperty('column_list') || (dValue.column_list.length === 0)) {
          let column_defaults = Object.assign({}, global_defaults);
          let column_object = deepCopy(await makeObservationList(fact.activity_code, sessionState.session, column_defaults, { clean: true, throwOnError: options.throwOnError }));
          column_object.column_defaults = column_defaults;
          responseArray.push(column_object);
        }
        else {
          for (let m = 0; m < dValue.column_list.length; m++) {
            let column_defaults = Object.assign({}, global_defaults, dValue.column_list[m].column_defaults);
            let column_object = deepCopy(await makeObservationList(dValue.column_list[m].activity_id, sessionState.session, column_defaults, { clean: true, throwOnError: options.throwOnError }));
            column_object.column_defaults = column_defaults;
            responseArray.push(column_object);
          }
        }
        dValue = responseArray;
        break;
      }
      default: {
        if (key && (typeof (dValue) === 'string') && (key !== 'default')) {
          dValue = `${key}.${dValue}`;
        }
      }
    }
    return dValue;
  }
}

export async function buildDisplayRows(listValues, defaults, qualifiers, rowSources = [], session) {
  // Reset module-level state so successive calls start clean
  checkbox = true;
  ignore = false;
  required = false;
  rowTestArray = [];
  multiColumn = false;
  displayBold = false;
  displayStyle = false;
  displayItalic = false;
  doneWithTopBox = false;

  let displayRowList = [];
  for (let vIndex = 0; vIndex < listValues.length; vIndex++) {
    // All rows are evaluated as follows "<instruction[0]>~<instruction[1]>:<instruction[2]>"
    // OR... "<instruction[0]>~~<instruction[1]>" (instruction[0] expected to be null/blank in this case)
    let oValueObject = {};
    let t = listValues[vIndex].split(/={|}/);
    if (t.length > 1) {
      oValueObject = makeObj(t[1]);
      listValues[vIndex] = listValues[vIndex].replace(`{${t[1]}}`, '<OBJ>');
    }
    let instruction = listValues[vIndex].split(/[~:]+/);
    // console.log(instruction);

    // This checks for rows that contain "~[<oControl>=<oValue on/off>]"
    let observationDefaultValue = '';
    let last_instruction = instruction[instruction.length - 1];
    if (last_instruction.charAt(0) === '[') {
      let [, oControl, oValue] = last_instruction.split(/[=[\]]+/);
      switch (oControl) {
        case 'checkbox': {    // checkbox default state is true; this allows you to toggle it off/on
          checkbox = (oValue.toLowerCase() === 'on');
          break;
        }
        case 'display_if': 
        case 'displayif': 
        case 'displayIF': { 
          rowTestArray.push({ test: oValue, type: 'display' });
          break;
        }
        case 'ignore_if':
        case 'ignoreif':
        case 'ignoreIF': {
          rowTestArray.push({ test: oValue, type: 'ignore' });
          break;
        }
        case 'end_if':
        case 'endif':
        case 'endIF': {
          rowTestArray.pop();
          break;
        }
        case 'noOp': {
          doneWithTopBox = true;
          break;
        }
        case 'display': {
          ignore = (oValue.toLowerCase() === 'off');
          break;
        }
        case 'multiColumn': {
          multiColumn = (oValue.toLowerCase() === 'on');
          break;
        }
        case 'required': {
          required = (oValue.toLowerCase() === 'on');
          break;
        }
        case 'bold': {
          displayBold = (oValue.toLowerCase() === 'on');
          break;
        }
        case 'style': {
          if (oValue.toLowerCase() === 'off') {
            displayStyle = false;
          }
          else if (oValue === '<OBJ>') {
            displayStyle = oValueObject;
          }
          else {
            displayStyle = oValue;
          }
          break;
        }
        case 'italics':
        case 'italic': {
          displayItalic = (oValue.toLowerCase() === 'on');
          break;
        }
        case 'default': {
          observationDefaultValue = oValue;
          break;
        }
        default: { }
      }
      instruction.pop();
      if ((instruction.length === 0) || ((instruction.length === 1) && !instruction[0])) { continue; }
    }

    if (ignore) { continue; }

    if ((vIndex !== 0) && (checkbox || (!instruction[0] && !instruction[2]))) {
      // this is either a checkbox or a header
      doneWithTopBox = true;
    }

    // This handles any row without a leading "~"
    // These are checkboxes UNLESS a previous [checkbox=off] instruction is still in effect
    if (instruction[0]) {
      let docRows;
      let rObj = {
        sourceId: rowSources[vIndex],
        checkbox,
        isChecked: false,
        noUpdate: false,
        required,
        rowTest: deepCopy(rowTestArray),
        multiColumn,
        text: instruction[0],
        observationKey: getKey(instruction[0]),
        desc: getQualifier(instruction[0], 'description'),
        fee: getQualifier(instruction[0], 'fee'),
        input: false,
        bold: displayBold,
        style: displayStyle,
        italic: displayItalic
      };
      if (vIndex !== 0 && !doneWithTopBox) {
      }
      else {
        // default the checkbox to checked if either:
        //   a previous instruction set the default for all checkboxes to ON (~[default=checked]), OR
        //   a passed in default for this item instructs AVA to set the checkbox ON
        if ((defaults.hasOwnProperty(instruction[0]) && defaultCheckedWords.includes(defaults[instruction[0]])) // this item is checked off by default
          || (defaultCheckedWords.includes(observationDefaultValue))) {  // this item is checked off because this instruction had a modifier such as [default=checked]
          // [rObj.qualSelections, rObj.qualData, docRows] = await buildQualifiers(rObj.observationKey);  // see if there any any qualifiers for this item
          let qualResponse = await buildQualifiers(rObj.observationKey, session, defaults);  // see if there any any qualifiers for this item
          rObj.qualSelections = deepCopy(qualResponse.selections);
          rObj.qualData = deepCopy(qualResponse.data);
          rObj.moreInfo = deepCopy(qualResponse.moreInfo);
          rObj.isChecked = true;
          if (qualResponse.docLines) {
            docRows = deepCopy(qualResponse.docLines)
          }
          else {
            if ((defaults.hasOwnProperty(instruction[0]) && (defaults[instruction[0]] === 'always')) // this item is checked off by default
              || (observationDefaultValue === 'always')) { 
              rObj.noUpdate = true;
            }
          }
        }
      }
      displayRowList.push(rObj);
      if (docRows) {
        displayRowList.push({
          sourceId: rowSources[vIndex],
          checkbox: false,
          isChecked: false,
          required: false,
          rowTest: deepCopy(rowTestArray),
          multiColumn,
          text: docRows,
          observationKey: null,
          desc: null,
          input: 'docLines',
          bold: false,
          style: false,
          italic: false
        });
      }
      continue;
    }

    // Dropping through to here means that instruction[0] was null/blank
    //    (ie. there was nothing before the first "~"; the row started with "~")
    // This handles rows in the form "~<instruction[1]>:<instruction[2]>[row_qualifier]", for example
    //     "~lambda:<instruction[2]>" or 
    //     "~prompt:Notes for the server"
    //     "~other:Notes for the server"
    //     "~promptAll:Table Number"
    //     "~obo:Request is for whom?"
    //     "~signature:Sign here"
    //     "~date:What date[noFuture]"
    if (instruction[2]) {
      let splitInstruction = instruction[2].split('[');
      let this_instruction = splitInstruction[0].trim();
      let this_qualifier;
      if (splitInstruction.length > 1) {
        this_qualifier = splitInstruction[1].replace(']', '');
      }
      let rObj = {
        sourceId: rowSources[vIndex],
        checkbox: false,
        required,
        rowTest: deepCopy(rowTestArray),
        multiColumn: false,
        text: this_instruction,
        textValue: defaults[this_instruction],
        obo_line: ((defaults.obo || defaults.onBehalfOf) === this_instruction),
        location_line: (defaults[this_instruction] && (defaults[this_instruction] === '[person.location]')),
        observationKey: instruction[3] || getKey(this_instruction),
        desc: getQualifier(this_instruction, 'description'),
        fee: getQualifier(this_instruction, 'fee'),
        input: instruction[1].trim().toLowerCase(),
        header: false,
        row_qualifier: this_qualifier,
        bold: displayBold,
        style: displayStyle,
        italic: displayItalic
      };
      if (instruction[1].trim().toLowerCase() === 'signature') {
        rObj.isChecked = true;
        rObj.required = true;
      }
      displayRowList.push(rObj);
      if (observationDefaultValue) {
        defaults[this_instruction] = observationDefaultValue;
      }
      continue;
    }

    // Dropping through to here means that instruction[2] was also null/blank
    //      so the row looked like "~<instruction[1]>" or "~~<instruction[1]>"
    // Turns out, this is a header line in instruction[1]
    displayRowList.push({
      sourceId: rowSources[vIndex],
      checkbox: false,
      required: false,
      rowTest: deepCopy(rowTestArray),
      multiColumn: false,
      text: instruction[1],
      observationKey: getKey(instruction[1]),
      desc: getQualifier(instruction[1], 'description'),
      fee: getQualifier(instruction[1], 'fee'),
      input: false,
      header: true,
      bold: displayBold,
      style: displayStyle,
      italic: displayItalic
    });
    if (observationDefaultValue) {
      defaults[instruction[1]] = observationDefaultValue;
    }
  };
  return displayRowList;

  function getKey(pText) {
    if (qualifiers.hasOwnProperty(pText) && qualifiers[pText].qualifiers) {
      let qKey = qualifiers[pText].qualifiers.find(q => { return (q.startsWith('~~key=')); });
      if (qKey) { return qKey.substr(6); }
    }
    return null;
  }

  function getQualifier(pText, pQual) {
    if (qualifiers.hasOwnProperty(pText)) {
      return qualifiers[pText][pQual];
    }
    else {
      return null;
    }
  }
}

let rememberedQualifiers = {};
async function fetchQualifierData(qKey) {
  let data = [];
  let moreInfo = {};
  let docLineList = [];
  let oItem = await getObservationItems(qKey);
  if (oItem.__dbError) {
    return { dbError: true };
  }
  for (let prop in oItem) {
    if (prop === 'options') {
      data = await getObservationOptions(oItem.options.observation_key);
      if (data.__dbError) {
        return { dbError: true };
      }
    }
    else if (prop.startsWith('doc_line')) {
      docLineList[Number(prop.split(':')[1])] = oItem[prop].display_value;
    }
    else if (prop !== 'observation_name') {
      if (oItem[prop].display_value) {
        moreInfo[prop] = oItem[prop].display_value;
      }
      else if (oItem[prop].value) {
        moreInfo[prop] = `${oItem[prop].value}${oItem[prop].uom || ''}`;
      }
      else {
        moreInfo[prop] = ' ';
      }
    }
  }
  return { data, moreInfo, docLines: docLineList.join('') };
}

async function resolveQualifierData(qualifierData, session, variables) {
  const resolved = deepCopy(qualifierData);
  if (!Array.isArray(resolved.data)) { resolved.data = []; }
  const resolveText = async value => (
    session && typeof value === 'string'
      ? resolveVariables(value, session, variables)
      : value
  );

  for (let item of resolved.data) {
    item.title = await resolveText(item.title);
    if (Array.isArray(item.default)) {
      item.default = await Promise.all(item.default.map(resolveText));
    }
    else {
      item.default = await resolveText(item.default);
    }
    if (Array.isArray(item.option)) {
      for (let option of item.option) {
        option.display = await resolveText(option.display);
      }
    }
  }
  for (let key of Object.keys(resolved.moreInfo)) {
    resolved.moreInfo[key] = await resolveText(resolved.moreInfo[key]);
  }
  resolved.docLines = await resolveText(resolved.docLines);
  resolved.selections = {};
  resolved.data.forEach(item => {
    if (item.default) {
      resolved.selections[item.title] = {};
      makeArray(item.default).forEach(value => {
        resolved.selections[item.title][value] = true;
      });
    }
  });
  return resolved;
}

export async function buildQualifiers(qKey, session, variables = {}) {
  if (!qKey) {
    return [{}, {}];
  }
  if (!rememberedQualifiers[qKey]) {
    let built = await fetchQualifierData(qKey);
    if (built.dbError) {
      built = await fetchQualifierData(qKey);   // one automatic retry in case it was a transient DB read failure
    }
    if (built.dbError) {
      // don't cache a failed read - leave it un-remembered so the next check attempt tries the DB again
      return { selections: {}, data: {}, moreInfo: {}, dbError: true };
    }
    rememberedQualifiers[qKey] = built;
  }
  return await resolveQualifierData(rememberedQualifiers[qKey], session, variables);
}