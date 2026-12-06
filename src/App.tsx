import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cloud,
  FileDown,
  Hospital,
  Lock,
  LogIn,
  LogOut,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ERDashboardView } from './components/ERDashboardView';
import { HospitalMatchSheet } from './components/HospitalMatchSheet';
import { ParamedicView } from './components/ParamedicView';
import { useFirebase } from './context/FirebaseContext';
import { useGoldenHourLive, type LiveToolEvent } from './hooks/useGoldenHourLive';
import { speakBrowserReadback } from './lib/audioLive';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  appendCloudAuditEvent,
  completeCloudTripHandover,
  createCloudTripWithInitialAudit,
  mapFirestoreTripToSummary,
  syncCloudTripERReadiness,
  syncCloudTripTriage,
  type CloudTripSummary,
  type TripStatus,
} from './lib/firestoreSync';
import { downloadHandoverPdf } from './lib/handoverPdf';
import {
  EMPTY_TRIP_TEMPLATE,
  INITIAL_AUDIT_LOG,
  INITIAL_OTHER_ER_PATIENTS,
  INITIAL_PRE_ALERT,
  INITIAL_TRANSCRIPT,
  INITIAL_TRIP_RECORD,
  SAMPLE_HOSPITALS,
  applyConfirmedUpdate,
  buildGoogleMapsDirectionsUrl,
  buildLiveERCard,
  createHandoverSummary,
  findBestHospital,
  formatTimeHHMM,
  getMissingFields,
} from './lib/triageEngine';
import type { NearbyHospital } from './lib/nearbyHospitals';
import type {
  AuditEntry,
  ERPatientCard,
  PipelineStage,
  PreAlertState,
  ProposedUpdate,
  TranscriptMessage,
  TriageRecord,
} from './lib/types';

type ActiveTab = 'paramedic' | 'er';

