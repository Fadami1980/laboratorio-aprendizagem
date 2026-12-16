import { check } from './validacao.mjs';

export const laboratory = 'sgpa-laboratorio-ficticio';
export const recovery = laboratory + '-restauracao';

export async function digest(payload) {
  const bytes = new TextEncoder().encode(payload);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

export async function encodeBackup(origin, entries, account = null) {
  const payload = JSON.stringify({
    format: 'SGPA/1', version: 1, origin, ...(account ? {account} : {}), createdAt: new Date().toISOString(),
    count: entries.length, entries
  });
  return JSON.stringify({ payload, sha256: await digest(payload) });
}

export async function decodeBackup(text, account = null) {
  check(typeof text === 'string', 'Backup deve ser texto JSON');
  const envelope = JSON.parse(text);
  check(typeof envelope?.payload === 'string' && Object.keys(envelope).length === 2 &&
    envelope.sha256 === await digest(envelope.payload), 'SHA-256 inválido');
  const data = JSON.parse(envelope.payload);
  check(data?.format === 'SGPA/1' && data.version === 1 &&
    [laboratory, recovery].includes(data.origin), 'Backup incompatível');
  check(account ? data.account === account : !Object.hasOwn(data, 'account'),
    'Backup sem vínculo válido com esta conta');
  check(Object.keys(data).length === (account ? 7 : 6) && typeof data.createdAt === 'string' &&
    Number.isFinite(Date.parse(data.createdAt)) &&
    new Date(data.createdAt).toISOString() === data.createdAt &&
    Array.isArray(data.entries) && data.count === data.entries.length,
    'Metadados inválidos');
  return data.entries;
}
