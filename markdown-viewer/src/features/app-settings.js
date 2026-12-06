import { createSdModal } from '../core/modal.js';
import { canRestoreNonEditableFocus, trapFocus } from '../core/focus-trap.js';
import { requestAppIconPickerIfAvailable } from '../platform/ios-chrome.js';
import {
  hasReaderVoicePicker,
  requestReaderVoices,
} from '../platform/reader-voice.js';
import { openReadingVoice } from './read-aloud.js';
import { bridgeOpenAppIconPicker } from '../platform/bridge.js';

export function setupAppSettingsMenu() {
  const entry = document.getElementById('ios-app-settings-menu-item');
  const menu = document.getElementById('header-more-menu');
  const toggle = document.getElementById('header-more-toggle');
  if (!hasReaderVoicePicker() || !entry || !menu || !toggle) return;
  entry.hidden = false;
  toggle.setAttribute('aria-label', 'App menu');
  entry.addEventListener('click', (event) => {
    event.stopPropagation();
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    openAppSettings(toggle);
  });
}

/** @param {HTMLElement} opener */
function openAppSettings(opener) {
  if (
    !hasReaderVoicePicker() ||
    document.querySelector('#ios-settings-dialog, #reader-voice-dialog')
  )
    return;
  const { scrim, dialog, body } = createSdModal({
    title: 'Settings',
    size: 'sm',
    onClose: () => {
      releaseFocus();
      scrim.remove();
      if (canRestoreNonEditableFocus(opener))
        opener.focus({ preventScroll: true });
    },
  });
  scrim.id = 'ios-settings-dialog';
  scrim.addEventListener('keydown', (event) => event.stopPropagation());
  const icon = document.createElement('button');
  const voice = document.createElement('button');
  for (const row of [icon, voice]) {
    row.type = 'button';
    row.className = 'ios-settings-row';
    row.setAttribute('aria-haspopup', 'dialog');
  }
  icon.textContent = 'App Icon';
  icon.addEventListener('click', () => {
    if (!requestAppIconPickerIfAvailable()) bridgeOpenAppIconPicker();
  });
  voice.textContent = 'Reading Voice';
  const current = document.createElement('span');
  current.className = 'ios-settings-value';
  current.id = 'ios-settings-current-voice';
  voice.append(current);
  voice.setAttribute('aria-label', 'Reading Voice');
  voice.setAttribute('aria-describedby', current.id);
  let refreshCount = 0;
  async function refreshVoice() {
    const request = ++refreshCount;
    try {
      const { voices, selectedVoiceId } = await requestReaderVoices('list');
      if (request !== refreshCount) return;
      current.textContent =
        voices.find((item) => item.id === selectedVoiceId)?.name ?? 'Automatic';
    } catch {
      if (request === refreshCount) current.textContent = '';
    }
  }
  voice.addEventListener('click', () => {
    scrim.hidden = true;
    openReadingVoice(() => {
      scrim.hidden = false;
      void refreshVoice();
      if (!document.hidden) voice.focus({ preventScroll: true });
    });
  });
  body.append(icon, voice);
  document.body.append(scrim);
  const releaseFocus = trapFocus(scrim);
  dialog.focus({ preventScroll: true });
  void refreshVoice();
}
