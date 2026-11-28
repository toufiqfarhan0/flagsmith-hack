import snapshot from './generated/replaySnapshot.json';

export const IS_STATIC_REPLAY = import.meta.env.VITE_STATIC_REPLAY === 'true';
export const REPLAY_SNAPSHOT = snapshot;
