'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition';
import { toast } from 'react-toastify';

const MAX_RECORDING_SECONDS = 30;

function pickSupportedAudioMime(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export const useVoiceRecognition = (
  isIOSDeviceState: boolean,
  isMobileDeviceState: boolean,
  onTranscriptReceived: (transcript: string) => void,
) => {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [canRecordAudio, setCanRecordAudio] = useState(false);
  const [hasWebSpeech, setHasWebSpeech] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelFlagRef = useRef(false);
  const usingWebSpeechRef = useRef(false);
  const onTranscriptRef = useRef(onTranscriptReceived);

  useEffect(() => {
    onTranscriptRef.current = onTranscriptReceived;
  }, [onTranscriptReceived]);

  const { browserSupportsSpeechRecognition, finalTranscript, resetTranscript } = useSpeechRecognition();

  useEffect(() => {
    setHasWebSpeech(Boolean(browserSupportsSpeechRecognition) && !isIOSDeviceState);
  }, [browserSupportsSpeechRecognition, isIOSDeviceState]);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const cleanupStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  }, []);

  useEffect(() => {
    setCanRecordAudio(
      typeof window !== 'undefined' &&
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== 'undefined',
    );
    return () => {
      stopTimer();
      cleanupStream();
    };
  }, [stopTimer, cleanupStream]);

  // Legacy Web Speech API fallback (only used if MediaRecorder is unavailable)
  useEffect(() => {
    if (usingWebSpeechRef.current && finalTranscript && !isListening) {
      usingWebSpeechRef.current = false;
      const text = finalTranscript.trim();
      resetTranscript();
      if (text) onTranscriptRef.current(text);
    }
  }, [finalTranscript, isListening, resetTranscript]);

  const uploadAndTranscribe = useCallback(async (blob: Blob, mimeType: string) => {
    setIsTranscribing(true);
    try {
      const formData = new FormData();
      const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      formData.append('audio', blob, `voice-search.${ext}`);

      const response = await fetch('/api/search/voice', {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();
      if (!response.ok || !data?.success || typeof data.transcript !== 'string') {
        throw new Error(data?.error || 'Spracherkennung fehlgeschlagen. Bitte versuche es erneut.');
      }
      const clean = data.transcript.trim();
      if (clean) {
        onTranscriptRef.current(clean);
      } else {
        toast.info('Wir konnten leider nichts verstehen. Bitte versuche es noch einmal.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Spracherkennung fehlgeschlagen.');
    } finally {
      setIsTranscribing(false);
    }
  }, []);

  const stopMediaRecording = useCallback((cancel = false) => {
    cancelFlagRef.current = cancel;
    stopTimer();
    setIsListening(false);
    setRecordingSeconds(0);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cleanupStream();
      }
    } else {
      cleanupStream();
    }
  }, [stopTimer, cleanupStream]);

  const cancelVoiceInput = useCallback(() => {
    if (usingWebSpeechRef.current) {
      usingWebSpeechRef.current = false;
      try {
        SpeechRecognition.abortListening();
      } catch {
        // ignore
      }
      resetTranscript();
      setIsListening(false);
      return;
    }
    stopMediaRecording(true);
  }, [resetTranscript, stopMediaRecording]);

  const startMediaRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelFlagRef.current = false;

      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const effectiveMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: effectiveMime });
        chunksRef.current = [];
        cleanupStream();
        if (cancelFlagRef.current) return;
        if (blob.size < 256) {
          toast.info('Die Aufnahme war zu kurz. Sprich kurz deinen Wunsch ein und stoppe danach.');
          return;
        }
        void uploadAndTranscribe(blob, effectiveMime);
      };

      recorder.onerror = () => {
        stopTimer();
        setIsListening(false);
        setRecordingSeconds(0);
        cleanupStream();
        toast.error('Fehler bei der Mikrofon-Aufnahme. Bitte versuche es erneut.');
      };

      recorder.start();
      setIsListening(true);
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS) {
            stopMediaRecording(false);
            return MAX_RECORDING_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch (err: any) {
      cleanupStream();
      setIsListening(false);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        toast.error('Bitte erlaube den Mikrofon-Zugriff in deinem Browser für die Sprachsuche.');
      } else if (err?.name === 'NotFoundError') {
        toast.error('Kein Mikrofon gefunden. Bitte nutze die Texteingabe.');
      } else {
        toast.error('Mikrofon konnte nicht gestartet werden. Bitte nutze die Texteingabe.');
      }
    }
  }, [cleanupStream, stopMediaRecording, stopTimer, uploadAndTranscribe]);

  const toggleVoiceInput = useCallback(() => {
    if (isTranscribing) return;

    // 1. Primary universal path: MediaRecorder + /api/search/voice (works on iOS Safari, Safari, Firefox, Chrome, Edge)
    if (canRecordAudio) {
      if (isListening) {
        stopMediaRecording(false);
      } else {
        void startMediaRecording();
      }
      return;
    }

    // 2. Fallback: Web Speech API on legacy browsers without MediaRecorder
    if (hasWebSpeech) {
      if (isListening) {
        SpeechRecognition.stopListening();
        setIsListening(false);
      } else {
        try {
          usingWebSpeechRef.current = true;
          resetTranscript();
          SpeechRecognition.startListening({
            language: 'de-DE',
            continuous: false,
            interimResults: false,
          });
          setIsListening(true);
        } catch {
          usingWebSpeechRef.current = false;
          setIsListening(false);
          toast.error('Fehler beim Starten der Spracherkennung. Bitte versuche es erneut.');
        }
      }
      return;
    }

    if (isMobileDeviceState) {
      toast.error('Spracherkennung wird auf diesem Gerät nicht unterstützt. Bitte nutze die Texteingabe.');
    } else {
      toast.error('Spracherkennung wird von diesem Browser nicht unterstützt. Bitte nutze die Texteingabe.');
    }
  }, [
    canRecordAudio,
    hasWebSpeech,
    isListening,
    isMobileDeviceState,
    isTranscribing,
    resetTranscript,
    startMediaRecording,
    stopMediaRecording,
  ]);

  return {
    isListening,
    isTranscribing,
    recordingSeconds,
    maxRecordingSeconds: MAX_RECORDING_SECONDS,
    browserSupportsSpeechRecognition: canRecordAudio || hasWebSpeech,
    toggleVoiceInput,
    cancelVoiceInput,
  };
};
