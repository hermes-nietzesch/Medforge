/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {BarChart3, BrainCircuit, Calendar, FlaskConical, Home} from 'lucide-react';
import {Screen} from '../types';

export interface BottomNavProps {
  activeScreen: Screen;
  setScreen: (screen: Screen) => void;
}

const NAV_ITEMS: {id: Screen; label: string; icon: typeof Home}[] = [
  {id: 'dashboard', label: 'Dashboard', icon: Home},
  {id: 'plan', label: 'Plan', icon: Calendar},
  {id: 'lab', label: 'Lab', icon: FlaskConical},
  {id: 'mentor', label: 'Mentor', icon: BrainCircuit},
  {id: 'progress', label: 'Status', icon: BarChart3},
];

export const BottomNav = ({activeScreen, setScreen}: BottomNavProps) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 w-full flex justify-around items-center px-4 pb-10 pt-4 bg-background/90 backdrop-blur-xl border-t border-primary/10 shadow-[0_-4px_40px_rgba(0,82,54,0.15)] z-50 rounded-t-[3rem]"
    >
      {NAV_ITEMS.map((item) => {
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
