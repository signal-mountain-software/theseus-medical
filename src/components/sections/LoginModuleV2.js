import React from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import { Auth } from 'aws-amplify';
import { useCookies } from 'react-cookie';

import { dbClient, deepCopy, uuid, validatePhone } from '../../util/AVAUtilities';
import { sendMessages } from '../../util/AVAMessages';
import useSession from '../../hooks/useSession';
import { SET_ACCESSLIST, SET_CALENDAR, SET_GROUPS, SET_PATIENT, SET_PROFILE, SET_SESSION, SET_USER } from '../../contexts/Session/actions';
import { Alert } from '@material-ui/lab';
import { AVAclasses, AVADefaults } from '../../util/AVAStyles';
import { accountAccess, getAllGroups, getGroupsBelongTo, getPersonGroups } from '../../util/AVAGroups';
import useIosCheck from '../../hooks/useIosCheck';
import { getAllOccurrences, v2buildCalendar, createNewOccurrences } from '../../util/AVACalendars';
import { addDays } from '../../util/AVADateTime';
import MakeAVAMenu from '../../util/MakeAVAMenu';
import QuickAdd from './QuickAdd';
import AVAConfirm from '../forms/AVAConfirm';
import useMediaQuery from '@material-ui/core/useMediaQuery';

const SESSION_POLICY_STATE_KEY = 'AVA_session_policy_state';
const THROTTLE_RETRY_DELAY_MS = 12000;
const CONTACT_SIGN_IN_PROMPT = "If an account matches this information, we'll send a security code to the e-Mail address or phone number you entered.";
const CONTACT_SIGN_IN_TFA_MESSAGE = "If an account matches this information, you'll receive a security code. Enter it below to continue, or return to sign-in to check your entry.";

