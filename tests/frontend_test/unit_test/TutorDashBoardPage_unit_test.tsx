import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import TutorDashboardPage from '@/components/TutorDashboardPage';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...(jest.requireActual('react-router-dom') as object),
  useNavigate: () => mockNavigate,
}));

const mockFetch = jest.fn() as jest.Mock<Promise<Response>, [RequestInfo | URL, RequestInit?]>;
global.fetch = mockFetch as unknown as typeof fetch;

const originalAlert = global.alert;
global.alert = jest.fn();

const getUrlString = (input: RequestInfo | URL) => {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return (input as Request).url;
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <TutorDashboardPage />
    </MemoryRouter>
  );

beforeEach(() => {
  jest.useFakeTimers();
  mockFetch.mockReset();
  mockNavigate.mockReset();
  (global.alert as jest.Mock).mockReset();
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.clearAllTimers();
  jest.useRealTimers();
});

afterAll(() => {
  global.alert = originalAlert;
});

describe('TutorDashboardPage', () => {
  it('navigates to tutor/question when phase is READING', async () => {
    mockFetch.mockImplementation((input) => {
      const url = getUrlString(input);
      if (url.includes('/api/tutor/game/state')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            active: true,
            phase: 'READING',
            question: { type: 'plain', data: { questionText: 'Explain the plan.' } },
            questionMeta: { index: 2, total: 5 },
            answeredNames: [],
          }),
        }) as Response;
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    renderPage();

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/tutor/question', { replace: true })
    );
    await waitFor(() => expect(screen.getByText('Explain the plan.')).toBeInTheDocument());
  });

  it('renders error card when state fetch fails', async () => {
    mockFetch.mockImplementation((input) => {
      const url = getUrlString(input);
      if (url.includes('/api/tutor/game/state')) {
        return Promise.resolve({
          ok: false,
          json: async () => ({ detail: 'backend down' }),
        }) as Response;
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    renderPage();

    await waitFor(() => expect(screen.getByText('Error')).toBeInTheDocument());
    expect(screen.getByText('Failed to fetch game state')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /back to dashboard/i })).toBeInTheDocument();
  });

  it('posts show-results and navigates to review', async () => {
    const statePayload = {
      active: true,
      phase: 'WAITING_FOR_TUTOR',
      question: { type: 'plain', data: { questionText: 'Describe risk handling.' } },
      questionMeta: { index: 1, total: 3 },
      answeredNames: ['Ava', 'Ben'],
      answeredIds: ['1', '2'],
    };

    mockFetch.mockImplementation((input, init) => {
      const url = getUrlString(input);
      if (url.includes('/api/tutor/game/state')) {
        return Promise.resolve({
          ok: true,
          json: async () => statePayload,
        }) as Response;
      }
      if (url.includes('/api/tutor/round/show-results')) {
        expect(init?.method).toBe('POST');
        return Promise.resolve({
          ok: true,
          json: async () => ({}),
        }) as Response;
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    renderPage();

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    const button = await screen.findByRole('button', { name: /show results/i });
    expect(button).toBeEnabled();

    await user.click(button);

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/tutor/review', { replace: true })
    );
  });

  it('alerts when show results call fails and re-enables the button', async () => {
    const error = new Error('Failed to show results');

    mockFetch.mockImplementation((input, init) => {
      const url = getUrlString(input);
      if (url.includes('/api/tutor/game/state')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            active: true,
            phase: 'WAITING_FOR_TUTOR',
            question: { type: 'plain', data: {} },
            questionMeta: { index: 1, total: 1 },
            answeredNames: [],
            answeredIds: [],
          }),
        }) as Response;
      }
      if (url.includes('/api/tutor/round/show-results')) {
        expect(init?.method).toBe('POST');
        return Promise.resolve({
          ok: false,
          json: async () => ({ detail: error.message }),
        }) as Response;
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    renderPage();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    const button = await screen.findByRole('button', { name: /show results/i });
    await user.click(button);

    await waitFor(() => expect(global.alert).toHaveBeenCalledWith(error.message));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /show results/i })).toBeEnabled()
    );
    expect(mockNavigate).not.toHaveBeenCalledWith('/tutor/review', expect.anything());
  });
});
