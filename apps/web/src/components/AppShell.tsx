/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ReactNode} from 'react';
import {Screen} from '../types';
import {BottomNav} from './BottomNav';
import {PrototypeBanner} from './PrototypeBanner';
import {TopBar} from './TopBar';

export interface AppShellProps {
  title: string;
  subtitle?: string;
  activeScreen: Screen;
  onSelectScreen: (screen: Screen) => void;
  children: ReactNode;
}

export const AppShell = ({
  title,
  subtitle,
  activeScreen,
  onSelectScreen,
  children,
}: AppShellProps) => {
  return (
    <div className="min-h-screen bg-background text-on-surface selection:bg-primary/30">
      <TopBar title={title} subtitle={subtitle} />
      <PrototypeBanner />

      <main className="relative pb-[calc(7.5rem+env(safe-area-inset-bottom))]">{children}</main>

      <BottomNav activeScreen={activeScreen} setScreen={onSelectScreen} />
    </div>
  );
};