const LoginModuleV2 = ({
  branding = {},
  initialStep = 'start',
  loading = false,
  errorText = '',
  onResolveIdentifier,
  onSubmitUserId,
  onSubmitPassword,
  onForgotPassword,
  onCancel,
  onReady,
}) => {

  const { state, dispatch } = useSession();
  const [platform] = useIosCheck();
  const [cookies, setCookie, removeCookie] = useCookies(['AVAuser', 'AVAclient', 'AVAaction']);
  const AVAClass = AVAclasses();
  const [step, setStep] = React.useState(initialStep);
  const [userId, setUserId] = React.useState('');
  const [resolvedUserId, setResolvedUserId] = React.useState('');
  const [resolvedSession, setResolvedSession] = React.useState(null);
  const [resolvedPerson, setResolvedPerson] = React.useState(null);
  const [resolvedPatient, setResolvedPatient] = React.useState(null);
  const [password, setPassword] = React.useState('');
  const [tfaCode, setTfaCode] = React.useState('');
  const [tfaInput, setTfaInput] = React.useState('');
  const [tfaNextStep, setTfaNextStep] = React.useState('ready');
  const [tfaMessage, setTfaMessage] = React.useState('');
  const [alertMessage, setAlertMessage] = React.useState('');
  const [accountCreated, setAccountCreated] = React.useState(false);
  const [authCompleted, setAuthCompleted] = React.useState(false);
  const [backgroundImageUrl, setBackgroundImageUrl] = React.useState(null);
  const [clientNameOverride, setClientNameOverride] = React.useState('');
  const [clientLogoOverride, setClientLogoOverride] = React.useState('');
  const [pendingAccountMatches, setPendingAccountMatches] = React.useState(null);
  const [pendingMatchInputType, setPendingMatchInputType] = React.useState('');
  const [pendingMatchClientId, setPendingMatchClientId] = React.useState(null);
  const [pendingTfaContact, setPendingTfaContact] = React.useState('');
  const [pendingDirectLogin, setPendingDirectLogin] = React.useState(null);
  const [contactConfirmation, setContactConfirmation] = React.useState('');
  const [contactConfirmationError, setContactConfirmationError] = React.useState('');
  const [accountCreationPending, setAccountCreationPending] = React.useState(false);
  const [loginIntent, setLoginIntent] = React.useState('sign-in');
  const [loginPrompt, setLoginPrompt] = React.useState(null);
  const [identifierBusy, setIdentifierBusy] = React.useState(false);
  const identifierBusyRef = React.useRef(false);
  const tfaRequestRef = React.useRef(0);
  const [preauthInput, setPreauthInput] = React.useState('');
  const [preauthChecking, setPreauthChecking] = React.useState(false);
  const [preauthWarning, setPreauthWarning] = React.useState('');
  const [quickAddOptions, setQuickAddOptions] = React.useState(null);
  const [clientStyle, setClientStyle] = React.useState(branding.clientStyle || state?.session?.client_style || {});
  const bootStateRef = React.useRef({});
  const useSessionPatientRef = React.useRef(false);
  const resolvedSessionRef = React.useRef(null);
  const resolvedPersonRef = React.useRef(null);
  const isDarkMode = useMediaQuery('(prefers-color-scheme: dark)');
  const loginPanelStyle = {
    backgroundColor: isDarkMode ? 'rgba(17, 24, 39, 0.9)' : 'white',
    color: isDarkMode ? '#f3f4f6' : (clientStyle?.textColor || '#111827'),
    borderRadius: 30,
    padding: 16,
    border: isDarkMode ? '1px solid rgba(255, 255, 255, 0.2)' : '1px solid rgba(17, 24, 39, 0.15)',
    boxShadow: isDarkMode
      ? '0 12px 30px rgba(0, 0, 0, 0.35)'
      : '0 10px 24px rgba(15, 23, 42, 0.12)'
  };

  const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  const isAuthThrottleError = (error) => {
    const code = String(error?.code || error?.name || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();
    return (
      code.includes('toomanyrequest')
      || code.includes('limitexceeded')
      || message.includes('too many request')
      || message.includes('request limit exceeded')
      || message.includes('rate exceeded')
      || message.includes('throttl')
    );
  };

  const clientName = branding.clientName || clientNameOverride || state?.session?.client_name || 'AVA Sign-in';
  const logoUrl = branding.logoUrl || clientLogoOverride || state?.session?.client_logo_thumb || state?.session?.client_logo || state?.session?.client_icon;
  const checkinImage = branding.checkinImage || state?.session?.client_style?.checkin_image;
  const backgroundImage = backgroundImageUrl || branding.backgroundImage || state?.session?.client_style?.checkin_image;
  const normalizeCookieValue = (value) => {
    if (!value) return null;
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      }
      catch {
        return null;
      }
    }
    return value;
  };

  const savedUserCookie = normalizeCookieValue(cookies?.AVAuser);
  const savedClientCookie = normalizeCookieValue(cookies?.AVAclient);
  // const savedActionCookie = normalizeCookieValue(cookies?.AVAaction);

  const getEffectiveCookieExpiryDays = React.useCallback((sessionLike) => {
    const policyHours = Number(sessionLike?.session_policy?.cookie_ttl_hours);
    if (Number.isFinite(policyHours) && policyHours > 0) {
      return (policyHours / 24);
    }

    const allowLegacyFallback = (sessionLike?.session_policy?.fallback_to_legacy_cookie_expiry_days !== false);
    const customExpiryDays = Number(sessionLike?.cookie_expiry_days);
    if (allowLegacyFallback && Number.isFinite(customExpiryDays) && customExpiryDays > 0) {
      return customExpiryDays;
    }

    return 90;
  }, []);

  const persistSessionPolicyState = React.useCallback((sessionLike, personLike) => {
    if (!sessionLike?.session_policy || typeof sessionLike.session_policy !== 'object') {
      return;
    }

    const now = new Date();
    const startedAt = now.toISOString();
    const policyHours = Number(sessionLike?.session_policy?.absolute_session_max_hours);
    const fallbackDays = Number(getEffectiveCookieExpiryDays(sessionLike));
    const fallbackHours = Number.isFinite(fallbackDays) && fallbackDays > 0 ? (fallbackDays * 24) : null;
    const effectiveHours = (Number.isFinite(policyHours) && policyHours > 0) ? policyHours : fallbackHours;
    const expiresAt = effectiveHours ? new Date(now.getTime() + (effectiveHours * 60 * 60 * 1000)).toISOString() : null;

    const policyState = {
      version: 1,
      client_id: sessionLike?.client_id || personLike?.client_id || null,
      user_id: personLike?.person_id || sessionLike?.user_id || sessionLike?.session_id || null,
      started_at: startedAt,
      last_active_at: startedAt,
      expires_at: expiresAt,
      policy: sessionLike?.session_policy || null,
    };

    try {
      localStorage.setItem(SESSION_POLICY_STATE_KEY, JSON.stringify(policyState));
    }
    catch {
      // Ignore storage write failures; policy enforcement will gracefully fallback.
    }
  }, [getEffectiveCookieExpiryDays]);

  const getUrlParams = React.useCallback(() => {
    const params = new URLSearchParams(window.location.search || '');
    const obj = {};
    params.forEach((value, key) => {
      obj[key] = value;
    });
    return obj;
  }, []);

  React.useEffect(() => {
    const params = getUrlParams();
    if (!params?.session_msg) {
      return;
    }

    const reasonText = params?.session_reason ? ` (${params.session_reason})` : '';
    setAlertMessage(`${params.session_msg}${reasonText}`);
  }, [getUrlParams]);

  const getClientNameForId = React.useCallback(async (clientId) => {
    if (!clientId) return '';
    const clientRec = await dbClient
      .get({
        Key: { client_id: clientId, custom_key: 'client_name' },
        TableName: 'Customizations'
      })
      .promise()
      .catch(() => null);

    if (clientRec && clientRec.Item && clientRec.Item.customization_value) {
      return clientRec.Item.customization_value;
    }
    return clientId;
  }, []);

  const getClientStyleForId = React.useCallback(async (clientId) => {
    if (!clientId) return null;
    const clientRec = await dbClient
      .get({
        Key: { client_id: clientId, custom_key: 'client_style' },
        TableName: 'Customizations'
      })
      .promise()
      .catch(() => null);

    if (clientRec && clientRec.Item && clientRec.Item.customization_value) {
      return clientRec.Item.customization_value;
    }
    return null;
  }, []);

  const getClientLogoForId = React.useCallback(async (clientId) => {
    if (!clientId) return '';
    const clientRec = await dbClient
      .get({
        Key: { client_id: clientId, custom_key: 'logo' },
        TableName: 'Customizations'
      })
      .promise()
      .catch(() => null);

    if (clientRec && clientRec.Item) {
      return clientRec.Item.icon_thumb || clientRec.Item.customization_value || clientRec.Item.icon || '';
    }
    return '';
  }, []);

  React.useEffect(() => {
    let isActive = true;
    const loadBackgroundImage = async () => {
      const urlParams = getUrlParams();
      const requiredClientId = urlParams?.client || urlParams?.client_id || urlParams?.create || null;
      const clientId = requiredClientId || resolvedPerson?.client_id || null;
      if (!clientId) {
        setBackgroundImageUrl(null);
        return;
      }
      const [clientStyle, fetchedClientName, fetchedClientLogo] = await Promise.all([
        getClientStyleForId(clientId),
        getClientNameForId(clientId),
        getClientLogoForId(clientId)
      ]);
      if (!isActive) return;
      setClientStyle(clientStyle || {});
      setBackgroundImageUrl(clientStyle?.checkin_image || null);
      setClientNameOverride(fetchedClientName || '');
      setClientLogoOverride(fetchedClientLogo || '');
    };

    loadBackgroundImage();
    return () => {
      isActive = false;
    };
  }, [getUrlParams, getClientStyleForId, getClientNameForId, getClientLogoForId, resolvedPerson]);

  React.useEffect(() => {
    resolvedSessionRef.current = resolvedSession;
  }, [resolvedSession]);

  React.useEffect(() => {
    resolvedPersonRef.current = resolvedPerson;
  }, [resolvedPerson]);

  const detectInputType = (rawInput) => {
    const trimmed = (rawInput || '').trim();
    if (!trimmed) return 'unknown';
    if (trimmed.includes('@')) return 'email';
    const digitsOnly = trimmed.replace(/\D/g, '');
    if (digitsOnly.length >= 7) return 'phone';
    if (trimmed.split(/\s+/).length >= 2) return 'name';
    return 'user_id';
  };

  const resolveIdentifier = async (rawInput) => {
    const urlParams = getUrlParams();
    const requiredClientId = urlParams?.client || urlParams?.client_id || urlParams?.create || null;
    const inputType = detectInputType(rawInput);
    const normalizedInput = (rawInput || '').trim();

    if (onResolveIdentifier) {
      const resolved = await onResolveIdentifier({ rawInput: normalizedInput, inputType });
      if (resolved) {
        return {
          userId: resolved.userId || normalizedInput,
          nextStep: resolved.nextStep || 'password',
          inputType,
          resolved: !!resolved.userId,
        };
      }
    }

    if (normalizedInput) {
      const lookupKey = normalizedInput.toLowerCase();
      let peopleRec = await dbClient
        .get({
          Key: { person_id: lookupKey },
          TableName: 'People'
        })
        .promise();
      if (!peopleRec.Item && lookupKey !== normalizedInput) {
        peopleRec = await dbClient.get({
          TableName: 'People', Key: { person_id: normalizedInput }
        }).promise();
      }

      if (peopleRec && peopleRec.Item && peopleRec.Item.person_id) {
        return {
          userId: peopleRec.Item.person_id,
          nextStep: 'password',
          inputType,
          resolved: true,
        };
      }

      let altIdentifier = normalizedInput;
      if (inputType === 'email' || inputType === 'name') {
        altIdentifier = normalizedInput.toLowerCase();
      }
      if (inputType === 'phone') {
        const digitsOnly = normalizedInput.replace(/\D/g, '');
        altIdentifier = digitsOnly.slice(-10);
      }

      if (altIdentifier) {
        const accountItems = [];
        let lastKey;
        do {
          const altRec = await dbClient
          .query({
            KeyConditionExpression: 'identifier = :i',
            ExpressionAttributeValues: { ':i': altIdentifier },
            TableName: 'PeopleAccounts',
            IndexName: 'alternate_id-index',
            ...(lastKey ? { ExclusiveStartKey: lastKey } : {})
          })
          .promise();
          accountItems.push(...(altRec.Items || []));
          lastKey = altRec.LastEvaluatedKey;
        } while (lastKey);

        if (accountItems.length > 0) {
          const enriched = await Promise.all(accountItems.map(async (item) => {
            const personRec = await dbClient
              .get({
                Key: { person_id: item.person_id },
                TableName: 'People'
              })
              .promise();

            if (!personRec || !personRec.Item) {
              return null;
            }

            if (requiredClientId && personRec.Item.client_id !== requiredClientId) {
              return null;
            }

            return {
              person_id: item.person_id,
              firstName: personRec.Item?.name?.first || '',
              lastName: personRec.Item?.name?.last || '',
              client_id: personRec.Item.client_id,
            };
          }));

          const altItems = enriched.filter(Boolean);

          // Any contact-based match (even just one) is routed through TFA + the account-confirmation
          // list, rather than resolved immediately, so a stranger who knows this contact can't skip
          // straight past ownership verification and so people always get a chance to say "not me".
          if (altItems.length > 0) {
            const label = inputType === 'email' ? 'e-mail address' : (inputType === 'phone' ? 'phone number' : 'entry');
            return {
              userId: normalizedInput,
              nextStep: 'user',
              inputType,
              resolved: false,
              multipleMatch: true,
              matches: altItems,
              matchLabel: label,
            };
          }
        }
      }
    }

    return {
      userId: normalizedInput,
      nextStep: 'password',
      inputType,
      resolved: false,
    };
  };

  // Account creation still requires a valid code; optional pre-auth can use the client's default.
  const handleCreateAccount = async (matches = pendingAccountMatches) => {
    setLoginPrompt(null);
    setAlertMessage('');
    setPreauthWarning('');
    if (loginIntent === 'create-account') {
      setAccountCreationPending(true);
      setStep('user');
      await handleSubmitPreAuthCode(!preauthRequired && !preauthInput.trim(), matches);
      return;
    }
    setPreauthInput('');
    setStep('preauth');
  };

  // Client scope for pre-auth lookup: prefer an already-established client (URL/session/cookie/pending match).
  const getKnownClientIdForPreAuth = (matches = pendingAccountMatches) => {
    const urlParams = getUrlParams();
    return urlParams?.client || urlParams?.client_id || urlParams?.create
      || resolvedPerson?.client_id || resolvedSession?.client_id
      || matches?.[0]?.client_id || pendingMatchClientId
      || savedClientCookie?.client || savedClientCookie?.client_id
      || state?.session?.client_id
      || null;
  };

  const preauthRequired = !!clientStyle?.preAuth?.require_pre_auth;
  const loginBusy = loading || identifierBusy || preauthChecking;
  const handleSubmitPreAuthCode = async (useDefault = false, matches = pendingAccountMatches) => {
    if (loading || preauthChecking || (useDefault && preauthRequired)) { return; }
    setPreauthWarning('');
    setAlertMessage('');
    const normalizedCode = String((useDefault ? clientStyle?.preAuth?.default_code : preauthInput) || '').trim();
    if (useDefault && !normalizedCode) {
      setPreauthWarning(`No default authorization code is configured for ${clientName}. Please enter a valid authorization code to continue.`);
      return;
    }
    if (!normalizedCode) return;
    const knownClientId = getKnownClientIdForPreAuth(matches);
    if (useDefault && !knownClientId) {
      setPreauthWarning('Unable to determine the client for the default authorization code. Please enter a valid authorization code to continue.');
      return;
    }
    const matchesCode = (item) => String(item?.preauth_key || '').toLowerCase() === normalizedCode.toLowerCase();

    let matchedRec = null;
    setPreauthChecking(true);
    try {
      let lastKey;
      do {
        const request = {
          TableName: 'PreAuthorization',
          ...(lastKey ? { ExclusiveStartKey: lastKey } : {}),
        };
        // Without client context, manual codes retain the existing cross-client lookup.
        const response = knownClientId
          ? await dbClient.query({
            ...request,
            KeyConditionExpression: 'client_id = :c',
            ExpressionAttributeValues: { ':c': knownClientId },
          }).promise()
          : await dbClient.scan(request).promise();
        matchedRec = (response?.Items || []).find(matchesCode) || null;
        lastKey = response?.LastEvaluatedKey;
      } while (!matchedRec && lastKey);
    } catch (error) {
      console.error('Unable to validate authorization code:', error);
      setAlertMessage('Unable to check the authorization code right now. Please try again.');
      return;
    } finally {
      setPreauthChecking(false);
    }

    if (!matchedRec) {
      if (useDefault) {
        setPreauthWarning(`The default authorization code for ${clientName} is not valid. Please enter a valid authorization code to continue.`);
      } else {
        setAlertMessage('That authorization code was not recognized. Please check it and try again.');
      }
      return;
    }

    setAlertMessage('');
    setPreauthInput('');
    const contactValue = (userId || '').trim();
    const contactType = detectInputType(contactValue);
    setQuickAddOptions({
      client_id: matchedRec.client_id,
      preauth_code: matchedRec.preauth_key,
      // Contact matching and confirmation were handled here, not by QuickAdd.
      source: 'login_preauth',
      ...(loginIntent === 'create-account' && matches?.length === 0
        ? { require_contact_verification: true } : {}),
      ...((contactType === 'email' || contactType === 'phone') ? { contact_type: contactType, contact_value: contactValue } : {})
    });
  };

  const restartFromBeginning = () => {
    tfaRequestRef.current += 1;
    identifierBusyRef.current = false;
    setIdentifierBusy(false);
    setQuickAddOptions(null);
    setUserId('');
    setResolvedUserId('');
    setResolvedSession(null);
    setResolvedPerson(null);
    setResolvedPatient(null);
    resolvedSessionRef.current = null;
    resolvedPersonRef.current = null;
    setAuthCompleted(false);
    setAccountCreated(false);
    setPassword('');
    setTfaCode('');
    setTfaInput('');
    setTfaNextStep('ready');
    setTfaMessage('');
    setAlertMessage('');
    setPendingAccountMatches(null);
    setPendingMatchInputType('');
    setPendingMatchClientId(null);
    setPendingTfaContact('');
    setPendingDirectLogin(null);
    setContactConfirmation('');
    setContactConfirmationError('');
    setAccountCreationPending(false);
    setLoginPrompt(null);
    setLoginIntent('sign-in');
    setPreauthInput('');
    setPreauthWarning('');
    setStep('start');
  };

  const fetchSessionV2 = React.useCallback(async (sessionId) => {
    if (!sessionId) return null;
    let sessionRec = await dbClient
      .get({
        Key: { session_id: sessionId },
        TableName: 'SessionsV2'
      })
      .promise()
      .catch(() => null);
    if (!sessionRec?.Item && sessionId !== sessionId.toLowerCase()) {
      sessionRec = await dbClient.get({
        TableName: 'SessionsV2', Key: { session_id: sessionId.toLowerCase() }
      }).promise().catch(() => null);
    }

    if (sessionRec && sessionRec.Item) {
      let user_fontSize = 1;
      if (sessionRec.Item.customizations && sessionRec.Item.customizations.font_size) {
        user_fontSize = sessionRec.Item.customizations.font_size;
      }
      AVADefaults({ fontSize: Math.max(user_fontSize, 1) });
      return sessionRec.Item;
    }
    return null;
  }, []);

  const fetchPerson = React.useCallback(async (personId) => {
    if (!personId) return null;
    const peopleRec = await dbClient
      .get({
        Key: { person_id: personId },
        TableName: 'People'
      })
      .promise()
      .catch(() => null);

    if (peopleRec && peopleRec.Item) {
      return peopleRec.Item;
    }
    return null;
  }, []);

  const resolvePatientFromSession = React.useCallback(async (personRec, sessionRec) => {
    if (!sessionRec) return null;
    const patientId = sessionRec.patient_id || sessionRec.person_id || personRec?.person_id;
    if (!patientId) return null;
    if (personRec && patientId === personRec.person_id) {
      return personRec;
    }
    return fetchPerson(patientId);
  }, [fetchPerson]);

  const applySessionToMemory = React.useCallback((sessionRec, personRec, patientRec) => {
    if (!dispatch || !sessionRec || !personRec || !patientRec) return;
    dispatch({ type: SET_SESSION, payload: sessionRec });
    dispatch({ type: SET_PROFILE, payload: personRec });
    dispatch({ type: SET_USER, payload: personRec });
    dispatch({ type: SET_PATIENT, payload: patientRec });
    bootStateRef.current = {
      ...bootStateRef.current,
      session: sessionRec,
      profile: personRec,
      user: personRec,
      patient: patientRec
    };
    sessionStorage.setItem('AVASessionData', JSON.stringify({ currentProfile: personRec }));
  }, [dispatch]);

  const screenQuiet = () => { };

  const loadSyncInfo = React.useCallback(async (workSession, patientRec) => {
    if (!workSession || !patientRec || !dispatch) return;
    const pSession = deepCopy(workSession);
    let groupsObj = {};
    let membersObj = {};

    const belongsTo = await getGroupsBelongTo(pSession.client_id, pSession.patient_id, { sort: true })
      .catch(() => ({}));
    const groupStructure = await getAllGroups(pSession.patient_id, pSession.client_id)
      .catch(() => ({}));
    const memberGroupIds = await getPersonGroups(pSession.patient_id, pSession.client_id)
      .catch(() => []);
    dispatch({ type: SET_GROUPS, payload: Object.assign({}, groupStructure, { belongsTo, memberGroupIds }) });

    const accessPromise = accountAccess(pSession.patient_id, pSession.client_id)
      .then(accessList => {
        dispatch({ type: SET_ACCESSLIST, payload: accessList });
        bootStateRef.current.accessList = accessList;
      })
      .catch((e) => { console.log('accountAccess threw error', e)});

    const rightNow = new Date();
    const calendarPromise = getAllOccurrences(
      {
        client_id: pSession.client_id,
        this_person: pSession.patient_id,
        start_date: rightNow,
        end_date: addDays(rightNow, 35),
        filter: { group: belongsTo },
      },
    ).then(occList => {
      dispatch({ type: SET_CALENDAR, payload: occList });
      bootStateRef.current.calendar = occList;
    })
      .catch((e) => { console.log({ 'getAllOccurrences threw error': e })});

    await createNewOccurrences({ client: pSession.client_id }).catch(() => null);

    v2buildCalendar(
      {
        client_id: pSession.client_id,
        this_person: pSession.patient_id,
        start_date: rightNow,
        end_date: addDays(rightNow, 35),
        filter: { group: belongsTo },
      },
    ).catch(() => null);

    await Promise.allSettled([accessPromise, calendarPromise]);

    bootStateRef.current.groups = Object.assign({}, { belongsTo }, membersObj, groupsObj);
    MakeAVAMenu(patientRec, pSession.client_id, screenQuiet, null, null, bootStateRef.current)
      .catch(() => null);
  }, [dispatch]);

  const updateSessionV2Record = React.useCallback(async (sessionRec, personRec, patientRec) => {
    if (!sessionRec?.session_id) return;
    const statusPayload = {
      version: `v${process.env.REACT_APP_AVA_VERSION}`,
      environment: window.location.href.split('//')[1]?.charAt(0)?.toUpperCase(),
      time: new Date().toString(),
      signin_status: 'AVA Launch',
      source: 'login-v2'
    };

    const attributeValues = {
      ':s': statusPayload,
    };
    const attributeNames = { '#s': 'status' };
    let updateExpression = 'set #s = :s';

    if (sessionRec.last_login) {
      attributeValues[':p'] = sessionRec.last_login;
      updateExpression += ', last_login = :p';
    }
    if (sessionRec.patient_id) {
      // INVESTIGATE: this might need to set pid to patientRec.person_id (not sessionRec.person_id)
      attributeValues[':pid'] = sessionRec.patient_id;
      updateExpression += ', patient_id = :pid';
    }
    if (patientRec?.person_id) {
      const displayName = patientRec?.name
        ? `${patientRec.name.first || ''} ${patientRec.name.last || ''}`.trim()
        : `Unnamed account (${patientRec.person_id})`;
      attributeValues[':pn'] = displayName;
      updateExpression += ', patient_display_name = :pn';
      sessionRec.patient_display_name = displayName;
    }
    if (platform) {
      attributeValues[':dev'] = platform;
      updateExpression += ', platform = :dev';
      sessionRec.platform = platform;
    }
    if (personRec?.person_id) {
      attributeValues[':uid'] = personRec.person_id;
      updateExpression += ', user_id = :uid';
      sessionRec.user_id = personRec.person_id;
    }
    const pURL = getUrlParams();
    if (pURL) {
      attributeValues[':u'] = pURL;
      updateExpression += ', url_parameters = :u';
      sessionRec.url_parameters = pURL;
    }

    await dbClient
      .update({
        Key: { session_id: sessionRec.session_id },
        UpdateExpression: updateExpression,
        ExpressionAttributeValues: attributeValues,
        ExpressionAttributeNames: attributeNames,
        TableName: 'SessionsV2',
      })
      .promise()
      .catch(() => null);
  }, [getUrlParams, platform]);

  const loadClientCustomizations = React.useCallback(async (personRec, sessionRec) => {
    if (!personRec?.client_id || !sessionRec) return sessionRec;
    const customizationsAllRec = await dbClient
      .query({
        KeyConditionExpression: 'client_id = :c',
        ExpressionAttributeValues: { ':c': '*all' },
        TableName: 'Customizations',
      })
      .promise()
      .catch(() => null);
    
     const customizationsRec = await dbClient
      .query({
        KeyConditionExpression: 'client_id = :c',
        ExpressionAttributeValues: { ':c': personRec.client_id },
        TableName: 'Customizations',
      })
      .promise()
      .catch(() => null);

    if (!customizationsRec || !Array.isArray(customizationsRec.Items)) {
      return sessionRec;
    }

    if (customizationsAllRec && Array.isArray(customizationsAllRec.Items)) { 
      customizationsRec.Items.unshift(...customizationsAllRec.Items);
    }

    const updatedSession = { ...sessionRec };
    const toArray = (value) => (Array.isArray(value) ? value : value ? [value] : []);

    for (let c = 0; c < customizationsRec.Items.length; c++) {
      const cRec = customizationsRec.Items[c];
      AVADefaults({ [cRec.custom_key]: cRec.customization_value });
      switch (cRec.custom_key) {
        case 'logo': {
          updatedSession.client_logo = cRec.icon;
          updatedSession.client_logo_thumb = cRec.icon_thumb || null;
          updatedSession.client_icon = cRec.icon;
          break;
        }
        case 'client_name': {
          updatedSession.client_name = cRec.customization_value;
          break;
        }
        case 'group_assignments': {
          updatedSession.group_assignments = cRec.customization_value;
          updatedSession.inactiveGroupList = ['inactive'];
          const inactiveAssignment = toArray(updatedSession?.group_assignments?.inactive);
          if (inactiveAssignment.length > 0) {
            updatedSession.inactiveGroupList.push(...inactiveAssignment);
          }
          break;
        }
        case 'greeting':
        case 'greetings': {
          const today = new Date();
          const thisYear = today.getFullYear();
          const thisMonth = today.getMonth() + 1;
          const thisDay = today.getDate();
          const mmdd = `${thisMonth}.${thisDay}`;
          const yymmdd = `${thisYear % 100}.${mmdd}`;
          if (cRec.customization_value?.hasOwnProperty?.(yymmdd)) {
            updatedSession.custom_greeting = cRec.customization_value[yymmdd];
          }
          else if (cRec.customization_value?.hasOwnProperty?.(mmdd)) {
            updatedSession.custom_greeting = cRec.customization_value[mmdd];
          }
          break;
        }
        case 'working_hours': {
          updatedSession.working_hours = cRec.customization_value;
          if (updatedSession.working_hours) {
            updatedSession.working_hours.isHoliday = false;
            if (updatedSession.working_hours.holidays) {
              const today = new Date();
              const thisYear = today.getFullYear();
              const thisMonth = today.getMonth() + 1;
              const thisDay = today.getDate();
              const mmdd = `${thisMonth}.${thisDay}`;
              const yymmdd = `${thisYear % 100}.${mmdd}`;
              if (updatedSession.working_hours.holidays.hasOwnProperty(yymmdd)) {
                updatedSession.working_hours.isHoliday = true;
              }
              else if (updatedSession.working_hours.holidays.hasOwnProperty(mmdd)) {
                updatedSession.working_hours.isHoliday = true;
              }
            }
          }
          break;
        }
        default: {
          if (cRec.customization_value) {
            updatedSession[cRec.custom_key] = cRec.customization_value;
          }
          break;
        }
      }
    }

    return updatedSession;
  }, []);

  const computeAdminAccount = React.useCallback(async (personRec, sessionRec) => {
    if (!personRec || !sessionRec) {
      return { updatedPerson: personRec, updatedSession: sessionRec };
    }

    const updatedSession = { ...sessionRec };
    const updatedPerson = { ...personRec };

    updatedSession.adminAccount = false;
    if (updatedPerson.account_class) {
      const clients = Array.isArray(updatedPerson.clients) ? updatedPerson.clients : [];
      if ((updatedPerson.account_class === 'master')
        || ((updatedPerson.account_class === 'support')
          && (clients.some(a => a?.id === updatedSession.client_id)))) {
        updatedSession.adminAccount = true;
      }
    }

    if (!updatedSession.adminAccount) {
      const patientId = updatedSession.patient_id || updatedPerson.person_id;
      const belongsTo = await getGroupsBelongTo(updatedSession.client_id, patientId, { sort: true })
        .catch(() => ({}));

      if (!updatedSession.hasOwnProperty('group_assignments')) {
        updatedSession.adminAccount = true;
      }
      else {
        const groupObject = updatedSession.group_assignments;
        const adminArray = [];
        if (groupObject?.admin) { adminArray.push(...(Array.isArray(groupObject.admin) ? groupObject.admin : [groupObject.admin])); }
        if (groupObject?.staff) { adminArray.push(...(Array.isArray(groupObject.staff) ? groupObject.staff : [groupObject.staff])); }
        if (adminArray.length === 0) {
          updatedSession.adminAccount = true;
        }
        else {
          updatedSession.adminAccount = adminArray.some(g => belongsTo && Object.prototype.hasOwnProperty.call(belongsTo, g));
        }
      }
    }

    if (updatedSession.adminAccount
      && (updatedPerson.account_class !== 'master')
      && (updatedPerson.account_class !== 'support')) {
      updatedPerson.account_class = 'admin';
    }

    return { updatedPerson, updatedSession };
  }, []);

  const bakeCookies = React.useCallback((pUser, pClient, pPerson, pDays = 90) => {
    if (!pUser) return;
    const expirySeconds = Math.max(60, Math.round((Number(pDays) || 90) * 24 * 60 * 60));
    setCookie('AVAuser',
      JSON.stringify({
        user_id: pUser,
        client: pClient,
        person_id: pPerson
      }), { path: '/', maxAge: expirySeconds });
    if (pClient) {
      setCookie('AVAclient', JSON.stringify({
        client: pClient,
      }), { path: '/', maxAge: expirySeconds });
    }
  }, [setCookie]);

  const finalizeLoadedSession = React.useCallback(async (personRec, sessionRec) => {
    const patientRec = useSessionPatientRef.current
      ? await resolvePatientFromSession(personRec, sessionRec)
      : personRec;
    const customizedSession = await loadClientCustomizations(patientRec, sessionRec);
    const { updatedPerson, updatedSession } = await computeAdminAccount(personRec, customizedSession);

    // Always sync session.patient_id to the resolved patientRec so that the
    // dispatched session is self-consistent.
    //
    // - Fresh manual login (useSessionPatientRef = false): patientRec === personRec,
    //   so patient_id is set to the newly-logged-in user's own ID ("pure" login).
    // - Cookie/auto resume (useSessionPatientRef = true): patientRec was resolved
    //   from the stored session (e.g. an adult child resuming as their parent),
    //   so the proxy patient_id is correctly preserved.
    //
    // Without this, whatever patient_id happens to be in the SessionsV2 record at
    // the moment of login is blindly propagated, which can produce a mismatched
    // state.session.patient_id after sign-out + sign-in-as-different-user.
    const resolvedPatientId = (patientRec || updatedPerson)?.person_id;
    if (resolvedPatientId && customizedSession) {
      customizedSession.patient_id = resolvedPatientId;
    }

    if (updatedSession) {
      setResolvedSession(customizedSession || updatedSession);
    }
    if (updatedPerson) {
      setResolvedPerson(updatedPerson);
    }
    if (patientRec) {
      setResolvedPatient(patientRec);
    }

    // Re-bake now that customizations are loaded so per-client policy can override
    // the initial default maxAge set during early auth.
    const effectiveCookieDays = Number(getEffectiveCookieExpiryDays(customizedSession));
    if (effectiveCookieDays > 0 && effectiveCookieDays !== 90) {
      bakeCookies(
        personRec?.person_id,
        customizedSession?.client_id || personRec?.client_id,
        personRec?.person_id,
        effectiveCookieDays
      );
    }

    persistSessionPolicyState(customizedSession || updatedSession, updatedPerson);

    applySessionToMemory(customizedSession || updatedSession, updatedPerson, patientRec || updatedPerson);
    updateSessionV2Record(customizedSession || updatedSession, updatedPerson, patientRec || updatedPerson);
    loadSyncInfo(customizedSession || updatedSession, patientRec || updatedPerson);
    if (onReady && (customizedSession || updatedSession) && updatedPerson && (patientRec || updatedPerson)) {
      onReady({
        session: customizedSession || updatedSession,
        profile: updatedPerson,
        user: updatedPerson,
        patient: patientRec || updatedPerson,
      });
    }
  }, [applySessionToMemory, bakeCookies, computeAdminAccount, getEffectiveCookieExpiryDays, loadClientCustomizations, loadSyncInfo, onReady, persistSessionPolicyState, resolvePatientFromSession, updateSessionV2Record]);

  const getNextStepFromSession = (sessionRec) => {
    if (!sessionRec) return 'user';
    const requiresPassword = !!sessionRec.requirePassword || !!sessionRec.forceSetPassword
      || !!clientStyle?.mandatory_passwords
      || (!!clientStyle?.mandatory_passwords && !sessionRec.last_login);
    return requiresPassword ? 'password' : 'ready';
  };

  React.useEffect(() => {
    let isActive = true;
    const bootstrapFromCookie = async () => {
      const urlParams = getUrlParams();
      const userIdFromUrl = urlParams?.user || urlParams?.user_id || null;
      const requiredClientId = urlParams?.client || urlParams?.client_id || urlParams?.create || null;
      const userIdFromCookie = savedUserCookie?.user_id;
      if (requiredClientId && !userIdFromUrl) {
        setResolvedUserId('');
        setResolvedSession(null);
        setResolvedPerson(null);
        setResolvedPatient(null);
        setStep('start');
        return;
      }

      const candidateUserId = userIdFromUrl || userIdFromCookie;
      const usedCookieUserId = !userIdFromUrl && !!userIdFromCookie;
      useSessionPatientRef.current = usedCookieUserId;

      if (!candidateUserId) {
        return;
      }

      const [personRec, sessionRec] = await Promise.all([
        fetchPerson(candidateUserId),
        fetchSessionV2(candidateUserId)
      ]);

      if (!isActive) return;

      if (!personRec || !sessionRec) {
        removeCookie('AVAuser', { path: '/' });
        setResolvedUserId('');
        setResolvedSession(null);
        setResolvedPerson(null);
        setResolvedPatient(null);
        setStep('start');
        return;
      }

      if (sessionRec.require_contact_verification) {
        removeCookie('AVAuser', { path: '/' });
        setUserId(candidateUserId);
        setAlertMessage('Please sign in to verify the contact information for your new account.');
        setStep('start');
        return;
      }

      if (requiredClientId && !userIdFromUrl && personRec?.client_id && personRec.client_id !== requiredClientId) {
        const clientLabel = await getClientNameForId(requiredClientId);
        if (!isActive) return;
        setResolvedUserId('');
        setResolvedSession(null);
        setResolvedPerson(null);
        setResolvedPatient(null);
        setAlertMessage(`This account is not valid for ${clientLabel}`);
        setStep('user');
        return;
      }

      // The URL/cookie had a User ID in it and it is a valid User ID... prepare and continue to the "ready" step
      setAlertMessage('');
      setResolvedUserId(candidateUserId);
      setResolvedSession(sessionRec);
      setResolvedPerson(personRec);
      resolvedSessionRef.current = sessionRec;
      resolvedPersonRef.current = personRec;
      const patientRec = useSessionPatientRef.current
        ? await resolvePatientFromSession(personRec, sessionRec)
        : personRec;
      if (!isActive) return;
      setResolvedPatient(patientRec);
      setStep('ready');
    };

    bootstrapFromCookie();
    return () => {
      isActive = false;
    };
  }, [savedUserCookie, removeCookie, resolvePatientFromSession, fetchPerson, fetchSessionV2, getUrlParams, getClientNameForId]);

  // Fetches session/person for a resolved account, validates client match, and stages it as the active login candidate.
  const establishResolvedAccount = async (personId, requiredClientId) => {
    const [sessionRec, personRec] = await Promise.all([
      fetchSessionV2(personId),
      fetchPerson(personId)
    ]);
    if (!sessionRec) {
      setResolvedUserId('');
      setResolvedSession(null);
      setResolvedPerson(null);
      setResolvedPatient(null);
      setAlertMessage('This account cannot be used at this time, please contact AVA Support');
      setStep('user');
      return null;
    }

    if (requiredClientId && personRec?.client_id && personRec.client_id !== requiredClientId) {
      const clientLabel = await getClientNameForId(requiredClientId);
      setResolvedUserId('');
      setResolvedSession(null);
      setResolvedPerson(null);
      setResolvedPatient(null);
      setAlertMessage(`This account is not valid for ${clientLabel}`);
      setStep('user');
      return null;
    }

    setAlertMessage('');
    setResolvedUserId(personId);
    setResolvedSession(sessionRec);
    setResolvedPerson(personRec);
    resolvedSessionRef.current = sessionRec;
    resolvedPersonRef.current = personRec;
    setResolvedPatient(personRec);
    return { sessionRec, personRec, computedNextStep: getNextStepFromSession(sessionRec) };
  };

  const returnToSignIn = () => {
    tfaRequestRef.current += 1;
    identifierBusyRef.current = false;
    setIdentifierBusy(false);
    setLoginPrompt(null);
    setPendingAccountMatches(null);
    setPendingMatchInputType('');
    setPendingMatchClientId(null);
    setPendingTfaContact('');
    setPendingDirectLogin(null);
    setContactConfirmationError('');
    setAccountCreationPending(false);
    setAccountCreated(false);
    setTfaCode('');
    setTfaInput('');
    setAlertMessage('');
    setStep('user');
  };

  const normalizeContact = (value, type) => {
    if (type === 'email') {
      const email = String(value || '').trim().toLowerCase();
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
    }
    const phone = validatePhone(value);
    return phone.isPhoneNumber ? phone.dial : '';
  };

  const getAccountContact = (person, type) => type === 'email'
    ? person.contact_info?.email?.address || person.messaging?.email || person.contact_info?.alt_email?.address
    : person.contact_info?.cell?.number || person.messaging?.sms || person.contact_info?.alternate?.number;

  const sendLoginTfaCode = async () => {
    if (loading || identifierBusyRef.current) return;
    const requestId = ++tfaRequestRef.current;
    const genericSignIn = loginIntent === 'sign-in' && !pendingDirectLogin;
    identifierBusyRef.current = true;
    setIdentifierBusy(true);
    setLoginPrompt(null);
    setTfaCode('');
    setTfaInput('');
    setTfaNextStep(pendingDirectLogin ? 'verified-user-id'
      : loginIntent === 'sign-in' ? 'select-account' : 'existing-account');
    if (genericSignIn) {
      setTfaMessage(CONTACT_SIGN_IN_TFA_MESSAGE);
      setAlertMessage('');
      setStep('tfa');
    }
    try {
      let recipient = null;
      for (const match of pendingAccountMatches || []) {
        const response = await dbClient.get({
          TableName: 'People', Key: { person_id: match.person_id }
        }).promise();
        const person = response.Item;
        if (person && normalizeContact(getAccountContact(person, pendingMatchInputType), pendingMatchInputType)
          === normalizeContact(pendingTfaContact, pendingMatchInputType)) {
          recipient = person;
          break;
        }
      }
      if (requestId !== tfaRequestRef.current) return;
      if (!recipient) {
        // An unknown contact sees the same sign-in screens, but has no valid code.
        if (genericSignIn && !pendingAccountMatches?.length) return;
        throw new Error('No matching account has a delivery address for the entered contact.');
      }
      const tempPass = uuid(6);
      const results = await sendMessages({
        client: recipient.client_id,
        author: recipient.person_id,
        person_id: recipient.person_id,
        preferred_method: pendingMatchInputType === 'email' ? 'email' : 'sms',
        messageText: `To access your ${clientName} account, use this code: ${tempPass}`,
        recipientList: [recipient.person_id],
        subject: `Security message from ${clientName}`
      });
      if (!Array.isArray(results) || !results.length || results.some(result => !result.sent)) {
        throw new Error('The security code could not be queued for delivery.');
      }
      if (requestId !== tfaRequestRef.current) return;
      setTfaCode(tempPass);
      if (!genericSignIn) {
        setTfaMessage(`We've sent a code to ${pendingTfaContact}. Enter it here to verify your ${pendingMatchInputType === 'email' ? 'e-Mail address' : 'phone number'}.`);
        setAlertMessage('');
        setStep('tfa');
      }
    } catch (error) {
      console.error('Unable to send contact verification:', error);
      if (requestId === tfaRequestRef.current && !genericSignIn) {
        setAlertMessage('We could not send a security code at this time. Please try again.');
        setStep('user');
      }
    } finally {
      if (requestId === tfaRequestRef.current) {
        identifierBusyRef.current = false;
        setIdentifierBusy(false);
      }
    }
  };

  const stageContactPrompt = async (matches, inputType, intent) => {
    setPendingAccountMatches(matches);
    setPendingMatchInputType(inputType);
    setPendingMatchClientId(matches[0]?.client_id || null);
    setPendingTfaContact(userId.trim());
    if (intent === 'create-account' && !matches.length) {
      await handleCreateAccount(matches);
    } else {
      setLoginPrompt({ kind: 'send-code', message: intent === 'sign-in'
        ? CONTACT_SIGN_IN_PROMPT : `We will send a code to ${userId.trim()}.` });
    }
  };

  const proceedAfterAuth = async (personId, computedNextStep, inputType) => {
    if (onSubmitUserId) {
      const result = await onSubmitUserId(personId, {
        rawInput: userId,
        inputType,
        nextStep: computedNextStep,
      });
      if (result && result.nextStep) {
        setStep(result.nextStep);
        return;
      }
    }
    setStep(computedNextStep);
  };

  const handleSubmitUser = async (intent = loginIntent) => {
    if (loading || identifierBusyRef.current || preauthChecking || !userId.trim()) return;
    const inputType = detectInputType(userId);
    if (intent === 'create-account' && (!['email', 'phone'].includes(inputType) || !normalizeContact(userId, inputType))) {
      setAlertMessage('Please enter a valid e-Mail address or phone number.');
      return;
    }
    if (intent === 'create-account') {
      if (normalizeContact(contactConfirmation, inputType) !== normalizeContact(userId, inputType)) {
        setContactConfirmationError(`The ${inputType === 'email' ? 'e-Mail addresses' : 'phone numbers'} do not match. Please re-enter it.`);
        return;
      }
      if (preauthRequired && !preauthInput.trim()) {
        setPreauthWarning('Please enter an authorization code to continue.');
        return;
      }
      if (accountCreationPending) {
        await handleCreateAccount();
        return;
      }
    }
    useSessionPatientRef.current = false;
    setAccountCreated(false);
    if ((userId || '').trim().toLowerCase() === 'client') {
      removeCookie('AVAuser', { path: '/' });
      removeCookie('AVAclient', { path: '/' });
      sessionStorage.removeItem('AVASessionData');
      const baseUrl = window.location.href.split('?')[0];
      window.location.replace(baseUrl);
      return;
    }
    identifierBusyRef.current = true;
    setIdentifierBusy(true);
    setLoginIntent(intent);
    setAlertMessage('');
    setPendingAccountMatches(null);
    setPendingMatchClientId(null);
    setPendingDirectLogin(null);
    setContactConfirmationError('');
    setTfaCode('');
    tfaRequestRef.current += 1;
    try {
      const urlParams = getUrlParams();
      const requiredClientId = urlParams?.client || urlParams?.client_id || urlParams?.create || null;
      const resolved = await resolveIdentifier(userId);
      if (resolved.resolved) {
        if (intent === 'create-account') {
          setLoginPrompt({ kind: 'message', message: 'You already have an account.  Please use the sign in option.' });
          return;
        }
        const established = await establishResolvedAccount(resolved.userId || userId, requiredClientId);
        if (established) {
          if (established.sessionRec.require_contact_verification) {
            const email = getAccountContact(established.personRec, 'email');
            const type = normalizeContact(email, 'email') ? 'email' : 'phone';
            const contact = getAccountContact(established.personRec, type);
            if (!normalizeContact(contact, type)) {
              throw new Error('The new account has no valid contact information for verification.');
            }
            setPendingAccountMatches([{ person_id: established.personRec.person_id }]);
            setPendingMatchInputType(type);
            setPendingMatchClientId(established.personRec.client_id);
            setPendingTfaContact(contact);
            setPendingDirectLogin({ personId: resolved.userId || userId, nextStep: established.computedNextStep, inputType: resolved.inputType });
            setLoginPrompt({ kind: 'send-code', message: `We will send a code to ${contact}.` });
            return;
          }
          await proceedAfterAuth(resolved.userId || userId, established.computedNextStep, resolved.inputType);
        }
        return;
      }

      const validContact = resolved.inputType === 'email'
        ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userId.trim())
        : resolved.inputType === 'phone' && validatePhone(userId.trim()).isPhoneNumber;
      if (!validContact) {
        setLoginPrompt({ kind: 'message', message: 'Please enter a valid User ID, e-Mail address, or phone number.' });
        return;
      }
      const matches = resolved.matches || [];
      await stageContactPrompt(matches, resolved.inputType, intent);
    } catch (error) {
      console.error('Unable to resolve sign-in identifier:', error);
      const inputType = detectInputType(userId);
      if (intent === 'sign-in' && ['email', 'phone'].includes(inputType) && normalizeContact(userId, inputType)) {
        await stageContactPrompt([], inputType, intent);
      } else {
        setAlertMessage('Unable to check for an account right now. Please try again.');
      }
    } finally {
      identifierBusyRef.current = false;
      setIdentifierBusy(false);
    }
  };

  // Called once the person picks their account from the post-TFA list; contact ownership is already verified, so no second code is sent.
  const completeRequiredContactVerification = async () => {
    const session = resolvedSessionRef.current;
    if (!session?.require_contact_verification) return;
    await dbClient.update({
      TableName: 'SessionsV2',
      Key: { session_id: session.session_id || resolvedPersonRef.current.person_id },
      ConditionExpression: 'attribute_exists(session_id)',
      UpdateExpression: 'SET require_contact_verification = :verified',
      ExpressionAttributeValues: { ':verified': false }
    }).promise();
    const verifiedSession = { ...session, require_contact_verification: false };
    resolvedSessionRef.current = verifiedSession;
    setResolvedSession(verifiedSession);
  };

  const handleSelectAccount = async (personId) => {
    const urlParams = getUrlParams();
    const requiredClientId = urlParams?.client || urlParams?.client_id || urlParams?.create || null;
    const inputType = pendingMatchInputType;
    const established = await establishResolvedAccount(personId, requiredClientId);
    setPendingAccountMatches(null);
    setPendingMatchInputType('');
    if (!established) return;
    try {
      await completeRequiredContactVerification();
    } catch (error) {
      console.error('Unable to record contact verification:', error);
      setAlertMessage('Unable to finish verifying your account. Please sign in again.');
      setStep('user');
      return;
    }
    await proceedAfterAuth(personId, established.computedNextStep, inputType);
  };

  // Keeps pendingMatchClientId so the pre-auth code lookup below can still scope to this client.
  const handleAccountMismatch = () => {
    setPendingAccountMatches(null);
    setPendingMatchInputType('');
    setAlertMessage('');
    handleCreateAccount();
  };

  const handleSubmitPassword = async () => {
    const isForceSet = !!(resolvedSession?.forceSetPassword || (clientStyle?.mandatory_passwords && !resolvedSession?.last_login));
    if (!isForceSet && resolvedSession && resolvedSession.last_login) {
      const storedPassword = String(resolvedSession.last_login);
      if (String(password) !== storedPassword) {
        setAlertMessage('Incorrect password. Please try again.');
        setStep('password');
        return;
      }
    }
    const finalUserId = resolvedUserId || userId;
    if (isForceSet) {
      await dbClient.update({
        Key: { session_id: finalUserId },
        UpdateExpression: 'set last_login = :p, forceSetPassword = :f',
        ExpressionAttributeValues: { ':p': password, ':f': false },
        TableName: 'SessionsV2',
      }).promise().catch(() => null);
      const updatedSession = { ...resolvedSessionRef.current, last_login: password, forceSetPassword: false };
      resolvedSessionRef.current = updatedSession;
      setResolvedSession(updatedSession);
    }
    const completePasswordSignIn = () => {
      setAuthCompleted(true);
      bakeCookies(
        finalUserId,
        resolvedSession?.client_id || resolvedPerson?.client_id || savedClientCookie?.client || savedClientCookie?.client_id,
        resolvedPerson?.person_id || finalUserId
      );
      finalizeLoadedSession(resolvedPersonRef.current || resolvedPerson, resolvedSessionRef.current || resolvedSession);
    };
    try {
      await Auth.signIn({
        username: finalUserId,
        password: String(password).trim(),
        clientMetadata: { avaAccount: finalUserId }
      });
      completePasswordSignIn();
    }
    catch (error) {
      if (isAuthThrottleError(error)) {
        setAlertMessage('AVA is logging you in. We need just a moment please, then we will retry automatically.');
        await pause(THROTTLE_RETRY_DELAY_MS);
        try {
          await Auth.signIn({
            username: finalUserId,
            password: String(password).trim(),
            clientMetadata: { avaAccount: finalUserId }
          });
          setAlertMessage('');
          completePasswordSignIn();
          if (onSubmitPassword) {
            await onSubmitPassword(finalUserId, password);
          }
          return;
        }
        catch (retryError) {
          setAlertMessage(retryError?.message || 'Unable to sign in. Please wait a few seconds and try again.');
          setStep('password');
          return;
        }
      }
      setStep('ready');
      return;
    }
    if (!onSubmitPassword) {
      return;
    }
    setAlertMessage('');
    await onSubmitPassword(finalUserId, password);
  };

  const handleSubmitTfa = async () => {
    if (!tfaCode || String(tfaInput).trim().toLowerCase() !== String(tfaCode).toLowerCase()) {
      setAlertMessage('Incorrect security code. Please try again.');
      setStep('tfa');
      return;
    }
    setAlertMessage('');
    if (tfaNextStep === 'verified-user-id') {
      try {
        await completeRequiredContactVerification();
        await proceedAfterAuth(pendingDirectLogin.personId, pendingDirectLogin.nextStep, pendingDirectLogin.inputType);
      } catch (error) {
        console.error('Unable to record contact verification:', error);
        setAlertMessage('Unable to finish verifying your account. Please try again.');
        setStep('tfa');
      }
      return;
    }
    if (tfaNextStep === 'existing-account') {
      setStep('user');
      setLoginPrompt({
        kind: 'existing-account',
        message: `You already have an account.  Do you want to log in or create another account with the same ${pendingMatchInputType === 'email' ? 'e-Mail address' : 'phone number'}?`
      });
    } else {
      setStep(tfaNextStep || 'ready');
    }
  };

  React.useEffect(() => {
    let isActive = true;
    const runGenericAuth = async () => {
      if (step !== 'ready' || authCompleted) {
        return;
      }
      const genericUser = process.env.REACT_APP_AVA_PU;
      const genericPass = process.env.REACT_APP_AVA_PP;
      if (!genericUser || !genericPass) {
        setAlertMessage('Unable to sign in. Please contact AVA Support.');
        setStep('user');
        return;
      }
      if (!resolvedSessionRef.current || !resolvedPersonRef.current) {
        return;
      }
      try {
        await Auth.signIn({
          username: genericUser,
          password: String(genericPass).trim(),
          clientMetadata: { avaAccount: genericUser }
        });
        if (!isActive) return;
        setAuthCompleted(true);
        bakeCookies(
          resolvedUserId || userId,
          resolvedSession?.client_id || resolvedPerson?.client_id || savedClientCookie?.client || savedClientCookie?.client_id,
          resolvedPerson?.person_id || resolvedUserId || userId
        );
        finalizeLoadedSession(resolvedPersonRef.current || resolvedPerson, resolvedSessionRef.current || resolvedSession);
      }
      catch (error) {
        if (!isActive) return;
        if (isAuthThrottleError(error)) {
          setStep('user');
          setAlertMessage('AVA is logging you in. We need just a moment please, then we will retry automatically.');
          await pause(THROTTLE_RETRY_DELAY_MS);
          if (!isActive) return;
          try {
            await Auth.signIn({
              username: genericUser,
              password: String(genericPass).trim(),
              clientMetadata: { avaAccount: genericUser }
            });
            if (!isActive) return;
            setAlertMessage('');
            setAuthCompleted(true);
            bakeCookies(
              resolvedUserId || userId,
              resolvedSession?.client_id || resolvedPerson?.client_id || savedClientCookie?.client || savedClientCookie?.client_id,
              resolvedPerson?.person_id || resolvedUserId || userId
            );
            finalizeLoadedSession(resolvedPersonRef.current || resolvedPerson, resolvedSessionRef.current || resolvedSession);
            return;
          }
          catch (retryError) {
            if (!isActive) return;
            setAlertMessage(retryError?.message || 'Unable to sign in. Please wait a few seconds and try again.');
            setStep('user');
            return;
          }
        }
        setAlertMessage(error?.message || 'Unable to sign in. Please try again.');
        setStep('user');
      }
    };

    runGenericAuth();
    return () => {
      isActive = false;
    };
  }, [step, authCompleted, resolvedPerson, resolvedSession, resolvedUserId, userId, savedClientCookie, bakeCookies, finalizeLoadedSession]);

  return (
    <Box
      display='flex'
      flexDirection='column'
      alignItems='center'
      width='100%'
      minHeight='100vh'
      data-patient-id={resolvedPatient?.person_id || ''}
      style={backgroundImage ? {
        backgroundImage: `url(${backgroundImage})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat'
      } : undefined}
    >
      {loginPrompt && (
        <AVAConfirm
          promptText={loginPrompt.message}
          cancelText="Return"
          confirmText={loginPrompt.kind === 'send-code' ? 'Send Code' : loginPrompt.kind === 'existing-account' ? 'Create an Additional Account' : '*none*'}
          additionalText={loginPrompt.kind === 'existing-account' ? 'Sign In' : undefined}
          disabled={loginBusy}
          onCancel={returnToSignIn}
          onConfirm={loginPrompt.kind === 'send-code' ? sendLoginTfaCode : handleCreateAccount}
          onAdditional={() => { setLoginPrompt(null); setStep('select-account'); }}
        />
      )}
      {quickAddOptions && (
        <QuickAdd
          options={quickAddOptions}
          onClose={(createdPersonIds, onSaveCallback = null) => {
          if (createdPersonIds && createdPersonIds.length > 0) {
            const params = new URLSearchParams(window.location.search);
            params.delete('user');
            params.delete('user_id');
            params.set('client', quickAddOptions.client_id);
            if (onSaveCallback) { params.set(onSaveCallback, 'true'); }
            window.history.replaceState({}, '', `${window.location.pathname}?${params}`);
            removeCookie('AVAuser', { path: '/' });
            sessionStorage.removeItem('AVASessionData');
            restartFromBeginning();
            setAccountCreated(true);
            setAlertMessage('Your account has been created. Please sign in to continue.');
          } else {
            // No accounts created, restart
            restartFromBeginning();
          }
        }}
        />
      )}
      {!backgroundImage && checkinImage ? (
        <Box
          display='flex'
          flexDirection='row'
          justifyContent='center'
          alignItems='center'
          width={'100%'}
          minHeight='100vh'
          maxHeight='100vh'
          overflow={'hidden'}
        >
          <Box
            component="img"
            m={2}
            alt=''
            style={{ width: '100%', height: '100%' }}
            src={checkinImage}
          />
        </Box>
      ) : (
        <React.Fragment>
          <Box
            display='flex'
            flexDirection='column'
            justifyContent='flex-start'
            alignItems='center'
            mt={4}
            mb={2}
          >
            {logoUrl && (
              <Box
                display='flex'
                flexDirection='column'
                justifyContent='center'
                alignItems='center'
                minWidth={100}
                maxWidth={100}
                minHeight={100}
                maxHeight={100}
                borderColor={'black'}
                border={2}
                style={{ borderRadius: '120px', overflow: 'hidden', backgroundColor: 'white', textDecoration: 'none' }}
              >
                <Box
                  component="img"
                  minWidth={'80%'}
                  minHeight={'80%'}
                  alt=''
                  src={logoUrl}
                />
              </Box>
            )}
          </Box>

          {(step === 'start' || step === 'user') && (
            <Box display='flex' justifyContent='center' width='100%'>
              <Box
                display='flex'
                flexDirection='column'
                alignItems='center'
                justifyContent='center'
                width='80%'
                minWidth='40vw'
                maxWidth='500px'
                className={AVAClass.AVAClientBackground}
                style={loginPanelStyle}
              >
                <Typography style={{ marginLeft: 8, marginBottom: 8, fontSize: '2em', fontWeight: 'bold' }} >
                  {clientName}
                </Typography>
                {step === 'user' && <TextField
                  label={loginIntent === 'create-account' ? 'e-Mail Address or Phone Number' : 'User ID, e-Mail Address, or Phone Number'}
                  value={userId}
                  onChange={(event) => {
                    setUserId(event.target.value);
                    setContactConfirmationError('');
                    setAccountCreationPending(false);
                    setPendingAccountMatches(null);
                    setPendingMatchClientId(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && userId && !loading) {
                      event.preventDefault();
                      handleSubmitUser();
                    }
                  }}
                  fullWidth
                  variant='outlined'
                  margin='normal'
                  disabled={loginBusy}
                  autoFocus
                />}
                {step === 'user' && loginIntent === 'create-account' && (
                  <React.Fragment>
                    <TextField
                      label='Confirm e-Mail Address or Phone Number'
                      value={contactConfirmation}
                      onChange={event => {
                        setContactConfirmation(event.target.value);
                        setContactConfirmationError('');
                      }}
                      onKeyDown={event => {
                        if (event.key === 'Enter') { event.preventDefault(); handleSubmitUser(); }
                      }}
                      error={!!contactConfirmationError}
                      helperText={contactConfirmationError}
                      variant='outlined'
                      margin='normal'
                      fullWidth
                      disabled={loginBusy}
                    />
                    <TextField
                      label='Authorization code'
                      value={preauthInput}
                      onChange={event => {
                        setPreauthInput(event.target.value);
                        setPreauthWarning('');
                        setAlertMessage('');
                      }}
                      onKeyDown={event => {
                        if (event.key === 'Enter') { event.preventDefault(); handleSubmitUser(); }
                      }}
                      helperText={preauthRequired
                        ? `An authorization code is required. Please check with ${clientName} if you don't have one.`
                        : 'Optional. Leave blank to use the default authorization code.'}
                      inputProps={{ 'aria-required': preauthRequired }}
                      variant='outlined'
                      margin='normal'
                      fullWidth
                      disabled={loginBusy}
                    />
                  </React.Fragment>
                )}
                {preauthWarning && <Box mt={1}><Alert severity='warning'>{preauthWarning}</Alert></Box>}
                {alertMessage && (
                  <Box mt={1}>
                    <Alert severity={accountCreated ? 'success' : 'error'}>
                      {alertMessage}
                    </Alert>
                  </Box>
                )}
                {errorText && (
                  <Typography color='error' variant='body2'>
                    {errorText}
                  </Typography>
                )}
                <Box mt={2} display='flex' justifyContent='flex-end'>
                  {step === 'user' && <Button
                    className={AVAClass.AVAButton}
                    variant='outlined'
                    onClick={restartFromBeginning}
                    disabled={loginBusy}
                    style={{ marginRight: 8 }}
                  >
                    Back
                  </Button>}
                  {(step === 'start' || loginIntent === 'sign-in') && (
                    <Button
                      className={AVAClass.AVAButton}
                      variant='outlined'
                      onClick={() => {
                        if (step === 'start') {
                          setLoginIntent('sign-in');
                          setStep('user');
                        } else {
                          handleSubmitUser();
                        }
                      }}
                      disabled={loginBusy || (step === 'user' && !userId.trim())}
                    >
                      Sign In
                    </Button>
                  )}
                  {(step === 'start' || loginIntent === 'create-account') && (
                    <Button
                      className={AVAClass.AVAButton}
                      variant='outlined'
                      onClick={() => {
                        if (step === 'start') {
                          setLoginIntent('create-account');
                          setStep('user');
                        } else {
                          handleSubmitUser();
                        }
                      }}
                      disabled={loginBusy || (step === 'user' && !userId.trim())}
                      style={{ marginLeft: 8 }}
                    >
                      Create Account
                    </Button>
                  )}
                </Box>
              </Box>
            </Box>
          )}

          {step === 'password' && (
            <Box display='flex' justifyContent='center' width='100%'>
              <Box
                display='flex'
                flexDirection='column'
                alignItems='center'
                justifyContent='center'
                width='80%'
                maxWidth='500px'
                className={AVAClass.AVAClientBackground}
                style={loginPanelStyle}
              >
                <Typography style={{ marginLeft: 8, marginBottom: 8, fontWeight: 'bold' }}>
                  {(resolvedSession?.forceSetPassword || (clientStyle?.mandatory_passwords && !resolvedSession?.last_login))
                    ? 'Create a new Password'
                    : 'Enter your password'}
                </Typography>
                <TextField
                  label='Password'
                  type='password'
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && password && !loading) {
                      event.preventDefault();
                      handleSubmitPassword();
                    }
                  }}
                  variant='outlined'
                  margin='normal'
                  disabled={loading}
                  autoFocus
                />
                {alertMessage && (
                  <Box mt={1}>
                    <Alert severity='error'>
                      {alertMessage}
                    </Alert>
                  </Box>
                )}
                {errorText && (
                  <Typography color='error' variant='body2'>
                    {errorText}
                  </Typography>
                )}
                <Box mt={2} display='flex' justifyContent='space-between'>
                  <Button
                    className={AVAClass.AVAButton}
                    variant='outlined'
                    onClick={returnToSignIn}
                    disabled={loading}
                  >
                    Back
                  </Button>
                  <Box>
                    <Button
                      className={AVAClass.AVAButton}
                      variant='outlined'
                      onClick={onForgotPassword}
                      disabled={loading}
                    >
                      Forgot Password
                    </Button>
                    <Button
                      className={AVAClass.AVAButton}
                      variant='outlined'
                      onClick={handleSubmitPassword}
                      disabled={loading || !password}
                      style={{ marginLeft: 8 }}
                    >
                      Sign In
                    </Button>
                  </Box>
                </Box>
              </Box>
            </Box>
          )}

          {step === 'tfa' && (
            <Box display='flex' justifyContent='center' width='100%'>
              <Box
                display='flex'
                flexDirection='column'
                alignItems='center'
                justifyContent='center'
                width='80%'
                maxWidth='500px'
                className={AVAClass.AVAClientBackground}
                style={loginPanelStyle}
              >
                {tfaMessage && (
                  <Typography style={{ marginLeft: 8, marginBottom: 8 }}>
                    {tfaMessage}
                  </Typography>
                )}
                <TextField
                  label='Security code'
                  value={tfaInput}
                  onChange={(event) => setTfaInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && tfaInput && !loading) {
                      event.preventDefault();
                      handleSubmitTfa();
                    }
                  }}
                  variant='outlined'
                  margin='normal'
                  disabled={loading}
                  autoFocus
                />
                {alertMessage && (
                  <Box mt={1}>
                    <Alert severity='error'>
                      {alertMessage}
                    </Alert>
                  </Box>
                )}
                <Box mt={2} display='flex' justifyContent='space-between'>
                  <Button
                    className={AVAClass.AVAButton}
                    variant='outlined'
                    onClick={returnToSignIn}
                    disabled={loading}
                  >
                    Back
                  </Button>
                  <Button
                    className={AVAClass.AVAButton}
                    variant='outlined'
                    onClick={handleSubmitTfa}
                    disabled={loading || !tfaInput}
                    style={{ marginLeft: 8 }}
                  >
                    Continue
                  </Button>
                </Box>
              </Box>
            </Box>
          )}

          {step === 'select-account' && (
            <Box display='flex' justifyContent='center' width='100%'>
              <Box
                display='flex'
                flexDirection='column'
                alignItems='center'
                justifyContent='center'
                width='80%'
                maxWidth='500px'
                className={AVAClass.AVAClientBackground}
                style={loginPanelStyle}
              >
                <Typography style={{ marginLeft: 8, marginBottom: 8, fontWeight: 'bold' }}>
                  {(pendingAccountMatches || []).length > 1 ? 'Which account is yours?' : 'Is this your account?'}
                </Typography>
                {alertMessage && (
                  <Box mt={1} width='100%'>
                    <Alert severity='error'>
                      {alertMessage}
                    </Alert>
                  </Box>
                )}
                <Box display='flex' flexDirection='column' width='100%' mt={1}>
                  {(pendingAccountMatches || []).map((match) => (
                    <Button
                      key={match.person_id}
                      className={AVAClass.AVAButton}
                      variant='outlined'
                      onClick={() => handleSelectAccount(match.person_id)}
                      disabled={loading}
                      style={{ marginTop: 8, justifyContent: 'flex-start' }}
                    >
                      {`${match.firstName || ''} ${match.lastName || ''}`.trim() || match.person_id}
                    </Button>
                  ))}
                </Box>
                <Box mt={2} display='flex' justifyContent='space-between' width='100%'>
                  <Button
                    className={AVAClass.AVAButton}
                    variant='outlined'
                    onClick={returnToSignIn}
                    disabled={loading}
                  >
                    Back
                  </Button>
                  <Button
                    color='primary'
                    variant='text'
                    onClick={handleAccountMismatch}
                    disabled={loading}
                  >
                    {(pendingAccountMatches || []).length > 1
                      ? 'None of these are mine. Create a new account?'
                      : "This isn't me. Create a new account?"}
                  </Button>
                </Box>
              </Box>
            </Box>
          )}

          {step === 'preauth' && (
            <Box display='flex' justifyContent='center' width='100%'>
              <Box
                display='flex'
                flexDirection='column'
                alignItems='center'
                justifyContent='center'
                width='80%'
                maxWidth='500px'
                className={AVAClass.AVAClientBackground}
                style={loginPanelStyle}
              >
                <Typography style={{ marginLeft: 8, marginBottom: 8, fontWeight: 'bold' }}>
                  Enter your authorization code
                </Typography>
                <Typography style={{ marginLeft: 8, marginBottom: 8 }}>
                  {preauthRequired
                    ? `New accounts require an authorization code. Please check with ${clientName} if you don't have one.`
                    : `Authorization Codes are optional.  If you have one, you may enter it here, or you can tap Skip to continue without a code.`}
                </Typography>
                <TextField
                  label='Authorization code'
                  value={preauthInput}
                  onChange={(event) => setPreauthInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && preauthInput && !loading && !preauthChecking) {
                      event.preventDefault();
                      handleSubmitPreAuthCode();
                    }
                  }}
                  fullWidth
                  variant='outlined'
                  margin='normal'
                  disabled={loading || preauthChecking}
                  autoFocus
                />
                {alertMessage && (
                  <Box mt={1}>
                    <Alert severity='error'>
                      {alertMessage}
                    </Alert>
                  </Box>
                )}
                {preauthWarning && <Box mt={1}><Alert severity='warning'>{preauthWarning}</Alert></Box>}
                <Box mt={2} display='flex' justifyContent='space-between' width='100%'>
                  <Button
                    className={AVAClass.AVAButton}
                    variant='outlined'
                    onClick={() => {
                      setPreauthInput('');
                      setAlertMessage('');
                      setPreauthWarning('');
                      setStep('user');
                    }}
                    disabled={loading || preauthChecking}
                  >
                    Back
                  </Button>
                  <Box display='flex' style={{ gap: '8px' }}>
                    {!preauthRequired &&
                      <Button
                        className={AVAClass.AVAButton}
                        variant='outlined'
                        onClick={() => handleSubmitPreAuthCode(true)}
                        disabled={loading || preauthChecking}
                      >
                        Skip
                      </Button>
                    }
                    <Button
                      className={AVAClass.AVAButton}
                      variant='outlined'
                      onClick={() => handleSubmitPreAuthCode()}
                      disabled={loading || preauthChecking || !preauthInput.trim()}
                    >
                      Continue
                    </Button>
                  </Box>
                </Box>
              </Box>
            </Box>
          )}
        </React.Fragment>
      )}
    </Box>
  );
};

export default LoginModuleV2;
