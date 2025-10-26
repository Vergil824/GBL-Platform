import { render, screen, within, fireEvent } from '@testing-library/react';
import LeaderboardPage from '@/components/LeaderboardPage';

describe('LeaderboardPage', () => {
  let consoleLogSpy: jest.SpyInstance;

  beforeAll(() => {
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterAll(() => {
    consoleLogSpy.mockRestore();
  });

  it('renders header and standings copy', () => {
    render(<LeaderboardPage />);

    expect(screen.getByRole('heading', { name: /leaderboard/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /standings/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next question/i })).toBeInTheDocument();
  });

  it('lists all players with rank, name, and score formatting', () => {
    const { container } = render(<LeaderboardPage />);

    const rows = container.querySelectorAll('.space-y-4 > div');
    expect(rows).toHaveLength(8);

    const topRow = within(rows[0]);
    expect(topRow.getByText('1')).toBeInTheDocument();
    expect(topRow.getByText('Player 1')).toBeInTheDocument();
    expect(topRow.getByText(/1500 pts/i)).toBeInTheDocument();
    expect(rows[0].className).toContain('bg-amber-400');
    expect(rows[1].className).toContain('bg-slate-400');
    expect(rows[2].className).toContain('bg-orange-400');
    expect(rows[3].className).toContain('bg-white');
  });

  it('calls console log when Next Question button is clicked', () => {
    render(<LeaderboardPage />);

    fireEvent.click(screen.getByRole('button', { name: /next question/i }));
    expect(consoleLogSpy).toHaveBeenCalledWith('Next question logic to be implemented');
  });
});
