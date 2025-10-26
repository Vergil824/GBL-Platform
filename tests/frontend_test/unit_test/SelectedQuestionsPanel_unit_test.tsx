import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import SelectedQuestionsPanel from '@/components/SelectedQuestionsPanel';
import type { SelectedQuestion, PlainItem, McqItem } from '@/components/useQuestions';

jest.mock('dompurify', () => {
  const sanitizeSpy = jest.fn((html: string) => html);
  return {
    __esModule: true,
    default: { sanitize: sanitizeSpy },
    sanitizeSpy,
  };
});

jest.mock('marked', () => {
  const parseSpy = jest.fn((text: string) => `<p>${text}</p>`);
  return {
    marked: { parse: parseSpy },
    parseSpy,
  };
});

const { sanitizeSpy: mockSanitize } = require('dompurify') as { sanitizeSpy: jest.Mock };
const { parseSpy: mockParse } = require('marked') as { parseSpy: jest.Mock };

class MockImage {
  set src(_value: string) {}
}

// Provide minimal Image implementation for drag tests.
// @ts-ignore
global.Image = MockImage;

type HandlerMocks = {
  onRemove: jest.Mock;
  onImport: jest.Mock;
  onExport: jest.Mock;
  onReorder: jest.Mock;
  onEdit: jest.Mock;
  getFullText: jest.Mock;
};

const plainQuestion: SelectedQuestion = {
  id: 'plain-1',
  type: 'plain',
  sourceId: 'src-plain',
  content: 'Stakeholder engagement scenario',
  payload: {
    title: 'Stakeholder Engagement',
    scenario: 'Scenario **details**',
    questionText: 'Explain _how_ you would respond?',
    marking_criteria: [
      { points: 50, criterion: 'Identifies stakeholders', details: 'Names key roles' },
      { points: 50, criterion: 'Explains engagement strategy', details: '' },
    ],
  } satisfies PlainItem,
};

const mcqQuestion: SelectedQuestion = {
  id: 'mcq-1',
  type: 'mcq',
  sourceId: 'src-mcq',
  content: 'Risk response options',
  payload: {
    question: 'Which option represents risk mitigation?',
    options: ['Accept', 'Avoid', 'Transfer', 'Mitigate'],
    answerIndex: 3,
  } satisfies McqItem,
};

const orderQuestion: SelectedQuestion = {
  id: 'order-1',
  type: 'order',
  sourceId: 'src-order',
  content: 'Ordering question',
  // @ts-expect-error – using minimal payload to exercise fallback renderer
  payload: {},
};

function createHandlers(overrides?: Partial<HandlerMocks>): HandlerMocks {
  return {
    onRemove: jest.fn(),
    onImport: jest.fn(),
    onExport: jest.fn(),
    onReorder: jest.fn(),
    onEdit: jest.fn(),
    getFullText: jest.fn(() => 'Fallback full text'),
    ...overrides,
  };
}

function renderPanel(options?: {
  questions?: SelectedQuestion[];
  initialExpanded?: Record<string, boolean>;
  editingId?: string | null;
  handlers?: Partial<HandlerMocks>;
}) {
  const questions = options?.questions ?? [plainQuestion, mcqQuestion];
  const handlers = createHandlers(options?.handlers);

  const Wrapper: React.FC = () => {
    const [expanded, setExpanded] = React.useState<Record<string, boolean>>(options?.initialExpanded ?? {});
    return (
      <SelectedQuestionsPanel
        questions={questions}
        expanded={expanded}
        setExpanded={setExpanded}
        onRemove={handlers.onRemove}
        onImport={handlers.onImport}
        onExport={handlers.onExport}
        getFullText={handlers.getFullText}
        onReorder={handlers.onReorder}
        onEdit={handlers.onEdit}
        editingId={options?.editingId ?? null}
      />
    );
  };

  return {
    ...render(<Wrapper />),
    handlers,
  };
}

