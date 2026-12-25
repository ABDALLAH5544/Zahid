import React, { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Send, Trash2 } from 'lucide-react';
import { t } from '../i18n/translations';
import type { Language } from '../types';
import { formatDuration } from '../utils/validation';

interface VoiceRecorderProps {
  lang: Language;
  onSend: (blob: Blob, durationSec: number, waveform: number[]) => Promise<void>;
  onCancel: () => void;
}

export function VoiceRecorder({ lang, onSend, onCancel }: VoiceRecorderProps) {
  const [status, setStatus] = useState<'starting' | 'recording' | 'paused' | 'preview' | 'error'>('starting');
  const [errorText, setErrorText] = useState('');
  const [duration, setDuration] = useState(0);
  const [bars, setBars] = useState<number[]>(() => Array(28).fill(0.18));
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [playingPreview, setPlayingPreview] = useState(false);
  const [sending, setSending] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const waveformHistoryRef = useRef<number[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const startedAtRef = useRef<number>(0);
  const elapsedRef = useRef<number>(0);

  const stopTracks = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;

    const startRecording = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus('error');
        setErrorText(t(lang, 'voiceMicDenied'));
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;

        // Setup Web Audio analyser for live waveform
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        }

        const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : MediaRecorder.isTypeSupported('audio/mp4')
              ? 'audio/mp4'
              : '';

        const recorder = new MediaRecorder(stream, preferredMime ? { mimeType: preferredMime } : undefined);
        mediaRecorderRef.current = recorder;
        chunksRef.current = [];
        waveformHistoryRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };

        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          blobRef.current = blob;
          const url = URL.createObjectURL(blob);
          setAudioUrl(url);
          setStatus('preview');
        };

        recorder.start(120);
        startedAtRef.current = Date.now();
        elapsedRef.current = 0;
        setStatus('recording');

        timerRef.current = setInterval(() => {
          if (mediaRecorderRef.current?.state === 'recording') {
            setDuration(elapsedRef.current + (Date.now() - startedAtRef.current) / 1000);
          }
        }, 120);

        const dataArr = new Uint8Array(32);
        const tick = () => {
          if (analyserRef.current && mediaRecorderRef.current?.state === 'recording') {
            analyserRef.current.getByteFrequencyData(dataArr);
            const avg = dataArr.reduce((a, b) => a + b, 0) / (dataArr.length * 255);
            const level = Math.max(0.12, Math.min(1, avg * 2.2));
            waveformHistoryRef.current.push(Number(level.toFixed(2)));
            setBars((prev) => [...prev.slice(1), level]);
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        setStatus('error');
        setErrorText(t(lang, 'voiceMicDenied'));
      }
    };

    startRecording();
    return () => {
      cancelled = true;
      stopTracks();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePauseResume = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      elapsedRef.current += (Date.now() - startedAtRef.current) / 1000;
      setStatus('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      startedAtRef.current = Date.now();
      setStatus('recording');
    }
  };

  const handleFinishPreview = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (rec.state === 'recording') {
        elapsedRef.current += (Date.now() - startedAtRef.current) / 1000;
        setDuration(elapsedRef.current);
      }
      rec.stop();
      stopTracks();
    }
  };

  const handleSend = async () => {
    if (sending) return;
    setSending(true);
    try {
      let blob = blobRef.current;
      let finalDuration = duration;
      if (!blob && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        blob = await new Promise<Blob>((resolve) => {
          const rec = mediaRecorderRef.current!;
          finalDuration = elapsedRef.current + (rec.state === 'recording' ? (Date.now() - startedAtRef.current) / 1000 : 0);
          rec.onstop = () => {
            resolve(new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' }));
          };
          rec.stop();
          stopTracks();
        });
      }
      if (blob && blob.size > 0) {
        // Downsample waveform to 36 bars
        const hist = waveformHistoryRef.current;
        const sampleCount = 36;
        const waveform: number[] = [];
        if (hist.length === 0) {
          for (let i = 0; i < sampleCount; i++) waveform.push(0.25 + (Math.sin(i * 0.7) * 0.25 + 0.2));
        } else {
          for (let i = 0; i < sampleCount; i++) {
            const idx = Math.min(hist.length - 1, Math.floor((i / sampleCount) * hist.length));
            waveform.push(hist[idx]);
          }
        }
        await onSend(blob, Math.max(0.5, finalDuration), waveform);
      }
    } finally {
      setSending(false);
    }
  };

  if (status === 'error') {
    return (
      <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-500">
        <span className="flex items-center gap-2">
          <Mic className="w-4 h-4 shrink-0" />
          <span>{errorText}</span>
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-medium shrink-0"
        >
          {t(lang, 'close')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-[#151F30] border border-[#7961F2]/30">
      <button
        type="button"
        onClick={() => { stopTracks(); onCancel(); }}
        className="w-10 h-10 rounded-xl flex items-center justify-center text-rose-500 hover:bg-rose-500/10 shrink-0"
        aria-label={t(lang, 'cancel')}
      >
        <Trash2 className="w-4 h-4" />
      </button>

      {status === 'preview' && audioUrl ? (
        <div className="flex-1 flex items-center gap-2.5 min-w-0">
          <audio
            ref={previewAudioRef}
            src={audioUrl}
            onEnded={() => setPlayingPreview(false)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => {
              const el = previewAudioRef.current;
              if (!el) return;
              if (playingPreview) {
                el.pause();
                setPlayingPreview(false);
              } else {
                el.play().catch(() => undefined);
                setPlayingPreview(true);
              }
            }}
            className="w-9 h-9 rounded-full bg-[#7961F2] text-white flex items-center justify-center shrink-0"
            aria-label={playingPreview ? 'Pause preview' : 'Play preview'}
          >
            {playingPreview ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <span className="text-xs font-medium text-slate-600 dark:text-[#CBD5E1] truncate">
            {t(lang, 'voicePreview')}
          </span>
          <span className="text-xs tabular-nums text-slate-500 dark:text-[#8B98AF] ms-auto">
            {formatDuration(duration)}
          </span>
        </div>
      ) : (
        <div className="flex-1 flex items-center gap-2.5 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              status === 'recording' ? 'bg-rose-500 animate-zw-record' : 'bg-amber-500'
            }`}
          />
          <span className="text-xs font-medium tabular-nums shrink-0 w-10">
            {formatDuration(duration)}
          </span>
          <div className="flex-1 flex items-center gap-0.5 h-7 overflow-hidden" aria-hidden="true">
            {bars.map((val, idx) => (
              <div
                key={idx}
                className="flex-1 rounded-full bg-[#7961F2] transition-all duration-100"
                style={{ height: `${Math.round(val * 100)}%`, minHeight: '4px', opacity: 0.4 + val * 0.6 }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={handlePauseResume}
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-200 dark:hover:bg-white/10 shrink-0"
            aria-label={status === 'paused' ? 'Resume recording' : 'Pause recording'}
          >
            {status === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleFinishPreview}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-[#101827] border border-slate-200 dark:border-white/10 hover:border-[#7961F2] shrink-0"
          >
            {t(lang, 'voicePreview')}
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={handleSend}
        disabled={sending}
        className="w-10 h-10 rounded-xl bg-gradient-to-r from-[#7961F2] to-[#4D8BFF] text-white flex items-center justify-center shrink-0 hover:opacity-95 disabled:opacity-60"
        aria-label={t(lang, 'send')}
      >
        <Send className="w-4 h-4" />
      </button>
    </div>
  );
}
