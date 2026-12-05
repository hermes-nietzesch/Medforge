/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Screen = 'dashboard' | 'plan' | 'lab' | 'mentor' | 'progress';

export interface DashboardTimetableItem {
  time: string;
  title: string;
  description: string;
  active: boolean;
}

export interface PlannerTimetableItem {
  time: string;
  title: string;
  description: string;
  badge?: string;
  aiHighlighted?: boolean;
}

export interface LabPreviewSection {
  id: string;
  title: string;
  subtitle?: string;
  accent: 'primary' | 'amber' | 'blue' | 'red';
  content?: string[];
  defaultOpen?: boolean;
}

export interface SpecialtyConfidenceItem {
  name: string;
  confidence: number;
  status: string;
  colorClass: string;
}
