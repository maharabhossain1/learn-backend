import type { Metadata } from 'next';

import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Backend Thinking 04 — Auth Lifecycle: OTP, Reset & Tokens',
  description:
    'How five individually-medium auth bugs chain into a guest taking over any account: OTP brute force, email-bound reset, pre-account takeover via social login, unrevoked JWTs, and a second login door.',
};

export default function AuthLifecyclePage() {
  return (
    <article>
      <LessonHeader
        section="Backend Thinking · 04"
        title="Auth Lifecycle: OTP, Reset & Tokens"
        intro="The audit's top recommendation was: fix these together, in one PR. Individually, each auth bug looked like a medium. Chained, they gave an anonymous guest a realistic path to take over any account — staff included — and to keep it after the owner tried to reclaim it. Authentication is not a login endpoint; it is a lifecycle: register → verify → log in → link → reset → change → revoke. Every transition is a door."
      />

      <ConceptBlock title="The chain">
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Guest triggers a password reset for <code>staff@company.com</code>.
          </li>
          <li>
            The OTP attempt counter is rolled back on every wrong guess (lesson 02), so the guest
            guesses freely, bounded only by a per-IP limit that itself trusted a client-supplied{' '}
            <code>X-Forwarded-For</code>.
          </li>
          <li>
            Once any client verifies the OTP, the &quot;verified&quot; state is keyed on the{' '}
            <strong>email alone</strong>. For 10 minutes, anyone holding just the email can set a
            new password.
          </li>
          <li>The guest sets a password and receives tokens.</li>
          <li>
            The owner notices and resets their password.{' '}
            <strong>The guest&apos;s tokens keep working</strong> — access for 7 days, refresh for
            42 — because password changes revoke nothing.
          </li>
        </ol>
        <p>
          Break any one link and the chain fails. That&apos;s why defense in depth matters in auth
          more than anywhere: each control is assumed broken by the next.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Reset must be bound to the client that proved ownership">
        <p>
          The reset had three steps: request OTP → verify OTP → confirm new password. Step 3 only
          checked that <em>some</em> verified OTP existed for the email. The proof of ownership
          (knowing the code) and the privileged action (setting a password) were connected by
          nothing but a public identifier.
        </p>
        <CodeBlock
          code={`# ❌ verified state keyed on a public value
cache.set(f"pwd_reset_verified:{email}", True, 600)
# confirm: if cache.get(f"pwd_reset_verified:{email}"): set_password(...)

# ✅ verify returns a single-use, high-entropy token; confirm must present it
import secrets

def verify(email, code):
    otp = check_code(email, code)                       # counted, locked, single-use
    token = secrets.token_urlsafe(32)
    cache.set(f"pwd_reset:{token}", {"email": email, "otp_id": otp.id}, 600)
    return {"email": email, "reset_token": token}       # additive field: old apps still parse

def confirm(email, token, new_password):
    data = cache.get(f"pwd_reset:{token}")
    if not data or data["email"] != email:
        raise ValidationError("Invalid or expired reset session")
    cache.delete(f"pwd_reset:{token}")                  # works exactly once
    user = User.objects.get(email=email)
    user.set_password(new_password)
    user.save(update_fields=["password"])
    revoke_all_sessions(user)                           # see below`}
          language="python"
          className="mt-3"
        />
        <p>
          The general principle:{' '}
          <strong>
            a multi-step flow must carry an unguessable handle from the step that proved something
            to the step that uses it.
          </strong>{' '}
          Email, user id, username, phone — all public. And notice the rollout constraint from
          lesson 01: released apps don&apos;t send <code>reset_token</code> yet, so enforcement sits
          behind a flag until they do.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pre-account takeover: the squatter waits for the owner">
        <p>
          This one is subtle and common. Registration created a full user and{' '}
          <strong>issued working JWTs before the email was verified</strong>. Social sign-in (Google
          / Apple) linked to an existing account <em>by email</em>, marked it verified, and kept
          everything else.
        </p>
        <CodeBlock
          code={`# attacker, today
POST /auth/register  {email: "victim@gmail.com", password: "attacker-pw"}
→ 201 + access/refresh tokens   (email never verified)

# victim, next month, taps "Continue with Google"
user, created = User.objects.get_or_create(email=google_email)
if created:
    user.set_unusable_password()      # only runs for NEW users!
user.email_verified = True            # ← attacker's account is now "verified"
user.save()

# Result: one verified account, the victim's money in it,
# and the attacker's password + tokens still valid.`}
          language="python"
          className="mt-3"
        />
        <p>
          Fix: when a verified provider identity lands on an account whose email was <em>never</em>{' '}
          verified, treat the earlier sign-up as unproven — make its password unusable and revoke
          all its tokens <strong>before</strong> marking it verified. Better still, don&apos;t issue
          tokens that unlock anything meaningful until the email is verified. Rule of thumb:{' '}
          <strong>never merge identities on an unverified attribute.</strong>
        </p>
      </ConceptBlock>

      <ConceptBlock title="Revocation: tokens must die when the password changes">
        <p>
          SimpleJWT out of the box doesn&apos;t tie access tokens to the password. The project had{' '}
          <code>ROTATE_REFRESH_TOKENS=True</code> in settings, which suggests rotation — but the
          app&apos;s own custom refresh view minted access tokens without rotating or blacklisting
          anything, so the setting did nothing.{' '}
          <strong>
            A custom view silently bypasses the guarantees of the library view it replaces.
          </strong>
        </p>
        <CodeBlock
          code={`SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),   # 7 days is a session, not an access token
    "REFRESH_TOKEN_LIFETIME": timedelta(days=30),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,                 # needs token_blacklist app
    "CHECK_REVOKE_TOKEN": True,                       # embeds a password-hash claim
}

def revoke_all_sessions(user):
    for t in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=t)

# And your refresh view must also check the revoke claim against the
# current password — the stock TokenRefreshSerializer does not, so with only
# the setting on, old refresh tokens still mint (useless) access tokens.`}
          language="python"
          className="mt-3"
        />
        <p>
          Other revocation leaks the audit found: the mobile app&apos;s sign-out never called{' '}
          <code>/auth/logout/</code>, so the refresh token stayed valid server-side; tokens were in
          SharedPreferences instead of secure storage; the web admin exposed the 42-day refresh
          token to browser JavaScript through the session endpoint. Logout is a server operation.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Every login door, same rules">
        <p>
          The project had three ways to check a staff password: the API login (10 / 5 min per
          email), allauth&apos;s login (5 / 5 min per email), and the stock Django admin login{' '}
          <strong>(no limit)</strong>. The attacker picks the weakest door. Similarly, cookiecutter
          left allauth&apos;s <code>/accounts/2fa/</code> routed: a staff member could enroll TOTP
          there, believe they were protected, and the API login never checked it. A security feature
          that only one door enforces is worse than none, because people trust it.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Route the admin through your rate-limited login (or allauth with{' '}
            <code>DJANGO_ADMIN_FORCE_ALLAUTH</code> defaulting to True).
          </li>
          <li>
            Remove template surface you don&apos;t use: <code>/accounts/</code>,{' '}
            <code>/users/</code>, <code>allauth.mfa</code>.
          </li>
          <li>
            Don&apos;t call <code>django.contrib.auth.login()</code> from an API login — it creates
            a session cookie that may open <code>/admin/</code> on its own.
          </li>
        </ul>
      </ConceptBlock>

      <CompareTable
        caption="Lifecycle step → the question to ask"
        columns={['Step', 'Ask', 'Failure seen']}
        rows={[
          [
            'Register',
            'What can an unverified account do? Does it get real tokens?',
            'Tokens for unverified emails enabled pre-account takeover',
          ],
          [
            'Verify / OTP',
            'Are failed attempts durable and atomic? Is the code single-use under lock?',
            'Counter rolled back; limiter lost counts under concurrency',
          ],
          [
            'Link social identity',
            'Do we merge on a verified attribute only? What happens to old credentials?',
            'Linked by email, kept squatter’s password and tokens',
          ],
          [
            'Reset',
            'Is the final step bound to the client that proved ownership?',
            'Bound only to email; any client could finish it',
          ],
          [
            'Change password / logout',
            'Which tokens and sessions die?',
            'None; refresh never rotated despite the setting',
          ],
          [
            'Other doors',
            'Admin, allauth, legacy pages — same limits, same MFA?',
            'Unlimited admin guesses; MFA enforced nowhere',
          ],
        ]}
      />

      <PracticeLab
        title="Practice: test the lifecycle, not the endpoint"
        exercises={[
          {
            prompt:
              'Write a test proving that a password change revokes previously issued refresh tokens.',
            hint: 'Log in to get a refresh token, change the password via the API, then try to refresh with the old token. Expect 401.',
            solution:
              'def test_password_change_revokes_old_refresh(api, user):\n    r = api.post("/api/auth/login/", {"email": user.email, "password": "old-pw-123"})\n    old_refresh = r.data["refresh"]\n    api.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data[\'access\']}")\n    api.post("/api/auth/password/change/", {\n        "old_password": "old-pw-123", "new_password": "new-pw-456",\n    })\n    api.credentials()\n    r2 = api.post("/api/auth/token/refresh/", {"refresh": old_refresh})\n    assert r2.status_code == 401',
            explanation:
              'Test the behaviour, not the settings. The audited project had ROTATE_REFRESH_TOKENS=True and this test would still have failed, because a custom refresh view bypassed it.',
            language: 'python',
          },
          {
            prompt:
              'Write the pre-account-takeover test: register with password, then simulate a verified Google sign-in for the same email; assert the old password and old tokens no longer work.',
            hint: 'Mock the provider verification function to return the email with email_verified=True.',
            solution:
              'def test_social_signin_evicts_unverified_squatter(api, mocker):\n    r = api.post("/api/auth/register/", {"email": "v@x.io", "password": "squat-pw-1"})\n    squatter_refresh = r.data["refresh"]\n    mocker.patch("auth.services.verify_google_token",\n                 return_value={"email": "v@x.io", "email_verified": True})\n    api.post("/api/auth/google/", {"id_token": "fake"})\n\n    assert api.post("/api/auth/login/",\n                    {"email": "v@x.io", "password": "squat-pw-1"}).status_code == 401\n    assert api.post("/api/auth/token/refresh/",\n                    {"refresh": squatter_refresh}).status_code == 401',
            explanation:
              'The attacker’s position (registered first) and the victim’s action (social sign-in later) are both arranged; the invariant is that only the verified identity holds credentials afterwards.',
            language: 'python',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Auth is a lifecycle — register, verify, link, reset, change, revoke — and each transition is a door. Bugs chain across doors.',
          'Bind the final step of a multi-step flow to an unguessable, single-use handle issued by the step that proved ownership. Emails and ids are public.',
          'Never merge identities on an unverified attribute; when a verified identity claims an unverified account, kill the old password and tokens first.',
          'Password change, reset and logout must revoke tokens server-side. Test it — custom views silently bypass library settings.',
          'Every login door (API, admin, allauth, legacy pages) needs the same rate limits and the same MFA, or the weakest one defines your security.',
          'Short access-token lifetimes, rotated and blacklisted refresh tokens, secure storage on device, nothing long-lived exposed to browser JS.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A reset flow stores `reset_verified:{user_id} = True` after OTP verification, and the confirm step checks it. What is wrong?',
            options: [
              'Nothing — the user id is not guessable',
              'User ids are not secrets; any client that knows the id can finish a reset someone else verified. Confirm needs a single-use token returned only to the verifying client',
              'It should use the email instead of the id',
            ],
            answer: 1,
            explanation:
              'Same bug as the audited email-keyed version. The handle connecting proof and action must be unguessable and single-use.',
          },
          {
            question:
              'Registration issues JWTs immediately; email verification is "encouraged". Social login links accounts by email. Which attack does this enable?',
            options: [
              'CSRF on the login form',
              'Pre-account takeover: an attacker registers the victim’s email first and keeps access after the victim signs in with Google',
              'Session fixation on the admin',
            ],
            answer: 1,
            explanation:
              'The link step trusted that the existing account belonged to the email owner. It was never proven.',
          },
          {
            question:
              'Settings show ROTATE_REFRESH_TOKENS=True and BLACKLIST_AFTER_ROTATION=True. Can you conclude refresh tokens are single-use?',
            options: [
              'Yes, the settings guarantee it',
              'Only if the refresh endpoint actually uses SimpleJWT’s view/serializer — a custom view may ignore both. Verify with a test that reuses an old refresh token',
              'Only in DEBUG mode',
            ],
            answer: 1,
            explanation:
              'In the audit, a hand-written refresh view minted tokens from any refresh token without rotating, making the settings inert.',
          },
          {
            question:
              'Your API login has a per-email limit of 10 / 5 min. Where else must you check before claiming staff passwords are brute-force resistant?',
            options: [
              'Nowhere else',
              'Every other route that checks the same password: Django admin login, allauth pages, any legacy or template login, basic-auth endpoints',
              'Only the mobile app',
            ],
            answer: 1,
            explanation:
              'The stock admin login had no limit, so the API limit protected nothing for staff accounts.',
          },
          {
            question:
              'An owner resets their password after noticing suspicious activity. Under the audited config, how long can the attacker keep access?',
            options: [
              'Zero — reset logs everyone out',
              'Until the attacker’s access token expires (7 days), and indefinitely-ish via refresh (42 days) because nothing was revoked or rotated',
              'One hour',
            ],
            answer: 1,
            explanation:
              'Reclaiming an account must evict every prior session. Without revocation, a reset changes the password and nothing else.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
