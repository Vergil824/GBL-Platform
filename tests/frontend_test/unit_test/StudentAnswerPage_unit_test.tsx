import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = jest.fn();

let mockLocationState: { state: Record<string, any> } = { state: {} };

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => mockLocationState,
  };
});

jest.mock('@/lib/socket', () => ({
  socket: {
    on: jest.fn(),
    off: jest.fn(),
    submitAnswer: jest.fn(),
  },
}));

const mockSocket = jest.requireMock('@/lib/socket').socket;

jest.mock(
  'ldrs/react',
  () => ({
    Squircle: () => null,
  }),
  { virtual: true },
);
jest.mock('ldrs/react/Squircle.css', () => ({}), { virtual: true });
jest.mock('identity-obj-proxy', () => ({}), { virtual: true });

const Module = require('module');
const extraNodeModules = path.resolve(__dirname, '..', 'node_modules');
if (!Module.globalPaths.includes(extraNodeModules)) {
  Module.globalPaths.push(extraNodeModules);
}

const identityProxyDir = path.resolve(__dirname, '../../../frontend/node_modules/identity-obj-proxy');
let createdIdentityProxy = false;

const ensureIdentityProxyModule = () => {
  if (fs.existsSync(identityProxyDir)) {
    return;
  }
  fs.mkdirSync(identityProxyDir, { recursive: true });
  fs.writeFileSync(
    path.join(identityProxyDir, 'index.js'),
    `const proxy = new Proxy(function () {}, {
  apply: () => '',
  get: (_, prop) => (prop === 'default' ? proxy : prop),
});
module.exports = proxy;
`,
    'utf8',
  );
  fs.writeFileSync(
    path.join(identityProxyDir, 'package.json'),
    JSON.stringify({ name: 'identity-obj-proxy', version: '0.0.0' }),
    'utf8',
  );
  createdIdentityProxy = true;
};

afterAll(() => {
  if (createdIdentityProxy) {
    fs.rmSync(identityProxyDir, { recursive: true, force: true });
  }
});

let StudentAnswerPage: typeof import('@/components/StudentAnswerPage').default;

type LocationState = {
  playerName: string;
  question: any;
  questionMeta: { index: number; total: number };
  answeringTime: number;
  issuedAt: number;
};

const baseState: LocationState = {
  playerName: 'Alice',
  question: {
    type: 'mcq',
    data: { question: 'What is 2 + 2?', options: ['3', '4', '5'] },
  },
  questionMeta: { index: 1, total: 3 },
  answeringTime: 60,
  issuedAt: Date.now() / 1000,
};

const setLocationState = (overrides: Partial<LocationState>) => {
  mockLocationState = { state: { ...baseState, ...overrides } };
};

const getMessageHandler = () => {
  const messageCalls = mockSocket.on.mock.calls.filter(([event]: any) => event === 'message');
  const handler = messageCalls[messageCalls.length - 1]?.[1];
  if (!handler) {
    throw new Error('socket message handler not registered');
  }
  return handler as (payload: any) => void;
};

let consoleLogSpy: jest.SpyInstance;
let consoleWarnSpy: jest.SpyInstance;
let consoleErrorSpy: jest.SpyInstance;

beforeAll(() => {
  ensureIdentityProxyModule();
  StudentAnswerPage = require('@/components/StudentAnswerPage').default as typeof import('@/components/StudentAnswerPage').default;
  consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(() => {
  consoleLogSpy.mockRestore();
  consoleWarnSpy.mockRestore();
  consoleErrorSpy.mockRestore();
});

describe('StudentAnswerPage', () => {
  let mockSessionStorage: {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
    clear: jest.Mock;
  };

  beforeEach(() => {
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();
    mockSocket.submitAnswer.mockReset().mockResolvedValue(undefined);
    mockNavigate.mockReset();
    setLocationState({});

    mockSessionStorage = {
      getItem: jest.fn((key: string) => (key === 'student_name' ? 'SessionPlayer' : null)),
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
    jest.useRealTimers();
  });

  it('redirects to student entry when question is missing', async () => {
    setLocationState({ question: null as any });

    render(<StudentAnswerPage />);

    expect(screen.getByText(/loading question/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true });
    });
  });

  it('auto-submits MCQ when timer reaches zero without selection', async () => {
    jest.useFakeTimers();
    setLocationState({
      answeringTime: 1,
      issuedAt: Date.now() / 1000 - 5,
      questionMeta: { index: 2, total: 2 },
    });

    render(<StudentAnswerPage />);

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });

    await waitFor(() => {
      expect(mockSocket.submitAnswer).toHaveBeenCalledWith({
        type: 'mcq',
        answer: -1,
        playerName: 'Alice',
        questionIndex: 2,
        questionTotal: 2,
      });
    });
  });

  it('submits selected MCQ option and shows waiting state', async () => {
    render(<StudentAnswerPage />);
    const user = userEvent.setup();
    const optionButtons = screen.getAllByRole('button');

    await user.click(optionButtons[1]);

    await waitFor(() => {
      expect(mockSocket.submitAnswer).toHaveBeenCalledWith({
        type: 'mcq',
        answer: 1,
        playerName: 'Alice',
        questionIndex: 1,
        questionTotal: 3,
      });
    });

    expect(await screen.findByText(/answer submitted/i)).toBeInTheDocument();
    expect(screen.getByText(/waiting for other students/i)).toBeInTheDocument();
  });

  it('submits plain text answers and navigates on PM_RESP', async () => {
    setLocationState({
      question: {
        type: 'plain',
        data: {
          title: 'Mission Brief',
          scenario: 'Scenario details',
          questionText: 'Explain your approach.',
        },
      },
    });

    render(<StudentAnswerPage />);
    const user = userEvent.setup();

    const submitButton = screen.getByRole('button', { name: /submit answer/i });
    expect(submitButton).toBeDisabled();

    await user.type(screen.getByPlaceholderText(/type your answer/i), 'My final answer');
    expect(submitButton).not.toBeDisabled();
    await user.click(submitButton);

    await waitFor(() => {
      expect(mockSocket.submitAnswer).toHaveBeenCalledWith({
        type: 'plain',
        answer: 'My final answer',
        playerName: 'Alice',
        questionIndex: 1,
        questionTotal: 3,
      });
    });

    const handler = getMessageHandler();
    await act(async () => {
      handler({
        type: 'PM_RESP',
      });
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/student/waiting', {
        replace: true,
        state: expect.objectContaining({
          submittedAnswer: 'My final answer',
          question: expect.any(Object),
          questionMeta: expect.objectContaining({ index: 1, total: 3 }),
          playerName: 'Alice',
        }),
      });
    });
  });
});
