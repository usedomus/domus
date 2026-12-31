import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { signState, verifyState, safeReturnPath, mapGoogleEvent, nearestPresetColor, localParts, toGoogleEvent, eventBodyForRole, canDisconnectAccount, needsReconnect } from './google-calendar.ts';

const SECRET = 'segredo-de-teste';
const state = { workspaceId: 'ws', userId: 'u', returnTo: '/calendar', exp: 2_000_000_000, nonce: 'n' };

Deno.test('state assinado volta igual', async () => {
  const token = await signState(state, SECRET);
  assertEquals(await verifyState(token, SECRET, 1_900_000_000), state);
});

Deno.test('state com assinatura trocada, outro segredo ou vencido é recusado', async () => {
  const token = await signState(state, SECRET);
  const [payload] = token.split('.');
  assertEquals(await verifyState(`${payload}.AAAA`, SECRET, 1_900_000_000), null);
  assertEquals(await verifyState(token, 'outro', 1_900_000_000), null);
  assertEquals(await verifyState(token, SECRET, 2_100_000_000), null);
  assertEquals(await verifyState('lixo', SECRET), null);
});

Deno.test('returnTo só aceita caminho interno', () => {
  assertEquals(safeReturnPath('/calendar?google=1'), '/calendar?google=1');
  assertEquals(safeReturnPath('https://mal.com'), '/calendar');
  assertEquals(safeReturnPath('//mal.com'), '/calendar');
  assertEquals(safeReturnPath('/\\mal.com'), '/calendar');
  assertEquals(safeReturnPath(undefined), '/calendar');
});

Deno.test('hora do Google vira dia/hora de Brasília', () => {
  assertEquals(localParts('2026-09-26T01:30:00Z'), { day: '2026-09-25', time: '22:30' });
});

Deno.test('evento com hora no mesmo dia', () => {
  assertEquals(mapGoogleEvent({ id: 'a', summary: 'Dentista', start: { dateTime: '2026-09-24T14:00:00-03:00' }, end: { dateTime: '2026-09-24T15:00:00-03:00' }, htmlLink: 'https://g/e' }), {
    external_id: 'a', title: 'Dentista', location: null, notes: null, external_url: 'https://g/e', external_etag: null, external_recurring_id: null,
    starts_on: '2026-09-24', ends_on: null, start_time: '14:00', end_time: '15:00',
  });
});

Deno.test('evento de dia todo: fim exclusivo', () => {
  const one = mapGoogleEvent({ id: 'b', start: { date: '2026-09-24' }, end: { date: '2026-09-25' } });
  assertEquals([one?.starts_on, one?.ends_on, one?.start_time, one?.title], ['2026-09-24', null, null, '(sem título)']);
  const three = mapGoogleEvent({ id: 'c', start: { date: '2026-09-24' }, end: { date: '2026-09-27' } });
  assertEquals([three?.starts_on, three?.ends_on], ['2026-09-24', '2026-09-26']);
});

Deno.test('evento que atravessa a meia-noite marca os dias, sem hora de fim', () => {
  const e = mapGoogleEvent({ id: 'd', start: { dateTime: '2026-09-24T22:00:00-03:00' }, end: { dateTime: '2026-09-25T02:00:00-03:00' } });
  assertEquals([e?.starts_on, e?.ends_on, e?.start_time, e?.end_time], ['2026-09-24', '2026-09-25', '22:00', null]);
});

Deno.test('cancelado não grava; descrição sem HTML e cortada', () => {
  assertEquals(mapGoogleEvent({ id: 'e', status: 'cancelled', start: { date: '2026-09-24' } }), null);
  const e = mapGoogleEvent({ id: 'f', start: { date: '2026-09-24' }, description: '<b>Levar</b>  <br>exames' });
  assertEquals(e?.notes, 'Levar exames');
});

