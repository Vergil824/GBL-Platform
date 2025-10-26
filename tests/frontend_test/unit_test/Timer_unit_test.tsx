import { render, screen, act } from '@testing-library/react';
import Timer from '@/components/Timer';

describe('Timer', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('renders default text and counts down to trigger onTimeUp', async () => {
    const onTimeUp = jest.fn();
    render(<Timer duration={3} onTimeUp={onTimeUp} />);

    expect(screen.getByText(/Time Left: 3/)).toBeInTheDocument();

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByText(/Time Left: 2/)).toBeInTheDocument();

    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(onTimeUp).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Time Left: 0/)).toBeInTheDocument();
  });

  it('resets when duration prop changes and uses custom render function', async () => {
    const onTimeUp = jest.fn();
    const { rerender } = render(
      <Timer
        duration={2}
        onTimeUp={onTimeUp}
        render={timeLeft => <span data-testid="custom">{timeLeft}s left</span>}
      />,
    );

    expect(screen.getByTestId('custom')).toHaveTextContent('2s left');

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('custom')).toHaveTextContent('1s left');

    rerender(
      <Timer
        duration={4}
        onTimeUp={onTimeUp}
        render={timeLeft => <span data-testid="custom">{timeLeft}s left</span>}
      />,
    );

    expect(screen.getByTestId('custom')).toHaveTextContent('4s left');

    await act(async () => {
      jest.advanceTimersByTime(4000);
    });

    expect(onTimeUp).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('custom')).toHaveTextContent('0s left');
  });
});
