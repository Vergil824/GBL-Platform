import StudentLobbyPage from '@/components/StudentLobbyPage';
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

type JsonResponseBody = Record<string, unknown> | string[] | string | null;

const jsonResponse = (body: JsonResponseBody, ok = true) =>
  Promise.resolve({
    ok,
    json: () => Promise.resolve(body),
  } as Response);

let consoleErrorSpy: jest.SpyInstance;
let consoleWarnSpy: jest.SpyInstance;
let consoleLogSpy: jest.SpyInstance;

beforeAll(() => {
  consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterAll(() => {
  consoleErrorSpy.mockRestore();
  consoleWarnSpy.mockRestore();
  consoleLogSpy.mockRestore();
});

const getMessageHandler = () => {
  const handler = mockSocket.on.mock.calls.find(([event]: any) => event === 'message')?.[1];
  if (!handler) {
    throw new Error('socket message handler not registered');
  }
  return handler as (payload: any) => void;
};

describe('StudentLobbyPage', () => {
  let fetchMock: jest.Mock;
  let mockSessionStorage: {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
    clear: jest.Mock;
  };

  beforeEach(() => {
    fetchMock = jest.fn();
    const globalAny = globalThis as typeof globalThis & { fetch: typeof fetch };
    globalAny.fetch = fetchMock as unknown as typeof fetch;
    
    mockNavigate.mockReset();
    mockUseParams.mockReset();
    mockSocket.on.mockReset();
    mockSocket.off.mockReset();
    
    // Mock sessionStorage
    mockSessionStorage = {
      getItem: jest.fn(),
      setItem: jest.fn(),
      removeItem: jest.fn(),
      clear: jest.fn(),
    };
    Object.defineProperty(window, 'sessionStorage', {
      value: mockSessionStorage,
      writable: true,
    });

    // Setup default sessionStorage values
    mockSessionStorage.getItem.mockImplementation((key: string) => {
      if (key === 'student_name') return 'Alice';
      if (key === 'student_pin') return 'ABCDEF';
      return null;
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders lobby with correct elements', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice', 'Bob'] }));

    render(<StudentLobbyPage />);
    
    expect(screen.getByText('Waiting for host to start game...')).toBeInTheDocument();
    expect(screen.getByText('You are:')).toBeInTheDocument();
    expect(screen.getByText('Alice')).toBeInTheDocument();
    
    await waitFor(() => {
      expect(screen.getByText('Connected Students (2)')).toBeInTheDocument();
    });
  });

  it('redirects to student page if no name in session storage', () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: [] })); // Mock fetch even though it won't be used
    mockSessionStorage.getItem.mockImplementation((key: string) => {
      if (key === 'student_name') return null; // No name
      if (key === 'student_pin') return 'ABCDEF';
      return null;
    });

    render(<StudentLobbyPage />);

    expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
  });

  it('redirects to student page if PIN mismatch', () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: [] })); // Mock fetch even though it won't be used
    mockSessionStorage.getItem.mockImplementation((key: string) => {
      if (key === 'student_name') return 'Alice';
      if (key === 'student_pin') return 'FEDCBA'; // Different PIN
      return null;
    });

    render(<StudentLobbyPage />);

    expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
  });

  it('fetches and displays player list', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice', 'Bob', 'Charlie'] }));

    render(<StudentLobbyPage />);

    await waitFor(() => {
      expect(screen.getByText('Connected Students (3)')).toBeInTheDocument();
      expect(screen.getAllByText('Alice')).toHaveLength(2); // Header + player list
      expect(screen.getByText('Bob')).toBeInTheDocument();
      expect(screen.getByText('Charlie')).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/lobby');
  });

  it('handles empty player list', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: [] }));

    render(<StudentLobbyPage />);

    await waitFor(() => {
      expect(screen.getByText('Connected Students (0)')).toBeInTheDocument();
      expect(screen.getByText('Waiting for other students...')).toBeInTheDocument();
    });
  });

  it('handles malformed player list response', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: null }));

    render(<StudentLobbyPage />);

    await waitFor(() => {
      expect(screen.getByText('Connected Students (0)')).toBeInTheDocument();
    });
  });

  it('handles fetch error gracefully', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockRejectedValue(new Error('Network error'));

    render(<StudentLobbyPage />);

    await waitFor(() => {
      expect(screen.getByText('Connected Students (0)')).toBeInTheDocument();
    });
  });

  it('updates player list via socket LOBBY_UPDATE event', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice'] }));

    render(<StudentLobbyPage />);

    // Initial state
    await waitFor(() => {
      expect(screen.getByText('Connected Students (1)')).toBeInTheDocument();
    });

    // Simulate socket event
    const socketHandler = getMessageHandler();

    // Send LOBBY_UPDATE event
    await act(async () => {
      socketHandler!({
        type: 'LOBBY_UPDATE',
        body: JSON.stringify({ players: ['Alice', 'Bob', 'Charlie'] }),
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Connected Students (3)')).toBeInTheDocument();
      expect(screen.getByText('Bob')).toBeInTheDocument();
      expect(screen.getByText('Charlie')).toBeInTheDocument();
    });
  });

  it('handles LOBBY_UPDATE with string body', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice'] }));

    render(<StudentLobbyPage />);

    // Wait for initial render
    await waitFor(() => {
      expect(screen.getByText('Connected Students (1)')).toBeInTheDocument();
    });

    const socketHandler = getMessageHandler();
    
    // Send LOBBY_UPDATE with already parsed body
    await act(async () => {
      socketHandler!({
        type: 'LOBBY_UPDATE',
        body: { players: ['Alice', 'Dave'] },
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Connected Students (2)')).toBeInTheDocument();
      expect(screen.getByText('Dave')).toBeInTheDocument();
    });
  });

  it('ignores malformed LOBBY_UPDATE events', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice'] }));

    render(<StudentLobbyPage />);

    const socketHandler = getMessageHandler();
    
    // Send malformed LOBBY_UPDATE
    await act(async () => {
      socketHandler!({
        type: 'LOBBY_UPDATE',
        body: 'invalid json',
      });
    });

    // Should maintain original state
    await waitFor(() => {
      expect(screen.getByText('Connected Students (1)')).toBeInTheDocument();
    });
  });

  it('navigates to question page on PM_QN event', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice'] }));

    render(<StudentLobbyPage />);

    const socketHandler = getMessageHandler();
    
    const questionData = {
      qn: { id: 1, text: 'What is 2+2?', type: 'mcq' },
      questionMeta: { index: 1, total: 5 },
      time: 10,
      issuedAt: Date.now() / 1000
    };

    // Send PM_QN event
    await act(async () => {
      socketHandler!({
        type: 'PM_QN',
        body: JSON.stringify(questionData),
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/question', {
        replace: true,
        state: {
          playerName: 'Alice',
          question: questionData.qn,
          questionMeta: questionData.questionMeta,
          readingTime: questionData.time,
          issuedAt: questionData.issuedAt,
        }
      });
    });
  });

  it('handles PM_QN event with malformed data', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice'] }));

    render(<StudentLobbyPage />);

    const socketHandler = getMessageHandler();
    
    // Send PM_QN with invalid JSON
    await act(async () => {
      socketHandler!({
        type: 'PM_QN',
        body: 'invalid json',
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/question', {
        replace: true,
        state: {
          playerName: 'Alice',
          question: undefined,
          questionMeta: { index: 1, total: 1 },
          readingTime: 5,
          issuedAt: expect.any(Number),
        }
      });
    });
  });

  it('handles PM_QN event with already parsed body', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice'] }));

    render(<StudentLobbyPage />);

    const socketHandler = getMessageHandler();
    
    const questionData = {
      qn: { id: 2, text: 'What is the capital of France?', type: 'mcq' },
      questionMeta: { index: 2, total: 5 },
      time: 15,
      issuedAt: Date.now() / 1000
    };

    // Send PM_QN with already parsed body
    await act(async () => {
      socketHandler!({
        type: 'PM_QN',
        body: questionData,
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/question', {
        replace: true,
        state: {
          playerName: 'Alice',
          question: questionData.qn,
          questionMeta: questionData.questionMeta,
          readingTime: questionData.time,
          issuedAt: questionData.issuedAt,
        }
      });
    });
  });

  it('prevents multiple navigations on PM_QN', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice'] }));

    render(<StudentLobbyPage />);

    const socketHandler = getMessageHandler();
    
    // Send first PM_QN event
    await act(async () => {
      socketHandler!({
        type: 'PM_QN',
        body: JSON.stringify({ qn: { id: 1 } }),
      });

      // Send second PM_QN event immediately
      socketHandler!({
        type: 'PM_QN',
        body: JSON.stringify({ qn: { id: 2 } }),
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    });
  });

  it('cleans up socket listeners on unmount', () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: [] }));

    const { unmount } = render(<StudentLobbyPage />);

    expect(mockSocket.on).toHaveBeenCalledWith('message', expect.any(Function));

    unmount();

    expect(mockSocket.off).toHaveBeenCalledWith('message', expect.any(Function));
  });

  it('displays player avatars with first letter', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ players: ['Alice', 'Bob'] }));

    render(<StudentLobbyPage />);

    await waitFor(() => {
      // Check for avatar letters
      const avatars = screen.getAllByText('A');
      expect(avatars.length).toBeGreaterThan(0); // Alice's avatar
      expect(screen.getByText('B')).toBeInTheDocument(); // Bob's avatar
    });
  });
});
