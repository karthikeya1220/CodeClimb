import { Column, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  paddingAll,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { CodeClimbWidgetProps } from './types';

/**
 * Android home-screen widget: due reviews and the current streak.
 * The component runs in the isolated widget runtime, so all logic stays inside it.
 */
function CodeClimbWidget(props: CodeClimbWidgetProps, environment: WidgetEnvironment) {
  'widget';

  const dark = environment.colorScheme === 'dark';
  const bg = dark ? '#121210' : '#F3F2EE';
  const fg = dark ? '#F4F3EF' : '#181816';
  const muted = dark ? '#A3A29C' : '#6B6A64';
  const dueLabel = props.due === 0 ? 'All clear' : `${props.due} due`;
  const streakLabel = props.streak === 1 ? '1 day streak' : `${props.streak} day streak`;

  return (
    <Column
      verticalArrangement={{ spacedBy: 2 }}
      modifiers={[fillMaxSize(), background(bg), cornerRadius(20), paddingAll(14)]}
    >
      <Text color={muted} style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.6 }}>
        CODECLIMB
      </Text>
      <Text color={fg} style={{ fontSize: 26, fontWeight: 'bold' }}>
        {dueLabel}
      </Text>
      <Text color={muted} style={{ fontSize: 13, fontWeight: '500' }}>
        {streakLabel}
      </Text>
    </Column>
  );
}

export default createWidget('CodeClimbWidget', CodeClimbWidget, { due: 0, streak: 0 });
