/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createContext, ReactNode, useContext, useState} from 'react';
import {
  AdaptiveRecommendationsResponse,
  AdaptiveStudyPlanResponse,
  CreatedLearnerSessionResponse,
} from './adaptiveClient';

export interface AdaptiveSessionContextValue {
  session: CreatedLearnerSessionResponse | null;
  setSession: (session: CreatedLearnerSessionResponse | null) => void;
  recsData: AdaptiveRecommendationsResponse | null;
  setRecsData: (data: AdaptiveRecommendationsResponse | null) => void;
  planData: AdaptiveStudyPlanResponse | null;
  setPlanData: (data: AdaptiveStudyPlanResponse | null) => void;
  studyCompletedTopics: string[];
  markStudyCompleted: (topicId: string) => void;
  lastNextReviewAt: string | null;
  setLastNextReviewAt: (iso: string | null) => void;
  clearSession: () => void;
}

const AdaptiveSessionContext = createContext<AdaptiveSessionContextValue | null>(null);

/**
 * Session-scoped in-memory provider preserving learner identity and adaptive state
 * while navigating across Dashboard, Planner, Lab, Mentor, and Progress screens.
 * Credentials are kept strictly in React memory (never persisted to localStorage).
 */
export const AdaptiveSessionProvider = ({children}: {children: ReactNode}) => {
  const [session, setSession] = useState<CreatedLearnerSessionResponse | null>(null);
  const [recsData, setRecsData] = useState<AdaptiveRecommendationsResponse | null>(null);
  const [planData, setPlanData] = useState<AdaptiveStudyPlanResponse | null>(null);
  const [studyCompletedTopics, setStudyCompletedTopics] = useState<string[]>([]);
  const [lastNextReviewAt, setLastNextReviewAt] = useState<string | null>(null);

  const markStudyCompleted = (topicId: string) => {
    setStudyCompletedTopics((prev) => (prev.includes(topicId) ? prev : [...prev, topicId]));
  };

  const clearSession = () => {
    setSession(null);
    setRecsData(null);
    setPlanData(null);
    setStudyCompletedTopics([]);
    setLastNextReviewAt(null);
  };

  return (
    <AdaptiveSessionContext.Provider
      value={{
        session,
        setSession,
        recsData,
        setRecsData,
        planData,
        setPlanData,
        studyCompletedTopics,
        markStudyCompleted,
        lastNextReviewAt,
        setLastNextReviewAt,
        clearSession,
      }}
    >
      {children}
    </AdaptiveSessionContext.Provider>
  );
};

export function useAdaptiveSession(): AdaptiveSessionContextValue {
  const ctx = useContext(AdaptiveSessionContext);
  if (!ctx) {
    throw new Error('useAdaptiveSession must be used inside AdaptiveSessionProvider.');
  }
  return ctx;
}
