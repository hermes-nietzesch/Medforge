/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const PrototypeBanner = () => (
  <div
    role="note"
    aria-label="Prototype disclaimer"
    className="bg-surface-container-low/80 border-b border-primary/15 px-6 py-2.5 text-center"
  >
    <p className="text-[11px] text-on-surface-variant max-w-4xl mx-auto">
      Educational prototype — demonstration data only. No live AI model requests are active. Not
      a clinically validated decision-support system.
    </p>
  </div>
);
