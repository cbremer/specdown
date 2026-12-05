/** @typedef {{id:string, name:string, language:string, quality:'default'|'enhanced'|'premium'}} ReaderVoice */
/** @typedef {{voices:ReaderVoice[], selectedVoiceId:string}|{error:string}} ReaderVoiceReply */

let readerVoiceSerial = 0;
export function newReaderVoiceId() {
  return 'voice-' + Date.now().toString(36) + '-' + ++readerVoiceSerial;
}

export function hasReaderVoicePicker() {
  return !!(window.iosNative && window.webkit?.messageHandlers?.specdown);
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
