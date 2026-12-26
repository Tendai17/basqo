import { sendNotification } from "web-push";
import type { Pool } from "pg";
import { z } from "zod";
const {
  VAPID_PUBLIC_KEY: publicKey,
  VAPID_PRIVATE_KEY: privateKey,
  VAPID_SUBJECT: subject,
} = process.env;
export const pushKey =
  publicKey && privateKey && subject ? publicKey : undefined;
export const subscription = z.object({
  endpoint: z
    .url()
    .max(2048)
    .refine((u) =>
      /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)\//.test(
        u,
      ),
    ),
  keys: z.object({ p256dh: z.string().max(150), auth: z.string().max(100) }),
});
export async function sendAlerts(pool: Pool) {
  if (!publicKey || !privateKey || !subject) return;
  const result =
    await pool.query(`update push_queue set claimed=now(),attempts=attempts+1 where notice in
 (select notice from push_queue where sent is null and attempts<3 and (claimed is null or claimed<now()-interval '2 minutes') limit 10 for update skip locked) returning notice`);
  for (const { notice } of result.rows) {
    const devices = await pool.query(
      `select subscription from notices n join push_devices d on d.uid=n.uid join accounts a on a.id=n.uid where n.id=$1 and a.active and not seen and n.created>now()-interval '15 minutes'`,
      [notice],
    );
    let ok = true;
    for (const { subscription: s } of devices.rows)
      try {
        await sendNotification(s, JSON.stringify({ notice }), {
          vapidDetails: { subject, publicKey, privateKey },
          TTL: 300,
          timeout: 5000,
        });
      } catch (e) {
        if ([404, 410].includes((e as { statusCode: number }).statusCode))
          await pool.query("delete from push_devices where endpoint=$1", [
            s.endpoint,
          ]);
        else ok = false;
      }
    if (ok)
      await pool.query("update push_queue set sent=now() where notice=$1", [
        notice,
      ]);
  }
}
