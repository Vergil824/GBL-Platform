import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TutorDashboardPage from '@/components/TutorDashboardPage' 

const mockNavigate = jest.fn()
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}))

const mockFetch = jest.fn()
global.fetch = mockFetch

describe('TutorDashboardPage', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
    mockFetch.mockReset()
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('Returns to tutor page when there is no game', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ active: false }),
    })
    render(<TutorDashboardPage />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/tutor', { replace: true })
    })
  })

  it('Reading pahse moves to question phase', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ active: true, phase:'READING' }),
    })
    render(<TutorDashboardPage />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/tutor/question', {
        replace: true,
      })
    })
  })

  it('Answering phse navigates to question phase', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ active: true, phase: 'ANSWERING' }),
    })
    render(<TutorDashboardPage />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/tutor/question', {
        replace: true,
      })
    })
  })

  it('results phase navigates to the review', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ active: true, phase: 'RESULTS' }),
    })
    render(<TutorDashboardPage />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/tutor/review', {
        replace: true,
      })
    })
  })

  it('polls API every second', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ active: true, phase: 'LOBBY' }), 
    })
    render(<TutorDashboardPage />)

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    act(() => {
      jest.advanceTimersByTime(1000)
    })
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(2)
    })
  })

  describe('handleShowResults', () => {
    let alertSpy: jest.SpyInstance

    beforeEach(() => {
      alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {})

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          active: true,
          phase: 'LOBBY', 
          question: { type: 'plain', data: { title: 'Test Question' } },
          questionMeta: { index: 1, total: 3 },
          answeredNames: ['A', 'B'],
          answeredIds: ['1', '2'],
        }),
      })
    })

    afterEach(() => {
      alertSpy.mockRestore()
    })

    it('calls show-results API and navigates to /tutor/review on success', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      })

      const user = userEvent.setup({
        advanceTimers: jest.advanceTimersByTime,
      })
      render(<TutorDashboardPage />)

      const showResultsButton = await screen.findByRole('button', {
        name: /show results/i,
      })

      await user.click(showResultsButton)

      expect(mockFetch).toHaveBeenCalledWith('/api/tutor/round/show-results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      })

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/tutor/review', {
          replace: true,
        })
      })
    })

    it('shows a alert when network failure', async () => {
      const networkError = new Error('Network request failed')
      mockFetch.mockRejectedValueOnce(networkError)

      const user = userEvent.setup({
        advanceTimers: jest.advanceTimersByTime,
      })
      render(<TutorDashboardPage />)

      const showResultsButton = await screen.findByRole('button', {
        name: /show results/i,
      })

      await user.click(showResultsButton)

      await waitFor(() => {
        expect(alertSpy).toHaveBeenCalledWith('Network request failed')
      })

      expect(mockNavigate).not.toHaveBeenCalled()
    })
    
  })
    it('navigates back to /tutor when error button is clicked', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'))
      const user = userEvent.setup({
        advanceTimers: jest.advanceTimersByTime,
      })
      render(<TutorDashboardPage />)

      const backButton = await screen.findByRole('button', {
        name: /back to dashboard/i,
      })

      await user.click(backButton)

      expect(mockNavigate).toHaveBeenCalledWith('/tutor')
    })

    it('renders MCQ question', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          active: true,
          phase: 'LOBBY',
          question: {
            type: 'mcq',
            data: {
              question: 'What is 2 + 2?',
              options: ['3', '4', '5'],
            },
          },
          questionMeta: { index: 1, total: 1 },
          answeredNames: [],
        }),
      })
      render(<TutorDashboardPage />)

      expect(
        await screen.findByText('What is 2 + 2?')
      ).toBeInTheDocument()
      expect(screen.getByText('A.')).toBeInTheDocument()
      expect(screen.getByText('4')).toBeInTheDocument()
    })
})