import { apiGet, apiSend } from '../../../lib/api';

/** The setup guide on the server (backend/services/setupGuide.js). Every answer is the whole guide. */
const path = (shop) => `/api/onboarding/${encodeURIComponent(shop)}/guide`;

export const getGuide = (shop) => apiGet(path(shop));
export const saveGoals = (shop, { goals, other, something }) => apiSend(`${path(shop)}/goals`, 'PUT', { goals, other, something });
export const saveGuideStep = (shop, id, values, finish) => apiSend(`${path(shop)}/steps/${encodeURIComponent(id)}`, 'PUT', { values, finish });
export const closeGuide = (shop) => apiSend(`${path(shop)}/close`, 'POST', {});
