/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {motion} from 'motion/react';
import {ArrowRight, Brain, CheckCircle2, Zap} from 'lucide-react';
import {StatusBadge} from '../../components/StatusBadge';
import {AdaptivePathwayCard} from './AdaptivePathwayCard';
import {
  DASHBOARD_DEMO_METRICS,
  DASHBOARD_DEMO_TASKS,
  DASHBOARD_DEMO_TIMETABLE,
} from '../../fixtures/prototypeFixtures';

export const DashboardScreen = () => {
  return (
    <motion.div
      initial={{opacity: 0, y: 20}}
      animate={{opacity: 1, y: 0}}
      exit={{opacity: 0, y: -20}}
      className="max-w-md mx-auto px-6 pt-6 space-y-6 pb-32"
    >
      <AdaptivePathwayCard />

      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">
            Overview Metrics
          </span>
          <StatusBadge label="Sample Data" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-surface border border-white/5 p-5 rounded-3xl">
            <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">
              Confidence (Sample)
            </p>
            <div className="flex flex-col">
              <span className="text-4xl font-black text-primary tracking-tighter">
                {DASHBOARD_DEMO_METRICS.confidencePercent}%
              </span>
              <span className="text-xs font-semibold text-primary/80 mt-1">
                {DASHBOARD_DEMO_METRICS.confidenceDelta}
              </span>
            </div>
          </div>
          <div className="bg-surface border border-white/5 p-5 rounded-3xl flex flex-col justify-between">
            <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">
              Streak (Sample)
            </p>
            <div className="flex items-center gap-2">
              <Zap size={24} className="text-orange-500 fill-orange-500" />
              <span className="text-4xl font-black text-white tracking-tighter">
                {DASHBOARD_DEMO_METRICS.streakLabel}
              </span>
            </div>
          </div>
        </div>
      </div>

      <section className="bg-surface border border-white/5 rounded-3xl overflow-hidden">
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Today&apos;s Timetable
            </h3>
            <span className="text-[10px] font-medium text-on-surface-variant bg-surface-container-high px-2 py-0.5 rounded-full">
              DEMO DATA
            </span>
          </div>
          <div className="space-y-3">
            {DASHBOARD_DEMO_TIMETABLE.map((item, i) => (
              <div
                key={i}
                className={`flex items-start gap-4 p-3 rounded-2xl bg-surface-container-lowest border ${
                  item.active ? 'border-primary/20' : 'border-white/5 opacity-60'
                }`}
              >
                <div className="text-[10px] font-bold text-on-surface-variant w-12 pt-1 uppercase">
                  {item.time}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-white">{item.title}</p>
                  <p className="text-[11px] text-on-surface-variant">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative rounded-3xl overflow-hidden p-8 bg-gradient-to-br from-primary/10 via-surface to-surface-container-lowest border border-primary/20">
        <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 blur-[60px] rounded-full -mr-16 -mt-16"></div>
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-primary/20 text-primary flex items-center justify-center">
              <Brain size={24} />
            </div>
            <div>
              <h3 className="text-xl font-black tracking-tight text-white leading-none">
                AI Mentor
                <br />
                <span className="text-primary">Preview</span>
              </h3>
            </div>
          </div>
          <p className="text-[11px] text-on-surface-variant mt-2">
            Sample study tasks — live AI not connected
          </p>
          <div className="space-y-3 mt-5">
            {DASHBOARD_DEMO_TASKS.map((task, i) => (
              <div
                key={i}
                className="flex items-start gap-3 p-3 rounded-2xl bg-black/40 border border-white/5"
              >
                <CheckCircle2 size={18} className="text-primary" />
                <p className="text-sm text-on-surface-variant font-medium">{task}</p>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="w-full mt-8 bg-primary hover:bg-primary/90 text-on-primary font-black py-4 rounded-2xl transition-all active:scale-95 flex items-center justify-center gap-2 shadow-lg shadow-primary/20"
          >
            <span>Start Prep Session (Demo)</span>
            <ArrowRight size={18} />
          </button>
        </div>
      </section>

      <button
        type="button"
        className="w-full py-5 px-6 rounded-3xl bg-primary border border-primary/50 hover:bg-primary/90 transition-all flex items-center justify-center group shadow-2xl shadow-primary/40 active:scale-95"
      >
        <div className="flex items-center gap-3">
          <Zap size={24} className="text-on-primary fill-on-primary" />
          <span className="font-black text-on-primary text-xl tracking-tight uppercase">
            Recall Now (Demo)
          </span>
        </div>
      </button>
    </motion.div>
  );
};
