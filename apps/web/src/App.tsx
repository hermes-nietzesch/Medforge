/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {AnimatePresence} from 'motion/react';
import {AppShell} from './components/AppShell';
import {AdaptiveSessionProvider} from './features/dashboard/AdaptiveSessionContext';
import {DashboardScreen} from './features/dashboard/DashboardScreen';
import {LabScreen} from './features/lab/LabScreen';
import {MentorScreen} from './features/mentor/MentorScreen';
import {PlannerScreen} from './features/planner/PlannerScreen';
import {ProgressScreen} from './features/progress/ProgressScreen';
import {useNavigation} from './hooks/useNavigation';

export default function App() {
  const {activeScreen, setActiveScreen, title, subtitle} = useNavigation('dashboard');

  const renderScreen = () => {
    switch (activeScreen) {
      case 'dashboard':
        return <DashboardScreen key="dashboard" />;
      case 'plan':
        return <PlannerScreen key="plan" />;
      case 'lab':
        return <LabScreen key="lab" />;
      case 'mentor':
        return <MentorScreen key="mentor" />;
      case 'progress':
        return <ProgressScreen key="progress" />;
      default:
        return <DashboardScreen key="dashboard" />;
    }
  };

  return (
    <AdaptiveSessionProvider>
      <AppShell
        title={title}
        subtitle={subtitle}
        activeScreen={activeScreen}
        onSelectScreen={setActiveScreen}
      >
        <AnimatePresence mode="wait">{renderScreen()}</AnimatePresence>
      </AppShell>
    </AdaptiveSessionProvider>
  );
}
