import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TutorQuestionPage from '@/components/TutorQuestionPage';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...(jest.requireActual('react-router-dom') as object),
  useNavigate: () => mockNavigate,
}));

const mockFetch = jest.fn() as jest.Mock<Promise<Response>, [RequestInfo | URL, RequestInit?]>;
global.fetch = mockFetch as unknown as typeof fetch;

const getUrlString = (input: RequestInfo | URL) => {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return (input as Request).url;
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <TutorQuestionPage />
    </MemoryRouter>
  );

beforeEach(() => {
  mockFetch.mockReset();
  mockNavigate.mockReset();
});

describe('TutorQuestionPage', () => {
  it('redirects to tutor dashboard when game is inactive', async () => {
    mockFetch.mockImplementation((input) => {
      const url = getUrlString(input);
      if (url.includes('/api/tutor/game/state')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ active: false }),
        }) as Response;
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    renderPage();

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/tutor', { replace: true })
    );
  });

  it('navigates to game dashboard when phase is waiting for tutor', async () => {
    mockFetch.mockImplementation((input) => {
      const url = getUrlString(input);
      if (url.includes('/api/tutor/game/state')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            active: true,
            phase: 'WAITING_FOR_TUTOR',
            questionMeta: { index: 1, total: 2 },
          }),
        }) as Response;
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    renderPage();

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/tutor/game-dashboard', { replace: true })
    );
  });

  it('shows error page when state fetch rejects', async () => {
    const error = new Error('network down');
    mockFetch.mockImplementation((input) => {
      const url = getUrlString(input);
      if (url.includes('/api/tutor/game/state')) {
        return Promise.reject(error);
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    renderPage();

    await waitFor(() => expect(screen.getByText('Error')).toBeInTheDocument());
    expect(screen.getByText(error.message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /back to dashboard/i })).toBeInTheDocument();
  });

  it('renders MCQ details and submission count during answering phase', async () => {
    mockFetch.mockImplementation((input) => {
      const url = getUrlString(input);
      if (url.includes('/api/tutor/game/state')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            active: true,
            phase: 'ANSWERING',
            question: {
              type: 'mcq',
              data: {
                question: 'What is the next step?',
                options: ['Plan', 'Do', 'Check', 'Act'],
              },
            },
            questionMeta: { index: 3, total: 5 },
            answeredNames: ['Riley', 'Casey'],
          }),
        }) as Response;
      }
      return Promise.reject(new Error(`Unexpected fetch ${url}`));
    });

    renderPage();

    await waitFor(() =>
      expect(screen.getByText('What is the next step?')).toBeInTheDocument()
    );

    expect(screen.getByText('Students Answering')).toBeInTheDocument();
    expect(screen.getByText('Question 3 / 5')).toBeInTheDocument();
    expect(screen.getAllByText(/Plan|Do|Check|Act/)).toHaveLength(4);
    expect(screen.getByText('Students Submitted:')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('Riley')).toBeInTheDocument();
    expect(screen.getByText('Casey')).toBeInTheDocument();
  });
});
