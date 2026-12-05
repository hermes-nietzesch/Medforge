/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {motion} from 'motion/react';
import {ArrowUp, BrainCircuit, Copy, Plus, RefreshCw, ThumbsUp} from 'lucide-react';
import {MENTOR_DEMO_CHIPS, MENTOR_DEMO_PROMPT} from '../../fixtures/prototypeFixtures';

export const MentorScreen = () => {
  return (
    <motion.div
      initial={{opacity: 0}}
      animate={{opacity: 1}}
      exit={{opacity: 0}}
      className="flex flex-col min-h-screen pb-48"
    >
      <header className="px-6 py-4 bg-surface-container-low/50 backdrop-blur-md sticky top-[72px] z-40 border-b border-white/5">
        <h1 className="font-sans font-bold text-lg tracking-tight mb-3">
          AI Mentor — Prototype Preview
        </h1>
        <div className="flex gap-2 overflow-x-auto hide-scrollbar">
          <span className="flex-none px-4 py-1.5 rounded-full bg-surface-container-highest text-primary text-sm font-medium border border-primary/20">
            Simulated Preview
          </span>
          <span className="flex-none px-4 py-1.5 rounded-full bg-surface-container-high text-on-surface-variant text-sm font-medium border border-white/5">
            No Live AI Model Connected
          </span>
        </div>
      </header>

      <div className="flex-grow px-4 py-6 flex flex-col gap-8 max-w-3xl mx-auto w-full">
        <div className="text-center">
          <span className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant bg-surface-container-low px-3 py-1 rounded-full border border-white/5">
            Sample Conversation (Demonstration Data)
          </span>
        </div>

        <div className="flex flex-col items-end w-full group">
          <div className="max-w-[85%] bg-surface-container-high text-on-surface px-6 py-4 rounded-t-3xl rounded-bl-3xl shadow-sm">
            <p className="text-[15px] leading-relaxed">{MENTOR_DEMO_PROMPT}</p>
          </div>
          <span className="text-[10px] text-on-surface-variant mt-2 mr-2 font-sans tracking-widest uppercase">
            Sample Prompt • Demo Data
          </span>
        </div>

        <div className="flex flex-col items-start w-full gap-4">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
              <BrainCircuit size={16} className="text-primary" />
            </div>
            <span className="text-xs font-bold text-primary tracking-widest uppercase">
              Sample Mentor Output
            </span>
          </div>
          <div className="max-w-[90%] bg-surface-container-low/80 backdrop-blur-xl px-6 py-5 rounded-tr-3xl rounded-b-3xl relative overflow-hidden group border border-white/5">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/10 to-primary/5 pointer-events-none"></div>
            <div className="relative z-10 space-y-4">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold tracking-tighter uppercase">
                  Simulated Response — No Live AI
                </span>
              </div>
              <p className="text-[15px] leading-relaxed text-on-surface/90">
                You&apos;ve shown strong grasp of surgical anatomy, but we need to sharpen your
                management of{' '}
                <span className="text-primary font-semibold">acute cholecystitis</span> and{' '}
                <span className="text-primary font-semibold">mesenteric ischemia</span>.
              </p>
              <p className="text-[15px] leading-relaxed text-on-surface/90 border-l-2 border-primary/30 pl-4 py-1 italic">
                Let&apos;s start with the critical view of safety in laparoscopic cholecystectomy.
              </p>
              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  aria-label="Copy sample response"
                  className="text-on-surface-variant hover:text-primary transition-colors"
                >
                  <Copy size={16} />
                </button>
                <button
                  type="button"
                  aria-label="Mark sample response helpful"
                  className="text-on-surface-variant hover:text-primary transition-colors"
                >
                  <ThumbsUp size={16} />
                </button>
                <button
                  type="button"
                  aria-label="Regenerate sample response"
                  className="text-on-surface-variant hover:text-primary transition-colors"
                >
                  <RefreshCw size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="fixed bottom-24 left-0 w-full z-40 flex flex-col">
        <div className="px-4 pb-4 flex gap-2 overflow-x-auto hide-scrollbar">
          {MENTOR_DEMO_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className="flex-none px-5 py-2.5 rounded-full bg-surface-container-high/90 backdrop-blur-md text-on-surface text-sm font-medium border border-white/5 hover:bg-surface-container-highest transition-all active:scale-95 whitespace-nowrap"
            >
              {chip}
            </button>
          ))}
        </div>
        <div className="bg-background/80 backdrop-blur-xl px-4 pt-4 pb-8 border-t border-primary/10">
          <div className="flex items-center gap-3 bg-surface-container-low rounded-full px-4 py-2 border border-white/5 opacity-80">
            <button
              type="button"
              disabled
              aria-label="Attach context (disabled in prototype)"
              className="w-10 h-10 flex items-center justify-center rounded-full text-on-surface-variant/50 cursor-not-allowed"
            >
              <Plus size={20} />
            </button>
            <input
              disabled
              className="bg-transparent border-none focus:ring-0 flex-grow text-on-surface placeholder:text-on-surface-variant/60 text-[15px] py-3 cursor-not-allowed"
              placeholder="Live AI chat is not connected in Sprint 0.1/0.2 prototype..."
              type="text"
            />
            <button
              type="button"
              disabled
              aria-label="Send message (disabled in prototype)"
              className="w-10 h-10 flex items-center justify-center rounded-full bg-primary/40 text-on-primary cursor-not-allowed"
            >
              <ArrowUp size={20} />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
