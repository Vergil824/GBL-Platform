import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TutorLoginPage from '@/components/TutorLoginPage';

let fetchMock: jest.Mock;

type JsonResponseBody = null | string | string[] | Record<string, unknown>;
const jsonResponse = (body: JsonResponseBody, ok = true, status = 200) => ({
    ok,
    status,
    json: () => Promise.resolve(body),
  } as Response);

describe('TutorLoginPage', () => {
  let mockOnLogin: jest.Mock;

  beforeEach(() => {
    //set up a frsh mock for each test
    fetchMock = jest.fn();
    (globalThis as any).fetch = fetchMock;

    //reset onlogin mock
    mockOnLogin = jest.fn();
  });

  afterEach(() => {
    //clear all mock after test
    jest.clearAllMocks();
  });

  it('Check main login form elements appear', () => {
    render(<TutorLoginPage onLogin={mockOnLogin} />);

    // Assert: login elements appear
    expect(screen.getByRole('heading', { name: /Tutor Login/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Access Dashboard/i })).toBeInTheDocument();
  });

  it('Check the login input fieled updates with user input', async () => {
    render(<TutorLoginPage onLogin={mockOnLogin} />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('1 2 3 4 5 6');

    await user.type(input, 'test-key');
    expect(input).toHaveValue('test-key');
  });

  it('Check api/tutor/authenticate is called on succesful login', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'Authenticated successfully' }));
    render(<TutorLoginPage onLogin={mockOnLogin} />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('1 2 3 4 5 6');
    const submitButton = screen.getByRole('button', { name: /Access Dashboard/i });
    const testKey = 'correct-key';

    await user.type(input, testKey);
    await user.click(submitButton);

    // Assert: Check if fetch was called correctly
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith('/api/tutor/authenticate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({tutor_key: testKey }),
      });
    });
  });

  it('displays an error message on failed authentication ,API error', async () => {
    // Arrange
    const errorMessage = 'Invalid tutor key provided';
    // Mock fetch to return an error response
    fetchMock.mockResolvedValue(jsonResponse({detail: errorMessage }, false, 401));
    render(<TutorLoginPage onLogin={mockOnLogin} />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('1 2 3 4 5 6');
    const submitButton = screen.getByRole('button', {name: /Access Dashboard/i });

    await user.type(input, 'wrong-key');
    await user.click(submitButton);

    // Assert: Check fetch was called
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    // Assert: Check that onLogin was NOT called
    expect(mockOnLogin).not.toHaveBeenCalled();

    // Assert: Check that error message is displayed
    expect(await screen.findByText(errorMessage)).toBeInTheDocument();
  });

  it('displays a generic error message on network failure', async () => {
    //create mock to simulat a network error
    fetchMock.mockRejectedValue(new Error('Network error')); // <-- Use mockRejectedValue
    render(<TutorLoginPage onLogin={mockOnLogin} />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('1 2 3 4 5 6');
    const submitButton = screen.getByRole('button', {name: /Access Dashboard/i });

    await user.type(input, 'any-key');
    await user.click(submitButton);

     // Assert: Check that the fetch was called
    await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    // Assert: checkthat onlogin wasnt called
    expect(mockOnLogin).not.toHaveBeenCalled();

    // Assert: Check error mesage is displaye
    expect(await screen.findByText(/Authentication failed. Please try again./i)).toBeInTheDocument();
     // Check button is enabled again
    expect(submitButton).toBeEnabled();
    expect(submitButton).toHaveTextContent(/Access Dashboard/i);
  });

  it('unexpected error when api error response is not valid json', async () => {
    // Create a failed mock responsse
    const mockFailedResponse = {
      ok: false,
      status: 500,
      json: () => Promise.reject(new SyntaxError("Unexpected token 'I' in JSON at position 0")),
    };

    fetchMock.mockResolvedValue(mockFailedResponse as unknown as Response);
    
    render(<TutorLoginPage onLogin={mockOnLogin} />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText('1 2 3 4 5 6');
    const submitButton = screen.getByRole('button', { name: /Access Dashboard/i });

    await user.type(input, 'any-key');
    await user.click(submitButton);

    // Assert: login wasnt called and was notified of invalid tutor key
    expect(await screen.findByText(/Invalid tutor key/i)).toBeInTheDocument();
    expect(mockOnLogin).not.toHaveBeenCalled();
    expect(submitButton).toBeEnabled();
  });
});