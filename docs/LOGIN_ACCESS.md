# Password sign-in — 14 December 2026

The main login now presents five categories: Deputy Commissioner, Male Office, Female Office, School and Hospital. Every category uses the same server-validated username/password form. Tabs change explanatory text only. They do not submit a role or tenant, grant access, create an account or enter the preview. Supabase identity and active database memberships/assignments continue to determine the available workspaces.

The former one-click officer entry at the prototype `/login` route has been removed. In local development this route directs users to the separate secure application on port 8081. If a safe, distinct authentication origin is unavailable in a production prototype artifact, it shows an activation message and collects no credentials. Historical prototype pages and their data are retained for development; they are not part of the authenticated build.

`vercel.json` now selects `npm run build:live`. This prevents the next deployment from publishing the public prototype as its login experience. No deployment or push has been performed by this change. The currently published URL must not be described as having these changes until the deployment is verified.

The account schema is now implemented directly in Supabase, as authorized by the owner. See [current account operations and deployment instructions](DEPLOYMENT_AND_ACCOUNTS.md). Every issued account has a unique generated password saved in private administrator exports. This repository change does not itself deploy the public URL; configure the four server variables and deploy the live build before announcing the new sign-in workflow.

## WhatsApp announcement — send after deployment and account activation

```text
*NWD Connect — Account Sign-In*

https://nwdconnect.vercel.app/login

Please select your account type:
• Deputy Commissioner
• Male Office
• Female Office
• School
• Hospital / Health Facility

Enter your assigned username and password, then tap *Sign in*.

Your account opens only the workspaces assigned to you. Individual login details will be provided privately by the district administrator.
```

This announcement describes password access, not demo entry. Do not include a shared password or the previous instruction to select an officer and continue without credentials.
