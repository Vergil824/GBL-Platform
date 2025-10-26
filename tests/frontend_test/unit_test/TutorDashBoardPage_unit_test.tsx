import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TutorDashBoard from '@/components/TutorDashBoard';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('TutorDashBoard', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
  });

  it('navigates to create game when primary card clicked', async () => {
    render(<TutorDashBoard />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /create game/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/create-game');
  });

  it('calls onLogout when logout button clicked', async () => {
    const onLogout = jest.fn();
    render(<TutorDashBoard onLogout={onLogout} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /logout/i }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
