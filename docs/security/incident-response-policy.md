# ShopiReachBoost AI — Security incident response policy

Version 1.0 · adopted 2 December 2026 · review every 6 months or after any incident.

## 1. What counts as an incident
Any event that may expose, change or delete merchant or shopper data without permission, for example:
- someone outside the team gets into the database (MongoDB Atlas), the servers (Render, Vercel) or a team account;
- a secret leaks (Shopify API secret, database password, email or push keys, tokens);
- a bug shows one store's data to another store, or shopper data in logs, emails or pages where it should not be;
- shopper or merchant data is lost or deleted by mistake.

## 2. Who is responsible
| Role | Person | Does |
|---|---|---|
| Incident lead | Nirali Nakum (developer) | Runs the response, fixes, writes the report |
| Backup and merchant contact | Jay Gondaliya (owner) | Takes over if the lead is unavailable; informs merchants and Shopify |

Contact for reporting a security problem: jaygondaliya147@gmail.com · Phone numbers of the lead and the backup are kept by the team, not in this file.

## 3. Steps
1. **Report (anyone, at once).** Message the incident lead and the backup. Note the time and what was seen.
2. **Contain (within 4 hours).** Stop the damage first:
   - rotate the affected secrets (Shopify app secret, MongoDB user password, Resend / FCM keys, session secrets);
   - remove unknown users from Atlas, Render, Vercel, Shopify Partners and Google; force new logins;
   - if a bug leaks data, turn the feature off or roll back to the last good deploy (Render / Vercel / `shopify app deploy` of the previous version).
3. **Find out (within 24 hours).** Use the platform audit log (who opened which shop, who revealed which shopper), Atlas access and activity logs, and Render / Vercel logs. Decide: which stores, which shoppers, which data, from when to when.
4. **Tell people (within 72 hours of knowing).**
   - Affected merchants: by email — what happened, what data, what we did, what they should do.
   - Shopify: through the Partner / Dev Dashboard support channel, as Shopify requires for apps with protected customer data.
   - Where a law requires (for example India's DPDP Act, GDPR for EU shoppers), the authority and the affected people, in the time the law sets.
5. **Fix and check.** Fix the cause, add a test that would have caught it, deploy, and confirm the leak is closed.
6. **Write the report (within 7 days).** What happened, when, impact, cause, fix, and what we change so it does not happen again. Keep it in `audits/incidents/` (not in the public repo if it names people).

## 4. Prevention we already do
- Data is encrypted in transit (TLS) and at rest (MongoDB Atlas).
- Each merchant only sees their own store's data (every admin request is checked against the Shopify session).
- Shopper emails and phones are masked in the staff panel; revealing one needs the owner or admin role, is rate-limited and is written to an audit log that cannot be edited or deleted.
- No personal data is written to server logs.
- Shopify's data requests are handled: customers/data_request, customers/redact and shop/redact delete or return data.
- Team accounts use strong passwords and 2-step verification; only the incident lead and the backup have database access.

## 5. Practice
Once every 6 months, walk through one example incident (for example "the database password leaked") using these steps, and update this policy.
