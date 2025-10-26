import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, within, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Lightweight mock to avoid rendering spinner implementation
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

let CreateGamePage: typeof import('@/components/CreateGamePage').default;

type JsonResponseBody = Record<string, unknown> | string[] | string | null;

const jsonResponse = (body: JsonResponseBody, ok = true) =>
  Promise.resolve({
    ok,
    json: () => Promise.resolve(body),
  } as Response);

describe('CreateGamePage', () => {
  beforeAll(() => {
    ensureIdentityProxyModule();
    CreateGamePage = require('@/components/CreateGamePage').default as typeof import('@/components/CreateGamePage').default;
  });

  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    const globalAny = globalThis as typeof globalThis & { fetch: typeof fetch };
    globalAny.fetch = fetchMock as unknown as typeof fetch;
    mockNavigate.mockReset();

    // Default mock: banks + generic fallbacks
    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : String(input);
      if (url.endsWith('/question_bank/plain.json')) {
        return jsonResponse({ type: 'plain', version: 1, items: [] });
      }
      if (url.endsWith('/question_bank/mcq.json')) {
        return jsonResponse({ type: 'mcq', version: 1, items: [] });
      }
      if (url.endsWith('/question_bank/order.json')) {
        return jsonResponse({ type: 'order', version: 1, items: [] });
      }
      if (url.endsWith('/question_bank/dropdown.json')) {
        return jsonResponse({ type: 'dropdown', version: 1, items: [] });
      }
      if (url.endsWith('/api/tutor/session/create')) {
        return jsonResponse({}, true);
      }
      if (url.endsWith('/api/tutor/logout')) {
        return jsonResponse({}, true);
      }
      return jsonResponse({}, true);
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
    // Ensure no cross-test leakage via sessionStorage or fake timers
    try { sessionStorage.clear(); } catch {}
    jest.useRealTimers();
  });

  it('adds an MCQ question and starts a session with answering_time in payload', async () => {
    render(<CreateGamePage />);

    // Switch to MCQ using the combobox
    const typeCombobox = await screen.findByRole('combobox');
    await userEvent.click(typeCombobox);
    const listbox = await screen.findByRole('listbox');
    await userEvent.click(within(listbox).getByText('Multiple Choice Question'));

    // Fill MCQ question and two options
    await userEvent.type(
      screen.getByPlaceholderText('Type your multiple choice question here...'),
      'What is 2 + 2?',
    );

    const optionInputs = screen.getAllByPlaceholderText(/Option \d+/i);
    await userEvent.type(optionInputs[0], '3');
    await userEvent.type(optionInputs[1], '4');

    // Add as MCQ
    await userEvent.click(
      screen.getByRole('button', { name: /add as mcq/i }),
    );

    // The question preview should appear in Selected Questions list
    expect(await screen.findByText(/What is 2 \+ 2\?/)).toBeInTheDocument();

    // Start Session (default answering time is 60)
    const startButton = screen.getByRole('button', { name: /start session/i });
    await userEvent.click(startButton);

    // Verify fetch call to create session includes answering_time 60
    const calls = (fetchMock.mock.calls as Array<[RequestInfo | URL, RequestInit | undefined]>);
    const createCall = calls.find(([u]) => typeof u === 'string' && (u as string).endsWith('/api/tutor/session/create'));
    expect(createCall).toBeTruthy();
    const [, init] = createCall!;
    expect(init?.method).toBe('POST');
    expect(init?.body).toContain('"answering_time":60');

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        '/game-lobby',
        expect.objectContaining({
          state: expect.objectContaining({ answeringTime: 60 }),
        }),
      ),
    );
  });

  it('enforces numeric-only answering time and trims leading zeros', async () => {
    render(<CreateGamePage />);

    const timeInput = screen.getByLabelText(/Answering Time \(seconds\)/i) as HTMLInputElement;
    // Enter non-digits which should be ignored
    await userEvent.clear(timeInput);
    await userEvent.type(timeInput, '0a15');

    // After typing, only digits retained and leading zero trimmed => "15"
    expect(timeInput.value).toBe('15');
  });

  it('logs out via API then invokes provided onLogout callback', async () => {
    const onLogout = jest.fn();
    render(<CreateGamePage onLogout={onLogout} />);

    const logoutBtn = screen.getByRole('button', { name: /logout/i });
    await userEvent.click(logoutBtn);

    const logoutCalls = fetchMock.mock.calls.filter(([u]) => typeof u === 'string' && (u as string).endsWith('/api/tutor/logout'));
    expect(logoutCalls).toHaveLength(1);

    await waitFor(() => expect(onLogout).toHaveBeenCalled());
  });

  it('adds a Free Response only when all required fields valid and rubric totals 100', async () => {
    const { container } = render(<CreateGamePage />);

    // Initially button disabled (missing fields + rubric invalid)
    const addBtn = await screen.findByRole('button', { name: /add as free response/i });
    expect(addBtn).toBeDisabled();

    // Fill required fields
    await userEvent.type(screen.getByPlaceholderText('Enter a concise title...'), 'AI Ethics');
    await userEvent.type(screen.getByPlaceholderText('Provide scenario (Markdown supported)...'), 'You are designing an AI system...');
    await userEvent.type(screen.getByPlaceholderText('Enter the main question text (Markdown supported)...'), 'Discuss risks and mitigations.');

    // Add two rubric rows and set to 40 + 60 => total 100
    await userEvent.click(screen.getByRole('button', { name: /add criterion/i }));
    await userEvent.click(screen.getByRole('button', { name: /add criterion/i }));
    const pointsInputs = container.querySelectorAll('input[placeholder="Points"]');
    expect(pointsInputs.length).toBeGreaterThanOrEqual(2);
    await userEvent.clear(pointsInputs[0] as HTMLInputElement);
    await userEvent.type(pointsInputs[0] as HTMLInputElement, '40');
    await userEvent.clear(pointsInputs[1] as HTMLInputElement);
    await userEvent.type(pointsInputs[1] as HTMLInputElement, '60');

    // Now enabled
    expect(addBtn).not.toBeDisabled();
    await userEvent.click(addBtn);

    // Added to left list (preview shows title)
    expect(await screen.findByText('AI Ethics')).toBeInTheDocument();
  });

  it('shows info banner when changing type while editing; then allows change after cancel', async () => {
    render(<CreateGamePage />);

    // Create a minimal valid Free Response (title/scenario/question/rubric=100)
    await userEvent.type(screen.getByPlaceholderText('Enter a concise title...'), 'Title A');
    await userEvent.type(screen.getByPlaceholderText('Provide scenario (Markdown supported)...'), 'Scenario A');
    await userEvent.type(screen.getByPlaceholderText('Enter the main question text (Markdown supported)...'), 'Question A');
    await userEvent.click(screen.getByRole('button', { name: /add criterion/i }));
    const points = screen.getAllByPlaceholderText('Points');
    await userEvent.clear(points[0]);
    await userEvent.type(points[0], '100');
    await userEvent.click(screen.getByRole('button', { name: /add as free response/i }));

    // Click Edit on left list
    const editBtn = await screen.findAllByRole('button', { name: /edit/i });
    await userEvent.click(editBtn[0]);

    // Try to change type while editing → banner info
    const typeCombobox = await screen.findByRole('combobox');
    await userEvent.click(typeCombobox);
    const listbox = await screen.findByRole('listbox');
    await userEvent.click(within(listbox).getByText('Multiple Choice Question'));
    expect(await screen.findByText(/cannot change type while editing/i)).toBeInTheDocument();

    // Cancel edit, then change type works
    await userEvent.click(screen.getByRole('button', { name: /cancel edit/i }));
    await userEvent.click(typeCombobox);
    await userEvent.click(await screen.findByText('Multiple Choice Question'));
    // MCQ textarea should be present now
    expect(await screen.findByPlaceholderText('Type your multiple choice question here...')).toBeInTheDocument();
  });

  it('toggles Add from Bank popover and shows banner when banks empty', async () => {
    render(<CreateGamePage />);

    const addFromBankBtn = await screen.findByRole('button', { name: /add from bank/i });
    // Wait until banks load and button enabled
    await waitFor(() => expect(addFromBankBtn).not.toBeDisabled());
    await userEvent.click(addFromBankBtn);

    // Click mcq inside popover; banks are empty by default -> info banner
    await userEvent.click(await screen.findByRole('button', { name: /^mcq$/i }));
    expect(await screen.findByText(/no more mcq questions available/i)).toBeInTheDocument();

    // After adding attempt, picker auto-closes; Add from Bank button visible again
    expect(await screen.findByRole('button', { name: /add from bank/i })).toBeInTheDocument();
  });

  it('adds from bank when items are available', async () => {
    // Override banks to include one mcq item
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input);
      if (url.endsWith('/question_bank/plain.json')) return jsonResponse({ type: 'plain', version: 1, items: [] });
      if (url.endsWith('/question_bank/mcq.json')) return jsonResponse({ type: 'mcq', version: 1, items: [{ id: 'm1', question: 'Bank Q', options: ['a','b'], answerIndex: 1 }] });
      if (url.endsWith('/question_bank/order.json')) return jsonResponse({ type: 'order', version: 1, items: [] });
      if (url.endsWith('/question_bank/dropdown.json')) return jsonResponse({ type: 'dropdown', version: 1, items: [] });
      return jsonResponse({}, true);
    });

    render(<CreateGamePage />);

    const addFromBankBtn = await screen.findByRole('button', { name: /add from bank/i });
    await waitFor(() => expect(addFromBankBtn).not.toBeDisabled());
    await userEvent.click(addFromBankBtn);
    await userEvent.click(await screen.findByRole('button', { name: /^mcq$/i }));

    // Success banner and item appears
    expect(await screen.findByText(/added a mcq question/i)).toBeInTheDocument();
    expect(await screen.findByText('Bank Q')).toBeInTheDocument();
  });

  it('disables Start Session when time is 0 or empty; shows banner on start error', async () => {
    // Override create endpoint to return not ok for this test
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input);
      if (url.endsWith('/question_bank/plain.json')) return jsonResponse({ type: 'plain', version: 1, items: [] });
      if (url.endsWith('/question_bank/mcq.json')) return jsonResponse({ type: 'mcq', version: 1, items: [] });
      if (url.endsWith('/question_bank/order.json')) return jsonResponse({ type: 'order', version: 1, items: [] });
      if (url.endsWith('/question_bank/dropdown.json')) return jsonResponse({ type: 'dropdown', version: 1, items: [] });
      if (url.endsWith('/api/tutor/session/create')) return jsonResponse({}, false);
      return jsonResponse({}, true);
    });

    render(<CreateGamePage />);

    // Prepare a minimal MCQ to enable Start Session once time is valid
    const typeCombobox = await screen.findByRole('combobox');
    await userEvent.click(typeCombobox);
    const listbox = await screen.findByRole('listbox');
    await userEvent.click(within(listbox).getByText('Multiple Choice Question'));
    await userEvent.type(screen.getByPlaceholderText('Type your multiple choice question here...'), 'Q1');
    const optionInputs = screen.getAllByPlaceholderText(/Option \d+/i);
    await userEvent.type(optionInputs[0], 'A');
    await userEvent.type(optionInputs[1], 'B');
    await userEvent.click(screen.getByRole('button', { name: /add as mcq/i }));

    const startBtn = screen.getByRole('button', { name: /start session/i });
    // Set invalid time "0" → disabled
    const timeInput = screen.getByLabelText(/Answering Time \(seconds\)/i) as HTMLInputElement;
    await userEvent.clear(timeInput);
    await userEvent.type(timeInput, '0');
    expect(startBtn).toBeDisabled();

    // Set valid time -> enabled, click to trigger error banner
    await userEvent.clear(timeInput);
    await userEvent.type(timeInput, '30');
    expect(startBtn).not.toBeDisabled();
    await userEvent.click(startBtn);
    expect(await screen.findByText(/failed to create game session/i)).toBeInTheDocument();
  });

  it('exports current questions and shows success banner', async () => {
    render(<CreateGamePage />);

    // Polyfill URL and click on anchor
    const prevCreate = (globalThis as any).URL.createObjectURL;
    const prevRevoke = (globalThis as any).URL.revokeObjectURL;
    (globalThis as any).URL.createObjectURL = () => 'blob://test';
    (globalThis as any).URL.revokeObjectURL = () => {};
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await userEvent.click(screen.getByRole('button', { name: /export/i }));
    expect(await screen.findByText(/exported current questions/i)).toBeInTheDocument();
    (globalThis as any).URL.createObjectURL = prevCreate;
    (globalThis as any).URL.revokeObjectURL = prevRevoke;
    clickSpy.mockRestore();
  });

  it('import shows error for non-json file and succeeds for valid payload', async () => {
    const { container } = render(<CreateGamePage />);

    // Find hidden file input
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    // Non-json file → error banner
    const badFile = new File(["oops"], 'data.txt', { type: 'text/plain' });
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [badFile] } });
    });
    expect(await screen.findByText(/please select a \.json file/i)).toBeInTheDocument();

    // Valid import payload
    const payload = {
      questions: [
        { type: 'mcq', sourceId: 'bank-1', data: { id: 'bank-1', question: 'X?', options: ['a','b'], answerIndex: 1 } }
      ]
    };
    const goodFile = new File([JSON.stringify(payload)], 'data.json', { type: 'application/json' });
    (goodFile as any).text = async () => JSON.stringify(payload);
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [goodFile] } });
    });
    // Success banner then item appears in list (preview contains question)
    expect(await screen.findByText(/imported 1 question/i)).toBeInTheDocument();
    expect(await screen.findByText('X?')).toBeInTheDocument();
  });

  // Note: MCQ invalid path is guarded by disabled button; no error banner expected

  it('supports editing Free Response and saving changes', async () => {
    const { container } = render(<CreateGamePage />);

    // Build a valid Free Response
    const addBtn = await screen.findByRole('button', { name: /add as free response/i });
    await userEvent.type(screen.getByPlaceholderText('Enter a concise title...'), 'Title0');
    await userEvent.type(screen.getByPlaceholderText('Provide scenario (Markdown supported)...'), 'Scenario0');
    await userEvent.type(screen.getByPlaceholderText('Enter the main question text (Markdown supported)...'), 'Question0');
    await userEvent.click(screen.getByRole('button', { name: /add criterion/i }));
    const pts = container.querySelector('input[placeholder="Points"]') as HTMLInputElement;
    await userEvent.clear(pts);
    await userEvent.type(pts, '100');
    await userEvent.click(addBtn);

    // Edit and save
    const editBtn = await screen.findAllByRole('button', { name: /edit/i });
    await userEvent.click(editBtn[0]);
    const titleInput = screen.getByPlaceholderText('Enter a concise title...');
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, 'Title1');
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText('Title1')).toBeInTheDocument();
  });

  it('removing MCQ options adjusts correct answer index and resets if removed', async () => {
    render(<CreateGamePage />);

    const typeCombobox = await screen.findByRole('combobox');
    await userEvent.click(typeCombobox);
    const listbox = await screen.findByRole('listbox');
    await userEvent.click(within(listbox).getByText('Multiple Choice Question'));

    await userEvent.type(screen.getByPlaceholderText('Type your multiple choice question here...'), 'Q2');
    let optionInputs = screen.getAllByPlaceholderText(/Option \d+/i);
    await userEvent.type(optionInputs[0], 'A');
    await userEvent.type(optionInputs[1], 'B');

    // Add third option C and wait for it to appear
    await userEvent.click(screen.getByRole('button', { name: /add option/i }));
    await waitFor(() => expect(screen.getAllByPlaceholderText(/Option \d+/i).length).toBe(3));
    optionInputs = screen.getAllByPlaceholderText(/Option \d+/i);
    await userEvent.type(optionInputs[2], 'C');

    // Set correct to C (index 2)
    await waitFor(() => expect(screen.getAllByRole('radio').length).toBe(3));
    const radios = screen.getAllByRole('radio');
    await userEvent.click(radios[2]);

    // Remove C directly (index 2) -> should reset to 0 after removal
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'X' }).length).toBeGreaterThanOrEqual(3));
    const removeButtons = screen.getAllByRole('button', { name: 'X' });
    await userEvent.click(removeButtons[2]);

    await waitFor(() => {
      const updatedRadios = screen.getAllByRole('radio') as HTMLInputElement[];
      expect(updatedRadios[0].checked).toBe(true);
    });
  });

  it('auto-dismisses banner after 3 seconds', async () => {
    jest.useRealTimers();
    render(<CreateGamePage />);

    // Trigger a success banner via Export
    const prevCreate = (globalThis as any).URL.createObjectURL;
    const prevRevoke = (globalThis as any).URL.revokeObjectURL;
    (globalThis as any).URL.createObjectURL = () => 'blob://test';
    (globalThis as any).URL.revokeObjectURL = () => {};
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await userEvent.click(screen.getByRole('button', { name: /export/i }));
    expect(await screen.findByText(/exported current questions/i)).toBeInTheDocument();

    // Wait real time for auto-dismiss
    await act(async () => {
      await new Promise(res => setTimeout(res, 3100));
    });
    await waitFor(() => expect(screen.queryByText(/exported current questions/i)).not.toBeInTheDocument());

    (globalThis as any).URL.createObjectURL = prevCreate;
    (globalThis as any).URL.revokeObjectURL = prevRevoke;
    clickSpy.mockRestore();
    jest.useRealTimers();
  });

  it('generates with AI (success path) and closes dialog with success banner', async () => {
    // Ensure AI generate endpoint returns ok
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input);
      if (url.endsWith('/api/tutor/ai/generate')) return jsonResponse({ title: 'Gen Title', scenario: 'Gen Scenario', questionText: 'Gen Question', marking_criteria: [] }, true);
      if (url.endsWith('/question_bank/plain.json')) return jsonResponse({ type: 'plain', version: 1, items: [] });
      if (url.endsWith('/question_bank/mcq.json')) return jsonResponse({ type: 'mcq', version: 1, items: [] });
      if (url.endsWith('/question_bank/order.json')) return jsonResponse({ type: 'order', version: 1, items: [] });
      if (url.endsWith('/question_bank/dropdown.json')) return jsonResponse({ type: 'dropdown', version: 1, items: [] });
      return jsonResponse({}, true);
    });

    render(<CreateGamePage />);
    await userEvent.click(screen.getByRole('button', { name: /generate with ai/i }));
    await userEvent.type(screen.getByPlaceholderText(/topic, scenario/i), 'Please generate');
    const genBtn = screen.getByRole('button', { name: /generate$/i });
    await userEvent.click(genBtn);

    // Success banner and dialog closed
    expect(await screen.findByText(/ai generated content populated/i)).toBeInTheDocument();
    expect(screen.queryByText(/Your Requirements/)).not.toBeInTheDocument();
  });

  it('generates with AI shows specific errors: 401 and non-ok detail', async () => {
    // Queue responses for two generate calls
    const queue: Array<Promise<Response>> = [
      Promise.resolve({ ok: false, status: 401, json: async () => ({}) } as Response),
      Promise.resolve({ ok: false, status: 400, json: async () => ({ detail: 'Bad input' }) } as Response),
    ];
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input);
      if (url.endsWith('/api/tutor/ai/generate')) return queue.shift() as any;
      if (url.includes('/question_bank/')) {
        return jsonResponse({ type: 'plain', version: 1, items: [] });
      }
      return jsonResponse({}, true);
    });

    render(<CreateGamePage />);
    await userEvent.click(screen.getByRole('button', { name: /generate with ai/i }));
    await userEvent.type(screen.getByPlaceholderText(/topic, scenario/i), 'A');
    await userEvent.click(screen.getByRole('button', { name: /generate$/i }));
    expect(await screen.findByText(/unauthorized/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /generate$/i }));
    expect(await screen.findByText(/bad input/i)).toBeInTheDocument();
  });
});


