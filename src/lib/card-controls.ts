const CONTROLS = [
  'a[href]',
  'area[href]',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  'iframe',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',');

const CONTENT = '[data-ngx-org-content]';

/** Whether an element is, or is part of, something inside the node that reacts to clicks itself. */
export function isInControl(element: Element, node: Element): boolean {
  const control = element.closest(`${CONTROLS},label`);
  return control !== null && control !== node && node.contains(control);
}

/**
 * Keeps buttons, links and fields inside cards out of the page's Tab order, so the whole chart
 * is a single Tab stop. Entering a card gives its controls their own `tabindex` back.
 */
export class CardControls {
  /** The `tabindex` attribute each control had before it was taken out. */
  private readonly suspended = new Map<Element, string | null>();
  private readonly observer: MutationObserver;
  private entered: Element | null = null;

  constructor(private readonly surface: Element) {
    this.suspendIn(surface);
    // Custom cards may add controls at any time, without the chart rendering again.
    this.observer = new MutationObserver((records) => {
      for (const { addedNodes } of records) {
        addedNodes.forEach((node) => {
          if (node instanceof Element && node.isConnected) {
            this.suspendIn(node);
          }
        });
      }
      for (const control of this.suspended.keys()) {
        if (!control.isConnected) {
          this.suspended.delete(control);
        }
      }
    });
    this.observer.observe(surface, { childList: true, subtree: true });
  }

  /** Moves focus to the first usable control of a node. Returns whether there was one. */
  focusFirst(node: Element): boolean {
    for (const control of node.querySelectorAll<HTMLElement>(CONTROLS)) {
      if (control.closest(CONTENT) && this.suspended.get(control) !== '-1') {
        control.focus();
        // Disabled and hidden controls refuse focus, so try the next one.
        if (focusedElement(control) === control) {
          return true;
        }
      }
    }
    return false;
  }

  /** Call when focus moves. Gives the controls of the card that holds focus their place back. */
  updateEntered(focused: Element | null): void {
    const content = focused?.closest(CONTENT) ?? null;
    if (content === this.entered) {
      return;
    }
    const left = this.entered;
    this.entered = content;
    if (left) {
      this.suspendIn(left);
    }
    if (content) {
      this.restoreIn(content);
    }
  }

  destroy(): void {
    this.observer.disconnect();
  }

  private suspendIn(root: Element): void {
    for (const control of controlsIn(root)) {
      const content = control.closest(CONTENT);
      if (content && content !== this.entered && !this.suspended.has(control)) {
        this.suspended.set(control, control.getAttribute('tabindex'));
        control.setAttribute('tabindex', '-1');
      }
    }
  }

  private restoreIn(root: Element): void {
    for (const control of controlsIn(root)) {
      const tabindex = this.suspended.get(control);
      if (tabindex === undefined) {
        continue;
      }
      this.suspended.delete(control);
      if (tabindex === null) {
        control.removeAttribute('tabindex');
      } else {
        control.setAttribute('tabindex', tabindex);
      }
    }
  }
}

/** The element with focus, also when the chart is rendered inside a shadow root. */
export function focusedElement(near: Element): Element | null {
  return (near.getRootNode() as Document | ShadowRoot).activeElement ?? null;
}

function controlsIn(root: Element): Element[] {
  const controls = Array.from(root.querySelectorAll(CONTROLS));
  return root.matches(CONTROLS) ? [root, ...controls] : controls;
}
