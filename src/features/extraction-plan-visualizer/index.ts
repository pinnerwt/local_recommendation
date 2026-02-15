import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import type { ExtractionPlan } from '../../infra/messaging/contracts.ts';

const VISUALIZER_ATTR = 'data-plan-visualizer';
const LABEL_ATTR = 'data-plan-visualizer-label';

interface SelectorMapping {
  selector: string;
  color: string;
  label: string;
}

function getSelectorMappings(plan: ExtractionPlan): SelectorMapping[] {
  const mappings: SelectorMapping[] = [];

  if (plan.primaryLinkSelector) {
    mappings.push({ selector: plan.primaryLinkSelector, color: '#3b82f6', label: 'primaryLinkSelector' });
  }
  if (plan.contentSelector) {
    mappings.push({ selector: plan.contentSelector, color: '#22c55e', label: 'contentSelector' });
  }
  for (const strip of plan.stripSelectors) {
    mappings.push({ selector: strip, color: '#ef4444', label: 'stripSelector' });
  }
  for (const [name, sel] of Object.entries(plan.selectors)) {
    mappings.push({ selector: sel, color: '#8b5cf6', label: name });
  }

  return mappings;
}

function createLabel(text: string, color: string, target: Element): HTMLDivElement {
  const label = document.createElement('div');
  label.setAttribute(LABEL_ATTR, 'true');
  label.textContent = text;
  label.style.cssText = [
    'position: absolute',
    'font-size: 10px',
    'font-family: monospace',
    `background: ${color}22`,
    `color: ${color}`,
    `border: 1px solid ${color}`,
    'padding: 1px 4px',
    'border-radius: 2px',
    'pointer-events: none',
    'z-index: 2147483646',
    'white-space: nowrap',
  ].join(';');

  const rect = target.getBoundingClientRect();
  label.style.top = `${rect.top + window.scrollY - 16}px`;
  label.style.left = `${rect.left + window.scrollX}px`;

  return label;
}

let active = false;
let activePlan: ExtractionPlan | undefined;

const extractionPlanVisualizerModule: FeatureModule = {
  id: 'extraction-plan-visualizer',
  shouldActivate: () => false,
  mount: (_container, plan) => {
    activePlan = plan;
  },
  unmount: () => {
    deactivateOverlays();
    activePlan = undefined;
  },
};

export function activateOverlays(plan?: ExtractionPlan): void {
  const targetPlan = plan ?? activePlan;
  deactivateOverlays();
  active = true;

  if (!targetPlan) {
    const notice = document.createElement('div');
    notice.setAttribute(LABEL_ATTR, 'true');
    notice.textContent = 'No extraction plan for this domain. Use the sidebar button to generate one.';
    notice.style.cssText = [
      'position: fixed',
      'top: 10px',
      'right: 10px',
      'font-size: 13px',
      'font-family: system-ui, sans-serif',
      'background: #fef3c7',
      'color: #92400e',
      'border: 1px solid #f59e0b',
      'padding: 8px 12px',
      'border-radius: 6px',
      'pointer-events: none',
      'z-index: 2147483646',
      'max-width: 300px',
    ].join(';');
    document.body.appendChild(notice);
    return;
  }

  const mappings = getSelectorMappings(targetPlan);
  for (const mapping of mappings) {
    try {
      const elements = document.querySelectorAll(mapping.selector);
      for (const el of elements) {
        const htmlEl = el as HTMLElement;
        htmlEl.setAttribute(VISUALIZER_ATTR, mapping.label);
        htmlEl.style.outline = `2px dashed ${mapping.color}`;

        const label = createLabel(mapping.label, mapping.color, el);
        document.body.appendChild(label);
      }
    } catch {
      // Invalid selector — skip
    }
  }
}

export function deactivateOverlays(): void {
  active = false;
  const outlined = document.querySelectorAll(`[${VISUALIZER_ATTR}]`);
  for (const el of outlined) {
    (el as HTMLElement).style.outline = '';
    el.removeAttribute(VISUALIZER_ATTR);
  }
  const labels = document.querySelectorAll(`[${LABEL_ATTR}]`);
  for (const label of labels) {
    label.remove();
  }
}

export function isVisualizerActive(): boolean {
  return active;
}

export default extractionPlanVisualizerModule;
