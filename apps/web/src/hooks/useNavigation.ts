/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useState} from 'react';
import {Screen} from '../types';

export function useNavigation(initialScreen: Screen = 'dashboard') {
  const [activeScreen, setActiveScreen] = useState<Screen>(initialScreen);

  const getTitle = () => 'MedForge AI';

  const getSubtitle = () => {
    if (activeScreen === 'dashboard') return '6-WEEK MODE (DEMO)';
    return undefined;
  };

  return {
    activeScreen,
    setActiveScreen,
    title: getTitle(),
    subtitle: getSubtitle(),
  };
}
