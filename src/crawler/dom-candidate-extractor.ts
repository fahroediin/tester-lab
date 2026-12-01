/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
import type { Page } from 'playwright';
import type { DOMElementCandidate } from '../types/index.js';

export async function extractCandidatesFromPage(
  page: Page,
  iframeSelector?: string
): Promise<DOMElementCandidate[]> {
  const rawCandidates = await page.evaluate((frameSel) => {
    const doc = frameSel ? (document.querySelector(frameSel) as HTMLIFrameElement)?.contentDocument || document : document;

    const selectors = [
      'input',
      'button',
      'a',
      'select',
      'textarea',
      '[role]',
      '[data-testid]',
      '[data-test]',
      '[data-qa]',
      '[data-cy]',
      'label',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'p', 'span', 'div'
    ];

    const elements = Array.from(doc.querySelectorAll(selectors.join(',')));
    
    const results: Array<{
      tagName: string;
      id: string;
      name: string;
      testId: string;
      placeholder: string;
      ariaLabel: string;
      innerText: string;
      labelText: string;
      hasDirectLabel: boolean;
      role: string;
      type: string;
      href?: string;
      value?: string;
      isVisible: boolean;
      isInIframe: boolean;
      iframeSelector?: string;
      boundingBox: { x: number; y: number; width: number; height: number };
    }> = [];

    for (const el of elements) {
      const htmlEl = el as HTMLElement;
      const rect = htmlEl.getBoundingClientRect();
      const style = window.getComputedStyle(htmlEl);
      const isVisible = rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';

      const tagName = htmlEl.tagName.toLowerCase();
      const type = (htmlEl.getAttribute('type') || '').toLowerCase();
      if (tagName === 'input' && type === 'hidden') {
        continue;
      }
      if (htmlEl.hasAttribute('hidden') || htmlEl.getAttribute('aria-hidden') === 'true') {
        continue;
      }
      const id = htmlEl.id || '';
      const name = htmlEl.getAttribute('name') || '';
      const testId = 
        htmlEl.getAttribute('data-testid') || 
        htmlEl.getAttribute('data-test') || 
        htmlEl.getAttribute('data-qa') || 
        htmlEl.getAttribute('data-cy') || 
        htmlEl.getAttribute('data-testing') || '';
      
      const placeholder = htmlEl.getAttribute('placeholder') || '';
      let ariaLabel = htmlEl.getAttribute('aria-label') || '';
      const ariaLabelledby = htmlEl.getAttribute('aria-labelledby') || '';
      if (!ariaLabel && ariaLabelledby) {
        const ids = ariaLabelledby.split(/\s+/).filter(Boolean);
        const referencedTexts = ids.map(refId => {
          const refEl = doc.getElementById(refId);
          return refEl ? (refEl.textContent || '').trim() : '';
        }).filter(Boolean);
        if (referencedTexts.length > 0) {
          ariaLabel = referencedTexts.join(' ').replace(/\s+/g, ' ');
        }
      }

      const innerText = (htmlEl.innerText || htmlEl.textContent || '').trim().replace(/\s+/g, ' ');

      // An icon-only control (e.g. <button title="Edit field ini"><svg></svg></button>)
      // has no text and no aria-label; the browser uses `title` as its accessible
      // name (ARIA name fallback). Map it to ariaLabel so scoring can match it and
      // the resolver emits getByRole(name)/getByLabel instead of a text= locator
      // that never matches (the text lives in the attribute, not the content).
      if (!ariaLabel && !innerText) {
        const title = (htmlEl.getAttribute('title') || '').trim();
        if (title) ariaLabel = title;
      }

      let role = htmlEl.getAttribute('role') || '';
      if (!role) {
        if (tagName === 'button' || (tagName === 'input' && ['button', 'submit', 'reset'].includes(htmlEl.getAttribute('type') || ''))) {
          role = 'button';
        } else if (tagName === 'a' && htmlEl.hasAttribute('href')) {
          role = 'link';
        } else if (tagName === 'input' && (htmlEl.getAttribute('type') === 'checkbox')) {
          role = 'checkbox';
        } else if (tagName === 'input' && (htmlEl.getAttribute('type') === 'radio')) {
          role = 'radio';
        } else if (tagName === 'input' || tagName === 'textarea') {
          role = 'textbox';
        } else if (tagName === 'select') {
          role = 'combobox';
        }
      }

      const isInputControl = ['input', 'textarea', 'select'].includes(tagName) || ['textbox', 'combobox', 'searchbox', 'spinbutton', 'checkbox', 'radio'].includes(role);

      let labelText = '';
      let hasDirectLabel = false;
      if (isInputControl) {
        if (id) {
          const labelEl = doc.querySelector(`label[for="${id}"]`);
          if (labelEl) {
            labelText = (labelEl.textContent || '').trim();
            // Only trust label[for] as a getByLabel-valid association when the id
            // is unambiguous. Playwright's getByLabel resolves the label's `for`
            // via getElementById, which returns the FIRST element with that id.
            // On malformed markup (duplicate ids: e.g. a <div> and an <input>
            // sharing id="first_name"), that first element may not be this input,
            // so getByLabel matches 0 elements. Keep labelText for scoring, but do
            // not claim a direct label unless the id resolves back to this element.
            const idIsUnique = doc.querySelectorAll(`[id="${id}"]`).length === 1;
            if (idIsUnique && doc.getElementById(id) === htmlEl) {
              hasDirectLabel = true;
            }
          }
        }
        if (!labelText && htmlEl.closest('label')) {
          labelText = (htmlEl.closest('label')?.textContent || '').trim();
          hasDirectLabel = true;
        }
        if (!labelText && htmlEl.previousElementSibling && htmlEl.previousElementSibling.tagName.toLowerCase() === 'label') {
          labelText = (htmlEl.previousElementSibling.textContent || '').trim();
        }
        // Tailwind/Modern UI pattern: <label></label><div><input></div>
        if (!labelText && htmlEl.parentElement && htmlEl.parentElement.previousElementSibling && htmlEl.parentElement.previousElementSibling.tagName.toLowerCase() === 'label') {
          labelText = (htmlEl.parentElement.previousElementSibling.textContent || '').trim();
        }
        // Deeper nesting pattern: <label></label><div><div><input></div></div>
        if (!labelText && htmlEl.parentElement && htmlEl.parentElement.parentElement && htmlEl.parentElement.parentElement.previousElementSibling && htmlEl.parentElement.parentElement.previousElementSibling.tagName.toLowerCase() === 'label') {
          labelText = (htmlEl.parentElement.parentElement.previousElementSibling.textContent || '').trim();
        }
        // Question container / Google Forms / Survey pattern
        if (!labelText && !ariaLabel) {
          const itemContainer = htmlEl.closest('[role="listitem"], .form-group, .field, [role="group"], div');
          if (itemContainer) {
            const heading = itemContainer.querySelector('[role="heading"], label, h1, h2, h3, h4, h5, h6, [data-params]');
            if (heading) {
              labelText = (heading.textContent || '').trim();
            }
          }
        }
        if (!labelText && ariaLabel) {
          labelText = ariaLabel;
          hasDirectLabel = true;
        }
        // Clean up asterisks usually used for required fields
        if (labelText) {
          labelText = labelText.replace(/\*/g, '').trim();
        }
        if (ariaLabel) {
          ariaLabel = ariaLabel.replace(/\*/g, '').trim();
        }
        if (!labelText) {
          const parentContainer = htmlEl.closest('.form-group, .field, .input-group, .mb-3, .form-item, div');
          if (parentContainer) {
            const nearbyLabel = parentContainer.querySelector('label');
            if (nearbyLabel && (nearbyLabel as HTMLElement) !== htmlEl) {
              const labelFor = nearbyLabel.getAttribute('for');
              if (!labelFor || labelFor === id) {
                labelText = (nearbyLabel.textContent || '').trim();
              }
            }
          }
        }
      }

      const inputType = type || (htmlEl.getAttribute('type') || '');
      const href = htmlEl.getAttribute('href') || undefined;
      const value = (htmlEl as HTMLInputElement).value || undefined;

      const isInteractive = ['input', 'button', 'a', 'select', 'textarea'].includes(tagName) || 
                           role || testId || id || labelText || placeholder || ariaLabel;
      
      if (!isInteractive && innerText.length === 0) {
        continue;
      }

      if (['div', 'section', 'main', 'article'].includes(tagName) && !testId && !id && !role && innerText.length > 150) {
        continue;
      }

      results.push({
        tagName,
        id,
        name,
        testId,
        placeholder,
        ariaLabel,
        innerText,
        labelText,
        hasDirectLabel,
        role,
        type: inputType,
        href,
        value,
        isVisible,
        isInIframe: !!frameSel,
        iframeSelector: frameSel,
        boundingBox: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        }
      });
    }

    return results;
  }, iframeSelector);

  return rawCandidates.map((cand, idx) => ({
    ...cand,
    index: idx
  }));
}
