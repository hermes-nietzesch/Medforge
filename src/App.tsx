/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Home,
  Calendar,
  FlaskConical,
  BrainCircuit,
  BarChart3,
  ChevronRight,
  CheckCircle2,
  ArrowRight,
  Camera,
  Upload,
  FileText,
  Zap,
  HelpCircle,
  Stethoscope,
  Plus,
  ArrowUp,
  Copy,
  ThumbsUp,
  RefreshCw,
  Save,
  Brain,
  MessageSquare,
} from 'lucide-react';
import { Screen, SpecialtyConfidence } from './types';

// --- Components ---

const BottomNav = ({
  activeScreen,
  setScreen,
}: {
  activeScreen: Screen;
  setScreen: (s: Screen) => void;
}) => {
  const navItems: { id: Screen; label: string; icon: typeof Home }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'plan', label: 'Plan', icon: Calendar },
    { id: 'lab', label: 'Lab', icon: FlaskConical },
    { id: 'mentor', label: 'Mentor', icon: BrainCircuit },
    { id: 'progress', label: 'Status', icon: BarChart3 },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 w-full flex justify-around items-center px-4 pb-10 pt-4 bg-background/90 backdrop-blur-xl border-t border-primary/10 shadow-[0_-4px_40px_rgba(0,82,54,0.15)] z-50 rounded-t-[3rem]"
    >
      {navItems.map((item) => {
        const isActive = activeScreen === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setScreen(item.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-col items-center justify-center transition-all duration-200 ${
              isActive
                ? 'bg-primary/10 text-primary rounded-full px-5 py-2.5 scale-105'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Icon size={20} strokeWidth={isActive ? 2.5 : 2} />
            <span className="text-[9px] uppercase tracking-[0.15em] font-bold mt-1">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};

const TopBar = ({
  title,
  subtitle,
  showMentorBadge = true,
}: {
  title: string;
  subtitle?: string;
  showMentorBadge?: boolean;
}) => {
  return (
    <header className="bg-background/80 backdrop-blur-md sticky top-0 z-50 flex justify-between items-center w-full px-6 py-4 border-b border-white/5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-surface-container-high overflow-hidden border border-primary/20">
          <img
            alt="User Profile"
            className="w-full h-full object-cover"
            src="https://picsum.photos/seed/doctor/200/200"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="flex flex-col">
          <span className="text-xl font-black text-white tracking-tighter">{title}</span>
          {subtitle && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded uppercase tracking-wider w-fit">
              {subtitle}
            </span>
          )}
        </div>
      </div>
      {showMentorBadge && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20">
          <Zap size={14} className="text-primary fill-primary" />
          <span className="font-sans tracking-tight font-bold text-xs text-primary uppercase">
            Demo Prototype
          </span>
        </div>
      )}
    </header>
  );
};

const PrototypeBanner = () => (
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

// --- Screens ---

const Dashboard = () => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="max-w-md mx-auto px-6 pt-6 space-y-6 pb-32"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">
            Overview Metrics
          </span>
          <span className="text-[10px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full uppercase tracking-wider">
            Sample Data
          </span>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-surface border border-white/5 p-5 rounded-3xl">
            <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">
              Confidence (Sample)
            </p>
            <div className="flex flex-col">
              <span className="text-4xl font-black text-primary tracking-tighter">42%</span>
              <span className="text-xs font-semibold text-primary/80 mt-1">+18% change</span>
            </div>
          </div>
          <div className="bg-surface border border-white/5 p-5 rounded-3xl flex flex-col justify-between">
            <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">
              Streak (Sample)
            </p>
            <div className="flex items-center gap-2">
              <Zap size={24} className="text-orange-500 fill-orange-500" />
              <span className="text-4xl font-black text-white tracking-tighter">7 Days</span>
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
            {[
              {
                time: '08:00',
                title: 'Surgical Ward Rounds',
                desc: 'Post-op management focus',
                active: true,
              },
              {
                time: '13:00',
                title: 'Clinical Skills Lab',
                desc: 'Airway management prep',
                active: false,
              },
            ].map((item, i) => (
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
                  <p className="text-[11px] text-on-surface-variant">{item.desc}</p>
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
            {[
              'Review Pediatric Surgery differentials',
              'Master the Glasgow Coma Scale',
              'Practice 10 High-Yield MCQs',
            ].map((task, i) => (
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

const Lab = () => {
  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="max-w-4xl mx-auto px-6 pt-8 space-y-8 pb-40"
    >
      <section>
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-4xl font-extrabold tracking-tight text-white">AI Lab</h1>
          <span className="text-[10px] font-bold uppercase tracking-widest text-primary px-3 py-1 bg-primary/10 rounded-full">
            Preview Only
          </span>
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
          <span className="text-xs font-bold uppercase tracking-widest text-primary px-3 py-1 bg-primary/10 rounded-full">
            Demo Data
          </span>
        </div>

        <div className="space-y-3">
          {[
            {
              title: 'Key Points Summary',
              icon: FileText,
              color: 'text-primary',
              bg: 'bg-primary/10',
              content: [
                "Laparoscopic Cholecystectomy: Calot's triangle is defined by the cystic duct, common hepatic duct, and the inferior border of the liver.",
                'The "Critical View of Safety" requires clearing the lower part of the gallbladder from the cystic plate.',
                'Cystic artery usually arises from the right hepatic artery.',
              ],
            },
            {
              title: 'High-Yield Facts',
              icon: Zap,
              color: 'text-amber-400',
              bg: 'bg-amber-500/10',
              content: [
                "Moynihan's Hump: A tortuous right hepatic artery that may be mistaken for the cystic artery, leading to catastrophic bleeding if ligated.",
              ],
            },
            {
              title: '8 Sample MCQs (Preview)',
              icon: HelpCircle,
              color: 'text-blue-400',
              bg: 'bg-blue-500/10',
              subtitle: 'Illustrative placeholder — surgical anatomy & indications',
            },
            {
              title: '3 Sample OSCE Stations (Preview)',
              icon: Stethoscope,
              color: 'text-red-400',
              bg: 'bg-red-500/10',
              subtitle: 'Illustrative placeholder — hands-on prep',
            },
          ].map((item, i) => (
            <details
              key={i}
              className="group bg-surface-container-low/50 rounded-3xl border border-white/5 overflow-hidden"
              open={i === 0}
            >
              <summary className="flex items-center justify-between p-6 cursor-pointer hover:bg-surface-container-high/50 transition-colors list-none">
                <div className="flex items-center gap-4">
                  <div
                    className={`w-10 h-10 rounded-2xl ${item.bg} flex items-center justify-center ${item.color}`}
                  >
                    <item.icon size={20} />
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
          ))}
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

const Mentor = () => {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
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

      <main className="flex-grow px-4 py-6 flex flex-col gap-8 max-w-3xl mx-auto w-full">
        <div className="text-center">
          <span className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant bg-surface-container-low px-3 py-1 rounded-full border border-white/5">
            Sample Conversation (Demonstration Data)
          </span>
        </div>

        <div className="flex flex-col items-end w-full group">
          <div className="max-w-[85%] bg-surface-container-high text-on-surface px-6 py-4 rounded-t-3xl rounded-bl-3xl shadow-sm">
            <p className="text-[15px] leading-relaxed">Review my weak areas in GI surgery.</p>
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
                management of <span className="text-primary font-semibold">acute cholecystitis</span>{' '}
                and <span className="text-primary font-semibold">mesenteric ischemia</span>.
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
      </main>

      <div className="fixed bottom-24 left-0 w-full z-40 flex flex-col">
        <div className="px-4 pb-4 flex gap-2 overflow-x-auto hide-scrollbar">
          {['Quiz me', 'Generate OSCE', 'Explain management', 'Compare medical vs surgical'].map(
            (chip) => (
              <button
                key={chip}
                type="button"
                className="flex-none px-5 py-2.5 rounded-full bg-surface-container-high/90 backdrop-blur-md text-on-surface text-sm font-medium border border-white/5 hover:bg-surface-container-highest transition-all active:scale-95 whitespace-nowrap"
              >
                {chip}
              </button>
            ),
          )}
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
              placeholder="Live AI chat is not connected in Sprint 0.1 prototype..."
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

const Progress = () => {
  const specialties: SpecialtyConfidence[] = [
    { name: 'Cardiology', confidence: 78, status: 'High Confidence', color: 'text-primary' },
    { name: 'Respiratory', confidence: 62, status: 'Steady Progress', color: 'text-yellow-500' },
    { name: 'GI', confidence: 45, status: 'Needs Review', color: 'text-orange-500' },
    { name: 'Neurology', confidence: 82, status: 'High Confidence', color: 'text-primary' },
    { name: 'Hematology', confidence: 58, status: 'Growing', color: 'text-yellow-500' },
    { name: 'Nephrology', confidence: 39, status: 'Critical Focus', color: 'text-orange-500' },
    { name: 'Endocrine', confidence: 76, status: 'High Confidence', color: 'text-primary' },
    { name: 'Surgery', confidence: 91, status: 'Mastered', color: 'text-primary' },
    { name: 'Pediatrics', confidence: 67, status: 'Steady', color: 'text-yellow-500' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.05 }}
      className="max-w-5xl mx-auto px-6 pt-8 space-y-8 pb-40"
    >
      <div>
        <span className="text-xs font-bold uppercase tracking-[0.2em] text-primary mb-2 block">
          Prototype Analytics • Sample Data
        </span>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-3xl font-black tracking-tighter text-white">
            System Confidence Heatmap
          </h1>
          <span className="text-[10px] font-bold uppercase tracking-widest text-primary px-3 py-1 bg-primary/10 rounded-full">
            Demo Data
          </span>
        </div>
        <p className="text-xs text-on-surface-variant mt-2">
          Static sample figures shown for layout preview — not computed from real learner
          performance.
        </p>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {specialties.map((spec, i) => (
          <div
            key={i}
            className="bg-surface-container-low/50 border border-white/5 p-6 rounded-3xl hover:bg-surface-container-high transition-colors"
          >
            <p className="text-on-surface-variant text-sm font-medium mb-1">{spec.name}</p>
            <div className="flex items-baseline gap-2">
              <span className={`text-4xl font-black ${spec.color} tracking-tighter`}>
                {spec.confidence}%
              </span>
              <span
                className={`text-[10px] uppercase tracking-wider font-bold ${spec.color}/80 bg-white/5 px-2 py-0.5 rounded-full`}
              >
                {spec.status}
              </span>
            </div>
          </div>
        ))}
      </section>

      <section>
        <div className="bg-primary/5 border border-primary/20 p-8 rounded-3xl relative overflow-hidden">
          <div className="absolute -right-4 -top-4 opacity-10">
            <Zap size={120} className="text-primary fill-primary" />
          </div>
          <div className="relative">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
                <Zap size={20} className="text-primary fill-primary" />
              </div>
              <h2 className="text-xl font-bold text-white">
                Sample Weekly Insights (Demo Data)
              </h2>
            </div>
            <p className="text-xs text-on-surface-variant mb-4">
              Illustrative placeholder narrative — not generated by a live AI model or clinical
              assessment.
            </p>
            <div className="p-5 bg-surface-container-lowest/50 rounded-2xl border border-white/5">
              <p className="text-on-surface-variant leading-relaxed text-sm">
                Your diagnostic accuracy in{' '}
                <span className="text-primary font-bold">Acute Coronary Syndrome</span> has
                improved by 24% this week. Rapid identification of ST-elevation patterns is
                excellent. However, focus on{' '}
                <span className="text-orange-400 font-bold">Pulmonary Function Tests (PFT)</span>{' '}
                next, as there is some confusion in obstructive patterns.
              </p>
            </div>
            <button
              type="button"
              className="mt-6 w-full py-4 bg-primary text-on-primary font-bold rounded-2xl hover:bg-primary/90 transition-all flex items-center justify-center gap-2"
            >
              <span>Generate Next Learning Path (Demo — AI Offline)</span>
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
      </section>
    </motion.div>
  );
};

const Plan = () => {
  const [previewNotice, setPreviewNotice] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="max-w-4xl mx-auto px-6 pt-8 pb-40"
    >
      <header className="mb-10">
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-4xl font-extrabold tracking-tight text-white">Today&apos;s Plan</h1>
          <span className="text-[10px] font-bold uppercase tracking-widest text-primary px-3 py-1 bg-primary/10 rounded-full">
            Preview Only
          </span>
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
                defaultValue="08:00"
                aria-label="Clinical posting start time"
              />
            </div>
            <span className="text-on-surface-variant font-bold">—</span>
            <div className="flex-1">
              <input
                className="w-full bg-surface-container-highest border-0 rounded-2xl text-2xl font-bold py-4 px-6 focus:ring-2 focus:ring-primary/50 text-white"
                type="text"
                defaultValue="15:00"
                aria-label="Clinical posting end time"
              />
            </div>
          </div>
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
            Demonstration mode: no live AI model request was made. Inputs are not processed by an
            AI backend yet; showing sample timetable below.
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
          {[
            {
              time: '05:00 – 07:00',
              title: 'Pre-Posting Intensive',
              desc: 'Morning Reading: Surgery High-Yields. Focus on acute abdomen differentials.',
            },
            {
              time: '08:00 – 15:00',
              title: 'Clinical Posting',
              desc: 'Teaching Hospital Rounds & Theatre. Observe laparoscopic cholecystectomy.',
              badge: 'Clinical',
            },
            {
              time: '15:30 – 16:30',
              title: 'Power Nap & Refuel',
              desc: 'Cognitive Reset. Hydration and light snack for sustained focus.',
              ai: true,
            },
            {
              time: '17:00 – 21:00',
              title: 'Deep Study & Active Recall',
              desc: "MCQ Bank + AI Mentor Preview. Reviewing today's patient cases and pharmacology.",
            },
          ].map((item, i) => (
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
                  item.ai ? 'ai-wash glass-card' : 'bg-surface-container-low'
                } p-6 rounded-3xl border border-white/5 hover:border-primary/30 transition-all`}
              >
                <h3 className="text-xl font-bold mb-1 text-white">{item.title}</h3>
                <p className="text-on-surface-variant text-sm">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </motion.div>
  );
};

// --- Main App ---

export default function App() {
  const [activeScreen, setActiveScreen] = useState<Screen>('dashboard');

  const renderScreen = () => {
    switch (activeScreen) {
      case 'dashboard':
        return <Dashboard key="dashboard" />;
      case 'plan':
        return <Plan key="plan" />;
      case 'lab':
        return <Lab key="lab" />;
      case 'mentor':
        return <Mentor key="mentor" />;
      case 'progress':
        return <Progress key="progress" />;
      default:
        return <Dashboard key="dashboard" />;
    }
  };

  const getTitle = () => {
    switch (activeScreen) {
      case 'dashboard':
      case 'plan':
      case 'lab':
      case 'mentor':
      case 'progress':
      default:
        return 'MedForge AI';
    }
  };

  const getSubtitle = () => {
    if (activeScreen === 'dashboard') return '6-WEEK MODE (DEMO)';
    return undefined;
  };

  return (
    <div className="min-h-screen bg-background text-on-surface selection:bg-primary/30">
      <TopBar title={getTitle()} subtitle={getSubtitle()} />
      <PrototypeBanner />

      <main className="relative">
        <AnimatePresence mode="wait">{renderScreen()}</AnimatePresence>
      </main>

      <BottomNav activeScreen={activeScreen} setScreen={setActiveScreen} />
    </div>
  );
}
