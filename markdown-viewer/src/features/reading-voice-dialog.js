import { createSdModal } from '../core/modal.js';
import { bridgeDesktopPlatform } from '../platform/bridge.js';
import { trapFocus } from '../core/focus-trap.js';
import { requestReaderVoices } from '../platform/reader-voice.js';
import { previewReaderVoice } from '../platform/speech.js';

/** @param {number} rate
 * @param {(resume:boolean)=>void} onClose */
export function createReadingVoiceDialog(rate, onClose) {
  let closed = false;
  let saving = false;
  let interrupted = false;
  let previewToken = 0;
  let timeout = 0;
  /** @type {null|(()=>void)} */
  let disposePreview = null;
  function stopPreview() {
    previewToken++;
    clearTimeout(timeout);
    disposePreview?.();
    disposePreview = null;
    preview.textContent = 'Preview';
  }
  function dismiss(resume = true) {
    if (closed) return;
    closed = true;
    stopPreview();
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
    releaseFocus();
    scrim.remove();
    onClose(resume && !interrupted);
  }
  const onPageHide = () => dismiss(false);
  const onVisibility = () => {
    if (document.hidden) dismiss(false);
  };
  const { scrim, dialog, body, footer } = createSdModal({
    title: 'Reading Voice',
    size: 'sm',
    onClose: () => {
      if (!saving) dismiss();
    },
  });
  scrim.id = 'reader-voice-dialog';
  // Keep global document shortcuts from starting a reading session behind the dialog.
  scrim.addEventListener('keydown', (event) => event.stopPropagation());
  const select = document.createElement('select');
  select.id = 'reading-voice-choice';
  const label = document.createElement('label');
  label.textContent = 'Voice';
  label.htmlFor = select.id;
  const automaticHelp = document.createElement('p');
  automaticHelp.id = 'reading-voice-automatic-help';
  const platform = bridgeDesktopPlatform();
  if (platform === 'darwin') {
    automaticHelp.textContent =
      'Automatic lets macOS choose the reading voice. It may sound different from Siri.';
  } else if (platform) {
    automaticHelp.textContent =
      'Automatic chooses an installed reading voice for your language.';
  } else {
    automaticHelp.textContent =
      'Automatic uses the iOS reading voice. If you chose a Siri voice, iOS gives apps another voice in the same language.';
  }
  automaticHelp.hidden = true;
  function updateAutomaticHelp() {
    automaticHelp.hidden = select.value !== '';
    if (automaticHelp.hidden) select.removeAttribute('aria-describedby');
    else select.setAttribute('aria-describedby', automaticHelp.id);
  }
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.textContent = 'Loading voices…';
  const preview = document.createElement('button');
  const use = document.createElement('button');
  preview.type = use.type = 'button';
  preview.className = use.className = 'sd-button';
  use.classList.add('reading-voice-use');
  preview.textContent = 'Preview';
  use.textContent = 'Use voice';
  select.disabled = preview.disabled = use.disabled = true;
  body.append(label, select, automaticHelp, status);
  footer().append(preview, use);
  document.body.append(scrim);
  const releaseFocus = trapFocus(scrim);
  dialog.focus({ preventScroll: true });
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);

  // Group by the voice's installed language, keeping the user's preferred language first.
  // On Linux Chromium can include the POSIX 'c' locale, which Intl rejects as a language tag.
  const display = new Intl.DisplayNames(undefined, {
    type: 'language',
  });
  function load() {
    requestReaderVoices('list')
      .then(({ voices, selectedVoiceId }) => {
        if (closed) return;
        select.replaceChildren(new Option('Automatic', ''));
        const preferred = navigator.language.toLowerCase().split('-')[0];
        /** @type {Map<string, HTMLOptGroupElement>} */
        const groups = new Map();
        for (const voice of voices) {
          const code = voice.language.replaceAll('_', '-');
          let language = code;
          try {
            language = display.of(code) || code;
          } catch {}
          let group = groups.get(code);
          if (!group) {
            group = document.createElement('optgroup');
            group.label = language;
            groups.set(code, group);
          }
          const quality =
            { default: '', enhanced: ' (Enhanced)', premium: ' (Premium)' }[
              voice.quality
            ] || '';
          group.append(new Option(voice.name + quality, voice.id));
        }
        const sorted = [...groups.entries()].sort(
          ([a, first], [b, second]) =>
            Number(b.toLowerCase().split('-')[0] === preferred) -
              Number(a.toLowerCase().split('-')[0] === preferred) ||
            first.label.localeCompare(second.label)
        );
        for (const [, group] of sorted) select.append(group);
        select.value = selectedVoiceId;
        if (select.selectedIndex < 0) select.value = '';
        updateAutomaticHelp();
        preview.disabled = !voices.length;
        select.disabled = use.disabled = !voices.length && !platform;
        if (voices.length) status.textContent = '';
        else if (platform === 'linux')
          status.textContent =
            'Install eSpeak NG or a local speech voice, then reopen Reading Voice.';
        else if (platform)
          status.textContent =
            'Add a reading voice in your system settings, then reopen Reading Voice.';
        else
          status.textContent =
            'Add a voice in Settings → Accessibility → Read & Speak → Voices.';
      })
      .catch(() => {
        if (!closed)
          status.textContent =
            'Voices could not be loaded. Close and reopen the picker to try again.';
      });
  }
  select.addEventListener('change', () => {
    updateAutomaticHelp();
    stopPreview();
    status.textContent = '';
  });
  preview.addEventListener('click', () => {
    if (disposePreview) {
      stopPreview();
      return;
    }
    const token = ++previewToken;
    status.textContent = '';
    preview.textContent = 'Stop preview';
    function previewFailed() {
      stopPreview();
      status.textContent = 'This voice could not be previewed.';
    }
    try {
      disposePreview = previewReaderVoice(select.value, rate, (type) =>
        queueMicrotask(() => {
          if (closed || token !== previewToken || type === 'start') return;
          if (type === 'error') {
            previewFailed();
            return;
          }
          if (type === 'interrupted') interrupted = true;
          stopPreview();
        })
      );
      timeout = window.setTimeout(previewFailed, 15000);
    } catch {
      previewFailed();
    }
  });
  use.addEventListener('click', async () => {
    saving = true;
    stopPreview();
    select.disabled = preview.disabled = use.disabled = true;
    try {
      await requestReaderVoices('select', select.value);
      if (!closed) dismiss();
    } catch {
      if (!closed) {
        status.textContent =
          'This voice could not be saved. Close and reopen the picker to refresh the voices.';
        select.disabled = preview.disabled = use.disabled = false;
      }
    } finally {
      saving = false;
    }
  });
  load();
  return () => dismiss(false);
}