describe('SelectedQuestionsPanel', () => {
  beforeEach(() => {
    mockSanitize.mockClear();
    mockParse.mockClear();
  });

  it('shows empty placeholder when there are no questions', () => {
    renderPanel({ questions: [] });
    expect(screen.getByText('No questions yet')).toBeInTheDocument();
  });

  it('triggers import handler when a file is selected', async () => {
    const { handlers, container } = renderPanel({ questions: [] });
    const importButton = screen.getByRole('button', { name: 'Import' });
    await userEvent.click(importButton);

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['{}'], 'questions.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(handlers.onImport).toHaveBeenCalledWith(file);
  });

  it('expands and collapses a plain question while rendering sanitized markdown', async () => {
    renderPanel({ questions: [plainQuestion] });

    const toggleButton = screen.getByRole('button', { name: /show/i });
    await userEvent.click(toggleButton);

    expect(screen.getByText(/Title: Stakeholder Engagement/)).toBeInTheDocument();
    expect(screen.getByText('Scenario **details**')).toBeInTheDocument();
    expect(screen.getByText('Explain _how_ you would respond?')).toBeInTheDocument();
    expect(mockParse).toHaveBeenCalledWith('Scenario **details**');
    expect(mockParse).toHaveBeenCalledWith('Explain _how_ you would respond?');
    expect(mockSanitize).toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /collapse/i }));
    expect(screen.queryByText(/Scenario details/i)).not.toBeInTheDocument();
  });

  it('renders MCQ answers highlighting the correct option', async () => {
    renderPanel({ questions: [mcqQuestion], initialExpanded: { 'mcq-1': true } });

    expect(screen.getByText('Multiple Choice')).toBeInTheDocument();
    expect(screen.getByText('Which option represents risk mitigation?')).toBeInTheDocument();
    const correctOption = screen.getByText(/Mitigate/).closest('li');
    expect(correctOption).toHaveClass('bg-green-100');
  });

  it('invokes delete and edit handlers', async () => {
    const { handlers } = renderPanel({ questions: [plainQuestion] });

    await userEvent.click(screen.getByRole('button', { name: /show/i }));
    await userEvent.click(screen.getByRole('button', { name: /edit/i }));
    expect(handlers.onEdit).toHaveBeenCalledWith(plainQuestion);

    await userEvent.click(screen.getByRole('button', { name: 'X' }));
    expect(handlers.onRemove).toHaveBeenCalledWith('plain-1');
  });

  it('shows editing badge when the question is being edited', () => {
    renderPanel({
      questions: [plainQuestion],
      initialExpanded: { 'plain-1': true },
      editingId: 'plain-1',
    });
    expect(screen.getByText(/editing/i)).toBeInTheDocument();
  });

  it('calls onExport when export button is clicked', async () => {
    const { handlers } = renderPanel({ questions: [plainQuestion] });
    await userEvent.click(screen.getByRole('button', { name: /export/i }));
    expect(handlers.onExport).toHaveBeenCalled();
  });

  it('allows reordering via drag and drop', () => {
    const { handlers } = renderPanel({ questions: [plainQuestion, mcqQuestion] });
    const firstItem = screen.getByText(plainQuestion.content).closest('li')!;
    const secondItem = screen.getByText(mcqQuestion.content).closest('li')!;

    const dataTransfer = {
      effectAllowed: '',
      setData: jest.fn(),
      getData: jest.fn(),
      setDragImage: jest.fn(),
    };

    fireEvent.dragStart(firstItem, { dataTransfer });
    fireEvent.dragOver(secondItem, { dataTransfer });
    fireEvent.drop(secondItem, { dataTransfer });
    fireEvent.dragEnd(firstItem, { dataTransfer });

    expect(handlers.onReorder).toHaveBeenCalledWith(0, 1);
  });

  it('renders fallback text using getFullText for unsupported question types', async () => {
    const getFullText = jest.fn(() => 'Full fallback details');
    renderPanel({
      questions: [orderQuestion],
      initialExpanded: { 'order-1': true },
      handlers: { getFullText },
    });

    expect(getFullText).toHaveBeenCalledWith(orderQuestion);
    expect(screen.getByText('Full fallback details')).toBeInTheDocument();
  });
});
