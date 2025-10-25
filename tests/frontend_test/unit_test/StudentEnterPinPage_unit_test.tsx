import StudentEnterPinPage from '@/components/StudentEnterPinPage';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

type JsonResponseBody = Record<string, unknown> | string[] | string | null;

const jsonResponse = (body: JsonResponseBody, ok = true) =>
  Promise.resolve({
    ok,
    json: () => Promise.resolve(body),
  } as Response);

describe('StudentEnterPinPage', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    const globalAny = globalThis as typeof globalThis & { fetch: typeof fetch };
    globalAny.fetch = fetchMock as unknown as typeof fetch;
    mockNavigate.mockReset();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders the form with correct elements', () => {
    render(<StudentEnterPinPage />);
    
    expect(screen.getByText('Join a Game')).toBeInTheDocument();
    expect(screen.getByText('Enter the PIN to join the session')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('6-char HEX (0-9, A-F)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /join game/i })).toBeInTheDocument();
  });

  it('validates PIN input format correctly', async () => {
    render(<StudentEnterPinPage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('6-char HEX (0-9, A-F)');
    const button = screen.getByRole('button', { name: /join game/i });

    // Initially button should be disabled
    expect(button).toBeDisabled();

    // Test invalid characters are filtered out
    await user.type(input, 'XYZ123');
    expect(input).toHaveValue('123');

    // Test lowercase is converted to uppercase
    await user.clear(input);
    await user.type(input, 'abc123');
    expect(input).toHaveValue('ABC123');

    // Test valid 6-char hex enables button
    expect(button).not.toBeDisabled();

    // Test length limit
    await user.type(input, '789');
    expect(input).toHaveValue('ABC123'); // Should not exceed 6 chars
  });

  it('disables button for invalid PIN format', async () => {
    render(<StudentEnterPinPage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('6-char HEX (0-9, A-F)');
    const button = screen.getByRole('button', { name: /join game/i });

    // Enter invalid PIN (too short)
    await user.type(input, 'ABC12');
    
    // Button should be disabled for invalid PIN
    expect(button).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('successfully joins game with valid PIN', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'ABCDEF' }));

    render(<StudentEnterPinPage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('6-char HEX (0-9, A-F)');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'ABCDEF');
    await user.click(button);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/session');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/ABCDEF');
    });
  });

  it('shows error when PIN does not match active session', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ pin: 'FEDCBA' }));

    render(<StudentEnterPinPage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('6-char HEX (0-9, A-F)');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'ABCDEF');
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByText('No active session for that PIN.')).toBeInTheDocument();
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows error when no active session exists', async () => {
    fetchMock.mockRejectedValue(new Error('No session'));

    render(<StudentEnterPinPage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('6-char HEX (0-9, A-F)');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'ABCDEF');
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByText('No active session. Check PIN or try again.')).toBeInTheDocument();
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows loading state during submission', async () => {
    // Create a promise that we can control
    let resolvePromise: (value: any) => void;
    const pendingPromise = new Promise((resolve) => {
      resolvePromise = resolve;
    });
    fetchMock.mockReturnValue(pendingPromise);

    render(<StudentEnterPinPage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('6-char HEX (0-9, A-F)');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'ABCDEF');
    await user.click(button);

    // Should show loading state
    expect(screen.getByText('Checking...')).toBeInTheDocument();
    expect(button).toBeDisabled();

    // Resolve the promise
    resolvePromise!(jsonResponse({ pin: 'ABCDEF' }));

    await waitFor(() => {
      expect(screen.getByText('Join Game')).toBeInTheDocument();
    });
  });

  it('handles server error response correctly', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, false)); // ok: false

    render(<StudentEnterPinPage />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('6-char HEX (0-9, A-F)');
    const button = screen.getByRole('button', { name: /join game/i });

    await user.type(input, 'ABCDEF');
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByText('No active session. Check PIN or try again.')).toBeInTheDocument();
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
