import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GameLobbyPage from '@/components/GameLobbyPage';

const mockNavigate = jest.fn();
const mockUseLocation = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    useLocation: () => mockUseLocation(),
    useNavigate: () => mockNavigate,
  };
});

jest.mock('@/lib/socket', () => ({
  socket: {
    on: jest.fn(),
    off: jest.fn(),
  },
}));

const { socket: mockSocket } = jest.requireMock('@/lib/socket') as {
  socket: { on: jest.Mock; off: jest.Mock };
};

type JsonResponseBody = Record<string, unknown> | string[] | string | null;

const jsonResponse = (body: JsonResponseBody, ok = true) =>
  Promise.resolve({
    ok,
    json: () => Promise.resolve(body),
  } as Response);

describe('GameLobbyPage', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    const globalAny = globalThis as typeof globalThis & { fetch: typeof fetch };
    globalAny.fetch = fetchMock as unknown as typeof fetch;
    mockNavigate.mockReset();
    mockUseLocation.mockReset();
    mockSocket.on.mockReset();
    mockSocket.off.mockReset();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('uses game PIN from navigation state when provided', async () => {
    mockUseLocation.mockReturnValue({
      state: {
        pin: 'ABCDEF',
        sessionPayload: { questions: [{ id: 1 }] },
        answeringTime: 40,
      },
    });

    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      if (typeof input === 'string' && input.endsWith('/api/session')) {
        return jsonResponse({ pin: 'FEDCBA' });
      }
      if (typeof input === 'string' && input.endsWith('/api/lobby')) {
        return jsonResponse({ players: [] });
      }
      return jsonResponse({});
    });

    render(<GameLobbyPage />);

    expect(await screen.findByText('ABCDEF')).toBeInTheDocument();
  });

  it('starts the game when questions exist and navigates to question screen', async () => {
    mockUseLocation.mockReturnValue({
      state: {
        pin: '123ABC',
        sessionPayload: { questions: [{ id: 1 }] },
        answeringTime: 45,
      },
    });

    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof input === 'string') {
        if (input.endsWith('/api/session')) {
          return jsonResponse({ pin: '123ABC' });
        }
        if (input.endsWith('/api/lobby')) {
          return jsonResponse({ players: ['Alice'] });
        }
        if (input.endsWith('/api/tutor/game/start')) {
          return jsonResponse({}, true);
        }
        if (input.endsWith('/api/tutor/round/start-next')) {
          return jsonResponse({}, true);
        }
      }
      return jsonResponse({}, true);
    });

    render(<GameLobbyPage />);

    await waitFor(() => expect(screen.getByText('Alice')).toBeInTheDocument());

    const user = userEvent.setup();
    const startButton = screen.getByRole('button', { name: /start game/i });
    await user.click(startButton);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/tutor/question', { replace: true }),
    );

    const startFetchCalls = fetchMock.mock.calls.filter(([url]) =>
      typeof url === 'string' && url.endsWith('/api/tutor/game/start'),
    );
    expect(startFetchCalls).toHaveLength(1);
    const [, startInit] = startFetchCalls[0];
    expect(startInit?.body).toContain('"answering_time":45');
  });

  it('shows an error when trying to start without questions', async () => {
    mockUseLocation.mockReturnValue({
      state: {
        pin: '222333',
        sessionPayload: { questions: [] },
      },
    });

    fetchMock.mockImplementation(() => jsonResponse({ players: [] }));

    render(<GameLobbyPage />);

    const user = userEvent.setup();
    const startButton = await screen.findByRole('button', { name: /start game/i });
    await user.click(startButton);

    expect(
      await screen.findByText('Add at least one question before starting the game.'),
    ).toBeInTheDocument();

    const startCalls = fetchMock.mock.calls.filter(([url]) =>
      typeof url === 'string' && url.endsWith('/api/tutor/game/start'),
    );
    expect(startCalls).toHaveLength(0);
  });
});