Deno.test('cor mais próxima da paleta', () => {
  assertEquals(nearestPresetColor('#039be5'), '#06b6d4');
  assertEquals(nearestPresetColor('#d50000'), '#ef4444');
  assertEquals(nearestPresetColor(undefined), '#3b82f6');
});


Deno.test('evento com hora vira dateTime em Brasília; sem fim = 1h', () => {
  const body = toGoogleEvent({ title: 'Dentista', starts_on: '2026-09-24', start_time: '14:00', end_time: null, location: 'Clínica', notes: null, repeat: 'none', repeat_until: null });
  assertEquals(body.start, { dateTime: '2026-09-24T14:00:00', timeZone: 'America/Sao_Paulo' });
  assertEquals(body.end, { dateTime: '2026-09-24T15:00:00', timeZone: 'America/Sao_Paulo' });
  assertEquals([body.summary, body.location, body.description, body.recurrence], ['Dentista', 'Clínica', '', undefined]);
});

Deno.test('23:30 sem fim termina no dia seguinte', () => {
  const body = toGoogleEvent({ title: 'x', starts_on: '2026-09-24', start_time: '23:30', end_time: null, location: null, notes: null, repeat: 'none', repeat_until: null });
  assertEquals(body.end, { dateTime: '2026-09-25T00:30:00', timeZone: 'America/Sao_Paulo' });
});

Deno.test('dia todo: fim exclusivo; repetição semanal até data', () => {
  const body = toGoogleEvent({ title: 'Feira', starts_on: '2026-09-26', start_time: null, end_time: null, location: null, notes: null, repeat: 'weekly', repeat_until: '2026-12-31' });
  assertEquals([body.start, body.end], [{ date: '2026-09-26' }, { date: '2026-09-27' }]);
  assertEquals(body.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20261231']);
});

Deno.test('repetição com hora: UNTIL em UTC cobrindo o último dia', () => {
  const body = toGoogleEvent({ title: 'Inglês', starts_on: '2026-09-01', start_time: '18:00', end_time: '19:00', location: null, notes: null, repeat: 'monthly', repeat_until: '2026-12-01' });
  assertEquals(body.recurrence, ['RRULE:FREQ=MONTHLY;UNTIL=20261202T025959Z']);
  const open = toGoogleEvent({ title: 'Inglês', starts_on: '2026-09-01', start_time: '18:00', end_time: '19:00', location: null, notes: null, repeat: 'daily', repeat_until: null });
  assertEquals(open.recurrence, ['RRULE:FREQ=DAILY']);
});

Deno.test('etag e série do Google vão pro mapeamento', () => {
  const e = mapGoogleEvent({ id: 'abc_20260924', etag: '"123"', recurringEventId: 'abc', start: { date: '2026-09-24' } });
  assertEquals([e?.external_etag, e?.external_recurring_id], ['"123"', 'abc']);
});

Deno.test('evento por papel: Visualizador não mexe em custo nem apaga despesa', () => {
  assertEquals(eventBodyForRole({ cost: { amount: 10 } }, 'viewer'), null);
  assertEquals(eventBodyForRole({ cost: null, deleteCost: true }, 'viewer'), { cost: null, deleteCost: false, keepCost: true });
  assertEquals(eventBodyForRole({ cost: { amount: 10 } }, 'member'), { cost: { amount: 10 } });
});

Deno.test('desconectar conta Google: quem conectou ou administrador', () => {
  assertEquals(canDisconnectAccount('viewer', 'u', 'u'), true);
  assertEquals(canDisconnectAccount('admin', 'u', 'outro'), true);
  assertEquals(canDisconnectAccount('member', 'u', 'outro'), false);
  assertEquals(canDisconnectAccount('member', 'u', null), false);
});

Deno.test('recusa do Google que pede reconexão', () => {
  assertEquals(needsReconnect('invalid_grant'), true);
  assertEquals(needsReconnect('unauthorized_client'), true);
  assertEquals(needsReconnect('invalid_client'), false);
  assertEquals(needsReconnect(undefined), false);
});
