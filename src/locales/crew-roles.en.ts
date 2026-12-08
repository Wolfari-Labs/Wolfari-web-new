import type { crewRolesVi } from './crew-roles.vi';

/** Trip roles explained on the crew page, English. */
export const crewRolesEn: typeof crewRolesVi = {
  title: 'Who can do what',
  intro: 'One person can hold several roles. The server checks the right for every action.',
  yours: 'You',
  roles: {
    owner: {
      name: 'Trip owner',
      summary: 'Created the trip and runs the group.',
      can: [
        'Change the trip name, dates, cover and budget',
        'Invite friends, withdraw invitations and remove members',
        'Choose who can edit the plan',
        'Turn on the shared fund and pick its holder',
        'End or archive the trip',
      ],
    },
    holder: {
      name: 'Fund holder',
      summary: 'Keeps the shared fund’s money.',
      can: [
        'Receive money on their account and confirm it arrived',
        'Ask for contributions, change or waive what someone owes',
        'Approve or reject expenses',
        'Reconcile payments, refund and close the fund after the trip',
        'Hand the fund over to someone else when needed',
      ],
    },
    editor: {
      name: 'Plan editor',
      summary: 'Allowed by the owner to edit the plan.',
      can: [
        'Add, edit and reorder itinerary activities',
        'Pick destinations and set the route order',
        'Build the packing and dress code lists',
        'Invite more friends to the trip',
      ],
    },
    member: {
      name: 'Member',
      summary: 'Everyone on the trip.',
      can: [
        'See the whole itinerary, fund and change history',
        'Contribute, report a transfer and propose expenses',
        'Tick off the packing items assigned to them',
        'Leave the trip once they owe nothing and hold no fund',
      ],
    },
  },
};
