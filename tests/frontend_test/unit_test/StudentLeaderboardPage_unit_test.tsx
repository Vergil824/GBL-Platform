import { render, screen, waitFor, act } from '@testing-library/react';

const mockNavigate = jest.fn();
const mockUseParams = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => mockUseParams(),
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
  if (!handler) {
    throw new Error('socket handler not registered');
  }
  return handler as (payload: any) => void;
};

let StudentLeaderboardPage: typeof import('@/components/StudentLeaderboardPage').default;
let consoleErrorSpy: jest.SpyInstance;
let consoleWarnSpy: jest.SpyInstance;

describe('StudentLeaderboardPage', () => {
  let fetchMock: jest.Mock;
  let sessionStorageMock: {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
    clear: jest.Mock;
  };

  beforeAll(() => {
    StudentLeaderboardPage = require('@/components/StudentLeaderboardPage').default as typeof import('@/components/StudentLeaderboardPage').default;
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterAll(() => {
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  beforeEach(() => {
    fetchMock = jest.fn();
    const globalAny = globalThis as typeof globalThis & { fetch: typeof fetch };
    globalAny.fetch = fetchMock as unknown as typeof fetch;

    mockNavigate.mockReset();
    mockUseParams.mockReset();
    mockSocket.on.mockReset();
    mockSocket.off.mockReset();

    sessionStorageMock = {
      getItem: jest.fn((key: string) => {
        if (key === 'student_pin') return 'ABC123';
        if (key === 'student_name') return 'Alice';
        return null;
      }),
      setItem: jest.fn(),
      removeItem: jest.fn(),
      clear: jest.fn(),
    };
    Object.defineProperty(window, 'sessionStorage', {
      value: sessionStorageMock,
      writable: true,
    });

    mockUseParams.mockReturnValue({ pin: 'abc123' });
  });

  const resolveLeaderboard = (data: any, ok = true) => {
    fetchMock.mockResolvedValue({
      ok,
      json: async () => data,
    } as Response);
  };

  it('redirects to student entry when stored PIN mismatches', async () => {
    sessionStorageMock.getItem.mockImplementation((key: string) => (key === 'student_pin' ? 'DIFFERENT' : 'Alice'));
    resolveLeaderboard({});

    render(<StudentLeaderboardPage />);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
    });
  });

  it('renders leaderboard data and summary statistics once loaded', async () => {
    const leaderboardData = {
      active: true,
      questionMeta: { index: 2, total: 5 },
      entries: [
        { name: 'Alice', score: 95 },
        { name: 'Bob', score: 88 },
        { name: 'Charlie', score: 70 },
      ],
      remaining: 2,
    };
    resolveLeaderboard(leaderboardData);

    render(<StudentLeaderboardPage />);

    expect(screen.getByText(/loading leaderboard/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Question 2 Results/i)).toBeInTheDocument();
      expect(screen.getByText(/2 questions remaining/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/#1/)).toBeInTheDocument();
    expect(screen.getByText(/Alice/i)).toBeInTheDocument();
    const avgValue = screen.getByText(/Average Score/i).previousElementSibling as HTMLElement;
    const highValue = screen.getByText(/Highest Score/i).previousElementSibling as HTMLElement;
    const aboveValue = screen.getByText(/Above 80/i).previousElementSibling as HTMLElement;
    expect(avgValue).toHaveTextContent('84.3');
    expect(highValue).toHaveTextContent('95');
    expect(aboveValue).toHaveTextContent('2');
  });

  it('shows waiting message when leaderboard is inactive or empty', async () => {
    resolveLeaderboard({ active: false, entries: [] });

    render(<StudentLeaderboardPage />);

    await waitFor(() => {
    expect(screen.getByText(/Waiting for tutor to publish leaderboard/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/The game has ended/i)).toBeInTheDocument();
  });

  it('handles PM_QN and GAME_ENDED socket messages', async () => {
    resolveLeaderboard({ active: false });

    render(<StudentLeaderboardPage />);
    await waitFor(() => {
      expect(mockSocket.on).toHaveBeenCalledWith('message', expect.any(Function));
    });

    const handler = getMessageHandler();

    await act(async () => {
      handler({
        type: 'PM_QN',
        body: JSON.stringify({
          qn: { id: 1 },
          questionMeta: { index: 3, total: 5 },
          time: 10,
          issuedAt: 123,
        }),
      });
    });

    expect(mockNavigate).toHaveBeenCalledWith('/student/question', {
      replace: true,
      state: expect.objectContaining({
        question: { id: 1 },
        questionMeta: { index: 3, total: 5 },
        readingTime: 10,
        issuedAt: 123,
      }),
    });

    mockNavigate.mockClear();

    await act(async () => {
      handler({ type: 'GAME_ENDED' });
    });

    expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
  });

  it('updates leaderboard when socket sends PM_LEADERBOARD data', async () => {
    resolveLeaderboard({ active: false });

    render(<StudentLeaderboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Waiting for tutor to publish leaderboard/i)).toBeInTheDocument();
    });

    const handler = getMessageHandler();
    await act(async () => {
      handler({
        type: 'PM_LEADERBOARD',
        body: JSON.stringify({
          active: true,
          questionMeta: { index: 5, total: 5 },
          entries: [{ name: 'Daisy', score: 120 }],
          remaining: 0,
        }),
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Final Results/i)).toBeInTheDocument();
      expect(screen.getByText(/Final question completed/i)).toBeInTheDocument();
      expect(screen.getByText(/Daisy/)).toBeInTheDocument();
    });
  });
});
