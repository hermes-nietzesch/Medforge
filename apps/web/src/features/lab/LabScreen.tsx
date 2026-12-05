/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {motion} from 'motion/react';
import {
  Brain,
  Camera,
  ChevronRight,
  FileText,
  HelpCircle,
  MessageSquare,
  Save,
  Stethoscope,
  Upload,
  Zap,
} from 'lucide-react';
import {StatusBadge} from '../../components/StatusBadge';
import {LAB_DEMO_SECTIONS} from '../../fixtures/prototypeFixtures';
import {LabPreviewSection} from '../../types';

const ACCENT_MAP: Record<
  LabPreviewSection['accent'],
  {icon: typeof FileText; color: string; bg: string}
> = {
  primary: {icon: FileText, color: 'text-primary', bg: 'bg-primary/10'},
  amber: {icon: Zap, color: 'text-amber-400', bg: 'bg-amber-500/10'},
  blue: {icon: HelpCircle, color: 'text-blue-400', bg: 'bg-blue-500/10'},
  red: {icon: Stethoscope, color: 'text-red-400', bg: 'bg-red-500/10'},
};

export const LabScreen = () => {
  return (
    <motion.div
      initial={{opacity: 0, x: 20}}
      animate={{opacity: 1, x: 0}}
      exit={{opacity: 0, x: -20}}
      className="max-w-4xl mx-auto px-6 pt-8 space-y-8 pb-40"
    >
      <section>
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-4xl font-extrabold tracking-tight text-white">AI Lab</h1>
          <StatusBadge label="Preview Only" />
        </div>
        <p className="text-on-surface-variant text-lg">
          Preview how raw surgery notes can be structured into study aids (demonstration data — no
          live AI processing).
        </p>
      </section>

      <section className="relative group">
        <div className="w-full min-h-[220px] flex flex-col items-center justify-center gap-6 bg-surface-container-low/40 hover:bg-primary/5 transition-all cursor-pointer overflow-hidden p-8 rounded-[3rem] border-2 border-dashed border-primary/30">
          <div className="flex gap-4">
            <div className="w-16 h-16 rounded-3xl bg-primary/20 flex items-center justify-center text-primary">
              <Camera size={32} />
            </div>
            <div className="w-16 h-16 rounded-3xl bg-primary/20 flex items-center justify-center text-primary">
              <Upload size={32} />
            </div>
          </div>
          <div className="text-center">
            <h3 className="text-xl font-bold text-white">
              Snap handwritten notes or upload PDF handout
            </h3>
            <p className="text-on-surface-variant text-sm mt-2">
              Prototype preview — file upload and live AI note analysis are not yet enabled.
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-2xl font-bold tracking-tight text-white">Sample Analysis Output</h2>
          <StatusBadge label="Demo Data" />
        </div>

        <div className="space-y-3">
          {LAB_DEMO_SECTIONS.map((item) => {
            const accent = ACCENT_MAP[item.accent];
            const Icon = accent.icon;
            return (
              <details
                key={item.id}
                className="group bg-surface-container-low/50 rounded-3xl border border-white/5 overflow-hidden"
                open={item.defaultOpen}
              >
                <summary className="flex items-center justify-between p-6 cursor-pointer hover:bg-surface-container-high/50 transition-colors list-none">
                  <div className="flex items-center gap-4">
                    <div
                      className={`w-10 h-10 rounded-2xl ${accent.bg} flex items-center justify-center ${accent.color}`}
                    >
                      <Icon size={20} />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-lg font-bold text-white">{item.title}</span>
                      {item.subtitle && (
                        <span className="text-xs text-on-surface-variant">{item.subtitle}</span>
                      )}
                    </div>
                  </div>
                  <ChevronRight
                    size={20}
                    className="text-on-surface-variant group-open:rotate-90 transition-transform"
                  />
                </summary>
                {item.content && (
                  <div className="px-6 pb-8 pt-2">
                    <ul className="space-y-3 text-on-surface-variant text-sm list-disc pl-5 marker:text-primary">
                      {item.content.map((line, j) => (
                        <li key={j}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </details>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 pt-6">
          <button
            type="button"
            className="w-full py-4 bg-primary text-on-primary font-black rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-primary/10 active:scale-[0.98] transition-all"
          >
            <Save size={20} />
            <span>Save all MCQs (Demo)</span>
          </button>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              className="py-4 bg-surface-container-high text-white font-bold rounded-2xl flex items-center justify-center gap-2 hover:bg-surface-container-highest transition-colors border border-white/5"
            >
              <Brain size={20} className="text-primary" />
              <span>Add to Recall (Demo)</span>
            </button>
            <button
              type="button"
              className="py-4 bg-surface-container-high text-white font-bold rounded-2xl flex items-center justify-center gap-2 hover:bg-surface-container-highest transition-colors border border-white/5"
            >
              <MessageSquare size={20} className="text-primary" />
              <span>Chat with Mentor (Demo)</span>
            </button>
          </div>
        </div>
      </section>
    </motion.div>
  );
};
