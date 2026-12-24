'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Speak instead of typing, using the browser's own speech recognition
 * (Chrome, Edge, Safari). Nothing is sent to our servers.
 */

type RecognitionResultList = ArrayLike<ArrayLike<{ transcript: string }>>;

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: RecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const speechWindow = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

const MESSAGES = {
  unsupported: 'Voice typing isn’t available in this browser. Try Chrome, Edge or Safari, or just type.',
  listening: 'Listening… just talk. Tap the mic again when you’re done.',
  denied: 'We couldn’t use your microphone. Allow it in your browser, or just type.',
  silence: 'We didn’t catch that. Try again, or type instead.',
  stopped: 'Voice stopped. Tap the mic to try again, or type.',
  failed: 'Voice couldn’t start. You can type instead.',
} as const;

const errorMessage = (error: string) =>
  error === 'not-allowed' || error === 'service-not-allowed'
    ? MESSAGES.denied
    : error === 'no-speech'
      ? MESSAGES.silence
      : MESSAGES.stopped;

/**
 * `value` is the field's current text; spoken words are added after anything
 * the person typed themselves. Returns whether it's listening, a status line to
 * show, and `toggle` for the mic button.
 */
export function useSpeechInput(value: string, onChange: (next: string) => void) {
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState('');
  const recognition = useRef<Recognition | null>(null);
  const typedBefore = useRef('');

  useEffect(() => () => recognition.current?.stop(), []);

  const stop = useCallback(() => {
    recognition.current?.stop();
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const Constructor = recognitionConstructor();
    if (!Constructor) {
      setStatus(MESSAGES.unsupported);
      return;
    }

    const instance = new Constructor();
    instance.lang = 'en-GB';
    instance.interimResults = true;
    instance.continuous = true;
    typedBefore.current = value.trim();

    instance.onresult = (event) => {
      let said = '';
      for (let i = 0; i < event.results.length; i++) said += event.results[i][0].transcript;
      said = said.trim();
      if (said) said = said.charAt(0).toUpperCase() + said.slice(1);
      onChange(typedBefore.current ? `${typedBefore.current} ${said}` : said);
    };
    instance.onerror = (event) => setStatus(errorMessage(event.error));
    instance.onend = () => {
      setListening(false);
      setStatus((current) => (current === MESSAGES.listening ? '' : current));
    };

    try {
      instance.start();
      recognition.current = instance;
      setStatus(MESSAGES.listening);
      setListening(true);
    } catch {
      setStatus(MESSAGES.failed);
    }
  }, [value, onChange]);

  const toggle = useCallback(() => (listening ? stop() : start()), [listening, start, stop]);

  return { listening, status, toggle };
}
