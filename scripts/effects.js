'use strict';
hexo.extend.helper.register('morii_theme_schedule', () => {
  const schedule = hexo.theme.config.appearance?.theme_schedule;
  if (schedule?.enable !== true) return;
  const minutes = value => {
    if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return;
    const [hours, mins] = value.split(':').map(Number);
    return hours * 60 + mins;
  };
  const start = minutes(schedule.dark_start);
  const end = minutes(schedule.dark_end);
  if (start !== undefined && end !== undefined && start !== end) return `${start},${end}`;
});

hexo.extend.helper.register('morii_effects', () => {
  const config = hexo.theme.config.appearance?.effects || {};
  const enabled = config.enable !== false;
  const density = Number(config.density ?? 48);
  return {
    enabled,
    aurora: enabled && config.aurora !== false,
    particles: enabled && config.particles !== false,
    glass: enabled && config.glass !== false,
    liquid: enabled && config.glass === 'liquid',
    spotlight: enabled && config.spotlight !== false,
    tilt: enabled && config.tilt !== false,
    ripple: enabled && config.ripple !== false,
    transition: enabled && config.theme_transition !== false,
    density: Number.isFinite(density) ? Math.round(Math.max(12, Math.min(80, density))) : 48
  };
});
