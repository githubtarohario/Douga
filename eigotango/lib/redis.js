import { Redis } from '@upstash/redis';

// Upstash for Redis (Vercel Marketplace) が注入する環境変数を利用
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const redis = url && token ? new Redis({ url, token }) : null;
export const SCORES_KEY = 'flashcard:scores';
export const WORDS_KEY = 'flashcard:words';

export const parseEntry = (r) => (typeof r === 'string' ? JSON.parse(r) : r);
