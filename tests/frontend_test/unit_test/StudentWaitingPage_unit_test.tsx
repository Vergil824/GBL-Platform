import { render, screen, waitFor, act } from '@testing-library/react';

const mockNavigate = jest.fn();
let mockLocationState: { state: Record<string, any> } = { state: {} };

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => mockLocationState,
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

let StudentWaitingPage: typeof import('@/components/StudentWaitingPage').default;
let consoleWarnSpy: jest.SpyInstance;
let consoleLogSpy: jest.SpyInstance;
let consoleErrorSpy: jest.SpyInstance;

const setLocationState = (overrides: Record<string, any>) => {
  mockLocationState = { state: { ...overrides } };
};

describe('StudentWaitingPage', () => {
  let sessionStorageMock: {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
    clear: jest.Mock;
  };

  beforeAll(() => {
    StudentWaitingPage = require('@/components/StudentWaitingPage').default as typeof import('@/components/StudentWaitingPage').default;
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterAll(() => {
    consoleWarnSpy.mockRestore();
    consoleLogSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  beforeEach(() => {
    mockNavigate.mockReset();
    mockSocket.on.mockReset();
    mockSocket.off.mockReset();

    sessionStorageMock = {
      getItem: jest.fn((key: string) => {
        if (key === 'student_name') return 'Bob';
        if (key === 'student_pin') return 'PIN123';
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

    setLocationState({
      playerName: 'Bob',
      questionMeta: { index: 4, total: 5 },
      submittedAnswer: 'Final answer',
    });
  });

  it('shows submitted answer and question meta', () => {
    render(<StudentWaitingPage />);

    expect(screen.getByText(/Question 4\/5/i)).toBeInTheDocument();
    expect(screen.getByText(/Final answer/i)).toBeInTheDocument();
    expect(screen.getByText(/Playing as/i)).toHaveTextContent('Bob');
  });

  it('navigates to question on PM_QN message', async () => {
    render(<StudentWaitingPage />);
    const handler = getMessageHandler();

    await act(async () => {
      handler({
        type: 'PM_QN',
        body: JSON.stringify({
          qn: { id: 7 },
          questionMeta: { index: 5, total: 6 },
          time: 12,
          issuedAt: 999,
        }),
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/question', {
        replace: true,
        state: expect.objectContaining({
          playerName: 'Bob',
          question: { id: 7 },
          questionMeta: { index: 5, total: 6 },
          readingTime: 12,
          issuedAt: 999,
        }),
      });
    });
  });

  it('navigates to leaderboard when PM_LEADERBOARD received and PIN stored', async () => {
    render(<StudentWaitingPage />);
    const handler = getMessageHandler();

    await act(async () => {
      handler({
        type: 'PM_LEADERBOARD',
        body: JSON.stringify({}),
      });
    });

    expect(mockNavigate).toHaveBeenCalledWith('/student/PIN123/leaderboard', { replace: true });
  });

  it('falls back to student page when PM_LEADERBOARD with no PIN', async () => {
    sessionStorageMock.getItem.mockImplementation((key: string) => {
      if (key === 'student_name') return 'Bob';
      if (key === 'student_pin') return null;
      return null;
    });

    render(<StudentWaitingPage />);
    const handler = getMessageHandler();

    await act(async () => {
      handler({ type: 'PM_LEADERBOARD' });
    });

    expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
  });

  it('navigates to student page on GAME_ENDED', async () => {
    render(<StudentWaitingPage />);
    const handler = getMessageHandler();

    await act(async () => {
      handler({ type: 'GAME_ENDED' });
    });

    expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
  });
});
