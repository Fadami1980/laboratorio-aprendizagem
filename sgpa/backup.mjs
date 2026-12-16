import { check, uuid } from './validacao.mjs';

export const laboratory = 'sgpa-laboratorio-ficticio';
export const recovery = laboratory + '-restauracao';

export async function digest(payload) {
  const bytes = new TextEncoder().encode(payload);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

export async function encodeBackup(origin, entries, account = null, registry = null) {
  const backupId = registry ? crypto.randomUUID() : null;
  const payload = JSON.stringify({
    ...(backupId ? {backupId} : {}),
    format: 'SGPA/1', version: 1, origin, ...(account ? {account} : {}), createdAt: new Date().toISOString(),
    count: entries.length, entries
  });
  const sha256 = await digest(payload);
  if (registry) await registry.registerBackup(backupId,sha256);
  return JSON.stringify({ payload, sha256 });
}

export async function decodeBackup(text, account = null, registry = null, isolated = false) {
  check(typeof text === 'string', 'Backup deve ser texto JSON');
  const envelope = JSON.parse(text);
  check(typeof envelope?.payload === 'string' && Object.keys(envelope).length === 2 &&
    envelope.sha256 === await digest(envelope.payload), 'SHA-256 inválido');
  const data = JSON.parse(envelope.payload);
  check(data?.format === 'SGPA/1' && data.version === 1 &&
    [laboratory, recovery].includes(data.origin), 'Backup incompatível');
  if (isolated) account=data.account ?? null;
  check(account ? data.account === account : !Object.hasOwn(data, 'account'),
    'Backup sem vínculo válido com esta conta');
  const registered=Object.hasOwn(data,'backupId');
  check(!registered || (uuid(data.backupId) && account), 'Identificador de backup inválido');
  check(Object.keys(data).length === (account ? 7 : 6) + Number(registered) && typeof data.createdAt === 'string' &&
    Number.isFinite(Date.parse(data.createdAt)) &&
    new Date(data.createdAt).toISOString() === data.createdAt &&
    Array.isArray(data.entries) && data.count === data.entries.length,
    'Metadados inválidos');
  if (!isolated && registry) {
    check(registered,'Backup não registrado. Use recuperação isolada.');
    await registry.verifyBackup(data.backupId,envelope.sha256);
  }
  return data.entries;
}
