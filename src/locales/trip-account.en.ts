import type { tripAccountVi } from './trip-account.vi';

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** Trip and account copy (English), checked key-for-key against the Vietnamese source. */
export const tripAccountEn: Widen<typeof tripAccountVi> = {
  verify: {
    bannerTitle: 'Verify your email',
    bannerBody:
      'Email invitations only open once your email is verified. A 6-digit code and a link were sent to {{email}}.',
    enterCode: 'Enter code',
    resend: 'Resend email',
    resendIn: 'Resend in {{seconds}}s',
    dismiss: 'Hide this reminder',
    sent: 'Verification email sent to {{email}}. Check your spam folder too.',
    tooMany: 'You have resent it several times. Try again later; it can take up to an hour.',
    panelTitle: 'Verify your email',
    panelHint:
      'Enter the 6-digit code from the Wolfari email sent to {{email}}, or open the link in it.',
    code: '6-digit code',
    codeFormat: 'The code has 6 digits.',
    submit: 'Verify',
    codeValidity:
      'The code and link work once, for 24 hours. Resending the email cancels the old code.',
    badCode: 'The code is wrong or has expired. Five wrong tries cancel it; then resend the email.',
    waitCode: 'Too many tries. Wait about 15 minutes, then try again.',
    done: 'Your email is verified.',
    demoCode: 'Demo code: {{code}}',
    demoLink: 'Open the demo link',
    demoUnverify: 'Treat the email as unverified',
    linkTitle: 'Verify your email',
    linkAccent: 'one more step.',
    linkBody: 'Press the button below to confirm the email address of your Wolfari account.',
    confirm: 'Verify email',
    doneTitle: 'Email verified',
    doneBody: 'Thank you. You can now accept invitations sent by email.',
    alreadyBody: 'Your email was already verified.',
    invalidTitle: 'This link no longer works',
    invalidBody: 'The verification link is invalid, expired or already used.',
    invalidSignedIn: 'Resend the email to get a new code and link.',
    invalidSignedOut: 'Log in, then resend the verification email from Account settings.',
    toTrips: 'Go to my trips',
    logIn: 'Log in',
  },
};
