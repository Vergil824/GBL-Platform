import { render, screen, waitFor, renderHook, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuestions } from '@/components/useQuestions';
import {
  type SelectedQuestion,
  type PlainItem,
  type McqItem,
  type OrderItem,
  type DropdownItem
} from '@/components/useQuestions';

global.fetch = jest.fn(() =>
  Promise.resolve({
    json: () => Promise.resolve({ type: 'plain', version: 1, items: [] }),
  }),
) as jest.Mock;

let sessionStore: Record<string, string> = {};
const sessionStorageMock = {
  getItem: (key: string) => sessionStore[key] || null,
  setItem: (key: string, value: string) => {
    sessionStore[key] = value.toString();
  },
  removeItem: (key: string) => {
    delete sessionStore[key];
  },
  clear: () => {
    sessionStore = {};
  },
};

Object.defineProperty(window, 'sessionStorage', {
  value: sessionStorageMock,
});

describe('useQuestions', () => {
  let mockOnLogout: jest.Mock;

  beforeEach(() => {
    mockOnLogout = jest.fn();
    
    sessionStore = {};
    (global.fetch as jest.Mock).mockClear();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('removes a question when a valid id is provided (if-branch)', async () => {
    const mockOnBanner = jest.fn();
    const { result } = renderHook(() => useQuestions({ onBanner: mockOnBanner }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    let questionId = '';
    act(() => {
      result.current.addManualPlain('Test Title', '', '');
    });


    expect(result.current.questions).toHaveLength(1);
    questionId = result.current.questions[0].id;
    
    act(() => {
      result.current.removeSelected(questionId);
    });

    expect(result.current.questions).toHaveLength(0);

    expect(mockOnBanner).toHaveBeenCalledWith({
      text: 'Removed a question.',
      tone: 'info',
    });
  });

  it('does not remove anything if id isnt found', async () => {
    const mockOnBanner = jest.fn();
    const { result } = renderHook(() => useQuestions({ onBanner: mockOnBanner }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    act(() => {
      result.current.addManualPlain('Test Title', '', '');
    });

    expect(result.current.questions).toHaveLength(1);
    
    act(() => {
      result.current.removeSelected('non-existent-id');
    });

    expect(result.current.questions).toHaveLength(1);

    expect(mockOnBanner).toHaveBeenCalledWith({
      text: 'Removed a question.',
      tone: 'info',
    });
  });

  it('reordering questions', async () => {
    const { result } = renderHook(() => useQuestions());

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    act(() => {
      result.current.addManualPlain('Question 1', '', '');
      result.current.addManualPlain('Question 2', '', '');
      result.current.addManualPlain('Question 3', '', '');
    });

    let titles = result.current.questions.map(q => (q.payload as any).title);
    expect(titles).toEqual(['Question 1', 'Question 2', 'Question 3']);

    act(() => {
      result.current.reorderSelected(0, 2);
    });

    titles = result.current.questions.map(q => (q.payload as any).title);
    expect(titles).toEqual(['Question 2', 'Question 3', 'Question 1']);
  });

  it('checking text for plain question', () => {
      const { result } = renderHook(() => useQuestions());
      
      const plainQuestion: SelectedQuestion = {
        id: 'plain-1',
        type: 'plain',
        sourceId: 'src-plain',
        content: '...',
        payload: {
          id: 'src-plain',
          title: 'Stakeholder Engagement',
          scenario: 'Scenario details here.',
          questionText: 'Explain how you would respond?',
        } satisfies PlainItem,
      };

      const expectedText = "Stakeholder Engagement\n\nScenario details here.\n\nExplain how you would respond?";
      expect(result.current.getFullText(plainQuestion)).toBe(expectedText);
    });

    it('missing filed in plain text is handled gracefully', () => {
      const { result } = renderHook(() => useQuestions());
      
      const plainQuestion: SelectedQuestion = {
        id: 'plain-2',
        type: 'plain',
        sourceId: 'src-plain-2',
        content: '...',
        payload: {
          id: 'src-plain-2',
          questionText: 'Just the question.',
        } satisfies PlainItem,
      };

      const expectedText = "Untitled\n\nJust the question.";
      expect(result.current.getFullText(plainQuestion)).toBe(expectedText);
    });

    it('generates correct text for mcq question', () => {
      const { result } = renderHook(() => useQuestions());
      
      const mcqQuestion: SelectedQuestion = {
        id: 'mcq-1',
        type: 'mcq',
        sourceId: 'src-mcq',
        content: '...',
        payload: {
          id: 'src-mcq',
          question: 'Which option represents risk mitigation?',
          options: ['Accept', 'Avoid', 'Transfer', 'Mitigate'],
          answerIndex: 3,
        } satisfies McqItem,
      };

      const expectedText = "Which option represents risk mitigation?\n\nA. Accept\nB. Avoid\nC. Transfer\nD. Mitigate (Correct)";
      expect(result.current.getFullText(mcqQuestion)).toBe(expectedText);
    });

    it('generates correct text for "order" question', () => {
      const { result } = renderHook(() => useQuestions());
      
      const orderQuestion: SelectedQuestion = {
        id: 'order-1',
        type: 'order',
        sourceId: 'src-order',
        content: '...',
        payload: {
          id: 'src-order',
          instruction: 'Arrange the project phases in order.',
          options: ['Initiating', 'Planning', 'Executing', 'Closing'],
          correctOrderIndex: [0, 1, 2, 3],
        } satisfies OrderItem,
      };

      const expectedText = "Arrange the project phases in order.\n- Initiating\n- Planning\n- Executing\n- Closing";
      expect(result.current.getFullText(orderQuestion)).toBe(expectedText);
    });

    it('generates correct text for "dropdown" question', () => {
      const { result } = renderHook(() => useQuestions());
      
      const dropdownQuestion: SelectedQuestion = {
        id: 'dd-1',
        type: 'dropdown',
        sourceId: 'src-dd',
        content: '...',
        payload: {
          id: 'src-dd',
          instruction: 'Complete the sentences.',
          pairs: [
            { prompt: 'The sky is ___', options: ['blue', 'green'], answerIndex: 0 },
            { prompt: 'The grass is ___', options: ['red', 'green'], answerIndex: 1 },
          ]
        } satisfies DropdownItem,
      };

      const expectedText = "Complete the sentences.\n• The sky is ___\n• The grass is ___";
      expect(result.current.getFullText(dropdownQuestion)).toBe(expectedText);
    });

    it('adding all question types form bank', async () => {
        const mockPlainItem = { id: 'p1', title: 'Plain Bank Q' };
    const mockMcqItem = { id: 'm1', question: 'MCQ Bank Q' };
    const mockOrderItem = { id: 'o1', instruction: 'Order Bank Q' };
    const mockDropdownItem = { id: 'd1', instruction: 'Dropdown Bank Q' };

    const mockBanks = {
      plain: { type: 'plain', version: 1, items: [mockPlainItem] },
      mcq: { type: 'mcq', version: 1, items: [mockMcqItem] },
      order: { type: 'order', version: 1, items: [mockOrderItem] },
      dropdown: { type: 'dropdown', version: 1, items: [mockDropdownItem] },
    };

    (global.fetch as jest.Mock).mockImplementation((url: string) => {
        if (url.includes('plain.json')) {
          return Promise.resolve({ json: () => Promise.resolve(mockBanks.plain) });
        }
        if (url.includes('mcq.json')) {
          return Promise.resolve({ json: () => Promise.resolve(mockBanks.mcq) });
        }
        if (url.includes('order.json')) {
          return Promise.resolve({ json: () => Promise.resolve(mockBanks.order) });
        }
        if (url.includes('dropdown.json')) {
          return Promise.resolve({ json: () => Promise.resolve(mockBanks.dropdown) });
        }
        return Promise.reject(new Error('Unknown fetch URL'));
      });


      const mockOnBanner = jest.fn();
      const { result } = renderHook(() => useQuestions({ onBanner: mockOnBanner }));

      await waitFor(() => expect(result.current.banks).not.toBeNull());

      act(() => {
        result.current.addFromBank('plain');
      });

      expect(result.current.questions).toHaveLength(1);
      expect(result.current.questions[0].type).toBe('plain');
      expect(result.current.questions[0].sourceId).toBe('p1');
      expect(mockOnBanner).toHaveBeenCalledWith({
        text: 'Added a PLAIN question.',
        tone: 'success',
      });

    act(() => {
      result.current.addFromBank('mcq');
    });
    expect(result.current.questions).toHaveLength(2);
    expect(result.current.questions[1].type).toBe('mcq');
    expect(result.current.questions[1].sourceId).toBe('m1');
    expect(mockOnBanner).toHaveBeenLastCalledWith({
      text: 'Added a MCQ question.',
      tone: 'success',
    });

    act(() => {
      result.current.addFromBank('order');
    });
    expect(result.current.questions).toHaveLength(3);
    expect(result.current.questions[2].type).toBe('order');
    expect(result.current.questions[2].sourceId).toBe('o1');
    expect(mockOnBanner).toHaveBeenLastCalledWith({
      text: 'Added a ORDER question.',
      tone: 'success',
    });

    act(() => {
      result.current.addFromBank('dropdown');
    });
    expect(result.current.questions).toHaveLength(4);
    expect(result.current.questions[3].type).toBe('dropdown');
    expect(result.current.questions[3].sourceId).toBe('d1');
    expect(mockOnBanner).toHaveBeenLastCalledWith({
      text: 'Added a DROPDOWN question.',
      tone: 'success',
    });

    act(() => {
      result.current.addFromBank('plain');
    });
    expect(result.current.questions).toHaveLength(4); 
    expect(mockOnBanner).toHaveBeenLastCalledWith({
      text: 'No more PLAIN questions available.',
      tone: 'info',
    });
    });

    

    
});