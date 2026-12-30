import type { ServerPart } from '../part.js';
import { activityRoutes } from './routes.js';

/** Lịch làm việc: visits and calls with customers, what came of them and what is next (stream B). */
export const activityPart: ServerPart = {
  routes: [activityRoutes],
  register: () => [],
};
