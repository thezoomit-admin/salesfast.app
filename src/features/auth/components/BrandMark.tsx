import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

const appLogo = require('../../../../assets/images/favicon.png');
const fullLogo = require('../../../../assets/images/salesfast-logo.png');
const fullLogoWhite = require('../../../../assets/images/salesfast-logo-white.png');

type Props = {
  /** `wordmark` = full Salesfast CRM logo. `icon` = app mark only. */
  variant?: 'wordmark' | 'icon';
  size?: number;
};

export function BrandMark({ variant = 'wordmark', size = 56 }: Props) {
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  const styles = useMemo(() => createStyles(), []);

  if (variant === 'icon') {
    return (
      <Image
        source={appLogo}
        style={{ width: size, height: size, borderRadius: size * 0.22 }}
        resizeMode="cover"
      />
    );
  }

  return (
    <View style={styles.wordmarkWrap}>
      <Image
        source={isDark ? fullLogoWhite : fullLogo}
        style={styles.fullLogo}
        resizeMode="contain"
        accessibilityLabel="Salesfast"
      />
    </View>
  );
}

function createStyles() {
  return StyleSheet.create({
    wordmarkWrap: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    fullLogo: {
      width: 200,
      height: 56,
    },
  });
}
