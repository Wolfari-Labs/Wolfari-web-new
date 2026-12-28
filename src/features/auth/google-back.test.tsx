import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockRepositories } from '@/app/repositories.mock';
import { MOCK_USER } from './auth-repository.mock';
import { beginGoogleOAuth, securityPath } from './google-oauth';

// The redirect itself is covered in google-oauth.test.ts; here the page is left and comes back.
vi.mock('./google-oauth', async (original) => ({
  ...(await original<object>()),
  googleOAuthEnabled: () => true,
  beginGoogleOAuth: vi.fn(),
}));

beforeEach(() => vi.mocked(beginGoogleOAuth).mockReset().mockResolvedValue(undefined));
afterEach(() => vi.restoreAllMocks());

const pageShow = (persisted: boolean) =>
  fireEvent(window, Object.assign(new Event('pageshow'), { persisted }));

it.each([
  { place: 'the log-in dialog', url: '/?auth=login', name: 'Tiếp tục với Google', profile: null },
  {
    place: 'the profile',
    url: '/app/profile',
    name: 'Liên kết Google',
    profile: { ...MOCK_USER, google_linked: false },
  },
  {
    place: 'the security settings',
    url: securityPath,
    name: 'Xác minh bằng Google',
    profile: { ...MOCK_USER, has_password: false, google_linked: true },
  },
])(
  'unlocks the Google button in $place after Back',
  async ({ url, name, profile }) => {
    window.history.pushState({}, '', url);
    const mock = createMockRepositories();
    // The offline demo hides Google sign-in.
    const repositories = { ...mock, auth: { ...mock.auth, demo: undefined } };
    vi.spyOn(repositories.auth, 'restore').mockResolvedValue(profile);
    render(<App repositories={repositories} />);
    const user = userEvent.setup();
    const button = () => screen.getByRole('button', { name });
    await screen.findByRole('button', { name }, { timeout: 25_000 });
    await waitFor(() => expect(button()).toBeEnabled());

    await user.click(button());
    expect(button()).toBeDisabled();
    // An ordinary load is not a return from Google.
    pageShow(false);
    expect(button()).toBeDisabled();
    pageShow(true);
    expect(button()).toBeEnabled();

    await user.click(button());
    expect(beginGoogleOAuth).toHaveBeenCalledTimes(2);
  },
  40_000,
);
