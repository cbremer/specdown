import { bridgeDesktopPlatform, bridgeReaderVoiceSettings } from './bridge.js';

/** @typedef {{id:string, name:string, language:string, quality:'default'|'enhanced'|'premium'}} ReaderVoice */
/** @typedef {{voices:ReaderVoice[], selectedVoiceId:string}|{error:string}} ReaderVoiceReply */

let readerVoiceSerial = 0;
export function newReaderVoiceId() {
  return 'voice-' + Date.now().toString(36) + '-' + ++readerVoiceSerial;
}

export function hasReaderVoicePicker() {
  return (
    !!(window.iosNative && window.webkit?.messageHandlers?.specdown) ||
    !!bridgeReaderVoiceSettings()
  );
}

/** Chromium can expose additional installed voices beyond the host engine on Windows and Linux. */
export function readerUsesPortableSpeech() {
  const platform = bridgeDesktopPlatform();
  return platform === 'win32' || platform === 'linux';
}

/** @param {SpeechSynthesisVoice} voice */
export function readerWebVoiceId(voice) {
  return 'web:' + (voice.voiceURI || voice.name);
}

/** Some Chromium voices arrive asynchronously after getVoices() is first called.
 * @returns {Promise<ReaderVoice[]>} */
async function desktopLocalWebVoices() {
  const synth = window.speechSynthesis;
  if (!readerUsesPortableSpeech() || !synth || !window.SpeechSynthesisUtterance)
    return [];
  if (!synth.getVoices().length) {
    await new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        synth.removeEventListener('voiceschanged', finish);
        resolve(undefined);
      };
      const timer = window.setTimeout(finish, 800);
      synth.addEventListener('voiceschanged', finish);
      if (synth.getVoices().length) finish();
    });
  }
  return synth
    .getVoices()
    .filter((voice) => voice.localService)
    .map((voice) => ({
      id: readerWebVoiceId(voice),
      name: voice.name,
      language: voice.lang,
      quality: 'default',
    }));
}

/** @param {NonNullable<ReturnType<typeof bridgeReaderVoiceSettings>>} settings
 * @param {'list'|'select'} action @param {string} [voiceId] */
async function desktopReaderVoices(settings, action, voiceId) {
  // Keep the Web Speech catalog useful if a portable host engine isn't installed.
  const [native, web] = await Promise.all([
    settings.list().catch((error) => {
      if (readerUsesPortableSpeech()) return [];
      throw error;
    }),
    desktopLocalWebVoices(),
  ]);
  const voices = native.map((voice) => ({
    ...voice,
    id: 'native:' + voice.id,
  }));
  const selected = settings.get();
  // Two engines can expose the same OS voice. Prefer native for new choices
  // while retaining a previously selected Web Speech voice's exact identity.
  const hostNames = new Set(
    voices.map((v) => v.language.toLowerCase() + '/' + v.name)
  );
  for (const voice of web) {
    if (
      voice.id === selected ||
      !hostNames.has(voice.language.toLowerCase() + '/' + voice.name)
    )
      voices.push(voice);
  }
  if (action === 'select') {
    if (
      voiceId === undefined ||
      (voiceId && !voices.some((voice) => voice.id === voiceId))
    ) {
      throw new Error('That reading voice is no longer available.');
    }
    if (!(await settings.set(voiceId)))
      throw new Error('The reading voice could not be saved.');
  }
  const current = settings.get();
  return {
    voices,
    selectedVoiceId: voices.some((voice) => voice.id === current)
      ? current
      : '',
  };
}

/** @type {Map<string, (reply:ReaderVoiceReply)=>void>} */
const readerVoiceRequests = new Map();
/** @param {string} id @param {ReaderVoiceReply} reply */
function deliverReaderVoiceReply(id, reply) {
  readerVoiceRequests.get(id)?.(reply);
}

/** @param {'list'|'select'} action @param {string} [voiceId]
 * @returns {Promise<{voices:ReaderVoice[], selectedVoiceId:string}>} */
export function requestReaderVoices(action, voiceId) {
  const desktop = bridgeReaderVoiceSettings();
  if (desktop && !window.iosNative)
    return desktopReaderVoices(desktop, action, voiceId);
  const requestId = newReaderVoiceId();
  const handler = window.webkit?.messageHandlers?.specdown;
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error('Reading voices are unavailable.'));
    const timer = window.setTimeout(() => {
      finish();
      fail();
    }, 5000);
    function finish() {
      clearTimeout(timer);
      readerVoiceRequests.delete(requestId);
      if (
        !readerVoiceRequests.size &&
        window.specdownVoiceResult === deliverReaderVoiceReply
      )
        delete window.specdownVoiceResult;
    }
    /** @param {ReaderVoiceReply} reply */
    function receive(reply) {
      finish();
      if (reply && 'voices' in reply && Array.isArray(reply.voices))
        resolve(reply);
      else fail();
    }
    readerVoiceRequests.set(requestId, receive);
    window.specdownVoiceResult = deliverReaderVoiceReply;
    try {
      if (!handler) throw new Error();
      handler.postMessage({
        action: 'readerVoice',
        data: {
          requestId,
          action,
          ...(voiceId === undefined ? {} : { voiceId }),
        },
      });
    } catch {
      finish();
      fail();
    }
  });
}
