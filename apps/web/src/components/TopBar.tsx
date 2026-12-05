/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {Zap} from 'lucide-react';
import {DemoAvatar} from './DemoAvatar';

export interface TopBarProps {
  title: string;
  subtitle?: string;
  showMentorBadge?: boolean;
}

export const TopBar = ({title, subtitle, showMentorBadge = true}: TopBarProps) => {
  return (
    <header className="bg-background/80 backdrop-blur-md sticky top-0 z-50 flex justify-between items-center w-full px-6 py-4 border-b border-white/5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-surface-container-high overflow-hidden border border-primary/20">
          <DemoAvatar />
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
