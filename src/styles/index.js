// src/styles/index.js
export * from './colors';
export * from './spacing';
export * from './typography';
export * from './glass';
export * from './common';

// Для обратной совместимости с вашим старым theme.js
export { colors as themeColors, glassStyle as themeGlass } from './colors';