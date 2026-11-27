import { env } from './env.js'

const activeSeason = env.activeSeason

export function getActiveSeason() { return activeSeason }
