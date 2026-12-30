export const themes = {
  glass:'Kira Glass',
  'glass-night':'Kira Glass · Night',
  mist: 'Kira Cloud',
  carbon: 'Kira Graphite',
  black: 'كيرا بلاك',
  ruby: 'ياقوت',
  classic: 'لؤلؤي',
  night: 'منتصف الليل',
  sand: 'رملي',
  forest: 'زمرّد',
};

export function readTheme() {
  try {
    const saved = localStorage.getItem('kira-theme-glass-v1');
    if (saved && Object.hasOwn(themes, saved)) return saved;
  } catch {
    // The theme can still be switched during a session without storage.
  }
  return 'glass';
}
