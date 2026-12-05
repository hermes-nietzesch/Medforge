/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {calculateAvailableStudyTime, normalizeStudyTopics} from '@medforge/core';

const rawTopics = [
  {
    title: '  Acute Cholecystitis  ',
    specialty: 'Surgery',
    tags: ['biliary', 'ward-rounds'],
  },
  {
    title: 'Acute Cholecystitis',
    specialty: 'surgery',
    tags: ['duplicate-entry'],
  },
  {
    title: 'Mesenteric Ischemia',
    specialty: 'Surgery',
    tags: ['vascular', 'gi'],
  },
];

const normalizedTopics = normalizeStudyTopics(rawTopics);

const availability = calculateAvailableStudyTime({
  dayStart: '05:00',
  dayEnd: '21:30',
  minimumBlockMinutes: 30,
  commitments: [
    {label: 'Surgical Ward Rounds', startTime: '08:00', endTime: '13:00'},
    {label: 'Clinical Skills Lab', startTime: '13:00', endTime: '15:00'},
    {label: 'Evening Break', startTime: '15:30', endTime: '16:30'},
  ],
});

console.log(
  JSON.stringify(
    {
      example: 'study-time-calculator',
      educationalUseOnly: true,
      normalizedTopicCount: normalizedTopics.length,
      topics: normalizedTopics.map((t) => ({id: t.id, title: t.title, specialty: t.specialty})),
      totalWindowMinutes: availability.totalWindowMinutes,
      totalCommittedMinutes: availability.totalCommittedMinutes,
      totalAvailableMinutes: availability.totalAvailableMinutes,
      availableSlots: availability.availableSlots,
    },
    null,
    2,
  ),
);
