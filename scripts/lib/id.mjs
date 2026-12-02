import { customAlphabet } from 'nanoid';

// 紹介物の ID（小文字英数字 10 文字）。`_` や `-` は共有 URL で切れやすいので使わない
export const newId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10);
