/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {DEFAULT_EDUCATIONAL_DISCLAIMER} from '@medforge/schemas';
import {describe, expect, it} from 'vitest';
import {
  aggregateProgressBySpecialty,
  calculateAssessmentScore,
  calculateAvailableStudyTime,
  createStudySession,
  detectPotentialPatientIdentifiers,
  normalizeStudyTopics,
} from './index.js';

const syntheticMeta = {
  educationalUseOnly: true as const,
  clinicallyValidated: false as const,
  contentOrigin: 'synthetic' as const,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
};

describe('@medforge/core', () => {
  describe('normalizeStudyTopics', () => {
    it('normalizes whitespace, generates deterministic slugs/IDs, deduplicates, and sorts', () => {
      const topics = normalizeStudyTopics([
        {
          title: '  Acute   Cholecystitis ',
          specialty: 'Surgery',
          tags: [' Biliary ', 'GI', 'biliary'],
        },
        {
          title: 'acute cholecystitis',
          specialty: ' surgery ',
          tags: ['duplicate'],
        },
        {
          title: 'Acute Coronary Syndrome',
          specialty: 'Cardiology',
          tags: ['ECG'],
        },
      ]);

      expect(topics).toHaveLength(2);
      expect(topics[0]).toMatchObject({
        id: 'topic-cardiology-acute-coronary-syndrome',
        slug: 'acute-coronary-syndrome',
        specialty: 'Cardiology',
        tags: ['ecg'],
      });
      expect(topics[1]).toMatchObject({
        id: 'topic-surgery-acute-cholecystitis',
        slug: 'acute-cholecystitis',
        specialty: 'Surgery',
        tags: ['biliary', 'gi'],
      });
    });

    it('rejects empty or non-alphanumeric topic titles', () => {
      expect(() =>
        normalizeStudyTopics([{title: '   ', specialty: 'Surgery'}]),
      ).toThrow();
    });
  });

  describe('createStudySession', () => {
    it('computes exact durationMinutes and validates StudySession contract', () => {
      const session = createStudySession({
        id: 'session-morning',
        title: 'Pre-Posting Intensive',
        description: 'Review surgical anatomy.',
        startTime: '05:00',
        endTime: '07:15',
        category: 'study',
      });

      expect(session.durationMinutes).toBe(135);
      expect(session.metadata.clinicallyValidated).toBe(false);
    });

    it('rejects inverted or zero-length intervals', () => {
      expect(() =>
        createStudySession({
          id: 'session-bad',
          title: 'Bad',
          description: 'Invalid',
          startTime: '15:00',
          endTime: '15:00',
          category: 'study',
        }),
      ).toThrow();
    });
  });

  describe('calculateAvailableStudyTime', () => {
    it('merges overlapping/adjacent commitments and clips outside-window blocks', () => {
      const result = calculateAvailableStudyTime({
        dayStart: '06:00',
        dayEnd: '22:00',
        minimumBlockMinutes: 30,
        commitments: [
          {label: 'Early Commute', startTime: '05:30', endTime: '06:30'},
          {label: 'Ward Rounds', startTime: '08:00', endTime: '12:00'},
          {label: 'Theatre Overlap', startTime: '11:30', endTime: '15:00'},
          {label: 'Brief Debrief', startTime: '15:00', endTime: '15:30'},
          {label: 'Short Break', startTime: '18:00', endTime: '18:10'},
          {label: 'Late Shift', startTime: '21:30', endTime: '23:00'},
        ],
      });

      expect(result.totalWindowMinutes).toBe(960);
      expect(result.totalCommittedMinutes).toBe(30 + 450 + 10 + 30);
      expect(result.availableSlots).toEqual([
        {startTime: '06:30', endTime: '08:00', durationMinutes: 90},
        {startTime: '15:30', endTime: '18:00', durationMinutes: 150},
        {startTime: '18:10', endTime: '21:30', durationMinutes: 200},
      ]);
      expect(result.totalAvailableMinutes).toBe(440);
    });

    it('filters out free blocks shorter than minimumBlockMinutes', () => {
      const result = calculateAvailableStudyTime({
        dayStart: '08:00',
        dayEnd: '12:00',
        minimumBlockMinutes: 45,
        commitments: [{label: 'Lecture', startTime: '08:20', endTime: '10:00'}],
      });

      expect(result.availableSlots).toEqual([
        {startTime: '10:00', endTime: '12:00', durationMinutes: 120},
      ]);
      expect(result.totalAvailableMinutes).toBe(120);
    });
  });

  describe('calculateAssessmentScore', () => {
    const questions = [
      {
        id: 'q-1',
        topicId: 't-1',
        stem: 'Question 1',
        options: [
          {id: 'a', label: 'A', text: 'Option A'},
          {id: 'b', label: 'B', text: 'Option B'},
        ],
        correctOptionId: 'a',
        explanation: 'Option A is correct.',
        sourceReferences: [],
        metadata: syntheticMeta,
      },
      {
        id: 'q-2',
        topicId: 't-1',
        stem: 'Question 2',
        options: [
          {id: 'a', label: 'A', text: 'Option A'},
          {id: 'b', label: 'B', text: 'Option B'},
        ],
        correctOptionId: 'b',
        explanation: 'Option B is correct.',
        sourceReferences: [],
        metadata: syntheticMeta,
      },
      {
        id: 'q-3',
        topicId: 't-1',
        stem: 'Question 3',
        options: [
          {id: 'a', label: 'A', text: 'Option A'},
          {id: 'b', label: 'B', text: 'Option B'},
        ],
        correctOptionId: 'a',
        explanation: 'Option A is correct.',
        sourceReferences: [],
        metadata: syntheticMeta,
      },
    ];

    it('scores correct, incorrect, unanswered, and latest duplicate responses accurately', () => {
      const score = calculateAssessmentScore(questions, [
        {id: 'r-1', questionId: 'q-1', selectedOptionId: 'b'},
        {id: 'r-1b', questionId: 'q-1', selectedOptionId: 'a'},
        {id: 'r-2', questionId: 'q-2', selectedOptionId: 'a'},
      ]);

      expect(score.totalQuestions).toBe(3);
      expect(score.answeredCount).toBe(2);
      expect(score.correctCount).toBe(1);
      expect(score.incorrectCount).toBe(1);
      expect(score.unansweredCount).toBe(1);
      expect(score.scorePercent).toBe(33.33);
    });

    it('rejects duplicate question identifiers', () => {
      expect(() =>
        calculateAssessmentScore([questions[0], {...questions[0]}], []),
      ).toThrow(/Duplicate question identifier "q-1"/);
    });

    it('rejects responses whose selectedOptionId is not valid for the referenced question', () => {
      expect(() =>
        calculateAssessmentScore(questions, [
          {id: 'r-invalid-opt', questionId: 'q-1', selectedOptionId: 'z'},
          {id: 'r-valid-later', questionId: 'q-1', selectedOptionId: 'a'},
        ]),
      ).toThrow(/invalid optionId "z" for question "q-1"/);
    });

    it('rejects responses referencing an unknown questionId', () => {
      expect(() =>
        calculateAssessmentScore(questions, [
          {id: 'r-unknown', questionId: 'q-999', selectedOptionId: 'a'},
        ]),
      ).toThrow(/unknown questionId "q-999"/);
    });

    it('returns 0% safely when question list is empty', () => {
      const score = calculateAssessmentScore([], []);
      expect(score.totalQuestions).toBe(0);
      expect(score.scorePercent).toBe(0);
    });
  });

  describe('aggregateProgressBySpecialty', () => {
    it('aggregates confidence, completion counts, accuracy, and deterministic status bands', () => {
      const aggregated = aggregateProgressBySpecialty([
        {
          specialty: 'Surgery',
          topicId: 't-1',
          confidencePercent: 90,
          completed: true,
          accuracyPercent: 92,
        },
        {
          specialty: 'Surgery',
          topicId: 't-2',
          confidencePercent: 84,
          completed: false,
          accuracyPercent: 80,
        },
        {
          specialty: 'Nephrology',
          topicId: 't-3',
          confidencePercent: 39,
          completed: false,
        },
      ]);

      expect(aggregated).toHaveLength(2);
      expect(aggregated[0]).toMatchObject({
        id: 'progress-nephrology',
        specialty: 'Nephrology',
        confidencePercent: 39,
        completedTopics: 0,
        totalTopics: 1,
        status: 'critical-focus',
      });
      expect(aggregated[1]).toMatchObject({
        id: 'progress-surgery',
        specialty: 'Surgery',
        confidencePercent: 87,
        completedTopics: 1,
        totalTopics: 2,
        status: 'mastered',
        accuracyPercent: 86,
      });
    });

    it('rejects out-of-range confidence values', () => {
      expect(() =>
        aggregateProgressBySpecialty([
          {specialty: 'GI', topicId: 't-1', confidencePercent: 110, completed: false},
        ]),
      ).toThrow();
    });
  });

  describe('detectPotentialPatientIdentifiers', () => {
    it('flags obvious patient identifier patterns without claiming anonymization guarantees', () => {
      const flagged = detectPotentialPatientIdentifiers(
        'Patient Name: Jane Doe, DOB: 01/15/1980, MRN: 4829103, email test@example.org',
      );
      expect(flagged.hasPotentialIdentifiers).toBe(true);
      expect(flagged.matchedCategories).toEqual(
        expect.arrayContaining(['patient-name-label', 'dob', 'mrn', 'email']),
      );
      expect(flagged.guaranteesAnonymization).toBe(false);
    });

    it('flags kebab-case and dashed identifier tokens embedded in transmitted fields', () => {
      const mrnToken = detectPotentialPatientIdentifiers('Topic IDs: mrn-998877');
      expect(mrnToken.hasPotentialIdentifiers).toBe(true);
      expect(mrnToken.matchedCategories).toContain('mrn');
      expect(mrnToken.guaranteesAnonymization).toBe(false);

      const dobToken = detectPotentialPatientIdentifiers('Topic IDs: dob-1985-05-12');
      expect(dobToken.hasPotentialIdentifiers).toBe(true);
      expect(dobToken.matchedCategories).toContain('dob');

      const ssnToken = detectPotentialPatientIdentifiers('Topic IDs: 123-45-6789');
      expect(ssnToken.hasPotentialIdentifiers).toBe(true);
      expect(ssnToken.matchedCategories).toContain('ssn');
    });

    it('allows clean de-identified educational questions', () => {
      const clean = detectPotentialPatientIdentifiers(
        'Review management differences between acute cholecystitis and biliary colic in surgical rounds.',
      );
      expect(clean.hasPotentialIdentifiers).toBe(false);
      expect(clean.matchedCategories).toEqual([]);
      expect(clean.guaranteesAnonymization).toBe(false);
    });
  });
});
