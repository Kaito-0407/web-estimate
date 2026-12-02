// ブラウザ内の保存（見積書・請求書で共通）。外部には送らない。
import { stateFromPreset } from './presets.js';

export const KEY = 'web-estimate:v1';
export const INVOICE_KEY = 'web-estimate:invoice:v1';

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function defaults() {
  return stateFromPreset('corporate_wp', {
    client: '', subject: 'Webサイト制作', issuer: '', invoiceNo: '',
    date: today(), validDays: 30, dayRate: 50000, hoursPerDay: 8, taxRate: 10, showHours: false,
  });
}

export function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return null; }
}
export function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch (_) { /* 保存できない環境でも動かす */ }
}

export function loadEstimate() {
  const s = readJSON(KEY);
  return s && Array.isArray(s.items) ? { ...defaults(), ...s } : defaults();
}
