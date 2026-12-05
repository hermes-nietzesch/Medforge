/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useMemo, useState} from 'react';
import {calculateAvailableStudyTime} from '@medforge/core';
import {motion} from 'motion/react';
import {Brain, Zap} from 'lucide-react';
import {StatusBadge} from '../../components/StatusBadge';
import {PLANNER_DEMO_TIMETABLE} from '../../fixtures/prototypeFixtures';

export const PlannerScreen = () => {
  const [postingStart, setPostingStart] = useState('08:00');
  const [postingEnd, setPostingEnd] = useState('15:00');
  const [previewNotice, setPreviewNotice] = useState(false);

  const studyWindowSummary = useMemo(() => {
    try {
      return calculateAvailableStudyTime({
        dayStart: '05:00',
        dayEnd: '21:00',
        minimumBlockMinutes: 30,
        commitments: [
          {
            label: 'Clinical Posting',
            startTime: postingStart,
            endTime: postingEnd,
          },
        ],
      });
    } catch {
      return null;
    }
  }, [postingStart, postingEnd]);

  return (
    <motion.div
      initial={{opacity: 0, y: 20}}
      animate={{opacity: 1, y: 0}}
      exit={{opacity: 0, y: -20}}
      className="max-w-4xl mx-auto px-6 pt-8 pb-40"
    >
      <header className="mb-10">
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-4xl font-extrabold tracking-tight text-white">Today&apos;s Plan</h1>
          <StatusBadge label="Preview Only" />
        </div>
        <p className="text-on-surface-variant">
          Preview how clinical rotations and study hours could be structured (demonstration data —
          live AI scheduling not connected).
        </p>
      </header>

      <section className="space-y-6 mb-12">
        <div className="bg-surface-container-low p-8 rounded-3xl border border-white/5">
          <label className="text-[10px] uppercase tracking-widest font-bold text-primary mb-4 block">
            Clinical Posting Hours
          </label>
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <input
                className="w-full bg-surface-container-highest border-0 rounded-2xl text-2xl font-bold py-4 px-6 focus:ring-2 focus:ring-primary/50 text-white"
                type="text"
                value={postingStart}
                onChange={(e) => setPostingStart(e.target.value)}
                aria-label="Clinical posting start time"
              />
            </div>
            <span className="text-on-surface-variant font-bold">—</span>
            <div className="flex-1">
              <input
                className="w-full bg-surface-container-highest border-0 rounded-2xl text-2xl font-bold py-4 px-6 focus:ring-2 focus:ring-primary/50 text-white"
                type="text"
                value={postingEnd}
                onChange={(e) => setPostingEnd(e.target.value)}
                aria-label="Clinical posting end time"
              />
            </div>
          </div>
          {studyWindowSummary && (
            <p className="text-xs text-on-surface-variant mt-4">
              Deterministic core calculation (05:00–21:00 window):{' '}
              <span className="text-primary font-semibold">
                {Math.floor(studyWindowSummary.totalAvailableMinutes / 60)}h{' '}
                {studyWindowSummary.totalAvailableMinutes % 60}m
              </span>{' '}
              free across {studyWindowSummary.availableSlots.length} study blocks.
            </p>
          )}
        </div>

        <div className="bg-surface-container-low p-8 rounded-3xl border border-white/5">
          <label className="text-[10px] uppercase tracking-widest font-bold text-primary mb-4 block">
            Extra Commitments?
          </label>
          <input
            className="w-full bg-transparent border-0 border-b-2 border-white/10 focus:border-primary focus:ring-0 text-lg font-medium py-2 px-0 placeholder:text-on-surface-variant/30 transition-colors text-white"
            placeholder="e.g. Call consultant, pick up scrubs..."
            type="text"
          />
        </div>

        <button
          type="button"
          onClick={() => setPreviewNotice(true)}
          className="w-full group relative flex items-center justify-center gap-4 bg-primary text-on-primary font-bold py-6 px-8 rounded-full shadow-[0_0_40px_rgba(78,222,163,0.15)] active:scale-[0.98] transition-all duration-200"
        >
          <Brain size={24} />
          <span className="text-lg tracking-tight">Preview Sample Timetable (AI Offline)</span>
        </button>

        {previewNotice && (
          <div
            role="status"
            className="p-4 rounded-2xl bg-primary/10 border border-primary/25 text-xs text-on-surface-variant"
          >
            Demonstration mode: no live AI model request was made. Extra commitment text is not
            processed by an AI backend yet; showing sample timetable below.
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between mb-8">
          <h2 className="text-2xl font-bold tracking-tight text-white">Sample Timetable</h2>
          <div className="flex items-center gap-1.5 text-primary font-bold text-[10px] tracking-widest uppercase">
            <Zap size={14} className="fill-primary" />
            <span>Demo Data</span>
          </div>
        </div>
        <div className="space-y-6">
          {PLANNER_DEMO_TIMETABLE.map((item, i) => (
            <div key={i} className="group">
              <div className="flex items-center justify-between mb-2 px-2">
                <span className="text-[10px] uppercase tracking-widest font-bold text-on-surface-variant">
                  {item.time}
                </span>
                {item.badge && (
                  <span className="bg-secondary-container text-primary text-[10px] px-3 py-1 rounded-full font-bold tracking-widest uppercase">
                    {item.badge}
                  </span>
                )}
              </div>
              <div
                className={`${
                  item.aiHighlighted ? 'ai-wash glass-card' : 'bg-surface-container-low'
                } p-6 rounded-3xl border border-white/5 hover:border-primary/30 transition-all`}
              >
                <h3 className="text-xl font-bold mb-1 text-white">{item.title}</h3>
                <p className="text-on-surface-variant text-sm">{item.description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </motion.div>
  );
};
