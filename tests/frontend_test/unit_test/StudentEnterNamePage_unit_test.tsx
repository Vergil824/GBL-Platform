import StudentEnterNamePage from '@/components/StudentEnterNamePage';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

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
    sendHandshake: jest.fn(),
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
let consoleLogSpy: jest.SpyInstance;
let consoleWarnSpy: jest.SpyInstance;

beforeAll(() => {
  consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterAll(() => {
  consoleErrorSpy.mockRestore();
  consoleLogSpy.mockRestore();
  consoleWarnSpy.mockRestore();
});

describe('StudentEnterNamePage', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    const globalAny = globalThis as typeof globalThis & { fetch: typeof fetch };
    globalAny.fetch = fetchMock as unknown as typeof fetch;
    
    mockNavigate.mockReset();
    mockUseParams.mockReset();
    mockSocket.sendHandshake.mockReset();
    
    // Mock sessionStorage
    const mockSessionStorage = {
      getItem: jest.fn(),
      setItem: jest.fn(),
      removeItem: jest.fn(),
      clear: jest.fn(),
    };
    Object.defineProperty(window, 'sessionStorage', {
      value: mockSessionStorage,
      writable: true,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders the form with correct PIN display', () => {
    mockUseParams.mockReturnValue({ pin: 'abcdef' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));

    render(<StudentEnterNamePage />);
    
    expect(screen.getByText('JOINING GAME WITH PIN:')).toBeInTheDocument();
    expect(screen.getByText('ABCDEF')).toBeInTheDocument(); // Should be uppercase
    expect(screen.getByText('Enter Your Name')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Your name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /join game/i })).toBeInTheDocument();
  });

  it('validates PIN on mount and redirects if invalid', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'FEDCBA' })); // Different PIN

    render(<StudentEnterNamePage />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/session');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
    });
  });

  it('redirects if session fetch fails', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockRejectedValue(new Error('No session'));

    render(<StudentEnterNamePage />);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
    });
  });

  it('enables submit button only when name is entered', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    // Initially button should be disabled
    expect(button).toBeDisabled();

    // Enter name
    await user.type(input, 'Alice');
    expect(button).not.toBeDisabled();

    // Clear name
    await user.clear(input);
    expect(button).toBeDisabled();
  });

  it('disables button when name is empty or whitespace only', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    // Enter spaces only
    await user.type(input, '   ');
    
    // Button should be disabled for whitespace-only name
    expect(button).toBeDisabled();
    expect(mockSocket.sendHandshake).not.toHaveBeenCalled();
  });

  it('successfully joins game with valid name', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));
    mockSocket.sendHandshake.mockResolvedValue({ success: true });

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'Alice');
    await user.click(button);

    await waitFor(() => {
      expect(mockSocket.sendHandshake).toHaveBeenCalledWith('ABCDEF', 'Alice');
    });

    await waitFor(() => {
      expect(window.sessionStorage.setItem).toHaveBeenCalledWith('student_pin', 'ABCDEF');
      expect(window.sessionStorage.setItem).toHaveBeenCalledWith('student_name', 'Alice');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/ABCDEF/lobby');
    });
  });

  it('shows error when handshake fails with timeout', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));
    mockSocket.sendHandshake.mockRejectedValue(new Error('timeout'));

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'Alice');
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByText('Connection timeout. Please check your connection and try again.')).toBeInTheDocument();
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('/student/ABCDEF/lobby');
  });

  it('shows error when name is already taken', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));
    mockSocket.sendHandshake.mockRejectedValue(new Error('name_taken'));

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'Alice');
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByText('That name is already taken.')).toBeInTheDocument();
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('/student/ABCDEF/lobby');
  });

  it('shows error when PIN is invalid', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));
    mockSocket.sendHandshake.mockRejectedValue(new Error('invalid pin'));

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'Alice');
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByText('PIN is no longer valid.')).toBeInTheDocument();
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('/student/ABCDEF/lobby');
  });

  it('shows error when no session exists', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));
    mockSocket.sendHandshake.mockRejectedValue(new Error('no_session'));

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'Alice');
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByText('No active session.')).toBeInTheDocument();
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('/student/ABCDEF/lobby');
  });

  it('shows generic error for unknown handshake failures', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));
    mockSocket.sendHandshake.mockRejectedValue(new Error('unknown_error'));

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'Alice');
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByText('Failed to join: unknown_error')).toBeInTheDocument();
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('/student/ABCDEF/lobby');
  });

  it('shows loading state during handshake', async () => {
    mockUseParams.mockReturnValue({ pin: 'ABCDEF' });
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));
    
    // Create a promise that we can control
    let resolvePromise: (value: any) => void;
    const pendingPromise = new Promise((resolve) => {
      resolvePromise = resolve;
    });
    mockSocket.sendHandshake.mockReturnValue(pendingPromise);

    render(<StudentEnterNamePage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('Your name');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'Alice');
    await user.click(button);

    // Should show loading state
    expect(screen.getByText('Joining...')).toBeInTheDocument();
    expect(button).toBeDisabled();

    // Resolve the promise
    resolvePromise!({ success: true });

    // Wait for navigation to occur instead of button text change
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/ABCDEF/lobby');
    });
  });
});
