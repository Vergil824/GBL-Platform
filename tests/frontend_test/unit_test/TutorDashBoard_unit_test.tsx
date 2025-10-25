import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TutorDashBoard from '@/components/TutorDashBoard'

let fetchMock: jest.Mock;

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'), // Keep other exports like <Link> (if you used them)
  useNavigate: () => mockNavigate,
}));

describe('TutorDashBoard', () => {
  //Create mock for logout
  let mockOnLogout: jest.Mock;

  beforeEach(() => {
    //Reset logout mock
    mockOnLogout = jest.fn();
  });

  afterEach(() => {
    // Clear all mocks
    jest.clearAllMocks();
  });

  it('Check main dashboard elements appear, with logout button', () => {
    render(<TutorDashBoard onLogout={mockOnLogout} />);

    // Assert: Check that all elements are present
    expect(screen.getByRole('heading', { name: /Tutor Dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Game/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Logout/i })).toBeInTheDocument();
  });

  it('calls navigate to /create-game when CreateGame button is clicked', async () => {
    render(<TutorDashBoard onLogout={mockOnLogout} />);
    const user = userEvent.setup();
    const createGameButton = screen.getByRole('button', { name: /Create Game/i });

    await user.click(createGameButton);

    // Assert: Check if the mockNavigate function was called with correct paramater
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/create-game');
  });

  it('calls onLogout when Logout button is clicked', async () => {
    render(<TutorDashBoard onLogout={mockOnLogout} />);
    const user = userEvent.setup();
    const logoutButton = screen.getByRole('button', { name: /Logout/i });

    await user.click(logoutButton);

    // Assert: Check if the mockOnLogout was called
    expect(mockOnLogout).toHaveBeenCalledTimes(1);
    
    // Assert: Check navigation did not happen
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  

});