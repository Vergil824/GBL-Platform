import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

jest.mock('@/lib/socket', () => ({
  socket: {
    on: jest.fn(),
    off: jest.fn(),
  },
}));

const mockSocket = jest.requireMock('@/lib/socket').socket;
const getMessageHandler = () => {
  const handler = mockSocket.on.mock.calls.find(([event]: any) => event === 'message')?.[1];
  if (!handler) throw new Error('socket handler not registered');
  return handler as (payload: any) => void;
};

let TutorLeaderboardPage: typeof import('@/components/TutorLeaderboardPage').default;
let consoleErrorSpy: jest.SpyInstance;

describe('TutorLeaderboardPage', () => {
  let fetchMock: jest.Mock;

  beforeAll(() => {
    TutorLeaderboardPage = require('@/components/TutorLeaderboardPage').default as typeof import('@/components/TutorLeaderboardPage').default;
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterAll(() => {
    consoleErrorSpy.mockRestore();
  });

  beforeEach(() => {
    fetchMock = jest.fn();
    const globalAny = globalThis as typeof globalThis & { fetch: typeof fetch };
    globalAny.fetch = fetchMock as unknown as typeof fetch;
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        active: true,
        questionMeta: { index: 2, total: 4 },
        entries: [
          { name: 'Alice', score: 90 },
          { name: 'Bob', score: 75 },
        ],
        remaining: 2,
      }),
    } as Response);

    mockNavigate.mockReset();
    mockSocket.on.mockReset();
    mockSocket.off.mockReset();
  });

  it('loads leaderboard data and displays summary stats', async () => {
    render(<TutorLeaderboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Question 2 Results/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/2 questions remaining/i)).toBeInTheDocument();
    expect(screen.getByText(/Alice/)).toBeInTheDocument();
    const avg = screen.getByText(/Average Score/i).previousElementSibling as HTMLElement;
    const highest = screen.getByText(/Highest Score/i).previousElementSibling as HTMLElement;
    const above = screen.getByText(/Above 80/i).previousElementSibling as HTMLElement;
    expect(avg).toHaveTextContent('82.5');
    expect(highest).toHaveTextContent('90');
    expect(above).toHaveTextContent('1');
  });

  it('shows error when fetch fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));

    render(<TutorLeaderboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/boom/i)).toBeInTheDocument();
    });
  });

  it('handles logout by calling endpoint and optional callback', async () => {
    const onLogout = jest.fn();
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    } as Response);
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response);

    render(<TutorLeaderboardPage onLogout={onLogout} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /logout/i }));

    expect(fetchMock).toHaveBeenLastCalledWith('/api/tutor/logout', { method: 'POST', credentials: 'include' });
    await waitFor(() => {
      expect(onLogout).toHaveBeenCalledTimes(1);
    });
  });

  it('ends game and navigates to tutor dashboard', async () => {
    const leaderboardResponse = {
      ok: true,
      json: async () => ({
        active: true,
        questionMeta: { index: 4, total: 4 },
        entries: [],
        remaining: 0,
      }),
    } as Response;

    fetchMock.mockResolvedValueOnce(leaderboardResponse);
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response);

    render(<TutorLeaderboardPage />);
    const user = userEvent.setup();

    await waitFor(() => screen.getByRole('button', { name: /End Game/i }));
    await user.click(screen.getByRole('button', { name: /End Game/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith('/api/tutor/game/end', {
        method: 'POST',
        credentials: 'include',
      });
      expect(mockNavigate).toHaveBeenCalledWith('/tutor', { replace: true });
    });
  });

  it('displays error when end game request fails', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        active: true,
        questionMeta: { index: 4, total: 4 },
        entries: [],
        remaining: 0,
      }),
    } as Response);
    fetchMock.mockResolvedValueOnce({ ok: false } as Response);

    render(<TutorLeaderboardPage />);
    const user = userEvent.setup();

    await waitFor(() => screen.getByRole('button', { name: /End Game/i }));
    await user.click(screen.getByRole('button', { name: /End Game/i }));

    await waitFor(() => {
      expect(screen.getByText(/Failed to end the game/i)).toBeInTheDocument();
    });
  });

  it('responds to socket PM_QN and PM_LEADERBOARD events', async () => {
    render(<TutorLeaderboardPage />);
    await waitFor(() => {
      expect(screen.getByText(/2 questions remaining/i)).toBeInTheDocument();
    });

    const handler = getMessageHandler();
    await act(async () => {
      handler({
        type: 'PM_LEADERBOARD',
        body: JSON.stringify({
          active: true,
          questionMeta: { index: 5, total: 5 },
          entries: [{ name: 'Cara', score: 120 }],
          remaining: 0,
        }),
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Final question completed/i)).toBeInTheDocument();
      expect(screen.getByText(/Cara/)).toBeInTheDocument();
    });

    await act(async () => {
      handler({ type: 'PM_QN' });
    });

    expect(mockNavigate).toHaveBeenCalledWith('/tutor/game-dashboard', { replace: true });
  });
});
