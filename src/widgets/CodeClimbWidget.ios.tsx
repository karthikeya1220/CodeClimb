import { Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { PlatformColor } from 'react-native';

import type { CodeClimbWidgetProps } from './types';

/**
 * iOS home-screen widget: due reviews and the current streak.
 * The component runs in the isolated widget runtime, so all logic stays inside it.
 */
function CodeClimbWidget(props: CodeClimbWidgetProps, _environment: WidgetEnvironment) {
  'widget';

  const dueLabel = props.due === 0 ? 'All clear' : `${props.due} due`;
  const streakLabel = props.streak === 1 ? '1 day streak' : `${props.streak} day streak`;

  return (
    <VStack
      alignment="leading"
      spacing={2}
      modifiers={[
        containerBackground(PlatformColor('systemBackground'), 'widget'),
        padding({ all: 14 }),
      ]}
    >
      <Text
        modifiers={[
          font({ size: 11, weight: 'semibold' }),
          foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
        ]}
      >
        CODECLIMB
      </Text>
      <Text modifiers={[font({ size: 26, weight: 'bold' })]}>{dueLabel}</Text>
      <Text
        modifiers={[
          font({ size: 13, weight: 'medium' }),
          foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
        ]}
      >
        {streakLabel}
      </Text>
    </VStack>
  );
}

export default createWidget('CodeClimbWidget', CodeClimbWidget, { due: 0, streak: 0 });
