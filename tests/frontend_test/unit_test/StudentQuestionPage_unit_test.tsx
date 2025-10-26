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

let StudentQuestionPage: typeof import('@/components/StudentQuestionPage').default;
let consoleWarnSpy: jest.SpyInstance;
let consoleErrorSpy: jest.SpyInstance;

const setLocationState = (stateOverrides: Record<string, any>) => {
  mockLocationState = { state: { ...stateOverrides } };
};

describe('StudentQuestionPage', () => {
  let sessionStorageMock: {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
    clear: jest.Mock;
  };

  beforeAll(() => {
    StudentQuestionPage = require('@/components/StudentQuestionPage').default as typeof import('@/components/StudentQuestionPage').default;
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterAll(() => {
    consoleWarnSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  beforeEach(() => {
    mockNavigate.mockReset();
    mockSocket.on.mockReset();
    mockSocket.off.mockReset();

    sessionStorageMock = {
      getItem: jest.fn((key: string) => (key === 'student_name' ? 'SessionAlice' : null)),
      setItem: jest.fn(),
      removeItem: jest.fn(),
      clear: jest.fn(),
    };
    Object.defineProperty(window, 'sessionStorage', {
      value: sessionStorageMock,
      writable: true,
    });

    setLocationState({
      playerName: 'Alice',
      question: { id: 1 },
      questionMeta: { index: 2, total: 5 },
    });
  });

  it('redirects to student page when question data missing', async () => {
    setLocationState({ question: null });

    render(<StudentQuestionPage />);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
    });
  });

  it('renders reading banner with player name fallback', () => {
    setLocationState({
      question: { id: 2 },
      questionMeta: { index: 3, total: 7 },
    });

    render(<StudentQuestionPage />);

    expect(screen.getByText(/Question 3\/7/i)).toBeInTheDocument();
    expect(screen.getByText(/Playing as/i)).toHaveTextContent('Alice');
  });

  it('navigates to answer page when PM_SUBM arrives (string payload)', async () => {
    render(<StudentQuestionPage />);

    const handler = getMessageHandler();
    await act(async () => {
      handler({
        type: 'PM_SUBM',
        body: JSON.stringify({
          answeringTime: 45,
          issuedAt: 500,
        }),
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/answer', {
        replace: true,
        state: expect.objectContaining({
          playerName: 'Alice',
          question: { id: 1 },
          questionMeta: { index: 2, total: 5 },
          answeringTime: 45,
          issuedAt: 500,
        }),
      });
    });
  });

  it('logs error when PM_SUBM body malformed but does not navigate', async () => {
    render(<StudentQuestionPage />);

    const handler = getMessageHandler();
    await act(async () => {
      handler({
        type: 'PM_SUBM',
        body: 'not json',
      });
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('/student/answer', expect.anything());
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});
