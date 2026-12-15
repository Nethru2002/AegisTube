import { ScriptletRule } from '@/shared/types';

export class ScriptletRunner {
  private readonly appliedSignatures = new Set<string>();
  private readonly dynamicPrunePaths = new Set<string>();
  private listenerPatched = false;
  private readonly defusedEvents: Array<{ type: string; needle: string }> = [];

  public getDynamicPrunePaths(): ReadonlySet<string> {
    return this.dynamicPrunePaths;
  }

  public apply(rules: ScriptletRule[]): void {
    for (const rule of rules) {
      const sig = `${rule.name}:${rule.args.join(',')}`;
      if (this.appliedSignatures.has(sig)) continue;
      this.appliedSignatures.add(sig);

      switch (rule.name) {
        case 'set-constant':
          this.runSetConstant(rule.args[0], rule.args[1]);
          break;
        case 'abort-on-property-read':
          this.runAbortOnPropertyRead(rule.args[0]);
          break;
        case 'addEventListener-defuser':
          this.runAddEventListenerDefuser(rule.args[0], rule.args[1]);
          break;
        case 'json-prune':
          if (rule.args[0]) {
            this.dynamicPrunePaths.add(rule.args[0]);
          }
          break;
      }
    }
  }

  private parseConstantValue(raw: string | undefined): unknown {
    switch (raw) {
      case 'false':
        return false;
      case 'true':
        return true;
      case 'null':
        return null;
      case 'undefined':
        return undefined;
      case 'emptyObj':
        return {};
      case 'emptyArr':
        return [];
      case 'noopFunc':
        return () => {};
      default: {
        if (raw !== undefined && /^-?\d+(?:\.\d+)?$/.test(raw)) {
          return Number(raw);
        }
        return raw ?? undefined;
      }
    }
  }

  private runSetConstant(propPath: string | undefined, rawVal: string | undefined): void {
    if (!propPath) return;
    const parts = propPath.split('.').filter(Boolean);
    if (parts.length === 0) return;

    let current: Record<string, unknown> = window as unknown as Record<string, unknown>;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const key = parts[i];
      if (!current[key] || typeof current[key] !== 'object') {
        current[key] = {};
      }
      current = current[key] as Record<string, unknown>;
    }

    const leaf = parts[parts.length - 1];
    const forced = this.parseConstantValue(rawVal);
    const desc = Object.getOwnPropertyDescriptor(current, leaf);
    if (desc && !desc.configurable) return;

    try {
      Object.defineProperty(current, leaf, {
        configurable: true,
        get: () => forced,
        set: () => {}
      });
    } catch {
    }
  }

  private runAbortOnPropertyRead(propPath: string | undefined): void {
    if (!propPath) return;
    const parts = propPath.split('.').filter(Boolean);
    if (parts.length === 0) return;

    let current: Record<string, unknown> = window as unknown as Record<string, unknown>;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const key = parts[i];
      if (!current[key] || typeof current[key] !== 'object') return;
      current = current[key] as Record<string, unknown>;
    }

    const leaf = parts[parts.length - 1];
    const desc = Object.getOwnPropertyDescriptor(current, leaf);
    if (desc && !desc.configurable) return;

    try {
      Object.defineProperty(current, leaf, {
        configurable: true,
        get: () => {
          throw new ReferenceError(`AegisTube aborted property read: ${propPath}`);
        },
        set: () => {}
      });
    } catch {
    }
  }

  private runAddEventListenerDefuser(
    eventType: string | undefined,
    needle: string | undefined
  ): void {
    if (!eventType) return;
    this.defusedEvents.push({ type: eventType, needle: needle ?? '' });

    if (this.listenerPatched) return;
    this.listenerPatched = true;

    const self = this;
    const origAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions
    ): void {
      if (listener) {
        const fnText = typeof listener === 'function' ? listener.toString() : '';
        const blocked = self.defusedEvents.some(
          (rule) => rule.type === type && (!rule.needle || fnText.includes(rule.needle))
        );
        if (blocked) return;
      }
      origAdd.call(this, type, listener, options);
    };
  }
}