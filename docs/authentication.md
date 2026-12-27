# Authentication

Open the [URL configuration](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/auth/url-configuration). Set the Site URL to https://basqo.onrender.com and add https://basqo.onrender.com/auth/callback to approved redirects. Use an exact match without a wildcard. Keep email confirmation enabled in [Providers](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/auth/providers). Configure [custom SMTP](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/auth/smtp) for public registration and check the confirmation and recovery templates. Open the newest link in the same browser. To support code entry include {{ .Token }} in each template.

## Phone, Google and Facebook

Open [Supabase Providers](https://supabase.com/dashboard/project/tuksaoukpzozvmgmoppc/auth/providers). Save provider credentials only in their respective panels. Basqo checks the project’s public Auth settings every 30 seconds on demand. Reload the sign-in page after enabling a method. If the settings are unavailable, email remains available.

Both social apps must register this exact Supabase redirect URI.

`https://tuksaoukpzozvmgmoppc.supabase.co/auth/v1/callback`

1. **Google** — Configure consent and a Web application client in [Google Auth Platform](https://console.cloud.google.com/auth/clients). Add the redirect URI above. Save the client ID and client secret in Supabase and enable Google. Use the approved audience for testing and publish for general access when ready.
2. **Facebook** — Add Facebook Login to a [Meta app](https://developers.facebook.com/apps/). Enter the URI above in Valid OAuth Redirect URIs. Configure the email permission. Save the App ID and App Secret in Supabase and enable Facebook. Basqo requires Supabase to return a confirmed email. Follow Meta’s requirements for public access.
3. **Phone** — Select a supported [SMS provider](https://supabase.com/docs/guides/auth/phone-login) with delivery to the destination countries. For Twilio Messaging use the Account SID, Auth Token and Messaging Service SID. Keep phone confirmation on, configure SMS limits and provider spending controls, then enable Phone. Leave test numbers and fixed codes out of production. Basqo requests an SMS code for a Zimbabwean mobile number or an international number with country code. Each code must be entered in the same browser within ten minutes or the provider’s shorter expiry. Number ownership is separate from a profile’s contact details.

Check both registration portals and both sign-in portals with authorized accounts. Test sign-out, return from the social provider, rejection of an invalid text code and rejection of the wrong account type. Phone login does not create a new user. Choose Join free for a new phone account. A verified linked phone number belongs to the original account.

## Account security

An auth.users insert provisions public.profiles through a private trigger. Only a verified Supabase subject with a confirmed email or phone and a trusted registration intent can receive a new marketplace account. The SDK performs PKCE exchange, verification, recovery and session refresh. User metadata cannot set marketplace or staff roles. The browser gets an opaque HttpOnly cookie. Basqo retains encrypted provider tokens in PostgreSQL. Account settings allow changing an email password using the current password. The recovery flow invalidates existing Basqo sessions. Sign out everywhere also revokes Supabase refresh sessions.

## One email and one permanent portal

Open **Join free**, select a portal and confirm the account type. Each email can belong to one account. Basqo trims surrounding whitespace and lowercases the address. Each verified Supabase UUID maps to one client or provider membership. The business option stays on the chosen side. Use a second verified identity for the other side.

Duplicate signup offers sign-in, recovery and a different email without naming the existing role. A linked social login returns the account to its authorized portal. An identical email on a different UUID never grants access. Password recovery and profile edits cannot change the role. The previous profile-pairing workflow has been retired.

Confirm email delivery, password recovery and all enabled providers with authorized identities before treating these external services as tested. Enable leaked-password protection in the email provider security settings when available on your plan.

## Independent tabs

Open a new tab and paste the address to sign in independently. A client can keep the hiring desk open while a provider responds in another tab. Refreshing retains the current tab's session. **Sign out** ends only that login. **Sign out everywhere** invalidates every Basqo session for the signed-in account. Password resets and account security actions can also invalidate sessions for that account.

Each tab uses a random selector in sessionStorage and sends it in the X-Basqo-Tab header. The matching opaque secret stays in a Secure HttpOnly cookie in HTTPS environments. A selector alone cannot authenticate a request. The server ignores legacy browser-wide login cookies. Existing users need to reload and sign in again after rollout. No database migration or Supabase configuration change is required.

New tabs start signed out. The browser can copy sessionStorage on Duplicate Tab. Web Locks let the new page detect a live owner and start fresh. Use a current browser over HTTPS. Browser session restore may revive an old tab, so explicitly sign out on shared computers. Tab isolation is for convenience within one browser profile. Use distinct browser profiles for people who do not trust each other. Web Push is a browser-level subscription.

Complete OAuth in the original tab. An email link opened in a new tab can finish one unambiguous pending email flow, subject to PKCE verification. For multiple pending emails, use the email code in the corresponding original tab. Private downloads and event streams use the tab-aware fetch helper. Do not put credentials or selectors in links, log output or the shared PWA cache.
