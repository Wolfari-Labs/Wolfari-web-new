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
  lifecycle: {
    section: 'Manage',
    title: 'Manage the trip',
    hint: 'Only the trip owner can do these. Each one is logged with the reason you give.',
    reason: 'Reason',
    reasonHint: 'Saved in the trip log. Leave it empty to use the suggested reason.',
    fundNote:
      'Archiving and deleting need the shared fund closed, or no fund at all. Every action here cancels pending invitations.',
    archive: {
      title: 'Archive the trip',
      body: 'The trip moves to Archived and becomes read-only. You can reopen it at any time.',
      action: 'Archive',
      confirmTitle: 'Archive “{{name}}”?',
      confirmBody:
        'Every member can still see the trip, but nobody can change it. Pending invitations are cancelled.',
      confirm: 'Archive trip',
      defaultReason: 'The trip is over',
      done: 'Trip archived.',
    },
    reopen: {
      title: 'Reopen the trip',
      body: 'This trip is archived. Reopen it so people can edit the plan again.',
      action: 'Reopen',
      confirmTitle: 'Reopen “{{name}}”?',
      confirmBody: 'The trip goes back to your main list and can be edited again.',
      confirm: 'Reopen trip',
      defaultReason: 'The plan needs more work',
      done: 'Trip reopened.',
    },
    transfer: {
      title: 'Transfer ownership',
      body: 'Hand the trip to another member. You become a regular member; the treasurer stays the same.',
      action: 'Choose who',
      archived: 'Reopen the trip before transferring ownership.',
      nobody: 'There is no other member to take over yet.',
      confirmTitle: 'Transfer ownership of “{{name}}”',
      confirmBody:
        'The new owner runs the trip from now on; only they can hand it back to you. Pending invitations are cancelled.',
      pick: 'New owner',
      confirm: 'Transfer',
      defaultReason: 'Someone else will run the trip',
      done: '{{name}} now owns the trip.',
    },
    delete: {
      title: 'Delete the trip',
      body: 'The trip disappears for every member and cannot be restored.',
      action: 'Delete',
      confirmTitle: 'Delete “{{name}}”?',
      confirmBody:
        'Nobody will be able to open its itinerary, packing list or members again. This cannot be undone.',
      typeName: 'Type the trip name to confirm: {{name}}',
      typeHint: 'Accents and capitals do not matter.',
      confirm: 'Delete forever',
      defaultReason: 'We are not taking this trip',
      done: '“{{name}}” deleted.',
    },
    notice: {
      title: 'Archived on {{date}}.',
      owner: 'Everything is read-only. Reopen the trip to edit it again.',
      member: 'Everything is read-only. Only the trip owner can reopen it.',
    },
    errors: {
      fundOpen: 'The shared fund is still open. Close it under Shared fund first, then try again.',
      fundBusy:
        'The shared fund is closing or changing treasurer, so ownership cannot move right now.',
      conflict: 'The trip just changed somewhere else. It has been reloaded; please try again.',
      state:
        'Something else is running on the trip, or its state changed. It has been reloaded; try again later.',
      transferState:
        'Ownership could not move: something else is running on the trip, or the new owner’s account is not active.',
      transferTarget: 'This person is no longer on the trip. Choose someone else.',
      unknown:
        'We could not tell whether it went through. Press again: Wolfari resends the same request, it never runs twice.',
    },
  },
  pdf: {
    section: 'Export',
    title: 'Download the plan',
    hint: 'A PDF of the current plan, to print or send to someone.',
    menu: 'Download plan (PDF)',
    download: 'Download PDF',
    making: 'Making the PDF…',
    done: 'PDF downloaded.',
    contents: 'Itinerary, packing list and outfits from the current plan.',
    privacy: 'The file has no shared fund figures. Every member of the trip can download it.',
    tooLarge:
      'The plan has too many items for a PDF (at most 1,000 activities, items and outfits).',
    busy: 'The server is making other PDFs. Try again in a few seconds.',
  },
};
