/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {DEFAULT_EDUCATIONAL_DISCLAIMER, LearningMaterial, LearningMaterialSchema} from '@medforge/schemas';
import {
  DashboardTimetableItem,
  LabPreviewSection,
  PlannerTimetableItem,
  SpecialtyConfidenceItem,
} from '../types';

export const DASHBOARD_DEMO_METRICS = {
  confidencePercent: 42,
  confidenceDelta: '+18% change',
  streakLabel: '7 Days',
} as const;

export const DASHBOARD_DEMO_TIMETABLE: DashboardTimetableItem[] = [
  {
    time: '08:00',
    title: 'Surgical Ward Rounds',
    description: 'Post-op management focus',
    active: true,
  },
  {
    time: '13:00',
    title: 'Clinical Skills Lab',
    description: 'Airway management prep',
    active: false,
  },
];

export const DASHBOARD_DEMO_TASKS: string[] = [
  'Review Pediatric Surgery differentials',
  'Master the Glasgow Coma Scale',
  'Practice 10 High-Yield MCQs',
];

export const PLANNER_DEMO_TIMETABLE: PlannerTimetableItem[] = [
  {
    time: '05:00 – 07:00',
    title: 'Pre-Posting Intensive',
    description: 'Morning Reading: Surgery High-Yields. Focus on acute abdomen differentials.',
  },
  {
    time: '08:00 – 15:00',
    title: 'Clinical Posting',
    description: 'Teaching Hospital Rounds & Theatre. Observe laparoscopic cholecystectomy.',
    badge: 'Clinical',
  },
  {
    time: '15:30 – 16:30',
    title: 'Power Nap & Refuel',
    description: 'Cognitive Reset. Hydration and light snack for sustained focus.',
    aiHighlighted: true,
  },
  {
    time: '17:00 – 21:00',
    title: 'Deep Study & Active Recall',
    description: "MCQ Bank + AI Mentor Preview. Reviewing today's patient cases and pharmacology.",
  },
];

export const LAB_DEMO_MATERIAL: LearningMaterial = LearningMaterialSchema.parse({
  id: 'mat-demo-cholecystectomy',
  title: 'Laparoscopic Cholecystectomy Demo Summary',
  topicId: 'topic-surgery-cholecystectomy',
  summaryPoints: [
    "Laparoscopic Cholecystectomy: Calot's triangle is defined by the cystic duct, common hepatic duct, and the inferior border of the liver.",
    'The "Critical View of Safety" requires clearing the lower part of the gallbladder from the cystic plate.',
    'Cystic artery usually arises from the right hepatic artery.',
  ],
  highYieldFacts: [
    "Moynihan's Hump: A tortuous right hepatic artery that may be mistaken for the cystic artery, leading to catastrophic bleeding if ligated.",
  ],
  sourceReferences: [
    {
      id: 'src-demo-surgery-1',
      title: 'Synthetic Surgical Ward Rounds Outline',
      sourceType: 'synthetic-case',
      sectionRef: 'Demo Module',
    },
  ],
  metadata: {
    educationalUseOnly: true,
    clinicallyValidated: false,
    contentOrigin: 'synthetic',
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  },
});

export const LAB_DEMO_SECTIONS: LabPreviewSection[] = [
  {
    id: 'key-points',
    title: 'Key Points Summary',
    accent: 'primary',
    content: LAB_DEMO_MATERIAL.summaryPoints,
    defaultOpen: true,
  },
  {
    id: 'high-yield',
    title: 'High-Yield Facts',
    accent: 'amber',
    content: LAB_DEMO_MATERIAL.highYieldFacts,
  },
  {
    id: 'sample-mcqs',
    title: '8 Sample MCQs (Preview)',
    subtitle: 'Illustrative placeholder — surgical anatomy & indications',
    accent: 'blue',
  },
  {
    id: 'sample-osce',
    title: '3 Sample OSCE Stations (Preview)',
    subtitle: 'Illustrative placeholder — hands-on prep',
    accent: 'red',
  },
];

export const MENTOR_DEMO_PROMPT = 'Review my weak areas in GI surgery.';

export const MENTOR_DEMO_CHIPS: string[] = [
  'Quiz me',
  'Generate OSCE',
  'Explain management',
  'Compare medical vs surgical',
];

export const PROGRESS_DEMO_SPECIALTIES: SpecialtyConfidenceItem[] = [
  {name: 'Cardiology', confidence: 78, status: 'High Confidence', colorClass: 'text-primary'},
  {name: 'Respiratory', confidence: 62, status: 'Steady Progress', colorClass: 'text-yellow-500'},
  {name: 'GI', confidence: 45, status: 'Needs Review', colorClass: 'text-orange-500'},
  {name: 'Neurology', confidence: 82, status: 'High Confidence', colorClass: 'text-primary'},
  {name: 'Hematology', confidence: 58, status: 'Growing', colorClass: 'text-yellow-500'},
  {name: 'Nephrology', confidence: 39, status: 'Critical Focus', colorClass: 'text-orange-500'},
  {name: 'Endocrine', confidence: 76, status: 'High Confidence', colorClass: 'text-primary'},
  {name: 'Surgery', confidence: 91, status: 'Mastered', colorClass: 'text-primary'},
  {name: 'Pediatrics', confidence: 67, status: 'Steady', colorClass: 'text-yellow-500'},
];
