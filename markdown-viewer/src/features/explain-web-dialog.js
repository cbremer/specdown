// @ts-check
import { createSdModal } from '../core/modal.js';
import { trapFocus } from '../core/focus-trap.js';
import { createExplainWebSources } from './explain-source.js';
import {
  explainWebPageHost,
  readExplainWebPage,
  searchExplainWeb,
} from './explain-web-search.js';

const wikipediaPrivacyUrl =
  'https://foundation.wikimedia.org/wiki/Policy:Privacy_policy';
const wikipediaLicenseUrl = 'https://creativecommons.org/licenses/by-sa/4.0/';

/** @typedef {ReturnType<typeof createExplainWebSources>[number]} ExplainWebPassage */

/** Only normalized public HTTPS sources reach this function.
 * @param {string} url @param {string} text */
export function explainWebLink(url, text) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.referrerPolicy = 'no-referrer';
  link.textContent = text;
  return link;
}

/** @param {() => boolean} modelAvailable @param {() => string} getDraft @param {() => void} changed */
export function createExplainWebDialog(modelAvailable, getDraft, changed) {
  /** @type {ExplainWebPassage[]} */
  let results = [];
  /** @type {ExplainWebPassage[]} */
  let selected = [];
  /** @type {((restore: boolean) => void) | null} */
  let close = null;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sd-turn-action explain-web-open';
  button.textContent = 'Find web sources…';
  button.setAttribute('aria-haspopup', 'dialog');
  button.addEventListener('click', open);

  function updateSelection() {
    button.textContent = selected.length
      ? `Edit web sources (${selected.length})…`
      : 'Find web sources…';
    changed();
  }

  function open() {
    if (close) return;
    /** @type {AbortController | null} */
    let pending = null;
    const modal = createSdModal({
      title: 'Web sources',
      scrimClass: 'explain-web-scrim',
      dialogClass: 'explain-web-dialog',
      onClose: () => close?.(true),
    });
    const form = document.createElement('form');
    form.className = 'explain-web-form';
    const modeLabel = document.createElement('label');
    modeLabel.textContent = 'Find sources';
    const mode = document.createElement('select');
    mode.add(new Option('Search Wikipedia', 'wiki'));
    mode.add(new Option('Read a public web page', 'page'));
    modeLabel.append(mode);
    const fieldLabel = document.createElement('label');
    const fieldName = document.createElement('span');
    const field = document.createElement('input');
    field.autocomplete = 'off';
    field.spellcheck = false;
    fieldLabel.append(fieldName, field);
    const disclosure = document.createElement('p');
    disclosure.id = 'explain-web-disclosure';
    field.setAttribute('aria-describedby', disclosure.id);
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'source-control source-primary';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'source-control';
    cancel.textContent = 'Cancel request';
    cancel.addEventListener('click', () => {
      cancelRequest();
      updateForm();
      status.textContent = 'Request canceled.';
      submit.focus();
    });
    const actions = document.createElement('div');
    actions.className = 'sd-scope-actions';
    actions.append(submit, cancel);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const list = document.createElement('ul');
    list.className = 'explain-web-results';
    list.setAttribute('aria-label', 'Web passages');
    form.append(modeLabel, fieldLabel, disclosure, actions);
    const attribution = document.createElement('p');
    attribution.className = 'sd-turn-status';
    attribution.append(
      'Excerpts from Wikipedia contributors · ',
      explainWebLink(wikipediaLicenseUrl, 'CC BY-SA 4.0')
    );
    modal.body.append(form, status, list, attribution);
    document.body.append(modal.scrim);
    const releaseTrap = trapFocus(modal.dialog);
    const viewport = window.visualViewport;
    function fitDialog() {
      if (!viewport) return;
      modal.scrim.style.top = viewport.offsetTop + 'px';
      modal.scrim.style.left = viewport.offsetLeft + 'px';
      modal.scrim.style.width = viewport.width + 'px';
      modal.scrim.style.height = viewport.height + 'px';
    }
    viewport?.addEventListener('resize', fitDialog);
    viewport?.addEventListener('scroll', fitDialog);
    fitDialog();

    function updateForm() {
      const isPage = mode.value === 'page';
      const value = field.value.trim();
      const host = isPage ? explainWebPageHost(value) : '';
      fieldName.textContent = isPage
        ? 'Public HTTPS page address'
        : 'Search words';
      field.type = isPage ? 'url' : 'text';
      field.maxLength = isPage ? 2048 : 240;
      field.placeholder = isPage ? 'https://example.org/article' : '';
      submit.textContent = isPage ? 'Read page' : 'Search Wikipedia';
      submit.disabled = !!pending || (isPage ? !host : !value);
      cancel.hidden = !pending;
      disclosure.textContent = isPage
        ? host
          ? `Read page sends this address to ${host}. The site can see your IP address.`
          : 'Read page sends the address above to its publisher, which can see your IP address.'
        : 'Search Wikipedia sends the words above to en.wikipedia.org, which can see your IP address. ';
      if (!isPage)
        disclosure.append(
          explainWebLink(wikipediaPrivacyUrl, 'Wikimedia privacy policy')
        );
    }

    function renderResults() {
      list.replaceChildren();
      const visible = [
        ...selected,
        ...results.filter((passage) => !selected.includes(passage)),
      ];
      attribution.hidden = !visible.some(
        (passage) => passage.domain === 'en.wikipedia.org'
      );
      visible.forEach((passage, index) => {
        const item = document.createElement('li');
        const title = explainWebLink(passage.url, passage.title);
        const publisher = document.createElement('p');
        publisher.className = 'sd-turn-status';
        publisher.textContent =
          passage.publisher === passage.domain
            ? passage.domain
            : `${passage.publisher} · ${passage.domain}`;
        const excerpt = document.createElement('p');
        excerpt.textContent = passage.text;
        item.append(title, publisher, excerpt);
        if (modelAvailable()) {
          const label = document.createElement('label');
          const check = document.createElement('input');
          check.type = 'checkbox';
          check.checked = selected.includes(passage);
          check.setAttribute(
            'aria-label',
            `Use passage ${index + 1} from ${passage.title} in answers`
          );
          check.addEventListener('change', () => {
            selected = check.checked
              ? [...selected, passage]
              : selected.filter((s) => s !== passage);
            updateSelection();
            for (const box of list.querySelectorAll('input'))
              box.disabled = !box.checked && selected.length >= 3;
            status.textContent = `${selected.length} of 3 web passages selected for on-device answers.`;
          });
          check.disabled = !check.checked && selected.length >= 3;
          label.append(check, ' Use in answers');
          item.append(label);
        }
        list.append(item);
      });
    }

    function cancelRequest() {
      pending?.abort();
      pending = null;
    }
    function editRequest() {
      cancelRequest();
      results = [];
      renderResults();
      status.textContent = '';
      updateForm();
    }
    mode.addEventListener('change', () => {
      field.value = '';
      editRequest();
      field.focus();
    });
    field.addEventListener('input', editRequest);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled || pending) return;
      const request = new AbortController();
      pending = request;
      const value = field.value.trim();
      const page = mode.value === 'page';
      updateForm();
      status.textContent = page ? 'Reading page…' : 'Searching Wikipedia…';
      try {
        const found = page
          ? await readExplainWebPage(value, {
              signal: request.signal,
              question: getDraft(),
            })
          : await searchExplainWeb(value, { signal: request.signal });
        if (pending !== request) return;
        results = createExplainWebSources(found).map(
          (passage) =>
            selected.find(
              (existing) =>
                existing.url === passage.url && existing.text === passage.text
            ) || passage
        );
        renderResults();
        status.textContent = results.length
          ? `${results.length} ${results.length === 1 ? 'passage' : 'passages'} found.`
          : 'No passages found.';
        if (results.length && modelAvailable())
          status.append(
            ' Select a passage to include it in your next question.'
          );
      } catch {
        if (pending !== request) return;
        results = [];
        renderResults();
        status.textContent = page
          ? 'This page could not be read. Check the address or choose a site that allows public page requests.'
          : 'Wikipedia could not be reached. Try again.';
      } finally {
        if (pending === request) {
          pending = null;
          updateForm();
        }
      }
    });
    close = (restore) => {
      cancelRequest();
      close = null;
      releaseTrap();
      viewport?.removeEventListener('resize', fitDialog);
      viewport?.removeEventListener('scroll', fitDialog);
      modal.scrim.remove();
      if (restore) button.focus({ preventScroll: true });
    };
    updateForm();
    renderResults();
    modal.dialog.focus({ preventScroll: true });
  }

  return {
    button,
    get selected() {
      return selected;
    },
    close() {
      close?.(false);
    },
    reset() {
      close?.(false);
      results = [];
      selected = [];
      updateSelection();
    },
  };
}
