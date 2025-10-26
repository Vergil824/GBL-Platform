import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '@/App';
import { ReactElement } from 'react';

const mockFetch = jest.fn() as jest.Mock<Promise<Response>, [RequestInfo | URL, RequestInit?]>;
global.fetch = mockFetch as unknown as typeof fetch;

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    BrowserRouter: ({ children }: { children: ReactElement }) => (
      <actual.MemoryRouter initialEntries={[globalThis.location?.pathname ?? '/']}>
        {children}
      </actual.MemoryRouter>
    ),
  };
});

jest.mock('@/components/TutorDashBoard', () => (props: { onLogout?: () => void }) => (
  <div data-testid="tutor-dashboard">
    <button type="button" onClick={props.onLogout}>
      logout
    </button>
  </div>
));

jest.mock('@/components/TutorLoginPage', () => (props: { onLogin: () => void }) => (
  <div data-testid="login-screen">
    <button type="button" onClick={props.onLogin}>
      log in
    </button>
  </div>
));

jest.mock('@/components/CreateGamePage', () => (props: { onLogout?: () => void }) => (
  <div data-testid="create-game">
    <button type="button" onClick={props.onLogout}>
      leave
    </button>
  </div>
));

jest.mock('@/components/GameLobbyPage', () => () => <div data-testid="game-lobby" />);
jest.mock('@/components/TutorDashboardPage', () => () => <div data-testid="tutor-dashboard-page" />);
jest.mock('@/components/TutorQuestionPage', () => () => <div data-testid="tutor-question" />);
jest.mock('@/components/TutorReviewPage', () => () => <div data-testid="tutor-review" />);
jest.mock('@/components/TutorLeaderboardPage', () => () => <div data-testid="tutor-leaderboard" />);
jest.mock('@/components/StudentEnterPinPage', () => () => <div data-testid="student-pin" />);
jest.mock('@/components/StudentEnterNamePage', () => () => <div data-testid="student-name" />);
jest.mock('@/components/StudentLobbyPage', () => () => <div data-testid="student-lobby" />);
jest.mock('@/components/StudentLeaderboardPage', () => () => <div data-testid="student-leaderboard" />);
jest.mock('@/components/StudentAnswerPage', () => () => <div data-testid="student-answer" />);
jest.mock('@/components/StudentQuestionPage', () => () => <div data-testid="student-question" />);
jest.mock('@/components/StudentWaitingPage', () => () => <div data-testid="student-waiting" />);
jest.mock('@/components/LeaderboardPage', () => () => <div data-testid="global-leaderboard" />);

beforeEach(() => {
  jest.resetModules();
  mockFetch.mockReset();
  window.history.replaceState({}, '', '/');
});

describe('App routing and auth', () => {
  it('shows login screen when tutor is unauthenticated', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false } as Response);
    window.history.replaceState({}, '', '/tutor');

    render(<App />);

    await waitFor(() => expect(screen.getByTestId('login-screen')).toBeInTheDocument());
    expect(mockFetch).toHaveBeenCalledWith('/api/tutor/verify', expect.objectContaining({ method: 'POST' }));

    await userEvent.click(screen.getByText(/log in/i));

    await waitFor(() => expect(screen.getByTestId('tutor-dashboard')).toBeInTheDocument());
  });

  it('renders protected route when authenticated and handles logout', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true } as Response);
    mockFetch.mockResolvedValueOnce({ ok: true } as Response);
    window.history.replaceState({}, '', '/create-game');

    render(<App />);

    await waitFor(() => expect(screen.getByTestId('create-game')).toBeInTheDocument());

    await userEvent.click(screen.getByText(/leave/i));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith('/api/tutor/logout', expect.objectContaining({ method: 'POST' }))
    );
  });

  it('displays interim checking state before auth completes', async () => {
    let resolveFetch: (value: Response | PromiseLike<Response>) => void = () => {};
    mockFetch.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    window.history.replaceState({}, '', '/tutor/question');

    render(<App />);

    expect(screen.getByText(/checking authentication/i)).toBeInTheDocument();

    act(() => {
      resolveFetch({ ok: true } as Response);
    });

    await waitFor(() => expect(screen.getByTestId('tutor-question')).toBeInTheDocument());
  });

  it('redirects root path to student entry page', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false } as Response);
    window.history.replaceState({}, '', '/');

    render(<App />);

    await waitFor(() => expect(screen.getByTestId('student-pin')).toBeInTheDocument());
  });
});
