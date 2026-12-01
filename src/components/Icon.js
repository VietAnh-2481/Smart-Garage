// Wrapper Font Awesome — dùng thống nhất toàn app
import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import { useTheme } from '../theme';

export default function Icon({ icon, size = 16, color, style }) {
  const { colors } = useTheme();
  if (!icon) return null;
  return <FontAwesomeIcon icon={icon} size={size} color={color || colors.text} style={style} />;
}
