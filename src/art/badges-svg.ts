import type { GymId } from '../types';
import { GYMS } from '../game/world';

/**
 * Generates crisp metallic emblem SVG badges for the 12 Zhongkao Theme Gyms.
 */
export function renderGymBadgeSvg(gymId: GymId, earned: boolean): string {
  const gym = GYMS[gymId];
  const color = earned ? gym.color : '#64748b';
  const stroke = earned ? '#fef08a' : '#475569';
  const opacity = earned ? '1' : '0.45';
  return `
    <svg class="gym-badge-svg" viewBox="0 0 64 64" width="44" height="44" aria-hidden="true" style="opacity:${opacity}">
      <defs>
        <linearGradient id="bg-${gymId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${color}" />
          <stop offset="100%" stop-color="#1e293b" />
        </linearGradient>
      </defs>
      <polygon points="32,4 56,18 56,46 32,60 8,46 8,18" fill="url(#bg-${gymId})" stroke="${stroke}" stroke-width="3" />
      <polygon points="32,11 49,21 49,43 32,53 15,43 15,21" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.5" />
      <text x="32" y="39" text-anchor="middle" font-size="22">${gym.icon}</text>
    </svg>
  `;
}
