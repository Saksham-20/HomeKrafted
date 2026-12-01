#!/usr/bin/env ts-node
/**
 * Prove the MSG91 WhatsApp account actually delivers, before a buyer finds
 * out it does not. The sibling of `verify-shadowfax.mjs` / `send-test-email.mjs`.
 *
 *   npx ts-node scripts/verify-whatsapp.ts                     # template status only
 *   npx ts-node scripts/verify-whatsapp.ts --to 9198XXXXXXXX   # + send all five templates
 *   npx ts-node scripts/verify-whatsapp.ts --to 9198XXXXXXXX --only otp,orderUpdate
 *
 * Reads `MSG91_AUTHKEY` / `MSG91_WHATSAPP_NUMBER` from `server/.env` (or the
 * environment). Sends go through the real `WhatsAppService`, so this tests
 * the payload the app builds, not a copy of it. Each send costs a template
 * message from the MSG91 WhatsApp prepaid balance. Touches no database.
 */
import 'dotenv/config';
import { WhatsAppService, WA_TEMPLATES } from '../src/whatsapp/whatsapp.service';

type Key = keyof typeof WA_TEMPLATES;

const authKey = process.env.MSG91_AUTHKEY ?? '';
const number = (process.env.MSG91_WHATSAPP_NUMBER ?? '').replace(/\D/g, '');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function templateStatus(): Promise<void> {
  // MSG91's own template listing for this WABA number.
  const url = `https://control.msg91.com/api/v5/whatsapp/get-template-client/${number}`;
  const res = await fetch(url, { headers: { authkey: authKey, accept: 'application/json' } });
  const json = (await res.json().catch(() => null)) as { data?: Array<Record<string, unknown>> } | null;
  if (!res.ok || !json) {
    console.log(`  template listing failed (${res.status}): ${JSON.stringify(json)}`);
    return;
  }
  const rows = json.data ?? [];
  for (const name of Object.values(WA_TEMPLATES)) {
    const row = rows.find((r) => r.name === name);
    const langs = (row?.languages as Array<Record<string, unknown>> | undefined) ?? [];
    const status = langs.map((l) => `${l.language}:${l.status}`).join(', ') || (row?.status as string) || 'NOT FOUND';
    const category = (row?.category as string) ?? '?';
    console.log(`  ${name.padEnd(18)} ${String(category).padEnd(15)} ${status}`);
  }
}

async function main(): Promise<void> {
  if (!authKey || !number) {
    console.error('MSG91_AUTHKEY and MSG91_WHATSAPP_NUMBER must be set in server/.env — nothing to test.');
    process.exit(1);
  }
  console.log(`MSG91 WABA number: ${number}`);
  console.log('Templates:');
  await templateStatus();

  const to = arg('to');
  if (!to) {
    console.log('\nNo --to given: status only, nothing sent.');
    return;
  }

  const config = {
    get: (key: string) => ({ 'whatsapp.msg91AuthKey': authKey, 'whatsapp.integratedNumber': number })[key],
  };
  const wa = new WhatsAppService(config as never);
  if (wa.isMockMode()) throw new Error('WhatsAppService is in stub mode — the authkey is the placeholder.');

  const sends: Record<Key, () => Promise<unknown>> = {
    orderUpdate: () => wa.sendStatus({ phone: to, name: 'Tester' }, 'HK-TEST', 'accepted'),
    orderNotice: () => wa.sendNotice(to, 'order', 'New order HK-TEST', '2 items: Test candle ×2. This is a test message.'),
    walletNotice: () => wa.sendNotice(to, 'wallet', 'Wallet credited', '₹1.00 test credit. This is a test message.'),
    otp: () => wa.sendOtp(to, String(Math.floor(100000 + Math.random() * 900000))),
    sosAlert: () => wa.sendSosAlert(to, 'TEST ONLY — not a real SOS. Rider Test, HK-TEST.'),
  };
  const only = arg('only')?.split(',') as Key[] | undefined;
  const keys = (only ?? (Object.keys(sends) as Key[])).filter((k) => k in sends);

  console.log(`\nSending ${keys.length} template(s) to ${to.replace(/\D/g, '')}:`);
  let failed = 0;
  for (const key of keys) {
    try {
      const result = await sends[key]();
      console.log(`  ✓ ${WA_TEMPLATES[key].padEnd(18)} accepted by MSG91 ${JSON.stringify(result)}`);
    } catch (err) {
      failed++;
      console.log(`  ✕ ${WA_TEMPLATES[key].padEnd(18)} ${String(err)}`);
    }
  }
  console.log(
    '\n"Accepted" means MSG91 queued it, not that the phone got it — confirm each arrived on the handset,' +
      ' and check MSG91 → WhatsApp → Reports for delivery failures (e.g. a test WABA number may only send to allow-listed recipients).',
  );
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