export default function App() {
  const {
    user,
    authReady,
    isSigningIn,
    authError,
    signInWithGoogle,
    signOutUser,
    clearAuthError,
    syncProfileRole,
  } = useFirebase();

  const [activeTab, setActiveTab] = useState<ActiveTab>('paramedic');
  const [record, setRecord] = useState<TriageRecord>(INITIAL_TRIP_RECORD);
  const [preAlert, setPreAlert] = useState<PreAlertState>(INITIAL_PRE_ALERT);
  const [pendingUpdate, setPendingUpdate] = useState<ProposedUpdate | null>(null);
  const [otherPatients, setOtherPatients] = useState<ERPatientCard[]>(
    INITIAL_OTHER_ER_PATIENTS
  );
  const [transcript, setTranscript] = useState<TranscriptMessage[]>(INITIAL_TRANSCRIPT);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(INITIAL_AUDIT_LOG);
  const [handoverGenerated, setHandoverGenerated] = useState(false);
  const [hospitalSheetOpen, setHospitalSheetOpen] = useState(false);
  const [isSendingText, setIsSendingText] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [handoverNotice, setHandoverNotice] = useState<string | null>(null);
  const [isSendingERCommand, setIsSendingERCommand] = useState(false);
  const [erAgentReply, setErAgentReply] = useState<string | null>(null);
  const [erAgentError, setErAgentError] = useState<string | null>(null);

  // Firebase Cloud Trips state
  const [cloudTrips, setCloudTrips] = useState<CloudTripSummary[]>([]);
  const [activeCloudTripDocId, setActiveCloudTripDocId] = useState<string | null>(null);
  const [activeCloudTripStatus, setActiveCloudTripStatus] = useState<TripStatus>('active');
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [isSavingCloud, setIsSavingCloud] = useState(false);

  const liveUserDraftRef = useRef<string | null>(null);
  const liveAgentDraftRef = useRef<string | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const activeCloudDocIdRef = useRef<string | null>(null);
  const activeCloudStatusRef = useRef<TripStatus>('active');

  activeCloudDocIdRef.current = activeCloudTripDocId;
  activeCloudStatusRef.current = activeCloudTripStatus;

  const canUseFirestore = Boolean(authReady && user?.uid && user.emailVerified);
  const verifiedUid = canUseFirestore && user ? user.uid : null;

  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (canUseFirestore) {
      syncProfileRole(activeTab);
    }
  }, [activeTab, canUseFirestore, syncProfileRole]);

  // Reset cloud tracking cleanly when user signs out
  useEffect(() => {
    if (!verifiedUid) {
      setCloudTrips([]);
      setActiveCloudTripDocId(null);
      setActiveCloudTripStatus('active');
      setCloudNotice(null);
    }
  }, [verifiedUid]);

  // Firestore real-time listener for clinician's trips (strictly gated on verified auth, owner-scoped, bounded limit)
  useEffect(() => {
    if (!verifiedUid) return;

    const tripsQuery = query(
      collection(db, 'trips'),
      where('ownerId', '==', verifiedUid),
      limit(20)
    );

    const unsubscribe = onSnapshot(
      tripsQuery,
      (snapshot) => {
        const mapped = snapshot.docs
          .map((d) =>
            mapFirestoreTripToSummary(d.id, d.data() as Record<string, unknown>)
          )
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

        setCloudTrips(mapped);

        // If user is currently viewing a cloud trip, refresh it live from Firestore
        const currentDocId = activeCloudDocIdRef.current;
        if (currentDocId) {
          const match = mapped.find((t) => t.docId === currentDocId);
          if (match) {
            setRecord(match.record);
            setPreAlert(match.preAlert);
            setActiveCloudTripStatus(match.status);
            setHandoverGenerated(match.status === 'handover_complete');
          }
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'trips');
        } catch {
          setCloudNotice('Firestore trips load nahi ho paaye. Permission check karein.');
        }
      }
    );

    return () => unsubscribe();
  }, [verifiedUid]);

  // Firestore real-time listener for the active cloud trip's immutable auditEvents subcollection
  useEffect(() => {
    if (!verifiedUid || !activeCloudTripDocId) return;

    const auditPath = `trips/${activeCloudTripDocId}/auditEvents`;
    const auditQuery = query(
      collection(db, 'trips', activeCloudTripDocId, 'auditEvents'),
      where('ownerId', '==', verifiedUid),
      limit(30)
    );

    const unsubscribe = onSnapshot(
      auditQuery,
      (snapshot) => {
        const entries = snapshot.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            const rawTs = data.createdAt as { toMillis?: () => number } | undefined;
            const createdAtMs =
              rawTs && typeof rawTs.toMillis === 'function' ? rawTs.toMillis() : 0;
            return {
              id: d.id,
              time: typeof data.timeLabel === 'string' ? data.timeLabel : '00:00',
              actor:
                data.actor === 'Paramedic' ||
                data.actor === 'GoldenHour Agent' ||
                data.actor === 'Hospital ER' ||
                data.actor === 'System'
                  ? data.actor
                  : ('System' as AuditEntry['actor']),
              action: typeof data.action === 'string' ? data.action : '',
              createdAtMs,
            };
          })
          .sort((a, b) => a.createdAtMs - b.createdAtMs)
          .map(({ id, time, actor, action }) => ({ id, time, actor, action }));

        if (entries.length > 0) {
          setAuditLog(entries);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, auditPath);
        } catch {
          // keep local audit log if listener fails
        }
      }
    );

    return () => unsubscribe();
  }, [verifiedUid, activeCloudTripDocId]);

  const showTempCloudNotice = useCallback((msg: string) => {
    setCloudNotice(msg);
    window.setTimeout(() => {
      setCloudNotice((cur) => (cur === msg ? null : cur));
    }, 5000);
  }, []);

  const persistTriageActionToCloud = useCallback(
    async (
      nextRecord: TriageRecord,
      nextPreAlert: PreAlertState,
      auditActor: AuditEntry['actor'],
      auditAction: string
    ) => {
      if (!verifiedUid) return;
      const now = formatTimeHHMM();
      const docId = activeCloudDocIdRef.current;

      if (docId && activeCloudStatusRef.current === 'handover_complete') {
        showTempCloudNotice('Handover locked hai. Naya Trip shuru karke cloud sync karein.');
        return;
      }

      try {
        if (!docId) {
          const createdId = await createCloudTripWithInitialAudit(
            verifiedUid,
            nextRecord,
            nextPreAlert,
            auditAction,
            now
          );
          setActiveCloudTripDocId(createdId);
          setActiveCloudTripStatus('active');
        } else {
          await syncCloudTripTriage(docId, nextRecord, nextPreAlert);
          await appendCloudAuditEvent(docId, verifiedUid, auditActor, auditAction, now);
        }
      } catch {
        showTempCloudNotice('Firebase sync mein error aaya. Connection check karein.');
      }
    },
    [verifiedUid, showTempCloudNotice]
  );

  const persistERReadinessToCloud = useCallback(
    async (
      nextRecord: TriageRecord,
      nextPreAlert: PreAlertState,
      auditAction: string
    ) => {
      if (!verifiedUid) return;
      const now = formatTimeHHMM();
      const docId = activeCloudDocIdRef.current;

      if (docId && activeCloudStatusRef.current === 'handover_complete') {
        showTempCloudNotice('Handover locked hai. Naya Trip shuru karein.');
        return;
      }

      try {
        if (!docId) {
          const createdId = await createCloudTripWithInitialAudit(
            verifiedUid,
            nextRecord,
            nextPreAlert,
            auditAction,
            now
          );
          setActiveCloudTripDocId(createdId);
          setActiveCloudTripStatus('active');
        } else {
          await syncCloudTripERReadiness(docId, nextPreAlert);
          await appendCloudAuditEvent(docId, verifiedUid, 'Hospital ER', auditAction, now);
        }
      } catch {
        showTempCloudNotice('ER update Firebase mein save nahi ho paaya.');
      }
    },
    [verifiedUid, showTempCloudNotice]
  );

  const handleSaveCurrentTripToCloud = useCallback(async () => {
    if (!verifiedUid) return;
    setIsSavingCloud(true);
    try {
      const now = formatTimeHHMM();
      const createdId = await createCloudTripWithInitialAudit(
        verifiedUid,
        record,
        preAlert,
        `Trip #${record.tripId} saved to Firebase Firestore`,
        now
      );
      setActiveCloudTripDocId(createdId);
      setActiveCloudTripStatus('active');
      showTempCloudNotice(`Trip #${record.tripId} Firebase mein live sync ho gaya.`);
    } catch {
      showTempCloudNotice('Trip Firebase mein save nahi ho paaya.');
    } finally {
      setIsSavingCloud(false);
    }
  }, [verifiedUid, record, preAlert, showTempCloudNotice]);

  const handleSelectCloudTrip = useCallback((trip: CloudTripSummary) => {
    setActiveCloudTripDocId(trip.docId);
    setActiveCloudTripStatus(trip.status);
    setRecord(trip.record);
    setPreAlert(trip.preAlert);
    setPendingUpdate(null);
    setHandoverGenerated(trip.status === 'handover_complete');
  }, []);

  const appendAudit = useCallback(
    (actor: AuditEntry['actor'], action: string) => {
      const entry: AuditEntry = {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        time: formatTimeHHMM(),
        actor,
        action,
      };
      setAuditLog((prev) => [...prev, entry]);
    },
    []
  );

  const syncToBackend = useCallback(
    (next: {
      record?: TriageRecord;
      preAlert?: PreAlertState;
      pendingUpdate?: ProposedUpdate | null;
      otherPatients?: ERPatientCard[];
      transcript?: TranscriptMessage[];
    }) => {
      if (channelRef.current) {
        channelRef.current.postMessage(next);
      }
      void fetch('/api/state/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      }).catch(() => {
        // ignore transient network sync error
      });
    },
    []
  );

  // Live cross-tab & SSE sync so ER Dashboard refreshes immediately
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('goldenhour-live-sync');
      channelRef.current = channel;
      channel.onmessage = (e) => {
        const data = e.data as {
          record?: TriageRecord;
          preAlert?: PreAlertState;
          pendingUpdate?: ProposedUpdate | null;
          otherPatients?: ERPatientCard[];
          transcript?: TranscriptMessage[];
        };
        if (data.record) {
          setRecord(data.record);
        }
        if (data.preAlert) setPreAlert(data.preAlert);
        if ('pendingUpdate' in data) setPendingUpdate(data.pendingUpdate ?? null);
        if (data.otherPatients) setOtherPatients(data.otherPatients);
        if (data.transcript) setTranscript(data.transcript);
      };
    }

    const sse = new EventSource('/api/events');
    sse.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as {
          record?: TriageRecord;
          preAlert?: PreAlertState;
          pendingUpdate?: ProposedUpdate | null;
          otherPatients?: ERPatientCard[];
        };
        if (data.record) {
          setRecord(data.record);
        }
        if (data.preAlert) setPreAlert(data.preAlert);
        if ('pendingUpdate' in data) setPendingUpdate(data.pendingUpdate ?? null);
        if (data.otherPatients) setOtherPatients(data.otherPatients);
      } catch {
        // ignore parse error
      }
    };

    return () => {
      sse.close();
      channel?.close();
    };
  }, []);

  const handleDownloadHandover = useCallback(
    (customRecord?: TriageRecord, customPreAlert?: PreAlertState) => {
      const targetRecord = customRecord ?? record;
      const targetPreAlert = customPreAlert ?? preAlert;
      const report = createHandoverSummary(targetRecord, targetPreAlert);
      const fileName = downloadHandoverPdf(report);
      const now = formatTimeHHMM();
      setHandoverGenerated(true);
      setHandoverNotice(`PDF handover downloaded: ${fileName}`);
      appendAudit('Paramedic', `Generated handover PDF (${fileName})`);
      window.setTimeout(() => setHandoverNotice(null), 6000);

      if (verifiedUid) {
        void (async () => {
          try {
            let docId = activeCloudDocIdRef.current;
            if (!docId) {
              docId = await createCloudTripWithInitialAudit(
                verifiedUid,
                targetRecord,
                targetPreAlert,
                `Generated handover PDF (${fileName})`,
                now
              );
              setActiveCloudTripDocId(docId);
            } else if (activeCloudStatusRef.current === 'active') {
              await appendCloudAuditEvent(
                docId,
                verifiedUid,
                'Paramedic',
                `Generated handover PDF (${fileName})`,
                now
              );
            }
            if (activeCloudStatusRef.current === 'active') {
              await completeCloudTripHandover(docId);
              setActiveCloudTripStatus('handover_complete');
            }
          } catch {
            showTempCloudNotice('Handover PDF download ho gaya, par cloud lock sync nahi hua.');
          }
        })();
      }
    },
    [record, preAlert, appendAudit, verifiedUid, showTempCloudNotice]
  );

  // Live Gemini Audio callbacks
  const handleUserTranscriptChunk = useCallback((chunk: string) => {
    const time = formatTimeHHMM();
    setTranscript((prev) => {
      if (liveUserDraftRef.current) {
        return prev.map((m) =>
          m.id === liveUserDraftRef.current ? { ...m, text: `${m.text}${chunk}` } : m
        );
      }
      const id = `live-u-${Date.now()}`;
      liveUserDraftRef.current = id;
      return [...prev, { id, role: 'paramedic', text: chunk, time }];
    });
  }, []);

  const handleAgentTranscriptChunk = useCallback((chunk: string) => {
    const time = formatTimeHHMM();
    setTranscript((prev) => {
      if (liveAgentDraftRef.current) {
        return prev.map((m) =>
          m.id === liveAgentDraftRef.current ? { ...m, text: `${m.text}${chunk}` } : m
        );
      }
      const id = `live-a-${Date.now()}`;
      liveAgentDraftRef.current = id;
      return [...prev, { id, role: 'agent', text: chunk, time }];
    });
  }, []);

  const handleLiveTurnComplete = useCallback(() => {
    liveUserDraftRef.current = null;
    liveAgentDraftRef.current = null;
  }, []);

  const handleLiveToolEvent = useCallback(
    (event: LiveToolEvent) => {
      setRecord(event.record);
      setPreAlert(event.preAlert);
      setPendingUpdate(event.pendingUpdate);
      const actionMsg = `Executed ${event.toolName} during live voice session`;
      appendAudit('GoldenHour Agent', actionMsg);
      void persistTriageActionToCloud(
        event.record,
        event.preAlert,
        'GoldenHour Agent',
        actionMsg
      );
      if (event.triggerPdfDownload) {
        handleDownloadHandover(event.record, event.preAlert);
      }
    },
    [handleDownloadHandover, appendAudit, persistTriageActionToCloud]
  );

  const live = useGoldenHourLive({
    record,
    preAlert,
    pendingUpdate,
    onUserTranscriptChunk: handleUserTranscriptChunk,
    onAgentTranscriptChunk: handleAgentTranscriptChunk,
    onTurnComplete: handleLiveTurnComplete,
    onToolEvent: handleLiveToolEvent,
  });

  const handleConfirmPending = useCallback(() => {
    if (!pendingUpdate) return;
    const now = formatTimeHHMM();
    const updatedRecord = applyConfirmedUpdate(record, pendingUpdate, now);

    const nextChecklist: Record<string, boolean> = { ...preAlert.preparedChecklist };
    for (const item of updatedRecord.severity.prepareItems) {
      if (!(item in nextChecklist)) nextChecklist[item] = false;
    }
    const updatedPreAlert: PreAlertState = {
      ...preAlert,
      preparedChecklist: nextChecklist,
    };

    const missing = getMissingFields(updatedRecord);
    const followUp =
      missing.length > 0
        ? `Saved & ER Dashboard updated. ${missing[0]} bata dein?`
        : 'Saved & ER Dashboard updated. Sab key fields complete hain.';

    const nextTranscript: TranscriptMessage[] = [
      ...transcript,
      { id: `c-u-${Date.now()}`, role: 'paramedic', text: 'Haan, sahi.', time: now },
      {
        id: `c-a-${Date.now() + 1}`,
        role: 'agent',
        text: `${followUp} (${updatedRecord.severity.level})`,
        time: now,
        toolUsed: 'update_record() · score_severity()',
      },
    ];

    const confirmSummary = `Confirmed read-back: ${pendingUpdate.readbackText.replace(/ – sahi hai\?$/, '')}`;
    setRecord(updatedRecord);
    setPreAlert(updatedPreAlert);
    setPendingUpdate(null);
    setTranscript(nextTranscript);
    appendAudit('Paramedic', confirmSummary);
    appendAudit('GoldenHour Agent', `Record & ER pre-alert refreshed (${updatedRecord.severity.level})`);

    void persistTriageActionToCloud(
      updatedRecord,
      updatedPreAlert,
      'Paramedic',
      confirmSummary
    );

    syncToBackend({
      record: updatedRecord,
      preAlert: updatedPreAlert,
      pendingUpdate: null,
      transcript: nextTranscript,
    });
  }, [
    pendingUpdate,
    record,
    preAlert,
    transcript,
    syncToBackend,
    appendAudit,
    persistTriageActionToCloud,
  ]);

  const handleDiscardPending = useCallback(() => {
    if (!pendingUpdate) return;
    const now = formatTimeHHMM();
    const nextTranscript: TranscriptMessage[] = [
      ...transcript,
      {
        id: `d-a-${Date.now()}`,
        role: 'agent',
        text: 'Theek hai, save nahi kiya. Sahi reading dobara boliye.',
        time: now,
      },
    ];
    setPendingUpdate(null);
    setTranscript(nextTranscript);
    appendAudit('Paramedic', 'Discarded read-back proposal for correction');
    syncToBackend({ pendingUpdate: null, transcript: nextTranscript });
  }, [pendingUpdate, transcript, syncToBackend, appendAudit]);

  const handleSendUtterance = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;

      if (
        pendingUpdate &&
        /^(haan|han|yes|sahi hai|sahi|theek hai|confirm|ok|ji haan)\b/i.test(cleaned)
      ) {
        handleConfirmPending();
        return;
      }

      setTextError(null);
      setIsSendingText(true);
      const now = formatTimeHHMM();
      const userMsg: TranscriptMessage = {
        id: `u-${Date.now()}`,
        role: 'paramedic',
        text: cleaned,
        time: now,
      };
      const nextHistory = [...transcript, userMsg];
      setTranscript(nextHistory);

      try {
        const res = await fetch('/api/agent/turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            utterance: cleaned,
            history: transcript
              .filter((m) => m.role === 'paramedic' || m.role === 'agent')
              .map((m) => ({ role: m.role, text: m.text })),
            record,
            preAlert,
            pendingUpdate,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gemini agent error.');
        }

        const agentMsg: TranscriptMessage = {
          id: `a-${Date.now()}`,
          role: 'agent',
          text: data.reply,
          time: formatTimeHHMM(),
          toolUsed:
            Array.isArray(data.toolsCalled) && data.toolsCalled.length > 0
              ? data.toolsCalled.join(' · ')
              : undefined,
        };

        const finalTranscript = [...nextHistory, agentMsg];
        setRecord(data.record);
        setPreAlert(data.preAlert);
        setPendingUpdate(data.pendingUpdate ?? null);
        setTranscript(finalTranscript);

        if (data.pendingUpdate?.readbackText) {
          appendAudit('GoldenHour Agent', `Read-back requested: ${data.pendingUpdate.readbackText}`);
          speakBrowserReadback(data.pendingUpdate.readbackText);
        } else if (Array.isArray(data.toolsCalled) && data.toolsCalled.length > 0) {
          void persistTriageActionToCloud(
            data.record,
            data.preAlert,
            'GoldenHour Agent',
            `Agent updated record via ${data.toolsCalled.join(', ')}`
          );
        }

        if (data.triggerPdfDownload) {
          handleDownloadHandover(data.record, data.preAlert);
        }

        syncToBackend({
          record: data.record,
          preAlert: data.preAlert,
          pendingUpdate: data.pendingUpdate ?? null,
          transcript: finalTranscript,
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to reach GoldenHour AI backend.';
        setTextError(msg);
      } finally {
        setIsSendingText(false);
      }
    },
    [
      pendingUpdate,
      handleConfirmPending,
      transcript,
      record,
      preAlert,
      handleDownloadHandover,
      syncToBackend,
      appendAudit,
      persistTriageActionToCloud,
    ]
  );

  const handleSelectNearbyHospital = useCallback(
    (hospital: NearbyHospital, options?: { autoSelected?: boolean }) => {
      const now = formatTimeHHMM();
      const checklist: Record<string, boolean> = {};
      for (const item of record.severity.prepareItems) {
        checklist[item] = preAlert.preparedChecklist[item] ?? false;
      }

      const nextPreAlert: PreAlertState = {
        sent: true,
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        etaMinutes: hospital.etaMinutes,
        sentAt: now,
        mapsUrl: hospital.mapsUrl,
        erAcknowledged: false,
        preparedChecklist: checklist,
      };

      const notePrefix = options?.autoSelected
        ? 'RED patient auto-match pre-alert sent'
        : 'Pre-alert sent';

      const nextTranscript: TranscriptMessage[] = [
        ...transcript,
        {
          id: `pa-${Date.now()}`,
          role: 'agent',
          text: `${notePrefix}: ${hospital.name} • ETA ${hospital.etaMinutes} min. ER Dashboard updated.`,
          time: now,
          toolUsed: 'find_hospital() · send_prealert()',
        },
      ];

      const actor: AuditEntry['actor'] = options?.autoSelected
        ? 'GoldenHour Agent'
        : 'Paramedic';
      const actionMsg = `${
        options?.autoSelected
          ? 'Auto-selected nearest hospital for RED patient'
          : 'Selected hospital'
      }: ${hospital.name} (${hospital.distanceKm.toFixed(1)} km · ETA ${hospital.etaMinutes} min)`;

      setPreAlert(nextPreAlert);
      setTranscript(nextTranscript);
      appendAudit(actor, actionMsg);
      void persistTriageActionToCloud(record, nextPreAlert, actor, actionMsg);
      syncToBackend({ preAlert: nextPreAlert, transcript: nextTranscript });
    },
    [
      record,
      preAlert.preparedChecklist,
      transcript,
      syncToBackend,
      appendAudit,
      persistTriageActionToCloud,
    ]
  );

  const handleStartNewTrip = useCallback(() => {
    const nextNum = 215 + Math.floor(Math.random() * 70);
    const fresh = EMPTY_TRIP_TEMPLATE(`A-${nextNum}`);
    const matches = findBestHospital(fresh, SAMPLE_HOSPITALS);
    const defaultHospital = matches[0].hospital;
    const now = formatTimeHHMM();

    const freshPreAlert: PreAlertState = {
      sent: false,
      hospitalId: defaultHospital.id,
      hospitalName: defaultHospital.name,
      etaMinutes: defaultHospital.etaMinutes,
      sentAt: now,
      mapsUrl: buildGoogleMapsDirectionsUrl(defaultHospital),
      erAcknowledged: false,
      preparedChecklist: {},
    };

    const freshTranscript: TranscriptMessage[] = [
      {
        id: `new-${Date.now()}`,
        role: 'agent',
        text: `Naya Trip #${fresh.tripId} shuru hua. Patient ki condition, vitals ya incident boliye.`,
        time: now,
      },
    ];

    setRecord(fresh);
    setPreAlert(freshPreAlert);
    setPendingUpdate(null);
    setHandoverGenerated(false);
    setTranscript(freshTranscript);
    setActiveCloudTripDocId(null);
    setActiveCloudTripStatus('active');
    setAuditLog([
      {
        id: `aud-new-${Date.now()}`,
        time: now,
        actor: 'System',
        action: `Started new ambulance Trip #${fresh.tripId}`,
      },
    ]);

    if (verifiedUid) {
      void createCloudTripWithInitialAudit(
        verifiedUid,
        fresh,
        freshPreAlert,
        `Started new ambulance Trip #${fresh.tripId}`,
        now
      )
        .then((createdId) => {
          setActiveCloudTripDocId(createdId);
          setActiveCloudTripStatus('active');
        })
        .catch(() => {
          showTempCloudNotice('Naya trip cloud mein create nahi ho paaya.');
        });
    }

    syncToBackend({
      record: fresh,
      preAlert: freshPreAlert,
      pendingUpdate: null,
      transcript: freshTranscript,
    });
  }, [syncToBackend, verifiedUid, showTempCloudNotice]);

  const allERPatients = useMemo<ERPatientCard[]>(() => {
    const liveCard = buildLiveERCard(record, preAlert);
    return [liveCard, ...otherPatients];
  }, [record, preAlert, otherPatients]);

  const handleTogglePrepItem = useCallback(
    (patientId: string, item: string) => {
      if (patientId === `er-${record.tripId}`) {
        const nextVal = !preAlert.preparedChecklist[item];
        const nextPreAlert: PreAlertState = {
          ...preAlert,
          preparedChecklist: {
            ...preAlert.preparedChecklist,
            [item]: nextVal,
          },
        };
        const actionMsg = `${item} marked ${nextVal ? 'ready' : 'pending'}`;
        setPreAlert(nextPreAlert);
        appendAudit('Hospital ER', actionMsg);
        void persistERReadinessToCloud(record, nextPreAlert, actionMsg);
        syncToBackend({ preAlert: nextPreAlert });
        return;
      }

      const nextOthers = otherPatients.map((p) =>
        p.id === patientId
          ? {
              ...p,
              preparedChecklist: {
                ...p.preparedChecklist,
                [item]: !p.preparedChecklist[item],
              },
            }
          : p
      );
      setOtherPatients(nextOthers);
      syncToBackend({ otherPatients: nextOthers });
    },
    [
      record,
      preAlert,
      otherPatients,
      syncToBackend,
      appendAudit,
      persistERReadinessToCloud,
    ]
  );

  const handleAcknowledgePatient = useCallback(
    (patientId: string) => {
      const now = formatTimeHHMM();
      if (patientId === `er-${record.tripId}`) {
        const nextPreAlert: PreAlertState = {
          ...preAlert,
          erAcknowledged: true,
          acknowledgedAt: now,
        };
        const actionMsg = `ER team acknowledged incoming Trip #${record.tripId}`;
        setPreAlert(nextPreAlert);
        appendAudit('Hospital ER', actionMsg);
        void persistERReadinessToCloud(record, nextPreAlert, actionMsg);
        syncToBackend({ preAlert: nextPreAlert });
        return;
      }

      const nextOthers = otherPatients.map((p) =>
        p.id === patientId ? { ...p, erAcknowledged: true } : p
      );
      setOtherPatients(nextOthers);
      syncToBackend({ otherPatients: nextOthers });
    },
    [
      record,
      preAlert,
      otherPatients,
      syncToBackend,
      appendAudit,
      persistERReadinessToCloud,
    ]
  );

  const handleSendERCommand = useCallback(
    async (command: string) => {
      const cleaned = command.trim();
      if (!cleaned) return;
      setIsSendingERCommand(true);
      setErAgentError(null);
      try {
        const res = await fetch('/api/adk/hospital/turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            command: cleaned,
            record,
            preAlert,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'ER agent command failed.');
        }

        setRecord(data.record);
        setPreAlert(data.preAlert);
        const toolsLabel =
          Array.isArray(data.toolsCalled) && data.toolsCalled.length > 0
            ? ` (${data.toolsCalled.join(', ')})`
            : '';
        setErAgentReply(`${data.reply}${toolsLabel}`);

        const actionMsg = `Hospital ER ADK${toolsLabel}: ${cleaned}`;
        appendAudit('Hospital ER', actionMsg);
        void persistERReadinessToCloud(data.record, data.preAlert, actionMsg);
        syncToBackend({ record: data.record, preAlert: data.preAlert });

        if (data.triggerPdfDownload) {
          handleDownloadHandover(data.record, data.preAlert);
        }
      } catch (err) {
        setErAgentError(
          err instanceof Error ? err.message : 'Unable to run ER agent command.'
        );
      } finally {
        setIsSendingERCommand(false);
      }
    },
    [
      record,
      preAlert,
      appendAudit,
      persistERReadinessToCloud,
      syncToBackend,
      handleDownloadHandover,
    ]
  );

  // Derive active 6-step continuous pipeline stage
  const pipelineStage: PipelineStage = useMemo(() => {
    if (live.status === 'live') return 'speak';
    if (isSendingText) return 'extract';
    if (pendingUpdate) return 'confirm';
    if (handoverGenerated) return 'handover';
    if (preAlert.sent) return 'act';
    return 'speak';
  }, [live.status, isSendingText, pendingUpdate, handoverGenerated, preAlert.sent]);

  const userFirstName = useMemo(() => {
    if (!user) return '';
    const raw = user.displayName || user.email?.split('@')[0] || 'Clinician';
    return raw.split(' ')[0].slice(0, 14);
  }, [user]);

  return (
    <div className="min-h-dvh bg-[#0B0F14] text-[#F3F6FA] flex flex-col">
      {/* Compact 3-Zone Top App Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#0B0F14]/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Single-line Brand + Active Trip */}
          <div className="text-sm sm:text-lg font-extrabold tracking-tight text-[#F3F6FA] whitespace-nowrap shrink-0">
            <span className="text-red-400">GoldenHour</span>
            <span className="text-slate-500 mx-1.5 sm:mx-2 font-normal" aria-hidden="true">
              •
            </span>
            <span className="font-mono tabular-nums font-semibold text-xs sm:text-base text-slate-200">
              Trip #{record.tripId}
            </span>
          </div>

          {/* Zone 2: Desktop Tab Navigation */}
          <nav
            aria-label="Primary Views"
            className="hidden lg:flex items-center gap-6 text-sm font-semibold"
          >
            <button
              type="button"
              onClick={() => setActiveTab('paramedic')}
              aria-current={activeTab === 'paramedic' ? 'page' : undefined}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === 'paramedic'
                  ? 'text-red-400 border-red-400'
                  : 'text-slate-400 border-transparent hover:text-[#F3F6FA]'
              }`}
            >
              Paramedic View
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('er')}
              aria-current={activeTab === 'er' ? 'page' : undefined}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === 'er'
                  ? 'text-red-400 border-red-400'
                  : 'text-slate-400 border-transparent hover:text-[#F3F6FA]'
              }`}
            >
              Hospital ER Dashboard ({allERPatients.length})
            </button>
          </nav>

          {/* Zone 3: Firebase Auth + Handover PDF */}
          <div className="flex items-center gap-2 shrink-0">
            {authReady && user ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                title={`Signed in as ${user.email ?? userFirstName} — click to sign out`}
                className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{userFirstName}</span>
                <LogOut className="w-3.5 h-3.5 text-emerald-200/80 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void signInWithGoogle()}
                className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 border border-white/15 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>{isSigningIn ? 'Signing in...' : 'Sign In'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleDownloadHandover()}
              className="min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[#F3F6FA] border border-white/15 font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <FileDown className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="hidden sm:inline">Handover PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>
          </div>
        </div>
      </header>

      {/* Firebase Auth / Cloud Sync Strip (only shown when signed in or when an auth/cloud alert needs attention) */}
      {(authError || cloudNotice || (authReady && user)) && (
        <div className="border-b border-white/[0.06] bg-[#10161E]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            {authError ? (
              <div className="flex items-center justify-between gap-3 w-full text-red-300">
                <span>{authError}</span>
                <button
                  type="button"
                  onClick={clearAuthError}
                  aria-label="Dismiss auth error"
                  className="p-1 rounded-lg hover:bg-white/10 text-red-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : cloudNotice ? (
              <div className="flex items-center justify-between gap-3 w-full text-amber-200">
                <span>{cloudNotice}</span>
                <button
                  type="button"
                  onClick={() => setCloudNotice(null)}
                  aria-label="Dismiss notice"
                  className="p-1 rounded-lg hover:bg-white/10 text-amber-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : user ? (
              <>
                <div className="flex items-center gap-2 text-slate-300 min-w-0">
                  <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  {activeCloudTripDocId ? (
                    <span className="truncate">
                      Firebase Sync:{' '}
                      <strong className="text-[#F3F6FA] font-mono">
                        Trip #{record.tripId}
                      </strong>
                      {activeCloudTripStatus === 'handover_complete' && (
                        <span className="ml-2 inline-flex items-center gap-1 text-amber-300 font-semibold">
                          <Lock className="w-3 h-3" /> Handover Locked
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="truncate">
                      Firebase ready • Current trip cloud mein save karein:
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {!activeCloudTripDocId && (
                    <button
                      type="button"
                      disabled={isSavingCloud}
                      onClick={() => void handleSaveCurrentTripToCloud()}
                      className="min-h-[32px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors disabled:opacity-60"
                    >
                      {isSavingCloud ? 'Saving...' : 'Save Trip to Cloud'}
                    </button>
                  )}

                  {cloudTrips.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
                      <span className="text-slate-400 hidden sm:inline">Saved Trips:</span>
                      {cloudTrips.slice(0, 4).map((t) => {
                        const selected = t.docId === activeCloudTripDocId;
                        return (
                          <button
                            key={t.docId}
                            type="button"
                            onClick={() => handleSelectCloudTrip(t)}
                            className={`min-h-[30px] px-2.5 py-1 rounded-lg font-mono text-xs font-semibold border transition-colors whitespace-nowrap ${
                              selected
                                ? 'bg-red-500/20 border-red-400/50 text-red-200'
                                : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                            }`}
                          >
                            #{t.tripId}
                            {t.status === 'handover_complete' ? ' ✓' : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Main Screen Content */}
      <main className="flex-1">
        {activeTab === 'paramedic' ? (
          <ParamedicView
            record={record}
            preAlert={preAlert}
            pendingUpdate={pendingUpdate}
            transcript={transcript}
            pipelineStage={pipelineStage}
            liveStatus={live.status}
            liveAudioLevel={live.audioLevel}
            liveError={live.error}
            isSendingText={isSendingText}
            textError={textError}
            handoverNotice={handoverNotice}
            onToggleLiveMic={() => void live.startSession()}
            onClearLiveError={live.clearError}
            onSendUtterance={(u) => void handleSendUtterance(u)}
            onConfirmPending={handleConfirmPending}
            onDiscardPending={handleDiscardPending}
            onOpenHospitalSheet={() => setHospitalSheetOpen(true)}
            onDownloadHandover={() => handleDownloadHandover()}
            onStartNewTrip={handleStartNewTrip}
          />
        ) : (
          <ERDashboardView
            hospitalName={preAlert.hospitalName}
            mapsUrl={preAlert.mapsUrl}
            patients={allERPatients}
            auditLog={auditLog}
            isSendingERCommand={isSendingERCommand}
            erAgentReply={erAgentReply}
            erAgentError={erAgentError}
            onSendERCommand={(cmd) => void handleSendERCommand(cmd)}
            onTogglePrepItem={handleTogglePrepItem}
            onAcknowledgePatient={handleAcknowledgePatient}
            onDownloadLiveHandover={() => handleDownloadHandover()}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile Screen Tabs"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[58px] bg-[#0B0F14]/95 backdrop-blur-md border-t border-white/[0.08] grid grid-cols-2"
      >
        <button
          type="button"
          onClick={() => setActiveTab('paramedic')}
          aria-current={activeTab === 'paramedic' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${
            activeTab === 'paramedic' ? 'text-red-400' : 'text-slate-400'
          }`}
        >
          <Activity className="w-5 h-5" />
          <span>Paramedic</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('er')}
          aria-current={activeTab === 'er' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${
            activeTab === 'er' ? 'text-red-400' : 'text-slate-400'
          }`}
        >
          <Hospital className="w-5 h-5" />
          <span>ER Dashboard ({allERPatients.length})</span>
        </button>
      </nav>

      {/* Paas ke Hospital Drawer / Modal */}
      <HospitalMatchSheet
        open={hospitalSheetOpen}
        severity={record.severity.level}
        preAlert={preAlert}
        onClose={() => setHospitalSheetOpen(false)}
        onSelectNearbyHospital={handleSelectNearbyHospital}
      />
    </div>
  );
}
